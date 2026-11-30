/**
 * Réponses simulées de la fiche projet imprimable (`/p/:p/fiche`, L52), pour les tests de l'écran qui la monte.
 * À appeler dans le `fetch` simulé avant le repli 404.
 */

/** `GET /v1/projects/:p/kpis` simulé : projet « Ariane », 37 %, santé « attention ». */
export const SHEET_KPIS = {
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
  workload: [],
  velocity: { average: 42, forecast: 45, sprints: 3 },
  sprint: null,
  health: { state: 'attention', reasons: ['3 tickets bloqués'] },
};

/** `GET /v1/projects/:p/meta` simulé : dates prévues, sponsor. */
export const SHEET_META = {
  plannedStart: '2026-01-12',
  plannedEnd: '2026-03-03',
  sponsorSubject: 'u2',
  sponsorName: 'Bruno',
  description: 'Logiciel de vol du satellite d’observation.',
  capacityGranularity: null,
  updatedAt: null,
};

/** `GET /v1/projects/:p/status-notes?limit=1` simulé : une note, axe périmètre « attention ». */
export const SHEET_NOTE = {
  id: 'n1',
  writtenAt: '2026-11-27T16:00:00.000Z',
  author: 'pm.dev',
  authorName: 'Pierre',
  schedule: 'ok',
  scope: 'attention',
  risk: 'ok',
  resources: null,
  cost: null,
  comment: 'CDR en bonne voie.',
};

/** `GET /v1/projects/:p/lifecycle` simulé : état « development ». */
export const SHEET_LIFECYCLE = {
  state: {
    key: 'development',
    name: 'Développement',
    category: 'active',
    position: 1,
    hidden: false,
  },
  next: [],
  history: [],
};

/** `GET /v1/projects/:p/template` simulé : deux phases, la première en cours avec une revue prévue. */
export const SHEET_TEMPLATE = {
  templateKey: 'spatial-project',
  version: '1.2.0',
  latest: '1.2.0',
  upgradable: false,
  criticality: 'C2',
  phase: 'conception',
  phaseCheck: null,
  phases: [
    {
      key: 'conception',
      name: 'Conception',
      review: 'cdr',
      offTemplate: false,
      record: {
        plannedStart: '2026-01-12',
        plannedEnd: '2026-03-03',
        reviewPlannedOn: '2026-03-05',
        reviewHeldOn: null,
        decision: null,
        decidedBy: null,
        decidedAt: null,
        note: '',
      },
    },
    {
      key: 'realisation',
      name: 'Réalisation',
      review: 'cdr2',
      offTemplate: false,
      record: {
        plannedStart: '2026-03-06',
        plannedEnd: '2026-09-30',
        reviewPlannedOn: null,
        reviewHeldOn: null,
        decision: null,
        decidedBy: null,
        decidedAt: null,
        note: '',
      },
    },
  ],
  phaseHistory: [],
};

/** `GET /v1/projects/:p/search?q=type = risk ORDER BY criticality DESC` simulé : deux risques ouverts notés, un terminé. */
export const SHEET_RISKS = {
  total: 3,
  hits: [
    {
      key: 'ARI-RSK-0003',
      project: 'ARI',
      tracker: 'RSK',
      title: 'Retard fournisseur',
      status: 'open',
      statusName: 'Ouvert',
      category: 'todo',
      values: {},
      version: 2,
      updatedAt: '2026-11-28T10:00:00.000Z',
      risk: { probability: 4, impact: 5, criticality: 20 },
    },
    {
      key: 'ARI-RSK-0001',
      project: 'ARI',
      tracker: 'RSK',
      title: 'Panne alimentation',
      status: 'open',
      statusName: 'Ouvert',
      category: 'todo',
      values: {},
      version: 1,
      updatedAt: '2026-11-20T10:00:00.000Z',
      risk: { probability: 2, impact: 4, criticality: 8 },
    },
    {
      key: 'ARI-RSK-0002',
      project: 'ARI',
      tracker: 'RSK',
      title: 'Risque soldé',
      status: 'done',
      statusName: 'Fermé',
      category: 'done',
      values: {},
      version: 3,
      updatedAt: '2026-11-01T10:00:00.000Z',
      risk: { probability: 3, impact: 3, criticality: 9 },
    },
  ],
};

const json = (status: number, body: unknown = { error: 'panne', message: 'panne simulée' }) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Répond aux lectures de la fiche projet imprimable (L52) ; `fail` force une 500 sur l’endpoint nommé
 * (`kpis`, `meta`, `notes`, `lifecycle`, `template`, `risks`).
 */
export function sheetResponse(
  method: string,
  url: string,
  opts: { fail?: 'kpis' | 'meta' | 'notes' | 'lifecycle' | 'template' | 'risks' } = {},
): Response | null {
  const path = url.split('?')[0] ?? url;
  if (method !== 'GET') return null;
  if (/\/v1\/projects\/[^/]+\/kpis$/.test(path))
    return opts.fail === 'kpis' ? json(500) : json(200, SHEET_KPIS);
  if (/\/v1\/projects\/[^/]+\/meta$/.test(path))
    return opts.fail === 'meta' ? json(500) : json(200, SHEET_META);
  if (/\/v1\/projects\/[^/]+\/status-notes/.test(path))
    return opts.fail === 'notes' ? json(500) : json(200, [SHEET_NOTE]);
  if (/\/v1\/projects\/[^/]+\/lifecycle$/.test(path))
    return opts.fail === 'lifecycle' ? json(500) : json(200, SHEET_LIFECYCLE);
  if (/\/v1\/projects\/[^/]+\/template$/.test(path))
    return opts.fail === 'template' ? json(500) : json(200, SHEET_TEMPLATE);
  if (/\/v1\/projects\/[^/]+\/search\?/.test(url))
    return opts.fail === 'risks' ? json(500) : json(200, SHEET_RISKS);
  return null;
}
