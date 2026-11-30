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

// — Rapport Traçabilité (L48) —————————————————————————————————————————————————

/** `GET /v1/projects/:p/trackers` simulé : deux trackers (exigences, tests). */
export const TRACABILITE_TRACKERS = [
  { key: 'REQ', name: 'Exigences' },
  { key: 'TST', name: 'Tests' },
];

/** `GET /v1/projects/:p/link-types` simulé : les types livrés avec Athena. */
export const TRACABILITE_LINK_TYPES = [
  {
    key: 'refines',
    outwardLabel: 'raffine',
    inwardLabel: 'est raffiné par',
    hierarchical: true,
    ordered: false,
    scope: 'organization',
  },
  {
    key: 'verifies',
    outwardLabel: 'vérifie',
    inwardLabel: 'est vérifié par',
    hierarchical: false,
    ordered: false,
    scope: 'organization',
  },
];

/** `GET /v1/projects/:p/coverage` simulé : une règle d’organisation et une règle de projet. */
export const COVERAGE_RESPONSE = [
  {
    key: 'req-verifiee',
    scope: 'organization',
    name: 'Toute exigence validée est vérifiée par au moins un test',
    fromTracker: 'REQ',
    linkType: 'verifies',
    direction: 'any',
    minCount: 1,
    statuses: ['validated'],
    threshold: { target: 95, warning: 80 },
    total: 10,
    covered: 9,
    rate: 90,
    level: 'warning',
    suspect: 1,
    gaps: [{ key: 'ARI-REQ-0009', title: 'Journalisation des transitions' }],
    atql: {
      total: 'tracker = REQ AND status = "validated"',
      gaps: 'tracker = REQ AND status = "validated" AND notLinked("verifies")',
      suspect: 'tracker = REQ AND status = "validated" AND suspect()',
    },
    error: null,
  },
  {
    key: 'rid-clos',
    scope: 'project',
    name: 'Tous les RID sont clos avant la clôture de revue',
    fromTracker: 'RID',
    linkType: 'precedes',
    direction: 'out',
    minCount: 1,
    statuses: [],
    threshold: { target: 100 },
    total: 4,
    covered: 4,
    rate: 100,
    level: 'ok',
    suspect: 0,
    gaps: [],
    atql: {
      total: 'tracker = RID',
      gaps: 'tracker = RID AND notLinked("precedes")',
      suspect: 'tracker = RID AND suspect()',
    },
    error: null,
  },
];

/** `GET /v1/projects/:p/matrix?rows=REQ&cols=TST&type=verifies` simulé. */
export const MATRIX_RESPONSE = {
  type: { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'est vérifié par' },
  rows: [
    {
      key: 'ARI-REQ-0001',
      title: 'Mode survie sur perte de pointage',
      status: 'validated',
      statusName: 'Validé',
      statusColor: 'green',
      category: 'done',
      linked: true,
    },
    {
      key: 'ARI-REQ-0002',
      title: 'Reprise après reset watchdog',
      status: 'validated',
      statusName: 'Validé',
      statusColor: 'green',
      category: 'done',
      linked: true,
    },
    {
      key: 'ARI-REQ-0003',
      title: 'Contexte de mission en NVM',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: null,
      category: 'todo',
      linked: false,
    },
  ],
  cols: [
    {
      key: 'ARI-TST-0001',
      title: 'TC-0112',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: null,
      category: 'todo',
    },
    {
      key: 'ARI-TST-0002',
      title: 'TC-0115',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: null,
      category: 'todo',
    },
  ],
  totalRows: 3,
  totalCols: 2,
  uncoveredRows: 1,
  links: [
    { row: 'ARI-REQ-0001', col: 'ARI-TST-0001', suspect: false },
    { row: 'ARI-REQ-0002', col: 'ARI-TST-0002', suspect: true },
  ],
};

/** `GET /v1/projects/:p/search?q=suspect()` simulé : un item avec un lien suspect. */
export const SUSPECT_SEARCH_RESPONSE = {
  total: 1,
  totalCapped: false,
  hits: [
    {
      key: 'ARI-REQ-0002',
      project: 'ARI',
      tracker: 'REQ',
      title: 'Reprise après reset watchdog',
      status: 'validated',
      statusName: 'Validé',
      statusColor: 'green',
      category: 'done',
      values: {},
      version: 3,
      updatedAt: '2026-11-30T09:00:00.000Z',
    },
  ],
};

/** `GET /v1/projects/:p/artifacts/ARI-REQ-0002/links` simulé : un lien suspect, un lien sain. */
export const REQ2_LINKS_RESPONSE = [
  {
    id: 'l-suspect',
    type: 'verifies',
    direction: 'outward',
    label: 'vérifie',
    other: 'ARI-TST-0002',
    suspect: true,
    hierarchical: false,
    propagatesSuspect: true,
    ordered: false,
    lagDays: 0,
  },
  {
    id: 'l-ok',
    type: 'refines',
    direction: 'outward',
    label: 'raffine',
    other: 'ARI-SYS-0012',
    suspect: false,
    hierarchical: true,
    propagatesSuspect: true,
    ordered: false,
    lagDays: 0,
  },
];

/**
 * Répond aux lectures et écritures du rapport Traçabilité (L48) ; `fail` force une 500 sur `coverage` ou `matrix`.
 * Retourne aussi les écritures (`clear-suspect`, création de lien) dans `writes`.
 */
export function tracabiliteResponse(
  method: string,
  url: string,
  body?: unknown,
  opts: {
    fail?: 'coverage' | 'matrix';
    writes?: { method: string; url: string; body: unknown }[];
  } = {},
): Response | null {
  const path = url.split('?')[0] ?? url;
  const q = new URLSearchParams(url.split('?')[1] ?? '');
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/coverage$/.test(path))
    return opts.fail === 'coverage' ? json(500) : json(200, COVERAGE_RESPONSE);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/trackers$/.test(path))
    return json(200, TRACABILITE_TRACKERS);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/link-types$/.test(path))
    return json(200, TRACABILITE_LINK_TYPES);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/matrix$/.test(path)) {
    if (opts.fail === 'matrix') return json(500);
    if (q.get('rows') === 'REQ' && q.get('cols') === 'TST' && q.get('type') === 'verifies')
      return json(200, MATRIX_RESPONSE);
    return json(200, {
      ...MATRIX_RESPONSE,
      rows: [],
      cols: [],
      totalRows: 0,
      totalCols: 0,
      uncoveredRows: 0,
      links: [],
    });
  }
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/search$/.test(path))
    return q.get('q') === 'suspect()'
      ? json(200, SUSPECT_SEARCH_RESPONSE)
      : json(200, { total: 0, totalCapped: false, hits: [] });
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/artifacts\/ARI-REQ-0002\/links$/.test(path))
    return json(200, REQ2_LINKS_RESPONSE);
  if (method === 'POST' && /\/v1\/projects\/[^/]+\/links\/[^/]+\/clear-suspect$/.test(path)) {
    opts.writes?.push({ method, url, body });
    return new Response(null, { status: 204 });
  }
  if (method === 'POST' && /\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/links$/.test(path)) {
    opts.writes?.push({ method, url, body });
    return json(201, { id: 'l-cree' });
  }
  return null;
}

// — Rapport Conformité (L49) ——————————————————————————————————————————————————

/** `GET /v1/projects/:p/conformity` simulé : trois clauses, catégorie « C » du gabarit (catégories C et D). */
export const CONFORMITY_RESPONSE = {
  category: 'C',
  categories: ['C', 'D'],
  totals: { clauses: 3, applicable: 2, notApplicable: 1, modified: 0, covered: 1, rate: 50 },
  rows: [
    {
      key: 'ARI-NORM-0001',
      reference: '5.2.1',
      title: 'Gestion de configuration',
      standard: 'ECSS-M-ST-10C',
      applicability: 'applicable',
      justification: '',
      evidence: [
        { key: 'ARI-DOC-0007', title: 'Plan de gestion de configuration', tracker: 'DOC' },
      ],
      covered: true,
    },
    {
      key: 'ARI-NORM-0002',
      reference: '5.2.2',
      title: 'Vérification des exigences',
      standard: 'ECSS-M-ST-10C',
      applicability: 'modified',
      justification: 'Vérification par revue seulement pour la catégorie C.',
      evidence: [],
      covered: false,
    },
    {
      key: 'ARI-NORM-0003',
      reference: '5.2.9',
      title: 'Revue de conception détaillée',
      standard: 'ECSS-M-ST-10C',
      applicability: 'not_applicable',
      justification: 'Hors périmètre de la catégorie C (projet interne).',
      evidence: [],
      covered: false,
    },
  ],
};

/** `GET /v1/projects/:p/tailoring` simulé : une décision par catégorie, une pour toutes. */
export const TAILORING_RESPONSE = [
  {
    clause: '5.2.2',
    category: 'C',
    applicability: 'modified',
    justification: 'Vérification par revue seulement pour la catégorie C.',
    updatedBy: 'pm.dev',
    updatedAt: '2026-11-20T10:00:00.000Z',
  },
  {
    clause: '5.2.9',
    category: '*',
    applicability: 'not_applicable',
    justification: 'Hors périmètre (projet interne).',
    updatedBy: 'pm.dev',
    updatedAt: '2026-11-21T10:00:00.000Z',
  },
];

/** `GET /v1/projects/:p/template` simulé : gabarit « spatial » v1.0, phase « build » en cours, gate vers « acceptance ». */
export const TEMPLATE_STATUS_RESPONSE = {
  templateKey: 'spatial',
  version: '1.0',
  latest: '1.0',
  upgradable: false,
  criticality: 'C',
  phase: 'build',
  phaseCheck: {
    key: 'build',
    name: 'Construction',
    review: 'gate',
    next: 'acceptance',
    record: {
      plannedStart: '2026-03-02',
      plannedEnd: '2026-06-30',
      reviewPlannedOn: '2026-06-26',
      reviewHeldOn: null,
      decision: null,
      decidedBy: null,
      decidedAt: null,
      note: '',
    },
    qaDecides: false,
    criteria: [
      {
        label: 'Toutes les exigences sont vérifiées',
        stage: 'exit',
        phase: 'build',
        manual: false,
        met: false,
        remaining: 2,
      },
      {
        label: 'Revue de sécurité tenue',
        stage: 'exit',
        phase: 'build',
        manual: true,
        met: false,
        remaining: 0,
      },
      {
        label: 'Dossier de recette rédigé',
        stage: 'entry',
        phase: 'acceptance',
        manual: true,
        met: true,
        remaining: 0,
        checkedBy: 'qa.dev',
        checkedAt: '2026-11-25T09:00:00.000Z',
        note: 'Rédigé avec l’équipe recette.',
      },
    ],
    canAdvance: false,
  },
  phases: [
    {
      key: 'init',
      name: 'Initialisation',
      review: 'kickoff',
      offTemplate: false,
      record: {
        plannedStart: '2026-01-05',
        plannedEnd: '2026-02-27',
        reviewPlannedOn: '2026-02-27',
        reviewHeldOn: '2026-02-27',
        decision: 'go',
        decidedBy: 'pm.dev',
        decidedAt: '2026-02-27T15:00:00.000Z',
        note: '',
      },
    },
    {
      key: 'build',
      name: 'Construction',
      review: 'gate',
      offTemplate: false,
      record: {
        plannedStart: '2026-03-02',
        plannedEnd: '2026-06-30',
        reviewPlannedOn: '2026-06-26',
        reviewHeldOn: null,
        decision: null,
        decidedBy: null,
        decidedAt: null,
        note: '',
      },
    },
    {
      key: 'legacy',
      name: 'Recette ancienne',
      review: '',
      offTemplate: true,
      record: {
        plannedStart: null,
        plannedEnd: null,
        reviewPlannedOn: null,
        reviewHeldOn: null,
        decision: null,
        decidedBy: null,
        decidedAt: null,
        note: '',
      },
    },
  ],
  phaseHistory: [
    {
      phase: 'build',
      field: 'planned_end',
      from: '2026-06-15',
      to: '2026-06-30',
      by: 'pm.dev',
      at: '2026-05-30T10:00:00.000Z',
    },
  ],
  drift: { trackersAdded: [], trackers: [], total: 0 },
};

/** `POST /v1/projects/:p/clauses/import` simulé : rapport ligne par ligne. */
export const IMPORT_REPORT_RESPONSE = {
  created: 1,
  updated: 1,
  unchanged: 1,
  errors: 1,
  lines: [
    { line: 1, reference: '5.2.1', status: 'unchanged', key: 'ARI-NORM-0001' },
    { line: 2, reference: '5.2.2', status: 'updated', key: 'ARI-NORM-0002' },
    { line: 3, reference: '5.2.10', status: 'created', key: 'ARI-NORM-0004' },
    { line: 4, reference: '', status: 'error', message: 'référence manquante' },
  ],
};

/** `GET /v1/projects/:p/conformity/export` simulé : CSV marqué rendu par l'API. */
export const CONFORMITY_EXPORT_RESPONSE = {
  filename: 'conformite-ari-C.csv',
  csv: '﻿reference,title,standard,applicability,justification,evidence,covered\n5.2.1,Gestion de configuration,ECSS-M-ST-10C,applicable,,ARI-DOC-0007,yes\n',
};

/**
 * Répond aux lectures et écritures du rapport Conformité (L49) ; `fail` force une 500 sur `conformity` ou
 * `template`. Retourne aussi les écritures (import, tailoring, critère, gate) dans `writes`.
 */
export function conformiteResponse(
  method: string,
  url: string,
  body?: unknown,
  opts: {
    fail?: 'conformity' | 'template';
    writes?: { method: string; url: string; body: unknown }[];
  } = {},
): Response | null {
  const path = url.split('?')[0] ?? url;
  const q = new URLSearchParams(url.split('?')[1] ?? '');
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/conformity$/.test(path))
    return opts.fail === 'conformity' ? json(500) : json(200, CONFORMITY_RESPONSE);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/conformity\/export$/.test(path))
    return json(200, {
      ...CONFORMITY_EXPORT_RESPONSE,
      filename: q.get('category')
        ? `conformite-ari-${q.get('category')}.csv`
        : CONFORMITY_EXPORT_RESPONSE.filename,
    });
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/tailoring$/.test(path))
    return json(200, TAILORING_RESPONSE);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/template$/.test(path))
    return opts.fail === 'template' ? json(500) : json(200, TEMPLATE_STATUS_RESPONSE);
  if (method === 'POST' && /\/v1\/projects\/[^/]+\/clauses\/import$/.test(path)) {
    opts.writes?.push({ method, url, body });
    return json(200, IMPORT_REPORT_RESPONSE);
  }
  if (method === 'PUT' && /\/v1\/projects\/[^/]+\/tailoring$/.test(path)) {
    opts.writes?.push({ method, url, body });
    return json(200, body);
  }
  if (method === 'DELETE' && /\/v1\/projects\/[^/]+\/tailoring\/[^/]+\/[^/]+$/.test(path)) {
    opts.writes?.push({ method, url, body });
    return new Response(null, { status: 204 });
  }
  if (method === 'PUT' && /\/v1\/projects\/[^/]+\/template\/phase\/criteria$/.test(path)) {
    opts.writes?.push({ method, url, body });
    return json(200, TEMPLATE_STATUS_RESPONSE.phaseCheck);
  }
  if (method === 'POST' && /\/v1\/projects\/[^/]+\/template\/phase\/advance$/.test(path)) {
    opts.writes?.push({ method, url, body });
    return json(200, { from: 'build', to: 'acceptance' });
  }
  return null;
}
