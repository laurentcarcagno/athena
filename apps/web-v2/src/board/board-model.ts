import type { BoardCardRef, BoardView } from '@athena/web-core';
import { searchWithParam } from '../tracker/tracker-model';
import type { MassItem } from '../tracker/mass-model';

/**
 * Le modèle du board (`/p/:p/board[/:board]`, planche Board) : lecture défensive de la réponse de
 * `GET /v1/projects/:p/boards/:board`, filtres et couloirs lus dans l'adresse (`urls.md`) et cartes retenues.
 * Fonctions pures, sans rendu ni appel d'API.
 */

export type BoardColumn = BoardView['columns'][number];
export type BoardCard = BoardColumn['cards'][number];

/** Paramètre du filtre texte du board (`?q=`, comme la v1). */
export const Q_PARAM = 'q';
/** Paramètre « assigné à moi » (`?moi=1`). */
export const MINE_PARAM = 'moi';
/** Paramètre « bloqués seulement » (`?bloques=1`). */
export const BLOCKED_PARAM = 'bloques';
/** Paramètre du couloir (`?couloir=assignee|tracker`) ; absent ou `none` : aucun couloir. */
export const LANE_PARAM = 'couloir';

/** Les couloirs possibles : aucun, par responsable, par tracker. */
export const LANES = ['none', 'assignee', 'tracker'] as const;
export type Lane = (typeof LANES)[number];

/** Le couloir de l'adresse (`?couloir=…`) ; toute autre valeur vaut `none`. */
export function laneOf(search: string): Lane {
  const value = new URLSearchParams(search).get(LANE_PARAM);
  return value === 'assignee' || value === 'tracker' ? value : 'none';
}

/** Le filtre texte de l'adresse (`?q=…`), vide sans paramètre. */
export const qOf = (search: string): string => new URLSearchParams(search).get(Q_PARAM) ?? '';

/** « Assigné à moi » est actif (`?moi=1`). */
export const mineOf = (search: string): boolean =>
  new URLSearchParams(search).get(MINE_PARAM) === '1';

/** « Bloqués seulement » est actif (`?bloques=1`). */
export const blockedOnlyOf = (search: string): boolean =>
  new URLSearchParams(search).get(BLOCKED_PARAM) === '1';

/** La requête avec ce filtre texte ; `null` le retire. */
export const searchWithQ = (search: string, q: string | null): string =>
  searchWithParam(search, Q_PARAM, q);
/** La requête avec « à moi » ; `null` le retire. */
export const searchWithMine = (search: string, on: boolean): string =>
  searchWithParam(search, MINE_PARAM, on ? '1' : null);
/** La requête avec « bloqués » ; `null` le retire. */
export const searchWithBlocked = (search: string, on: boolean): string =>
  searchWithParam(search, BLOCKED_PARAM, on ? '1' : null);
/** La requête avec ce couloir ; `null` ou `none` le retire. */
export const searchWithLane = (search: string, lane: Lane | null): string =>
  searchWithParam(search, LANE_PARAM, lane && lane !== 'none' ? lane : null);

/** Un board de la liste (`GET /v1/projects/:p/boards`) : clé, nom et trackers. */
export interface BoardRow {
  key: string;
  name: string;
  trackerKeys: string[];
}

/** Lit la liste des boards ; une réponse illisible vaut « aucun board ». */
export function readBoards(raw: unknown): BoardRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row): BoardRow[] => {
    const r = row as Record<string, unknown> | null;
    if (!r || typeof r['key'] !== 'string' || r['key'] === '' || typeof r['name'] !== 'string')
      return [];
    const trackers = Array.isArray(r['trackerKeys'])
      ? r['trackerKeys'].filter((x): x is string => typeof x === 'string')
      : [];
    return [{ key: r['key'], name: r['name'], trackerKeys: trackers }];
  });
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const nullableText = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const bool = (value: unknown): boolean => value === true;

/** Lit une référence de code de carte (merge request ou branche) ; `null` si illisible. */
function readRef(raw: unknown, withState: boolean): BoardCardRef | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || text(r['ref']) === '') return null;
  return {
    ref: text(r['ref']),
    ...(withState ? { state: text(r['state']) } : {}),
    pipeline: nullableText(r['pipeline']),
  };
}

/** Lit une carte de la réponse du board ; une carte sans clé est écartée. */
function readCard(raw: unknown): BoardCard | null {
  const c = raw as Record<string, unknown> | null;
  if (!c || text(c['key']) === '') return null;
  return {
    key: text(c['key']),
    tracker: text(c['tracker']),
    title: text(c['title']) || text(c['key']),
    status: text(c['status']),
    statusName: text(c['statusName']) || text(c['status']),
    statusColor: nullableText(c['statusColor']),
    assignee: nullableText(c['assignee']),
    version: num(c['version']) ?? 1,
    trackerName: nullableText(c['trackerName']),
    assigneeName: nullableText(c['assigneeName']),
    priority: nullableText(c['priority']),
    priorityLabel: nullableText(c['priorityLabel']),
    due: nullableText(c['due']),
    estimate: nullableText(c['estimate']),
    estimateLabel: nullableText(c['estimateLabel']),
    blocked: bool(c['blocked']),
    blockedBy: nullableText(c['blockedBy']),
    suspect: bool(c['suspect']),
    mr: readRef(c['mr'], true),
    branch: readRef(c['branch'], false),
  };
}

/** Lit une colonne de la réponse du board. */
function readColumn(raw: unknown): BoardColumn | null {
  const c = raw as Record<string, unknown> | null;
  if (!c || text(c['name']) === '') return null;
  const cards = Array.isArray(c['cards'])
    ? c['cards'].flatMap((card) => {
        const read = readCard(card);
        return read ? [read] : [];
      })
    : [];
  return {
    name: text(c['name']),
    statuses: Array.isArray(c['statuses']) ? c['statuses'].map(String) : [],
    color: nullableText(c['color']),
    wipLimit: num(c['wipLimit']),
    count: num(c['count']) ?? cards.length,
    overLimit: bool(c['overLimit']),
    creatable: bool(c['creatable']),
    cards,
  };
}

/**
 * Lit la vue d'un board (`GET /v1/projects/:p/boards/:board`) ; `null` si la réponse n'est pas un board
 * (le contrôleur renvoie 404 pour un board inconnu, mais une réponse illisible ne doit pas casser l'écran).
 */
export function readBoardView(raw: unknown): BoardView | null {
  const v = raw as Record<string, unknown> | null;
  if (!v || text(v['key']) === '' || !Array.isArray(v['columns'])) return null;
  const columns = v['columns'].flatMap((column) => {
    const read = readColumn(column);
    return read ? [read] : [];
  });
  return {
    key: text(v['key']),
    name: text(v['name']) || text(v['key']),
    unmapped: num(v['unmapped']) ?? 0,
    trackers: Array.isArray(v['trackers']) ? v['trackers'].map(String) : [],
    columns,
  };
}

/** Les filtres actifs de l'adresse, pour les puces. */
export interface BoardFilter {
  q: string;
  mine: boolean;
  blockedOnly: boolean;
}

export const filterOf = (search: string): BoardFilter => ({
  q: qOf(search),
  mine: mineOf(search),
  blockedOnly: blockedOnlyOf(search),
});

/** Vrai si au moins un filtre est actif. */
export const filteringOf = (filter: BoardFilter): boolean =>
  filter.q.trim() !== '' || filter.mine || filter.blockedOnly;

/**
 * La carte reste-t-elle visible sous les filtres : texte sur la clé ou le titre, « à moi » (responsable),
 * « bloqués » (un ticket non terminé la bloque). `username` : la personne connectée, pour « à moi ».
 */
export function visibleOf(card: BoardCard, filter: BoardFilter, username: string): boolean {
  const needle = filter.q.trim().toLowerCase();
  if (
    needle !== '' &&
    !card.key.toLowerCase().includes(needle) &&
    !card.title.toLowerCase().includes(needle)
  )
    return false;
  if (filter.mine && card.assignee !== username) return false;
  if (filter.blockedOnly && !card.blocked) return false;
  return true;
}

/** Les cartes d'une colonne retenues par les filtres, dans l'ordre du serveur. */
export function visibleCardsOf(
  column: BoardColumn,
  filter: BoardFilter,
  username: string,
): BoardCard[] {
  return column.cards.filter((card) => visibleOf(card, filter, username));
}

/** Le couloir d'une carte : son responsable, ou son tracker. */
export function laneNameOf(card: BoardCard, lane: Lane, noAssignee: string): string {
  if (lane === 'assignee') return card.assigneeName ?? card.assignee ?? noAssignee;
  if (lane === 'tracker') return card.trackerName ?? card.tracker;
  return '';
}

/** Les couloirs présents parmi les cartes visibles, triés. */
export function lanesOf(
  columns: readonly BoardColumn[],
  filter: BoardFilter,
  username: string,
  lane: Lane,
  noAssignee: string,
): string[] {
  if (lane === 'none') return [''];
  const names = new Set<string>();
  for (const column of columns)
    for (const card of column.cards)
      if (visibleOf(card, filter, username)) names.add(laneNameOf(card, lane, noAssignee));
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** La carte devient un item d'action de masse (sa version lue sert aux écritures, son tracker à la définition). */
export const massItemOf = (card: BoardCard): MassItem => ({
  key: card.key,
  version: card.version,
  status: card.status,
  values: {},
  tracker: card.tracker,
});

/** Toutes les cartes visibles du board, dans l'ordre des colonnes (la séquence du tiroir, J/K). */
export function allVisibleKeysOf(
  columns: readonly BoardColumn[],
  filter: BoardFilter,
  username: string,
): string[] {
  return columns.flatMap((column) =>
    column.cards.filter((card) => visibleOf(card, filter, username)).map((card) => card.key),
  );
}
