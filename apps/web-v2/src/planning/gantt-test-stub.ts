/**
 * Réponses simulées du Gantt (`/p/:p/planning?vue=gantt`, L44), pour les tests des écrans qui le montent.
 * À appeler dans le `fetch` simulé avant le repli 404.
 */

/** Une tâche du planning simulée, sur le modèle de `GET …/schedule`. */
export interface StubTask {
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
  duration: number;
  moved: boolean;
  slack: number | null;
  critical: boolean;
  progress: number | null;
  remaining: number | null;
  tracker: string;
  version: number;
  status: { key: string; name: string; category: string; color: string | null };
  assignee: string | null;
  baselineStart: string | null;
  baselineEnd: string | null;
  variance: number | null;
}

const base = (over: Partial<StubTask>): StubTask => ({
  key: 'ARI-TASK-0001',
  title: 'Tâche',
  parent: null,
  summary: false,
  milestone: false,
  scheduled: true,
  start: '2026-12-01',
  end: '2026-12-08',
  plannedStart: '2026-12-01',
  plannedEnd: '2026-12-08',
  duration: 6,
  moved: false,
  slack: 2,
  critical: false,
  progress: null,
  remaining: null,
  tracker: 'TASK',
  version: 1,
  status: { key: 'open', name: 'Ouvert', category: 'todo', color: null },
  assignee: null,
  baselineStart: null,
  baselineEnd: null,
  variance: null,
  ...over,
});

/** Le planning simulé du projet ARI : une parente, deux enfants dont un critique, un jalon, une non planifiée. */
export const SCHEDULE_TASKS: StubTask[] = [
  base({
    key: 'ARI-TASK-0100',
    title: 'Pilote CSP sur CAN',
    summary: true,
    plannedStart: '2026-12-01',
    plannedEnd: '2026-12-18',
    duration: 14,
    slack: 0,
    critical: true,
  }),
  base({
    key: 'ARI-TASK-0108',
    title: 'Gestion des fragments',
    parent: 'ARI-TASK-0100',
    plannedStart: '2026-12-01',
    plannedEnd: '2026-12-10',
    duration: 8,
    slack: 0,
    critical: true,
    progress: 0.7,
    baselineStart: '2026-12-01',
    baselineEnd: '2026-12-07',
    variance: 3,
  }),
  base({
    key: 'ARI-TASK-0131',
    title: 'Restauration du contexte NVM',
    parent: 'ARI-TASK-0100',
    plannedStart: '2026-12-03',
    plannedEnd: '2026-12-09',
    duration: 5,
    slack: 4,
    progress: 0.4,
  }),
  base({
    key: 'ARI-MS-0004',
    title: 'CDR logiciel',
    milestone: true,
    duration: 0,
    start: null,
    end: '2026-12-18',
    plannedStart: null,
    plannedEnd: '2026-12-18',
    slack: 0,
    critical: true,
  }),
  base({
    key: 'ARI-TASK-0150',
    title: 'Hors planning',
    scheduled: false,
    start: null,
    end: null,
    plannedStart: null,
    plannedEnd: null,
    duration: 0,
    slack: null,
  }),
];

/** `n` tâches planifiées sur des jours ouvrés qui se suivent (test de virtualisation à 500). */
export function manyTasks(n: number, from = '2026-11-02'): StubTask[] {
  const startMs = Date.parse(`${from}T00:00:00Z`);
  const out: StubTask[] = [];
  for (let i = 0; i < n; i += 1) {
    const start = new Date(startMs + i * 4 * 86_400_000).toISOString().slice(0, 10);
    const end = new Date(startMs + (i * 4 + 2) * 86_400_000).toISOString().slice(0, 10);
    out.push(
      base({
        key: `ARI-TASK-${String(1000 + i)}`,
        title: `Tâche ${i}`,
        start,
        end,
        plannedStart: start,
        plannedEnd: end,
        duration: 3,
        slack: i % 5,
        critical: i % 7 === 0,
      }),
    );
  }
  return out;
}

/** Le planning simulé, avec ou sans calque de baseline. */
export function scheduleView(tasks: StubTask[], baseline: string | null) {
  return {
    tasks: tasks.map((t) =>
      baseline === 'CDR'
        ? {
            ...t,
            baselineStart: t.plannedStart,
            baselineEnd: t.plannedEnd,
            variance: t.key === 'ARI-MS-0004' || t.key === 'ARI-TASK-0108' ? 3 : 0,
          }
        : t,
    ),
    links: [{ id: 'l1', from: 'ARI-TASK-0108', to: 'ARI-MS-0004', lag: 0 }],
    projectEnd: '2026-12-18',
    criticalPath: ['ARI-TASK-0100', 'ARI-TASK-0108', 'ARI-MS-0004'],
    moved: 0,
    baseline: baseline === 'CDR' ? { name: 'CDR', createdAt: '2026-11-20T09:00:00.000Z' } : null,
  };
}

export const BASELINES = [
  { name: 'CDR', createdAt: '2026-11-20T09:00:00.000Z', tasks: 12 },
  { name: 'PDR', createdAt: '2026-10-02T09:00:00.000Z', tasks: 9 },
];

export const CALENDAR = {
  workDays: [1, 2, 3, 4, 5],
  holidays: [{ day: '2026-12-25', label: 'Noël' }],
};

/**
 * Répond aux lectures du Gantt du projet ARI ; `null` si l'URL n'est pas connue. `withBaseline` dit si la
 * réponse `…/schedule?baseline=CDR` porte le calque (écart en jours ouvrés).
 */
export function ganttResponse(
  url: string,
  opts: { baselineParam: string | null; tasks?: StubTask[] | undefined },
): { status: number; body: unknown } | null {
  const tasks = opts.tasks ?? SCHEDULE_TASKS;
  if (/\/v1\/projects\/[^/]+\/schedule\/baselines$/.test(url))
    return { status: 200, body: BASELINES };
  if (/\/v1\/projects\/[^/]+\/schedule(\?.*)?$/.test(url))
    return { status: 200, body: scheduleView(tasks, opts.baselineParam) };
  if (url === '/v1/calendar') return { status: 200, body: CALENDAR };
  return null;
}
