import {
  ApiError,
  api,
  errorMessage,
  type Artifact,
  type TrackerDefinition,
} from '@athena/web-core';
import {
  assigneeFieldOf,
  reverseTransitionOf,
  statusIdOf,
  statusKeyOf,
  transitionAppliesTo,
  type DefOf,
  type MassItem,
  type MassOutcome,
  type MassPlan,
  type MassUndo,
} from './mass-model';

/**
 * L'exécution des actions de masse (L30) : chaque ticket est écrit par son propre appel (`PATCH`, transition, lien, sprint),
 * avec sa version lue dans la liste ; un conflit de version (409) relit le ticket et réessaie une fois ; un verrou tenu par une
 * autre personne (423, D-39) est refusé et nommé — une action de masse ne prend pas le verrou (D-40 : une transition ne le
 * prend pas). Chaque réussite garde de quoi annuler (`MassUndo`) ; l'appelant rejoue l'inverse avec `undoMass`.
 */

const enc = encodeURIComponent;

/** Combien d'écritures partent en même temps (le serveur limite la cadence). */
const PARALLEL_WRITES = 6;

/** Exécute `work` sur chaque item, `PARALLEL_WRITES` à la fois, et rend les résultats dans l'ordre des items. */
async function eachLimited<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL_WRITES, items.length) }, worker));
  return results;
}

/** Le message d'un refus : un verrou d'autrui le nomme (D-39), sinon le message de l'API. */
function refusalOf(error: unknown, lockedBy: (name: string) => string): string {
  if (error instanceof ApiError && error.status === 423 && error.lock)
    return lockedBy(error.lock.holderName ?? error.lock.holder);
  return error instanceof ApiError ? error.readable : errorMessage(error);
}

interface ArtifactRead {
  key: string;
  version: number;
  status: string;
  values: Record<string, unknown>;
}

/** Relit un ticket pour sa version courante (après un 409, ou avant une annulation). */
async function readArtifact(project: string, key: string): Promise<ArtifactRead | null> {
  try {
    return await api<Artifact>('GET', `/v1/projects/${enc(project)}/artifacts/${enc(key)}`);
  } catch {
    return null;
  }
}

/** `PATCH` avec la version donnée ; un 409 relit et réessaie une fois. */
async function patchArtifact(
  project: string,
  key: string,
  values: Record<string, unknown>,
  version: number,
  lockedBy: (name: string) => string,
): Promise<{ ok: true; artifact: ArtifactRead } | { ok: false; message: string }> {
  const url = `/v1/projects/${enc(project)}/artifacts/${enc(key)}`;
  try {
    return { ok: true, artifact: await api<Artifact>('PATCH', url, { values, version }) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const fresh = await readArtifact(project, key);
      if (fresh) {
        try {
          return {
            ok: true,
            artifact: await api<Artifact>('PATCH', url, { values, version: fresh.version }),
          };
        } catch (second) {
          return { ok: false, message: refusalOf(second, lockedBy) };
        }
      }
    }
    return { ok: false, message: refusalOf(error, lockedBy) };
  }
}

/** `POST …/transitions` avec la version donnée ; un 409 relit et réessaie une fois. */
async function postTransition(
  project: string,
  key: string,
  name: string,
  version: number,
  lockedBy: (name: string) => string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const url = `/v1/projects/${enc(project)}/artifacts/${enc(key)}`;
  try {
    await api('POST', `${url}/transitions`, { name, version });
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const fresh = await readArtifact(project, key);
      if (fresh) {
        try {
          await api('POST', `${url}/transitions`, { name, version: fresh.version });
          return { ok: true };
        } catch (second) {
          return { ok: false, message: refusalOf(second, lockedBy) };
        }
      }
    }
    return { ok: false, message: refusalOf(error, lockedBy) };
  }
}

/**
 * Exécute le plan sur les tickets sélectionnés. `defOf` rend la définition du tracker de chaque ticket (un board
 * peut en mêler plusieurs) ; `lockedBy` rend le texte d'un verrou tenu par une autre personne (dictionnaire).
 * Les tickets sans changement (déjà dans le sprint cible) réussissent sans annulation.
 */
export async function runMass(
  project: string,
  defOf: DefOf,
  plan: MassPlan,
  items: readonly MassItem[],
  lockedBy: (name: string) => string,
): Promise<MassOutcome[]> {
  const base = `/v1/projects/${enc(project)}`;
  if (plan.kind === 'assign') {
    return eachLimited(items, async (item): Promise<MassOutcome> => {
      const def = defOf(item);
      const field = def ? assigneeFieldOf(def) : null;
      if (!def || !field || plan.person === undefined)
        return { key: item.key, ok: false, message: '' };
      const person = plan.person;
      const result = await patchArtifact(
        project,
        item.key,
        { [field.key]: person === '' ? null : person },
        item.version,
        lockedBy,
      );
      if (!result.ok) return { key: item.key, ok: false, message: result.message };
      return {
        key: item.key,
        ok: true,
        undo: { kind: 'assign', field: field.key, value: item.values[field.key] ?? null },
      };
    });
  }
  if (plan.kind === 'transition') {
    return eachLimited(items, async (item): Promise<MassOutcome> => {
      const def = defOf(item);
      const transition = def?.transitions.find((t) => t.name === plan.transitionName);
      if (!def || !transition) return { key: item.key, ok: false, message: '' };
      if (!transitionAppliesTo(def, transition, item))
        return { key: item.key, ok: false, message: '' };
      const result = await postTransition(
        project,
        item.key,
        transition.name,
        item.version,
        lockedBy,
      );
      if (!result.ok) return { key: item.key, ok: false, message: result.message };
      const fromId = statusIdOf(def, item.status);
      const reverse =
        fromId !== null ? reverseTransitionOf(def, fromId, transition.toStatusId) : null;
      return {
        key: item.key,
        ok: true,
        ...(reverse !== null ? { undo: { kind: 'transition', name: reverse } as MassUndo } : {}),
      };
    });
  }
  if (plan.kind === 'link') {
    const to = plan.linkTo ?? '';
    const type = plan.linkType ?? '';
    return eachLimited(items, async (item): Promise<MassOutcome> => {
      try {
        const created = await api<{ id: string }>(
          'POST',
          `${base}/artifacts/${enc(item.key)}/links`,
          { to, type },
        );
        return { key: item.key, ok: true, undo: { kind: 'link', id: created.id } };
      } catch (error) {
        return { key: item.key, ok: false, message: refusalOf(error, lockedBy) };
      }
    });
  }
  // move
  const sprintId = plan.sprintId ?? '';
  return eachLimited(items, async (item): Promise<MassOutcome> => {
    let from: string | null = null;
    try {
      const current = await api<{ sprint: { id: string; name: string; state: string } | null }>(
        'GET',
        `${base}/artifacts/${enc(item.key)}/sprint`,
      );
      from = current.sprint && current.sprint.state !== 'closed' ? current.sprint.id : null;
    } catch {
      // lecture du sprint courant indisponible : on tente l'ajout quand même
    }
    if (from === sprintId) return { key: item.key, ok: true };
    if (from !== null) {
      try {
        await api('DELETE', `${base}/sprints/${enc(from)}/items/${enc(item.key)}`);
      } catch (error) {
        return { key: item.key, ok: false, message: refusalOf(error, lockedBy) };
      }
    }
    try {
      await api('POST', `${base}/sprints/${enc(sprintId)}/items`, { artifact: item.key });
      return { key: item.key, ok: true, undo: { kind: 'move', from, to: sprintId } };
    } catch (error) {
      return { key: item.key, ok: false, message: refusalOf(error, lockedBy) };
    }
  });
}

/** Un ticket et son annulation à rejouer. */
export interface MassUndoEntry {
  key: string;
  undo: MassUndo;
}

/**
 * Rejoue l'inverse des annulations : assignation d'avant, transition inverse, lien supprimé, sprint d'origine. Le résultat
 * dit combien ont été annulés ; un refus (verrou, panne) est nommé.
 */
export async function undoMass(
  project: string,
  entries: readonly MassUndoEntry[],
  lockedBy: (name: string) => string,
): Promise<{ undone: number; failures: { key: string; message: string }[] }> {
  const base = `/v1/projects/${enc(project)}`;
  const failures: { key: string; message: string }[] = [];
  let undone = 0;
  await eachLimited(entries, async ({ key, undo }): Promise<void> => {
    try {
      if (undo.kind === 'assign') {
        const fresh = await readArtifact(project, key);
        const result = await patchArtifact(
          project,
          key,
          { [undo.field]: undo.value },
          fresh?.version ?? 1,
          lockedBy,
        );
        if (!result.ok) throw new Error(result.message);
      } else if (undo.kind === 'transition') {
        const fresh = await readArtifact(project, key);
        const result = await postTransition(project, key, undo.name, fresh?.version ?? 1, lockedBy);
        if (!result.ok) throw new Error(result.message);
      } else if (undo.kind === 'link') {
        await api('DELETE', `${base}/links/${enc(undo.id)}`);
      } else {
        await api('DELETE', `${base}/sprints/${enc(undo.to)}/items/${enc(key)}`);
        if (undo.from !== null)
          await api('POST', `${base}/sprints/${enc(undo.from)}/items`, { artifact: key });
      }
      undone += 1;
    } catch (error) {
      failures.push({ key, message: refusalOf(error, lockedBy) });
    }
  });
  return { undone, failures };
}

/** Le nom de l'état d'arrivée d'une transition, d'après la définition du tracker. */
export function transitionToNameOf(def: TrackerDefinition, name: string): string {
  const tr = def.transitions.find((t) => t.name === name);
  if (!tr) return name;
  return def.statuses.find((s) => s.id === tr.toStatusId)?.name ?? statusKeyOf(def, tr.toStatusId);
}
