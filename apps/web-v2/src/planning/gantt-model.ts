/**
 * Modèle pur de la vue Gantt du planning (`/p/:p/planning?vue=gantt`, lot L44, motif M-Temps, lecture seule) :
 * lecteurs des réponses de l'API figée (`GET …/schedule?baseline=`, `GET …/schedule/baselines`, `GET /v1/calendar`,
 * lot 12 T-0161), paramètres d'adresse (`zoom`, `baseline`) et géométrie de l'échelle de temps (le domaine de jours
 * est celui de la frise, `timeDomainOf` de `planning-model.ts`). Aucun accès réseau ici : les hooks
 * (`use-gantt.ts`) appellent l'API, ce fichier lit et calcule.
 */

import {
  DAY_MS,
  isoOf,
  paramOf,
  timeDomainOf,
  validDayMs,
  withParam,
  type PlanningFiltre,
} from './planning-model';

// — Paramètres d'adresse de la vue Gantt —————————————————————————————————————————————————————————————————————————————

/** Les trois échelles de temps du Gantt (`urls.md`, paramètre `zoom`). */
export const GANTT_ZOOMS = ['jours', 'semaines', 'mois'] as const;
export type GanttZoom = (typeof GANTT_ZOOMS)[number];

/** L'échelle par défaut : les semaines, comme la maquette Planning. */
export const GANTT_DEFAULT_ZOOM: GanttZoom = 'semaines';

/** L'échelle demandée par l'adresse ; toute valeur inconnue retombe sur `semaines`. */
export function zoomOf(search: string): GanttZoom {
  const value = paramOf(search, 'zoom');
  return (GANTT_ZOOMS as readonly string[]).includes(value ?? '')
    ? (value as GanttZoom)
    : GANTT_DEFAULT_ZOOM;
}

/** L'adresse avec `zoom` posée, les autres paramètres conservés. */
export const withZoom = (search: string, zoom: GanttZoom): string =>
  withParam(search, 'zoom', zoom);

/** La baseline comparée demandée par l'adresse (`?baseline=<nom>`), ou `null` (pas de calque). */
export const baselineOf = (search: string): string | null => paramOf(search, 'baseline');

/** L'adresse avec `baseline` posée (ou retirée si `null`), les autres paramètres conservés. */
export const withBaseline = (search: string, baseline: string | null): string =>
  withParam(search, 'baseline', baseline);

// — Lecteurs des réponses de l'API (T-0161) ——————————————————————————————————————————————————————————————————————————

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v: unknown): boolean => v === true;
const day = (v: unknown): string | null =>
  typeof v === 'string' && validDayMs(v) !== null ? v : null;

/** Le statut d'un ticket du planning, tel que l'API le rend. */
export interface GanttStatus {
  key: string;
  name: string;
  category: string;
  color: string | null;
}

/** Une tâche (ou un jalon, ou une tâche parente) du Gantt, telle que `GET …/schedule` la rend. */
export interface GanttTask {
  key: string;
  title: string;
  parent: string | null;
  summary: boolean;
  milestone: boolean;
  scheduled: boolean;
  start: string | null;
  end: string | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  /** Durée en jours ouvrés (0 : jalon). */
  duration: number;
  moved: boolean;
  /** Marge totale en jours ouvrés. */
  slack: number | null;
  critical: boolean;
  progress: number | null;
  remaining: number | null;
  tracker: string;
  version: number;
  status: GanttStatus;
  assignee: string | null;
  /** Dates figées par la baseline comparée (`?baseline=`), nulles sans baseline. */
  baselineStart: string | null;
  baselineEnd: string | null;
  /** Écart de la fin planifiée à la fin de la baseline, en jours ouvrés (positif : en retard). */
  variance: number | null;
}

/** Un lien « précède » entre deux tâches. */
export interface GanttLink {
  id: string;
  from: string;
  to: string;
  lag: number;
}

/** Le planning calculé d'un projet (`GET /v1/projects/:p/schedule[?baseline=…]`). */
export interface GanttSchedule {
  tasks: GanttTask[];
  links: GanttLink[];
  projectEnd: string | null;
  /** Clés des tâches sans marge, dans l'ordre de calcul. */
  criticalPath: string[];
  moved: number;
  baseline: { name: string; createdAt: string } | null;
}

/** Lit le planning ; `null` si la forme est illisible. */
export function readSchedule(raw: unknown): GanttSchedule | null {
  if (!isRecord(raw) || !Array.isArray(raw['tasks'])) return null;
  const tasks: GanttTask[] = [];
  for (const row of raw['tasks']) {
    if (!isRecord(row)) continue;
    const key = str(row['key']);
    if (!key) continue;
    const status = isRecord(row['status']) ? row['status'] : {};
    tasks.push({
      key,
      title: str(row['title']) ?? key,
      parent: str(row['parent']),
      summary: bool(row['summary']),
      milestone: bool(row['milestone']),
      scheduled: bool(row['scheduled']),
      start: day(row['start']),
      end: day(row['end']),
      plannedStart: day(row['plannedStart']),
      plannedEnd: day(row['plannedEnd']),
      duration: num(row['duration']) ?? 0,
      moved: bool(row['moved']),
      slack: num(row['slack']),
      critical: bool(row['critical']),
      progress: num(row['progress']),
      remaining: num(row['remaining']),
      tracker: str(row['tracker']) ?? '',
      version: num(row['version']) ?? 0,
      status: {
        key: str(status['key']) ?? '',
        name: str(status['name']) ?? '',
        category: str(status['category']) ?? '',
        color: str(status['color']),
      },
      assignee: str(row['assignee']),
      baselineStart: day(row['baselineStart']),
      baselineEnd: day(row['baselineEnd']),
      variance: num(row['variance']),
    });
  }
  const links: GanttLink[] = [];
  if (Array.isArray(raw['links']))
    for (const row of raw['links']) {
      if (!isRecord(row)) continue;
      const id = str(row['id']);
      const from = str(row['from']);
      const to = str(row['to']);
      if (!id || !from || !to) continue;
      links.push({ id, from, to, lag: num(row['lag']) ?? 0 });
    }
  const baseline = isRecord(raw['baseline'])
    ? {
        name: str(raw['baseline']['name']) ?? '',
        createdAt: str(raw['baseline']['createdAt']) ?? '',
      }
    : null;
  const criticalPath = Array.isArray(raw['criticalPath'])
    ? raw['criticalPath'].filter((k): k is string => typeof k === 'string')
    : [];
  return {
    tasks,
    links,
    projectEnd: day(raw['projectEnd']),
    criticalPath,
    moved: num(raw['moved']) ?? 0,
    baseline,
  };
}

/** Une baseline qui a figé un planning (`GET …/schedule/baselines`), de la plus récente à la plus ancienne. */
export interface BaselineChoice {
  name: string;
  createdAt: string;
  tasks: number;
}

/** Lit la liste des baselines du projet ; `null` si la forme est illisible. */
export function readBaselines(raw: unknown): BaselineChoice[] | null {
  if (!Array.isArray(raw)) return null;
  const out: BaselineChoice[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const name = str(row['name']);
    if (!name) continue;
    out.push({ name, createdAt: str(row['createdAt']) ?? '', tasks: num(row['tasks']) ?? 0 });
  }
  return out;
}

/** Le calendrier ouvré de l'organisation (`GET /v1/calendar`). */
export interface OrgCalendar {
  /** Jours de semaine ouvrés (0 = dimanche … 6 = samedi). */
  workDays: number[];
  holidays: { day: string; label: string }[];
}

/** Lit le calendrier ; `null` si la forme est illisible. */
export function readCalendar(raw: unknown): OrgCalendar | null {
  if (!isRecord(raw) || !Array.isArray(raw['workDays']) || !Array.isArray(raw['holidays']))
    return null;
  const workDays = raw['workDays'].filter((n): n is number => typeof n === 'number');
  const holidays = raw['holidays']
    .filter(isRecord)
    .map((h) => ({ day: str(h['day']) ?? '', label: str(h['label']) ?? '' }))
    .filter((h) => h.day !== '');
  return { workDays, holidays };
}

// — Échelle de temps ————————————————————————————————————————————————————————————————————————————————————————————————

/** Une graduation de l'échelle : un jour du domaine et son rang depuis le début. */
export interface GanttTick {
  date: string;
  /** Rang du jour depuis `from` (0 à `span`). */
  at: number;
}

/** L'échelle de temps du Gantt, en rangs de jours (les abscisses se posent en % de la largeur de la zone des barres). */
export interface GanttAxis {
  from: string;
  to: string;
  /** Nombre de jours du domaine [from, to] inclus : `toMs - fromMs` en jours, au moins 1. */
  span: number;
  fromMs: number;
  /** Le rang d'un jour du domaine (0 à `span`) ; un jour illisible retombe sur le début. */
  atOf: (date: string) => number;
  /** Les graduations selon l'échelle : chaque jour, chaque lundi, ou chaque premier du mois. */
  ticks: GanttTick[];
  /** Le rang du jour courant, ou `null` si la date est illisible. */
  todayAt: number | null;
}

/**
 * L'échelle de temps pour des tâches et un jour donnés. Le domaine couvre toutes les dates des tâches (saisies,
 * calculées, baseline) et le jour courant, avec un jour de marge de chaque côté (`timeDomainOf`, comme la frise).
 */
export function ganttAxisOf(
  tasks: readonly GanttTask[],
  today: string,
  zoom: GanttZoom,
): GanttAxis {
  const days = tasks.flatMap((t) => [
    t.start,
    t.end,
    t.plannedStart,
    t.plannedEnd,
    t.baselineStart,
    t.baselineEnd,
  ]);
  const { fromMs, toMs, from, to } = timeDomainOf(
    days.filter((d): d is string => d !== null),
    today,
  );
  const span = Math.max(1, Math.round((toMs - fromMs) / DAY_MS));
  const atOf = (date: string): number => {
    const ms = validDayMs(date);
    if (ms === null) return 0;
    return Math.min(span, Math.max(0, Math.round((ms - fromMs) / DAY_MS)));
  };
  const ticks: GanttTick[] = [];
  for (let ms = fromMs; ms <= toMs; ms += DAY_MS) {
    const iso = isoOf(ms);
    const keep =
      zoom === 'jours'
        ? true
        : zoom === 'semaines'
          ? new Date(ms).getUTCDay() === 1
          : iso.slice(8, 10) === '01';
    if (keep) ticks.push({ date: iso, at: Math.round((ms - fromMs) / DAY_MS) });
  }
  if (ticks.length === 0 || ticks[0]!.date !== from) ticks.unshift({ date: from, at: 0 });
  return {
    from,
    to,
    span,
    fromMs,
    atOf,
    ticks,
    todayAt: validDayMs(today) !== null ? atOf(today) : null,
  };
}

/** Une plage tracée en % de la largeur de la zone des barres. */
export interface GanttBar {
  /** Abscisse du début, en %. */
  x: number;
  /** Largeur, en %. */
  w: number;
}

const pct = (at: number, span: number): number => (span <= 0 ? 0 : (at / span) * 100);

/**
 * La barre d'une tâche feuille : de son début planifié à sa fin planifiée incluse (le rang de la fin + 1).
 * `null` si la tâche n'est pas planifiée, est un jalon (voir `milestoneAtOf`) ou est une parente (voir
 * `summaryBarOf`).
 */
export function barOf(task: GanttTask, axis: GanttAxis): GanttBar | null {
  if (!task.scheduled || task.milestone || task.summary || !task.plannedStart || !task.plannedEnd)
    return null;
  const x = axis.atOf(task.plannedStart);
  const end = axis.atOf(task.plannedEnd) + 1; // fin incluse
  return { x: pct(x, axis.span), w: Math.max(0, pct(end, axis.span) - pct(x, axis.span)) };
}

/** Le fantôme de baseline d'une tâche (tirets) : de `baselineStart` à `baselineEnd` incluse. `null` sans baseline. */
export function ghostOf(task: GanttTask, axis: GanttAxis): GanttBar | null {
  if (!task.baselineStart || !task.baselineEnd) return null;
  const x = axis.atOf(task.baselineStart);
  const end = axis.atOf(task.baselineEnd) + 1;
  return { x: pct(x, axis.span), w: Math.max(0, pct(end, axis.span) - pct(x, axis.span)) };
}

/** L'abscisse du losange d'un jalon (sa date), en % ; `null` si la tâche n'est pas un jalon planifié. */
export function milestoneAtOf(task: GanttTask, axis: GanttAxis): number | null {
  if (!task.milestone || !task.plannedEnd) return null;
  return pct(axis.atOf(task.plannedEnd), axis.span);
}

/** La barre d'une tâche parente : calculée depuis ses enfants (début au plus tôt, fin au plus tard). */
export function summaryBarOf(
  task: GanttTask,
  tasks: readonly GanttTask[],
  axis: GanttAxis,
): GanttBar | null {
  if (!task.summary) return null;
  const children = tasks.filter((t) => t.parent === task.key && t.scheduled && !t.summary);
  const starts = children
    .map((c) => (c.plannedStart ? axis.atOf(c.plannedStart) : null))
    .filter((n): n is number => n !== null);
  const ends = children
    .map((c) => (c.plannedEnd ? axis.atOf(c.plannedEnd) + 1 : null))
    .filter((n): n is number => n !== null);
  if (starts.length === 0 && ends.length === 0) return null;
  const x = starts.length > 0 ? Math.min(...starts) : Math.min(...ends);
  const end = ends.length > 0 ? Math.max(...ends) : Math.max(...starts) + 1;
  return { x: pct(x, axis.span), w: Math.max(0, pct(end, axis.span) - pct(x, axis.span)) };
}

/** La profondeur hiérarchique d'une tâche (0 à la racine), pour le retrait de sa ligne. */
export function depthOf(task: GanttTask, byKey: ReadonlyMap<string, GanttTask>): number {
  let depth = 0;
  let current = task;
  while (current.parent) {
    const parent = byKey.get(current.parent);
    if (!parent || parent === current || depth > 100) break;
    current = parent;
    depth += 1;
  }
  return depth;
}

/**
 * L'écart du projet contre la baseline, en jours ouvrés : celui de la tâche qui termine le projet
 * (`plannedEnd === projectEnd`), sinon le plus grand écart des tâches comparées ; `null` sans baseline.
 */
export function projectVarianceOf(schedule: GanttSchedule): number | null {
  const variances = schedule.tasks.map((t) => t.variance).filter((v): v is number => v !== null);
  if (variances.length === 0) return null;
  // La fin du projet peut être tenue par plusieurs tâches (parente et jalon) : on retient le pire écart.
  const ends = schedule.tasks
    .filter(
      (t) => t.plannedEnd !== null && t.plannedEnd === schedule.projectEnd && t.variance !== null,
    )
    .map((t) => t.variance as number);
  if (ends.length > 0) return Math.max(...ends);
  return Math.max(...variances);
}

// — Libellés ————————————————————————————————————————————————————————————————————————————————————————————————————————

/** La durée d'une ligne : « 10 j » en jours ouvrés, « — » pour un jalon ou une tâche non planifiée. */
export const durationLabelOf = (task: GanttTask): string =>
  !task.scheduled || task.milestone ? '—' : `${task.duration} j`;

/** La marge d'une ligne : « 4 j », « 0 j », ou « — » si la tâche n'est pas planifiée. */
export const slackLabelOf = (task: GanttTask): string =>
  task.slack === null ? '—' : `${task.slack} j`;

/** L'écart contre la baseline : « +3 j » en retard, « -2 j » en avance, « 0 j » ; `null` sans baseline. */
export const varianceLabelOf = (variance: number | null): string | null =>
  variance === null ? null : variance > 0 ? `+${variance} j` : `${variance} j`;

// — Filtres du périmètre, communs au Gantt, au Board et à la Liste (L46) ————————————————————————————————————————————————

/** Les filtres du planning lus dans l'adresse, plus la personne connectée (`me`) et le jour courant. */
export interface PlanningFilterInput {
  q: string;
  filtre: PlanningFiltre | null;
  moi: boolean;
  me: string;
  today: string;
}

/**
 * Une tâche est retenue par les filtres : le texte cherche la clé ou le titre ; le critère vaut « en retard »
 * (échéance passée et statut non terminé), « chemin critique » ou « jalons » ; « à moi » retient les tâches
 * assignées à `me`.
 */
export function matchesFilterOf(task: GanttTask, filter: PlanningFilterInput): boolean {
  const needle = filter.q.trim().toLowerCase();
  if (
    needle !== '' &&
    !task.key.toLowerCase().includes(needle) &&
    !task.title.toLowerCase().includes(needle)
  )
    return false;
  if (filter.filtre === 'retard') {
    const end = task.end ?? task.plannedEnd;
    if (end === null || end >= filter.today || task.status.category === 'done') return false;
  }
  if (filter.filtre === 'critique' && !task.critical) return false;
  if (filter.filtre === 'jalons' && !task.milestone) return false;
  if (filter.moi && filter.me !== '' && task.assignee !== filter.me) return false;
  return true;
}

/**
 * Le périmètre filtré du planning, commun au Gantt, au Board et à la Liste (filtres dans l'adresse, L46) : les tâches
 * retenues, plus leurs parents pour garder la hiérarchie lisible ; les liens dont une extrémité manque tombent.
 * Sans aucun filtre actif, le planning est rendu tel quel.
 */
export function filterScheduleOf(
  schedule: GanttSchedule,
  filter: PlanningFilterInput,
): GanttSchedule {
  if (filter.q.trim() === '' && filter.filtre === null && !filter.moi) return schedule;
  const byKey = new Map(schedule.tasks.map((t) => [t.key, t]));
  const keep = new Set<string>();
  for (const task of schedule.tasks) {
    if (!matchesFilterOf(task, filter)) continue;
    for (
      let cur: GanttTask | undefined = task;
      cur && !keep.has(cur.key);
      cur = cur.parent ? byKey.get(cur.parent) : undefined
    )
      keep.add(cur.key);
  }
  return {
    ...schedule,
    tasks: schedule.tasks.filter((t) => keep.has(t.key)),
    links: schedule.links.filter((l) => keep.has(l.from) && keep.has(l.to)),
  };
}

// — Board du planning (L46) —————————————————————————————————————————————————————————————————————————————————————————————————

/** Les catégories de statut du board du planning, dans l'ordre des colonnes ; les autres suivent, triées par nom. */
export const BOARD_CATEGORY_ORDER = ['todo', 'in_progress', 'done'] as const;

/** Une colonne du board du planning : une catégorie de statut et ses tâches (feuilles planifiées). */
export interface PlanningBoardColumn {
  category: string;
  tasks: GanttTask[];
}

/**
 * Les colonnes du board du planning : les tâches planifiées et non parentes, groupées par catégorie de statut —
 * « todo », « in_progress », « done » d'abord, puis les autres catégories triées par nom.
 */
export function boardColumnsOf(tasks: readonly GanttTask[]): PlanningBoardColumn[] {
  const byCategory = new Map<string, GanttTask[]>();
  for (const task of tasks) {
    if (!task.scheduled || task.summary) continue;
    const list = byCategory.get(task.status.category) ?? [];
    list.push(task);
    byCategory.set(task.status.category, list);
  }
  const known = (BOARD_CATEGORY_ORDER as readonly string[]).filter((c) => byCategory.has(c));
  const rest = [...byCategory.keys()]
    .filter((c) => !(BOARD_CATEGORY_ORDER as readonly string[]).includes(c))
    .sort((a, b) => a.localeCompare(b));
  return [...known, ...rest].map((category) => ({ category, tasks: byCategory.get(category)! }));
}
