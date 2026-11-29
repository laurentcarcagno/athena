/**
 * Modèle pur de l'édition du Gantt (`/p/:p/planning?vue=gantt`, lot L45) : le paramètre d'adresse `critique`,
 * les lecteurs des réponses d'écriture de l'API figée (`PATCH …/schedule/tasks/:key`, `POST …/schedule/apply`,
 * `PATCH …/schedule/links/:id` → `{ moved, keys, batch }`), le calcul des jours ouvrés côté client (miroir pur de
 * `apps/api/src/core/work-calendar.ts`, sur le calendrier lu dans `GET /v1/calendar`), la traduction d'un
 * glisser en changement de tâche, la détection de cycle avant « Lier à… » et le plan d'annulation d'une
 * replanification. Aucun accès réseau ici : les hooks (`use-gantt-edit.ts`) appellent l'API, ce fichier calcule.
 */

import { DAY_MS, isoOf, paramOf, validDayMs, withParam } from './planning-model';
import type { GanttLink, GanttTask, OrgCalendar } from './gantt-model';

// — Paramètre d'adresse `critique` —————————————————————————————————————————————————————————————————————————————————

/**
 * La mise en évidence du chemin critique demandée par l'adresse : allumée par défaut (comme la maquette),
 * `?critique=0` l'éteint. Arbitrage revue L44 : la bascule rejoint l'adresse, comme `zoom` et `baseline`.
 */
export const critiqueOf = (search: string): boolean => paramOf(search, 'critique') !== '0';

/** L'adresse avec la bascule « Chemin critique » posée (`on` vrai : paramètre retiré, c'est le défaut). */
export const withCritique = (search: string, on: boolean): string =>
  withParam(search, 'critique', on ? null : '0');

// — Calendrier ouvré, miroir pur du serveur ————————————————————————————————————————————————————————————————————————

/** Un calendrier ouvré compilé pour les calculs : jours ISO travaillés et jours fériés en entiers de jours. */
export interface WorkCal {
  workDays: ReadonlySet<number>;
  holidays: ReadonlySet<number>;
}

const DEFAULT_WORK_DAYS: readonly number[] = [1, 2, 3, 4, 5];

/** Le calendrier de l'organisation compilé ; sans calendrier lu, le défaut lun-ven sans férié. */
export function workCalOf(calendar: OrgCalendar | null): WorkCal {
  const week = calendar && calendar.workDays.length > 0 ? calendar.workDays : DEFAULT_WORK_DAYS;
  return {
    workDays: new Set(week),
    holidays: new Set(
      (calendar?.holidays ?? [])
        .map((h) => validDayMs(h.day))
        .filter((ms): ms is number => ms !== null)
        .map((ms) => ms / DAY_MS),
    ),
  };
}

const worked = (cal: WorkCal, n: number): boolean =>
  cal.workDays.has(((((n + 3) % 7) + 7) % 7) + 1) && !cal.holidays.has(n);

/** Premier jour ouvré à partir de `iso` inclus (borne : dix ans), comme le serveur. */
export function alignToWorkingDay(cal: WorkCal, iso: string): string {
  const start = validDayMs(iso);
  if (start === null) return iso;
  let n = start / DAY_MS;
  for (let i = 0; i < 3660 && !worked(cal, n); i += 1) n += 1;
  return isoOf(n * DAY_MS);
}

/**
 * Ajoute `count` jours ouvrés à `iso` (négatif : retranche) ; le résultat est toujours un jour ouvré.
 * Même règle que le serveur : on compte les jours ouvrés traversés.
 */
export function addWorkingDays(cal: WorkCal, iso: string, count: number): string {
  const start = validDayMs(iso);
  if (start === null || count === 0) return iso;
  let n = start / DAY_MS;
  const step = count > 0 ? 1 : -1;
  for (let left = Math.abs(count), guard = 0; left > 0; ) {
    n += step;
    guard += 1;
    if (guard > Math.abs(count) * 7 + 3660) break;
    if (worked(cal, n)) left -= 1;
  }
  return isoOf(n * DAY_MS);
}

// — Lecteurs des réponses d'écriture ————————————————————————————————————————————————————————————————————————————————

/** Le résultat d'une écriture du planning : tickets déplacés, sous un identifiant de lot (un seul commit). */
export interface ApplyResult {
  moved: number;
  keys: string[];
  batch: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Lit `{ moved, keys, batch }` (`PATCH …/schedule/tasks/:key`, `POST …/schedule/apply`, `PATCH …/schedule/links/:id`). */
export function readApplyResult(raw: unknown): ApplyResult | null {
  if (!isRecord(raw)) return null;
  return {
    moved: num(raw['moved']) ?? 0,
    keys: Array.isArray(raw['keys'])
      ? raw['keys'].filter((k): k is string => typeof k === 'string')
      : [],
    batch: str(raw['batch']),
  };
}

// — Glisser / étirer / clavier → changement de tâche ————————————————————————————————————————————————————————————————

/** Le corps de `PATCH …/schedule/tasks/:key` : exactement un champ (contrat du serveur). */
export type TaskChange = { start: string } | { due: string } | { duration: number };

/** Le nombre de jours d'un glisser de `dxPx` pixels, à la largeur d'un jour `dayWpx` lue dans le jeton de zoom. */
export const daysFromDelta = (dxPx: number, dayWpx: number): number =>
  dayWpx > 0 ? Math.round(dxPx / dayWpx) : 0;

/**
 * Le changement d'un déplacement de `days` jours ouvrés : un jalon n'a que sa date (`due`), une tâche
 * se déplace par son début (`start`, durée conservée). `null` si la tâche ne bouge pas.
 */
export function moveChangeOf(task: GanttTask, days: number, cal: WorkCal): TaskChange | null {
  if (!task.scheduled || days === 0) return null;
  if (task.milestone) {
    if (!task.plannedEnd) return null;
    return { due: addWorkingDays(cal, task.plannedEnd, days) };
  }
  if (!task.plannedStart) return null;
  return { start: addWorkingDays(cal, task.plannedStart, days) };
}

/**
 * Le changement d'un étirement de `days` jours ouvrés (poignée de fin) : la fin avance ou recule.
 * `null` si la fin dépasserait le début (le serveur refuserait) ou si la tâche n'a pas de fin.
 */
export function stretchChangeOf(task: GanttTask, days: number, cal: WorkCal): TaskChange | null {
  if (!task.scheduled || !task.plannedEnd || days === 0) return null;
  const due = addWorkingDays(cal, task.plannedEnd, days);
  if (task.plannedStart && due < task.plannedStart) return null;
  return { due };
}

// — Lier ————————————————————————————————————————————————————————————————————————————————————————————————————————————

/** Le corps de `POST …/artifacts/:from/links` pour un lien « précède » vers `to`, avec un décalage en jours ouvrés. */
export const precedesBodyOf = (
  to: string,
  lagDays: number,
): { to: string; type: string; lagDays: number } => ({
  to,
  type: 'precedes',
  lagDays,
});

/**
 * Vrai si le lien `from` → `to` créerait un cycle de dépendances : `to` atteint déjà `from` en suivant les
 * liens « précède » (directement ou non). Le serveur refuse de toute façon (422) ; ce contrôle dit la même
 * chose avant l'envoi, avec le même message.
 */
export function wouldCycle(
  links: readonly Pick<GanttLink, 'from' | 'to'>[],
  from: string,
  to: string,
): boolean {
  if (from === to) return true;
  const seen = new Set<string>();
  const stack = [to];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === from) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const link of links) if (link.from === current) stack.push(link.to);
  }
  return false;
}

/** Les tâches qu'une tâche peut lier après elle : planifiées, différentes d'elle-même, sans cycle. */
export const linkTargetsOf = (
  tasks: readonly GanttTask[],
  links: readonly Pick<GanttLink, 'from' | 'to'>[],
  from: string,
): GanttTask[] =>
  tasks.filter((t) => t.key !== from && t.scheduled && !wouldCycle(links, from, t.key));

// — Annuler une replanification —————————————————————————————————————————————————————————————————————————————————————

/** Une restauration : remettre la date saisie d'avant l'édition sur une tâche déplacée. */
export interface Restore {
  key: string;
  change: TaskChange;
}

/**
 * Le plan d'annulation d'une replanification : pour chaque tâche déplacée, rendre sa date saisie d'avant
 * l'édition (début, ou date du jalon). Le moteur ne fait que repousser : sans cette restauration, les
 * tâches poussées resteraient en place. `before` : clé → dates saisies lues avant l'écriture.
 */
export function restorePlanOf(
  keys: readonly string[],
  before: ReadonlyMap<string, { start: string | null; end: string | null; milestone: boolean }>,
): Restore[] {
  const plan: Restore[] = [];
  for (const key of keys) {
    const prev = before.get(key);
    if (!prev) continue;
    if (prev.milestone || prev.start === null) {
      if (prev.end !== null) plan.push({ key, change: { due: prev.end } });
    } else {
      plan.push({ key, change: { start: prev.start } });
    }
  }
  return plan;
}

/** L'état des dates saisies d'un planning, pour annuler une écriture : clé → début, fin, jalon. */
export const saisieOf = (
  tasks: readonly GanttTask[],
): Map<string, { start: string | null; end: string | null; milestone: boolean }> =>
  new Map(tasks.map((t) => [t.key, { start: t.start, end: t.end, milestone: t.milestone }]));

// — Divers ——————————————————————————————————————————————————————————————————————————————————————————————————————————

/** Le décalage saisi est un entier de jours ouvrés entre -365 et 365 (contrat de `Planning_setLag`). */
export const lagOf = (raw: string): number | null => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= -365 && n <= 365 ? n : null;
};
