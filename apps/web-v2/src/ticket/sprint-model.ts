import type { SprintOption } from '../tracker/mass-model';

/**
 * Modèle pur du champ Sprint de la fiche (L78, phase L).
 *
 * Sources (API figée) :
 * - `GET /v1/projects/:p/artifacts/:clé/sprint` (`Agile_itemSprint`) → `{ sprint: { id, name, state } | null }` : le sprint en cours
 *   ou planifié du ticket ;
 * - `POST …/sprints/:id/items` `{ artifact }` (membre d'équipe et plus) : l'ajout est refusé (409) si le ticket est déjà dans un
 *   autre sprint ouvert ;
 * - `DELETE …/sprints/:id/items/:clé` (responsable du projet, administrateur) : le ticket revient au backlog.
 *
 * Changer de sprint, c'est donc retirer puis ajouter : seul le responsable du projet le fait ; un membre d'équipe ajoute un ticket
 * qui n'est dans aucun sprint.
 */

export interface ItemSprint {
  id: string;
  name: string;
  /** `planned` ou `active` (un sprint clos ne compte pas). */
  state: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lit `GET …/sprint` ; un sprint clos ou illisible vaut « aucun sprint ». */
export function readItemSprint(raw: unknown): ItemSprint | null {
  if (!isRecord(raw) || !isRecord(raw['sprint'])) return null;
  const { id, name, state } = raw['sprint'];
  if (typeof id !== 'string' || id === '' || typeof name !== 'string') return null;
  const s = typeof state === 'string' ? state : '';
  return s === 'closed' ? null : { id, name, state: s };
}

/** Ce que la personne peut faire du sprint du ticket. */
export interface SprintRights {
  /** Ajouter le ticket à un sprint (il n'est dans aucun). */
  add: boolean;
  /** Le changer de sprint ou le rendre au backlog (il est dans un sprint). */
  move: boolean;
}

export function sprintRightsOf(
  current: ItemSprint | null,
  writes: boolean,
  manager: boolean,
): SprintRights {
  if (current === null) return { add: writes || manager, move: false };
  return { add: false, move: manager };
}

/** Identifiant de l'option « Aucun sprint (retour au backlog) ». */
export const TO_BACKLOG = '__backlog__';

/** Les sprints proposés : les sprints ouverts, sauf celui du ticket. */
export const sprintTargetsOf = (
  sprints: readonly SprintOption[],
  current: ItemSprint | null,
): SprintOption[] => sprints.filter((s) => s.state !== 'closed' && s.id !== current?.id);

/** Les écritures d'un changement : retirer du sprint courant, ajouter au sprint choisi. */
export interface SprintMove {
  remove: string | null;
  add: string | null;
}

/** `null` : rien à faire (même sprint, ou déjà hors sprint). */
export function sprintMoveOf(current: ItemSprint | null, target: string): SprintMove | null {
  if (target === '') return null;
  if (target === TO_BACKLOG) return current === null ? null : { remove: current.id, add: null };
  if (current?.id === target) return null;
  return { remove: current?.id ?? null, add: target };
}
