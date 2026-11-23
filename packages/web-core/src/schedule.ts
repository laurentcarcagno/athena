/** Planning côté navigateur (ADR-0006, T-0162) : types de l'API, jours ouvrés pour griser le calendrier, ordre WBS. */

export interface ScheduleTask {
  key: string;
  title: string;
  tracker: string;
  parent: string | null;
  summary: boolean;
  milestone: boolean;
  scheduled: boolean;
  start: string | null;
  end: string | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  duration: number;
  moved: boolean;
  slack: number | null;
  critical: boolean;
  progress: number | null;
  remaining: number | null;
  version: number;
  /** Dates figées par la baseline comparée et écart de la fin en jours ouvrés (positif : en retard). */
  baselineStart?: string | null;
  baselineEnd?: string | null;
  variance?: number | null;
  status: { key: string; name: string; category: string; color: string | null };
  assignee: string | null;
}
export interface ScheduleLink {
  id: string;
  from: string;
  to: string;
  lag: number;
}
export interface ScheduleData {
  tasks: ScheduleTask[];
  links: ScheduleLink[];
  projectEnd: string | null;
  criticalPath: string[];
  moved: number;
  baseline?: { name: string; createdAt: string } | null;
}
export interface BaselineChoice {
  name: string;
  createdAt: string;
  tasks: number;
}
export interface CalendarData {
  workDays: number[];
  holidays: Array<{ day: string; label: string }>;
}

export const DAY_MS = 86_400_000;
export const dayNumber = (iso: string): number =>
  Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
export const isoOf = (day: number): string => new Date(day * DAY_MS).toISOString().split('T')[0]!;

/** Jour ISO (1 = lundi … 7 = dimanche) d'un numéro de jour (le 1970-01-01 était un jeudi). */
export const weekdayOf = (day: number): number => ((((day + 3) % 7) + 7) % 7) + 1;

export function workingPredicate(cal: CalendarData | null): (day: number) => boolean {
  const week = new Set(cal?.workDays ?? [1, 2, 3, 4, 5]);
  const holidays = new Set((cal?.holidays ?? []).map((h) => dayNumber(h.day)));
  return (day) => week.has(weekdayOf(day)) && !holidays.has(day);
}

/** Jour ouvré le plus proche de `iso` décalé de `days` jours civils : vers l'avant si `days` ≥ 0, vers l'arrière sinon. */
export function shiftTo(isWorking: (day: number) => boolean, iso: string, days: number): string {
  let d = dayNumber(iso) + days;
  const step = days >= 0 ? 1 : -1;
  for (let i = 0; i < 3660 && !isWorking(d); i++) d += step;
  return isoOf(d);
}

export interface WbsRow {
  task: ScheduleTask;
  depth: number;
}

/** Lignes du tableau dans l'ordre de la hiérarchie (parent, puis ses enfants), les racines dans l'ordre reçu. */
export function wbsOrder(tasks: ScheduleTask[]): WbsRow[] {
  const known = new Set(tasks.map((t) => t.key));
  const children = new Map<string | null, ScheduleTask[]>();
  for (const t of tasks) {
    const p = t.parent !== null && known.has(t.parent) ? t.parent : null;
    children.set(p, [...(children.get(p) ?? []), t]);
  }
  const rows: WbsRow[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const t of children.get(parent) ?? []) {
      if (seen.has(t.key)) continue;
      seen.add(t.key);
      rows.push({ task: t, depth });
      walk(t.key, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/**
 * Géométrie : la logique ne porte aucune dimension. La largeur d'un jour et la hauteur d'une ligne viennent des jetons de l'écran
 * (hauteur de ligne de la densité, largeur de colonne du Gantt) et sont passées par l'appelant, en pixels.
 */
export interface Axis {
  first: number;
  days: number;
  dayWidth: number;
  width: number;
}

/** Marge de l'axe avant la première date et après la dernière, en jours. */
export const AXIS_MARGIN_BEFORE = 2;
export const AXIS_MARGIN_AFTER = 6;
/** Durée minimale de l'axe, en jours (trois semaines). */
export const AXIS_MIN_DAYS = 21;

/** Axe du temps : des dates planifiées, avec une marge avant et après ; au moins trois semaines. */
export function axisOf(tasks: ScheduleTask[], dayWidth: number): Axis | null {
  const days: number[] = [];
  for (const t of tasks) {
    if (t.plannedStart) days.push(dayNumber(t.plannedStart));
    if (t.plannedEnd) days.push(dayNumber(t.plannedEnd));
    if (t.baselineStart) days.push(dayNumber(t.baselineStart));
    if (t.baselineEnd) days.push(dayNumber(t.baselineEnd));
  }
  if (days.length === 0) return null;
  const first = Math.min(...days) - AXIS_MARGIN_BEFORE;
  const count = Math.max(AXIS_MIN_DAYS, Math.max(...days) + AXIS_MARGIN_AFTER - first + 1);
  return { first, days: count, dayWidth, width: count * dayWidth };
}

export const xOf = (axis: Axis, iso: string): number =>
  (dayNumber(iso) - axis.first) * axis.dayWidth;

/** Plages de jours non ouvrés de l'axe, fusionnées : `[premier jour, nombre de jours]`. */
export function nonWorkingRuns(
  axis: Axis,
  isWorking: (day: number) => boolean,
): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  for (let i = 0; i < axis.days; i++) {
    if (isWorking(axis.first + i)) continue;
    const last = runs[runs.length - 1];
    if (last && last[0] + last[1] === i) last[1]++;
    else runs.push([i, 1]);
  }
  return runs;
}

/** Au-delà de ce nombre de lignes, seules celles de la fenêtre sont dessinées. */
export const VIRTUALIZE_ABOVE = 80;
/** Lignes dessinées en plus de chaque côté de la fenêtre. */
export const OVERSCAN = 8;

/** Fenêtre de lignes à dessiner : toutes si peu nombreuses, sinon celles du défilement plus une marge. `rowHeight` en pixels. */
export function visibleWindow(
  total: number,
  scrollTop: number,
  viewport: number,
  rowHeight: number,
  overscan = OVERSCAN,
): { from: number; to: number } {
  if (total <= VIRTUALIZE_ABOVE || rowHeight <= 0) return { from: 0, to: total };
  const from = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const to = Math.min(total, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
  return { from, to };
}

export type PlanningFilter = 'all' | 'late' | 'critical' | 'milestones' | 'mine';
export const PLANNING_FILTERS: readonly PlanningFilter[] = [
  'all',
  'late',
  'critical',
  'milestones',
  'mine',
];

/**
 * Périmètre filtré du planning, commun au Gantt, au Board et à la Liste (filtres dans l'adresse) : texte (clé ou titre) et
 * critère. Les parents des tâches retenues restent, pour garder la hiérarchie lisible ; les liens dont une extrémité manque tombent.
 */
export function filterSchedule(
  data: ScheduleData,
  filter: { q: string; f: PlanningFilter; me: string; today: string },
): ScheduleData {
  const q = filter.q.trim().toLowerCase();
  if (!q && filter.f === 'all') return data;
  const matches = (t: ScheduleTask): boolean => {
    if (q && !t.key.toLowerCase().includes(q) && !t.title.toLowerCase().includes(q)) return false;
    switch (filter.f) {
      case 'late':
        return t.end !== null && t.end < filter.today && t.status.category !== 'done';
      case 'critical':
        return t.critical;
      case 'milestones':
        return t.milestone;
      case 'mine':
        return filter.me !== '' && t.assignee === filter.me;
      default:
        return true;
    }
  };
  const byKey = new Map(data.tasks.map((t) => [t.key, t]));
  const keep = new Set<string>();
  for (const t of data.tasks) {
    if (!matches(t)) continue;
    for (
      let cur: ScheduleTask | undefined = t;
      cur && !keep.has(cur.key);
      cur = cur.parent ? byKey.get(cur.parent) : undefined
    )
      keep.add(cur.key);
  }
  return {
    ...data,
    tasks: data.tasks.filter((t) => keep.has(t.key)),
    links: data.links.filter((l) => keep.has(l.from) && keep.has(l.to)),
  };
}
