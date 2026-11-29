/**
 * Modèle pur du backlog et des sprints (`/p/:p/backlog`, `/p/:p/sprints/:id`, lot L42, motifs M-Colonnes et M-Liste) :
 * lecteurs des réponses de l'API figée (`GET …/backlog`, `POST …/backlog/rank`, `GET/POST …/sprints`, `GET …/sprints/:id`,
 * `…/start`, `…/close`, `…/items`, `…/burndown`) et aides de calcul (rang, corps des écritures, séries du burndown).
 * Aucun accès réseau ici : les hooks (`use-backlog.ts`) appellent l'API, ce fichier lit et calcule.
 */

import type { SemanticState, StatusTone } from '@athena/ui-v2';

// — Backlog (`GET /v1/projects/:p/backlog` → `{ items }`, migration 048 `backlog_rank`) ————————————————————————

/** Un ticket du backlog : non terminé, tracker de type Tâche, hors sprint en cours ou planifié, dans l'ordre du rang. */
export interface BacklogItem {
  key: string;
  tracker: string;
  title: string;
  status: string;
  statusName: string;
  /** Teinte nommée du statut, nulle : celle de la catégorie. */
  statusColor: string | null;
  category: string;
  points: number | null;
  assignee: string | null;
  version: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Lit la réponse du backlog ; `null` si la forme est illisible. */
export function readBacklog(raw: unknown): BacklogItem[] | null {
  if (!isRecord(raw) || !Array.isArray(raw['items'])) return null;
  const items: BacklogItem[] = [];
  for (const row of raw['items']) {
    if (!isRecord(row)) continue;
    const key = str(row['key']);
    if (!key) continue;
    items.push({
      key,
      tracker: str(row['tracker']) ?? '',
      title: str(row['title']) ?? key,
      status: str(row['status']) ?? '',
      statusName: str(row['statusName']) ?? str(row['status']) ?? '',
      statusColor: str(row['statusColor']),
      category: str(row['category']) ?? '',
      points: num(row['points']),
      assignee: str(row['assignee']),
      version: num(row['version']) ?? 0,
    });
  }
  return items;
}

/**
 * Le corps du réordonnancement pour déplacer `key` d'une place vers le haut (`up`) ou le bas (`down`)
 * (`POST …/backlog/rank { key, after }` : `after` null = en tête). `null` : le ticket est déjà à la borne, aucun appel.
 */
export function afterForMove(
  items: readonly BacklogItem[],
  key: string,
  direction: 'up' | 'down',
): { key: string; after: string | null } | null {
  const index = items.findIndex((item) => item.key === key);
  if (index < 0) return null;
  if (direction === 'up') {
    if (index === 0) return null;
    // après le ticket qui précède le précédent : « A B C » → « B A C » pose A après null… non : après l'élément d'avant B.
    return { key, after: index >= 2 ? (items[index - 2]?.key ?? null) : null };
  }
  if (index >= items.length - 1) return null;
  return { key, after: items[index + 1]?.key ?? null };
}

/** Le corps du réordonnancement pour un dépôt : `key` juste après `afterKey` (`null` : en tête de colonne). */
export const rankBodyOf = (
  key: string,
  afterKey: string | null,
): { key: string; after: string | null } => ({
  key,
  after: afterKey,
});

// — Sprints (`GET /v1/projects/:p/sprints`, `GET …/sprints/:id`) ————————————————————————————————————————————————

export type SprintState = 'planned' | 'active' | 'closed';

/** Un sprint de la liste (`GET …/sprints`), par création décroissante. */
export interface SprintRow {
  id: string;
  name: string;
  goal: string;
  state: SprintState;
  startsOn: string | null;
  endsOn: string | null;
}

const STATE_VALUES: readonly string[] = ['planned', 'active', 'closed'];
const stateOf = (v: unknown): SprintState | null =>
  typeof v === 'string' && STATE_VALUES.includes(v) ? (v as SprintState) : null;

/** Lit la liste des sprints ; `null` si la forme est illisible. */
export function readSprints(raw: unknown): SprintRow[] | null {
  if (!Array.isArray(raw)) return null;
  const rows: SprintRow[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = str(row['id']);
    const state = stateOf(row['state']);
    if (!id || !state) continue;
    rows.push({
      id,
      name: str(row['name']) ?? id,
      goal: typeof row['goal'] === 'string' ? (row['goal'] as string) : '',
      state,
      startsOn: str(row['startsOn']),
      endsOn: str(row['endsOn']),
    });
  }
  return rows;
}

/** Un ticket d'un sprint (`GET …/sprints/:id`), dans l'ordre du backlog. */
export interface SprintTicket {
  key: string;
  status: string;
  statusName: string;
  done: boolean;
  title: string;
  points: number;
}

/** La vue d'un sprint (`GET …/sprints/:id`). */
export interface SprintView {
  id: string;
  name: string;
  goal: string;
  state: SprintState;
  startsOn: string | null;
  endsOn: string | null;
  items: SprintTicket[];
  totalPoints: number;
  donePoints: number;
}

/** Lit la vue d'un sprint ; `null` si la forme est illisible. */
export function readSprint(raw: unknown): SprintView | null {
  if (!isRecord(raw)) return null;
  const id = str(raw['id']);
  const state = stateOf(raw['state']);
  if (!id || !state) return null;
  const items: SprintTicket[] = [];
  if (Array.isArray(raw['items']))
    for (const row of raw['items']) {
      if (!isRecord(row)) continue;
      const key = str(row['key']);
      if (!key) continue;
      items.push({
        key,
        status: str(row['status']) ?? '',
        statusName: str(row['statusName']) ?? str(row['status']) ?? '',
        done: row['done'] === true,
        title: str(row['title']) ?? key,
        points: num(row['points']) ?? 0,
      });
    }
  return {
    id,
    name: str(raw['name']) ?? id,
    goal: typeof raw['goal'] === 'string' ? (raw['goal'] as string) : '',
    state,
    startsOn: str(raw['startsOn']),
    endsOn: str(raw['endsOn']),
    items,
    totalPoints: num(raw['totalPoints']) ?? items.reduce((n, i) => n + i.points, 0),
    donePoints:
      num(raw['donePoints']) ?? items.filter((i) => i.done).reduce((n, i) => n + i.points, 0),
  };
}

/** Le sprint actif de la liste, ou `null`. */
export const activeSprintOf = (rows: readonly SprintRow[]): SprintRow | null =>
  rows.find((r) => r.state === 'active') ?? null;

/** Les sprints planifiés de la liste (destination d'un report à la clôture), par création. */
export const plannedSprintsOf = (rows: readonly SprintRow[]): SprintRow[] =>
  rows.filter((r) => r.state === 'planned');

/** L'état sémantique rendu par la pastille d'un état de sprint. */
export const SPRINT_STATE_PILL: Record<SprintState, SemanticState> = {
  planned: 'in-progress',
  active: 'validated',
  closed: 'suspect',
};

/** La teinte de la pastille d'un ticket de sprint (la réponse du sprint ne porte pas la teinte du statut). */
export const sprintTicketTone = (done: boolean): StatusTone => (done ? 'green' : 'blue');

// — Écritures ————————————————————————————————————————————————————————————————————————————————————————————————————

/** Le corps de création d'un sprint (`POST …/sprints`) : `goal` n'est envoyé que s'il est renseigné. */
export interface SprintInput {
  name: string;
  goal?: string;
  startsOn: string;
  endsOn: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Valide le formulaire de création et rend le corps à envoyer ; `null` si un champ obligatoire manque ou si la fin
 * précède le début. Les dates sont au format `AAAA-MM-JJ` (celui de l'API).
 */
export function buildSprintInput(form: {
  name: string;
  goal: string;
  startsOn: string | null;
  endsOn: string | null;
}): { body: SprintInput; error: 'name' | 'dates' | 'order' | null } {
  const name = form.name.trim();
  if (!name) return { body: { name, startsOn: '', endsOn: '' }, error: 'name' };
  if (!form.startsOn || !form.endsOn || !ISO_DAY.test(form.startsOn) || !ISO_DAY.test(form.endsOn))
    return {
      body: { name, startsOn: form.startsOn ?? '', endsOn: form.endsOn ?? '' },
      error: 'dates',
    };
  if (form.endsOn < form.startsOn)
    return { body: { name, startsOn: form.startsOn, endsOn: form.endsOn }, error: 'order' };
  const goal = form.goal.trim();
  return {
    body: { name, startsOn: form.startsOn, endsOn: form.endsOn, ...(goal ? { goal } : {}) },
    error: null,
  };
}

/** Le corps de clôture (`POST …/sprints/:id/close`) : `moveTo` = sprint planifié qui reçoit les tickets non terminés. */
export const closeBodyOf = (moveTo: string | null): { moveTo?: string } =>
  moveTo === null ? {} : { moveTo };

// — Burndown (`GET …/sprints/:id/burndown`) ————————————————————————————————————————————————————————————————————————

/** Un point du burndown : reste à faire en fin de journée, et la ligne idéale. */
export interface BurndownPoint {
  date: string;
  remaining: number;
  ideal: number;
}

/** Lit le burndown ; `null` si la forme est illisible. */
export function readBurndown(raw: unknown): BurndownPoint[] | null {
  if (!Array.isArray(raw)) return null;
  const points: BurndownPoint[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const date = str(row['date']);
    const remaining = num(row['remaining']);
    const ideal = num(row['ideal']);
    if (!date || remaining === null || ideal === null) continue;
    points.push({ date, remaining, ideal });
  }
  return points;
}

/** Le reste à faire au dernier point du burndown (0 si vide). */
export const lastRemainingOf = (points: readonly BurndownPoint[]): number =>
  points.length === 0 ? 0 : (points[points.length - 1]?.remaining ?? 0);

/** Le maximum tracé en ordonnée : le plus grand reste, au moins 1 (pour ne jamais diviser par zéro). */
export const maxOfBurndown = (points: readonly BurndownPoint[]): number =>
  Math.max(1, ...points.map((p) => Math.max(p.remaining, p.ideal)));

/**
 * La géométrie du burndown tracé en SVG : un point (x, y) par jour, dans un cadre de `width` × `height` avec la marge
 * `pad`. L'axe des x suit les jours (index), celui des y les points de 0 au maximum. Retourné en coordonnées SVG
 * (y vers le bas).
 */
export function burndownGeometry(
  points: readonly BurndownPoint[],
  width: number,
  height: number,
  pad: number,
): { xOf: (index: number) => number; yOf: (value: number) => number; max: number } {
  const max = maxOfBurndown(points);
  const innerWidth = Math.max(1, width - pad * 2);
  const innerHeight = Math.max(1, height - pad * 2);
  const last = Math.max(1, points.length - 1);
  return {
    xOf: (index) => pad + (innerWidth * index) / last,
    yOf: (value) => pad + innerHeight * (1 - value / max),
    max,
  };
}

// — Requêtes ATQL figées, côté recherche du projet (Core_search) —————————————————————————————————————————————————

/**
 * La requête ATQL figée du backlog, envoyée à `GET /v1/projects/:p/search` (« Voir dans la recherche ») : tickets non
 * terminés des trackers de type Tâche. L'appartenance à un sprint n'est pas un prédicat de l'ATQL figé (écart API, voir
 * `besoins-api.md`), donc le « sprint actif » n'a pas de requête figée propre : son contenu vient de `GET …/sprints/:id`.
 */
export const BACKLOG_ATQL = 'type = "task" AND category != done';

/** L'adresse de la recherche du projet avec la requête figée du backlog. */
export const backlogSearchHref = (project: string): string =>
  `/p/${encodeURIComponent(project)}/recherche?atql=${encodeURIComponent(BACKLOG_ATQL)}`;
