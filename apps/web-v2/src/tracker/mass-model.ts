import type { Field, TrackerDefinition } from '@athena/web-core';

/**
 * Le modèle des actions de masse (L30, planche Board : la barre « Actions sur la sélection ») : les plans d'action choisis dans
 * la fenêtre d'aperçu, les transitions applicables à une sélection, la transition inverse d'une annulation, et les résultats
 * d'exécution. Fonctions pures (sauf `mass-run.ts` qui appelle l'API), sans rendu.
 */

/** Les quatre actions de la barre de masse. */
export type MassKind = 'assign' | 'transition' | 'link' | 'move';

/** Le plan choisi dans la fenêtre d'aperçu, avant exécution. */
export interface MassPlan {
  kind: MassKind;
  /** `assign` : identifiant du compte du nouveau responsable (chaîne vide : désassigner). */
  person?: string;
  personName?: string;
  /** `transition` : nom de la transition, et nom de l'état d'arrivée. */
  transitionName?: string;
  transitionToName?: string;
  /** `link` : clé cible et type de lien. */
  linkTo?: string;
  linkType?: string;
  linkTypeLabel?: string;
  /** `move` : sprint cible. */
  sprintId?: string;
  sprintName?: string;
}

/** Un ticket sélectionné : sa clé, sa version lue et son état (pour les transitions). */
export interface MassItem {
  key: string;
  version: number;
  status: string;
  values: Record<string, unknown>;
  /** Clé du tracker du ticket (board multi-trackers) : la définition à utiliser pour ses transitions. */
  tracker?: string;
}

/**
 * La définition du tracker d'un ticket de la sélection. Sur une vue de tracker, un seul tracker : `def` suffit ;
 * sur un board qui en mêle plusieurs, chaque carte porte son `tracker` et la définition se lit dans `defs`.
 */
export type DefOf = (item: MassItem) => TrackerDefinition | undefined;

/** L'annulation d'un ticket après exécution : l'inverse de ce qui a été fait. */
export type MassUndo =
  | { kind: 'assign'; field: string; value: unknown }
  | { kind: 'transition'; name: string }
  | { kind: 'link'; id: string }
  | { kind: 'move'; from: string | null; to: string };

/** Le résultat d'un ticket : réussi (avec de quoi annuler), ou refusé avec la raison. */
export interface MassOutcome {
  key: string;
  ok: boolean;
  message?: string;
  undo?: MassUndo;
}

/** Le champ « responsable » du tracker (rôle sémantique `assignee`), ou `null` : l'action « Assigner » n'est pas offerte. */
export function assigneeFieldOf(def: TrackerDefinition): Field | null {
  return def.fields.find((f) => f.semanticRole === 'assignee') ?? null;
}

/** L'identifiant d'un statut d'après sa clé, ou `null`. */
export function statusIdOf(def: TrackerDefinition, statusKey: string): string | null {
  return def.statuses.find((s) => s.key === statusKey)?.id ?? null;
}

/** La clé d'un statut d'après son identifiant, ou la clé telle quelle. */
export function statusKeyOf(def: TrackerDefinition, statusId: string): string {
  return def.statuses.find((s) => s.id === statusId)?.key ?? statusId;
}

/**
 * Les transitions applicables à au moins un ticket de la sélection : `from` nul (depuis tout état) ou égal à l'état d'un
 * ticket de ce tracker. Le nom suffit : l'exécution vérifie l'état de chaque ticket avec sa propre définition.
 */
export function applicableTransitionsOf(
  defOf: DefOf,
  items: readonly MassItem[],
): TrackerDefinition['transitions'] {
  const seen = new Set<string>();
  const list: TrackerDefinition['transitions'] = [];
  for (const item of items) {
    const def = defOf(item);
    if (!def) continue;
    const fromId = statusIdOf(def, item.status);
    for (const tr of def.transitions) {
      if (tr.fromStatusId !== null && tr.fromStatusId !== undefined && tr.fromStatusId !== fromId)
        continue;
      if (seen.has(tr.name)) continue;
      seen.add(tr.name);
      list.push(tr);
    }
  }
  return list;
}

/** La transition s'applique à ce ticket : `from` nul, ou égal à son état. */
export function transitionAppliesTo(
  def: TrackerDefinition,
  transition: { fromStatusId: string | null },
  item: MassItem,
): boolean {
  if (transition.fromStatusId === null || transition.fromStatusId === undefined) return true;
  return transition.fromStatusId === statusIdOf(def, item.status);
}

/**
 * La transition inverse d'une transition appliquée (`from` → `to`) : celle qui ramène de `to` vers `from`, exacte d'abord,
 * puis depuis tout état (`from` nul). `null` : pas d'inverse, l'annulation ne peut pas passer par une transition.
 */
export function reverseTransitionOf(
  def: TrackerDefinition,
  fromStatusId: string,
  toStatusId: string,
): string | null {
  const exact = def.transitions.find(
    (t) => t.toStatusId === fromStatusId && t.fromStatusId === toStatusId,
  );
  if (exact) return exact.name;
  const any = def.transitions.find(
    (t) =>
      t.toStatusId === fromStatusId && (t.fromStatusId === null || t.fromStatusId === undefined),
  );
  return any?.name ?? null;
}

/** Les sprints ouverts (non clos) proposés comme cible d'un déplacement. */
export interface SprintOption {
  id: string;
  name: string;
  state: string;
}

/** Lit `GET /v1/projects/:p/sprints` ; une réponse illisible vaut « aucun sprint ». */
export function readSprints(raw: unknown): SprintOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is { id: string; name: string; state: string } =>
        !!row &&
        typeof row === 'object' &&
        typeof (row as { id?: unknown }).id === 'string' &&
        typeof (row as { name?: unknown }).name === 'string',
    )
    .map((row) => ({ id: row.id, name: row.name, state: String(row.state ?? '') }))
    .filter((s) => s.state !== 'closed');
}

/** Un type de lien du projet. */
export interface LinkTypeOption {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
}

/** Lit `GET /v1/projects/:p/link-types` ; une réponse illisible vaut « aucun type ». */
export function readLinkTypes(raw: unknown): LinkTypeOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (row): row is LinkTypeOption =>
      !!row &&
      typeof row === 'object' &&
      typeof (row as { key?: unknown }).key === 'string' &&
      typeof (row as { outwardLabel?: unknown }).outwardLabel === 'string',
  );
}
