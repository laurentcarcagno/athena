import { plainReading } from './field-types';

/**
 * L'historique d'un ticket (`Core_history`, `GET …/artifacts/:key/history`) : une révision par version, de la plus récente à la
 * première, avec la différence par champ (`diff`), le SHA du commit GitLab quand la synchronisation l'a posé, l'auteur et la date.
 * L'API ne type pas ses réponses : la lecture est défensive, une ligne qu'on ne comprend pas est écartée sans faire échouer le reste.
 * Fonctions pures.
 */

export interface FieldDiff {
  from: unknown;
  to: unknown;
}

export interface HistoryRevision {
  version: number;
  diff: Record<string, FieldDiff>;
  gitSha: string | null;
  at: string;
  actor: string;
  /** Noms des comptes cités par les différences (champs de type personne). */
  names?: Record<string, string>;
}

export interface BaselineView {
  name: string;
  gitTag: string;
  gitSha: string;
  createdAt: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const recordOf = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const diffOf = (value: unknown): Record<string, FieldDiff> => {
  const row = recordOf(value);
  if (!row) return {};
  const out: Record<string, FieldDiff> = {};
  for (const [key, entry] of Object.entries(row)) {
    const d = recordOf(entry);
    if (d) out[key] = { from: d['from'], to: d['to'] };
  }
  return out;
};

const namesOf = (value: unknown): Record<string, string> | undefined => {
  const row = recordOf(value);
  if (!row) return undefined;
  const out: Record<string, string> = {};
  for (const [key, name] of Object.entries(row))
    if (typeof name === 'string' && name !== '') out[key] = name;
  return Object.keys(out).length > 0 ? out : undefined;
};

/** Les révisions lues, de la plus récente (version la plus haute) à la première. */
export function parseRevisions(raw: unknown): HistoryRevision[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((item): HistoryRevision[] => {
      const row = recordOf(item);
      if (!row) return [];
      const version = row['version'];
      if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return [];
      const gitSha = text(row['gitSha']);
      const names = namesOf(row['names']);
      return [
        {
          version,
          diff: diffOf(row['diff']),
          gitSha: gitSha === '' ? null : gitSha,
          at: text(row['at']),
          actor: text(row['actor']),
          ...(names ? { names } : {}),
        },
      ];
    })
    .sort((a, b) => b.version - a.version);
}

/** Les baselines du projet (`GET …/projects/:project/baselines`) : un nom et la date de création (tag Git de l'historique). */
export function parseBaselines(raw: unknown): BaselineView[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): BaselineView[] => {
    const row = recordOf(item);
    if (!row) return [];
    const name = text(row['name']);
    if (name === '') return [];
    return [
      {
        name,
        gitTag: text(row['gitTag']),
        gitSha: text(row['gitSha']),
        createdAt: text(row['createdAt']),
      },
    ];
  });
}

/**
 * La baseline qui inclut une révision : la première baseline créée au plus tard à la date de la révision (le tag fige l'historique
 * tel qu'à sa création, une révision antérieure y est). `null` sans baseline lisible. Approximation documentée : la date de la
 * révision est celle de son commit.
 */
export function baselineIncluding(
  baselines: readonly BaselineView[],
  at: string,
): BaselineView | null {
  if (at === '') return null;
  let found: BaselineView | null = null;
  for (const baseline of baselines) {
    if (baseline.createdAt === '' || baseline.createdAt < at) continue;
    if (found === null || baseline.createdAt < found.createdAt) found = baseline;
  }
  return found;
}

/** La transition d'une révision dont la seule différence est le statut : `{ from, to }` en clés de statut, ou `null`. */
export function transitionOf(revision: HistoryRevision): { from: string; to: string } | null {
  const status = revision.diff['status'];
  if (!status) return null;
  if (Object.keys(revision.diff).some((key) => key !== 'status')) return null;
  const from = text(status.from);
  const to = text(status.to);
  if (from === '' || to === '') return null;
  return { from, to };
}

/** Les différences de champs d'une révision, sans le statut. */
export function fieldDiffsOf(revision: HistoryRevision): Array<[string, FieldDiff]> {
  return Object.entries(revision.diff).filter(([key]) => key !== 'status');
}

/**
 * La différence composée entre deux versions (`fromVersion` exclu, `toVersion` inclus) : pour chaque champ modifié dans
 * l'intervalle, la valeur de départ est celle de la première révision qui le touche après `fromVersion`, la valeur d'arrivée
 * celle de la dernière. Les révisions sont attendues de la plus récente à la première.
 */
export function compareDiff(
  revisions: readonly HistoryRevision[],
  fromVersion: number,
  toVersion: number,
): Record<string, FieldDiff> {
  const steps = revisions
    .filter((revision) => revision.version > fromVersion && revision.version <= toVersion)
    .sort((a, b) => a.version - b.version);
  const out: Record<string, FieldDiff> = {};
  for (const step of steps)
    for (const [key, diff] of Object.entries(step.diff)) {
      const current = out[key];
      out[key] = { from: current ? current.from : diff.from, to: diff.to };
    }
  return out;
}

/** Les noms de comptes cités par un intervalle de révisions, pour résoudre les champs de type personne. */
export function namesBetween(
  revisions: readonly HistoryRevision[],
  fromVersion: number,
  toVersion: number,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const revision of revisions)
    if (revision.version > fromVersion && revision.version <= toVersion && revision.names)
      Object.assign(out, revision.names);
  return out;
}

/** Les 7 premiers caractères d'un SHA Git, comme Git les affiche. */
export const shortSha = (gitSha: string | null): string =>
  gitSha === null ? '' : gitSha.slice(0, 7);

/**
 * La lecture texte d'une valeur de différence : un identifiant de compte est remplacé par le nom connu, le reste est relu tel
 * quel (texte, nombre, oui/non, liste, JSON compact).
 */
export function readingOf(
  value: unknown,
  names: Record<string, string> | undefined,
  words: { yes: string; no: string },
): string {
  if (typeof value === 'string' && UUID.test(value) && names?.[value]) return names[value];
  return plainReading(value, words);
}
