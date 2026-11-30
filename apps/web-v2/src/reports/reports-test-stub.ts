/**
 * Réponses simulées du rapport Avancement (`/p/:p/rapports/avancement`, L47), pour les tests de l'écran qui le monte.
 * À appeler dans le `fetch` simulé avant le repli 404.
 */

/** La réponse de `GET /v1/projects/:p/kpis` simulée : projet « Ariane », 37 % d’avancement, santé « attention ». */
export const KPIS_RESPONSE = {
  project: {
    key: 'ARI',
    name: 'Ariane',
    createdAt: '2026-01-05T09:00:00.000Z',
    members: 18,
    managers: ['pm.dev'],
  },
  progress: { total: 1104, done: 412, inProgress: 300, todo: 392, percent: 37 },
  late: 6,
  blocked: 3,
  dueSoon: 9,
  open: 692,
  workload: [{ assignee: 'ada', count: 12 }],
  velocity: { average: 42, forecast: 45, sprints: 3 },
  sprint: null,
  health: { state: 'attention', reasons: ['3 tickets bloqués'] },
};

/** La réponse de `GET /v1/projects/:p/dashboard` simulée. */
export const DASH_RESPONSE = { byCategory: { todo: 392, in_progress: 300, done: 412 } };

/** La réponse de `GET /v1/projects/:p/velocity?last=10` simulée : trois sprints clos. */
export const VELOCITY_RESPONSE = {
  sprints: [
    { sprint: 'Sprint 12', committed: 40, completed: 38 },
    { sprint: 'Sprint 13', committed: 45, completed: 42 },
    { sprint: 'Sprint 14', committed: 50, completed: 46 },
  ],
  average: 42,
  forecast: 44,
};

/** La réponse de `GET /v1/projects/:p/flow?days=…` simulée : sept jours de flux cumulé. */
export const FLOW_RESPONSE = [
  { date: '2026-11-23', todo: 400, in_progress: 290, done: 400 },
  { date: '2026-11-24', todo: 398, in_progress: 295, done: 402 },
  { date: '2026-11-25', todo: 395, in_progress: 300, done: 405 },
  { date: '2026-11-26', todo: 394, in_progress: 302, done: 408 },
  { date: '2026-11-27', todo: 393, in_progress: 301, done: 410 },
  { date: '2026-11-28', todo: 392, in_progress: 300, done: 412 },
  { date: '2026-11-29', todo: 392, in_progress: 300, done: 412 },
];

/** La réponse de `GET /v1/projects/:p/quality` simulée : SonarQube relié, gate réussi. */
export const QUALITY_RESPONSE = {
  connected: true,
  provider: 'SonarQube',
  measures: {
    gate: 'passed',
    coverage: 82.5,
    bugs: 3,
    vulnerabilities: 0,
    smells: 41,
    debtMinutes: 960,
    analyzedAt: '2026-11-29T06:00:00.000Z',
  },
};

/**
 * Répond aux lectures du rapport Avancement (L47) ; `fail` force une 500 sur l’endpoint nommé
 * (`kpis`, `velocity`, `flow`, `dashboard`, `quality`).
 */
export function reportsResponse(
  url: string,
  fail?: 'kpis' | 'velocity' | 'flow' | 'dashboard' | 'quality',
): Response | null {
  const part = (name: string) => new RegExp(`^/v1/projects/[^/]+/${name}(\\?.*)?$`).test(url);
  if (part('kpis')) return fail === 'kpis' ? json(500) : json(200, KPIS_RESPONSE);
  if (part('dashboard')) return fail === 'dashboard' ? json(500) : json(200, DASH_RESPONSE);
  if (part('velocity')) return fail === 'velocity' ? json(500) : json(200, VELOCITY_RESPONSE);
  if (part('flow')) return fail === 'flow' ? json(500) : json(200, FLOW_RESPONSE);
  if (part('quality')) return fail === 'quality' ? json(500) : json(200, QUALITY_RESPONSE);
  return null;
}

const json = (status: number, body: unknown = { error: 'panne', message: 'panne simulée' }) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
