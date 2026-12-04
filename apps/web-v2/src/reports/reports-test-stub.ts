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

// — Rapports Risques et Activité (L50) —————————————————————————————————————————

/**
 * `GET /v1/projects/:p/risk-matrix` simulé : trois risques ouverts notés — (5,5) 25 critique, (4,5) 20 critique,
 * (3,3) 9 modéré. Seules les cases non vides sont rendues (la grille 5 × 5 est fixe côté vue).
 */
export const RISK_MATRIX_RESPONSE = {
  cells: [
    { probability: 5, impact: 5, count: 1 },
    { probability: 4, impact: 5, count: 1 },
    { probability: 3, impact: 3, count: 1 },
  ],
  top: [
    { key: 'ARI-RSK-0001', project: 'ARI', probability: 5, impact: 5, criticality: 25 },
    { key: 'ARI-RSK-0002', project: 'ARI', probability: 4, impact: 5, criticality: 20 },
    { key: 'ARI-RSK-0003', project: 'ARI', probability: 3, impact: 3, criticality: 9 },
  ],
  total: 3,
};

/** `GET /v1/projects/:p/search?q=type = risk ORDER BY criticality DESC` simulé : le registre, dont un risque clos. */
export const RISK_SEARCH_RESPONSE = {
  total: 4,
  hits: [
    {
      key: 'ARI-RSK-0001',
      title: 'Panne du bus 1553',
      tracker: 'RSK',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'red',
      category: 'todo',
      values: { category: 'Technique' },
      version: 3,
      updatedAt: '2026-11-29T12:00:00.000Z',
      risk: { probability: 5, impact: 5, criticality: 25 },
    },
    {
      key: 'ARI-RSK-0002',
      title: 'Dérive d’horloge',
      tracker: 'RSK',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'red',
      category: 'in_progress',
      values: { category: 'Sûreté' },
      version: 1,
      updatedAt: '2026-11-28T09:00:00.000Z',
      risk: { probability: 4, impact: 5, criticality: 20 },
    },
    {
      key: 'ARI-RSK-0003',
      title: 'Fuite mémoire au boot',
      tracker: 'RSK',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'orange',
      category: 'todo',
      values: {},
      version: 2,
      updatedAt: '2026-11-27T15:00:00.000Z',
      risk: { probability: 3, impact: 3, criticality: 9 },
    },
    {
      key: 'ARI-RSK-0004',
      title: 'Risque levé',
      tracker: 'RSK',
      status: 'closed',
      statusName: 'Clos',
      statusColor: 'gray',
      category: 'done',
      values: {},
      version: 5,
      updatedAt: '2026-11-20T08:00:00.000Z',
      risk: { probability: 2, impact: 2, criticality: 4 },
    },
  ],
};

/**
 * Répond aux lectures du rapport Risques (L50) ; `fail` force une 500 sur `risk-matrix` ou la recherche du registre.
 */
export function risquesResponse(
  method: string,
  url: string,
  opts: { fail?: 'risk-matrix' | 'search' } = {},
): Response | null {
  const path = url.split('?')[0] ?? url;
  const q = new URLSearchParams(url.split('?')[1] ?? '');
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/risk-matrix$/.test(path))
    return opts.fail === 'risk-matrix' ? json(500) : json(200, RISK_MATRIX_RESPONSE);
  if (
    method === 'GET' &&
    /\/v1\/projects\/[^/]+\/search$/.test(path) &&
    (q.get('q') ?? '').startsWith('type = risk')
  )
    return opts.fail === 'search' ? json(500) : json(200, RISK_SEARCH_RESPONSE);
  return null;
}

/** `GET /v1/projects/:p/activity` simulé, première page : 4 événements, curseur vers une seconde page. */
export const ACTIVITY_RESPONSE = {
  items: [
    {
      id: 'e1',
      kind: 'created',
      at: '2026-11-29T12:00:00.000Z',
      key: 'ARI-RSK-0001',
      tracker: 'RSK',
      actor: 'u1',
      actorName: 'Alice',
      fields: [],
      from: null,
      to: null,
    },
    {
      id: 'e2',
      kind: 'transition',
      at: '2026-11-29T11:30:00.000Z',
      key: 'ARI-REQ-0002',
      tracker: 'REQ',
      actor: 'u2',
      actorName: 'Bob',
      fields: [],
      from: 'open',
      to: 'in_progress',
    },
    {
      id: 'e3',
      kind: 'updated',
      at: '2026-11-29T11:00:00.000Z',
      key: 'ARI-BUG-0007',
      tracker: 'BUG',
      actor: 'u1',
      actorName: 'Alice',
      fields: ['title', 'priority'],
      from: null,
      to: null,
    },
    {
      id: 'e4',
      kind: 'comment',
      at: '2026-11-29T10:00:00.000Z',
      key: 'ARI-REQ-0002',
      tracker: 'REQ',
      actor: 'u2',
      actorName: 'Bob',
      fields: [],
      from: null,
      to: null,
    },
  ],
  next: '2026-11-29T10:00:00.000Z|e4',
  people: [
    { subject: 'u1', name: 'Alice' },
    { subject: 'u2', name: 'Bob' },
  ],
};

/** Seconde page du flux simulé (chargée par curseur) : un événement, plus de page suivante. */
export const ACTIVITY_PAGE2_RESPONSE = {
  items: [
    {
      id: 'e5',
      kind: 'created',
      at: '2026-11-28T09:00:00.000Z',
      key: 'ARI-BUG-0007',
      tracker: 'BUG',
      actor: 'u1',
      actorName: 'Alice',
      fields: [],
      from: null,
      to: null,
    },
  ],
  next: null,
  people: [
    { subject: 'u1', name: 'Alice' },
    { subject: 'u2', name: 'Bob' },
  ],
};

// — Rapport Livraison (L51) ————————————————————————————————————————————————————

/** `GET /v1/projects/:p/code-repos` simulé : deux dépôts reliés. */
export const REPOS_RESPONSE = [
  { path: 'ariane/ariane', defaultBranch: 'main' },
  { path: 'ariane/ariane-doc', defaultBranch: 'master' },
];

/** `GET /v1/projects/:p/pipelines` simulé : un dépôt, trois exécutions (succès, échec, en cours). */
export const PIPELINES_RESPONSE = {
  configured: true,
  successRate: 50,
  running: true,
  repos: [
    {
      repo: 'ariane/ariane',
      successRate: 50,
      running: true,
      last: 'running',
      runs: [
        {
          id: 12,
          state: 'running',
          status: 'running',
          ref: 'feature/ARI-REQ-0002',
          url: 'https://gitlab.example/ariane/ariane/-/pipelines/12',
          at: '2026-11-30T10:00:00.000Z',
        },
        {
          id: 11,
          state: 'success',
          status: 'success',
          ref: 'main',
          url: 'https://gitlab.example/ariane/ariane/-/pipelines/11',
          at: '2026-11-29T18:00:00.000Z',
        },
        {
          id: 10,
          state: 'failed',
          status: 'failed',
          ref: 'main',
          url: 'https://gitlab.example/ariane/ariane/-/pipelines/10',
          at: '2026-11-28T09:00:00.000Z',
        },
      ],
    },
  ],
};

/** `GET /v1/projects/:p/dora?days=…&incident=…` simulé : fenêtre et MTTR du tracker d’incidents réfléchis. */
export const DORA_RESPONSE = {
  windowDays: 30,
  deployments: 6,
  deploymentFrequency: 0.2,
  leadTimeHours: 26.5,
  changeFailureRate: 0.17,
  mttrHours: 4.5,
};

/** `GET /v1/projects/:p/search?q=ORDER BY updated DESC` simulé : deux tickets balayés pour les rétroportages. */
export const BACKPORT_SCAN_RESPONSE = {
  total: 2,
  totalCapped: false,
  hits: [
    { key: 'ARI-REQ-0002', project: 'ARI', tracker: 'REQ' },
    { key: 'ARI-BUG-0007', project: 'ARI', tracker: 'BUG' },
  ],
};

/** `GET /v1/projects/:p/artifacts/ARI-REQ-0002/backports` simulé : un en attente, un fait. */
export const REQ2_BACKPORTS_RESPONSE = [
  { branch: 'release/1.2', state: 'pending', mr: null, doneAt: null },
  { branch: 'release/1.1', state: 'done', mr: '42', doneAt: '2026-11-20T10:00:00.000Z' },
];

/** `GET /v1/projects/:p/artifacts/ARI-BUG-0007/backports` simulé : un en attente. */
export const BUG7_BACKPORTS_RESPONSE = [
  { branch: 'release/1.2', state: 'pending', mr: null, doneAt: null },
];

/**
 * Répond aux lectures du rapport Livraison (L51) ; `fail` force une 500 sur l’endpoint nommé, `unavailable`
 * fait répondre 503 « GitLab non configuré » sur `code-repos`.
 */
export function livraisonResponse(
  method: string,
  url: string,
  opts: {
    fail?: 'code-repos' | 'pipelines' | 'dora' | 'search' | 'backports';
    unavailable?: boolean;
  } = {},
): Response | null {
  const path = url.split('?')[0] ?? url;
  const q = new URLSearchParams(url.split('?')[1] ?? '');
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/code-repos$/.test(path)) {
    if (opts.unavailable)
      return json(503, { error: 'unavailable', message: 'GitLab non configuré.', details: [] });
    return opts.fail === 'code-repos' ? json(500) : json(200, REPOS_RESPONSE);
  }
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/pipelines$/.test(path))
    return opts.fail === 'pipelines' ? json(500) : json(200, PIPELINES_RESPONSE);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/dora$/.test(path)) {
    if (opts.fail === 'dora') return json(500);
    const days = Number(q.get('days') ?? '30');
    return json(200, {
      ...DORA_RESPONSE,
      windowDays: days,
      mttrHours: q.get('incident') ? DORA_RESPONSE.mttrHours : null,
    });
  }
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/search$/.test(path)) {
    if (q.get('q') !== 'ORDER BY updated DESC') return null;
    return opts.fail === 'search' ? json(500) : json(200, BACKPORT_SCAN_RESPONSE);
  }
  const backport = /\/v1\/projects\/[^/]+\/artifacts\/([^/]+)\/backports$/.exec(path);
  if (method === 'GET' && backport) {
    if (opts.fail === 'backports') return json(500);
    if (backport[1] === 'ARI-REQ-0002') return json(200, REQ2_BACKPORTS_RESPONSE);
    if (backport[1] === 'ARI-BUG-0007') return json(200, BUG7_BACKPORTS_RESPONSE);
    return json(200, []);
  }
  return null;
}

/**
 * Répond aux lectures du rapport Activité (L50) ; `fail` force une 500. La seconde page est rendue quand `before`
 * est posé ; `tracker`, `actor` et `kind` filtrent la première page comme le fait l’API.
 */
export function activiteResponse(
  method: string,
  url: string,
  opts: { fail?: 'activity' } = {},
): Response | null {
  const path = url.split('?')[0] ?? url;
  const q = new URLSearchParams(url.split('?')[1] ?? '');
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/activity$/.test(path)) {
    if (opts.fail === 'activity') return json(500);
    if (q.get('before')) return json(200, ACTIVITY_PAGE2_RESPONSE);
    const tracker = q.get('tracker');
    const actor = q.get('actor');
    const kind = q.get('kind');
    const items = ACTIVITY_RESPONSE.items.filter(
      (i) =>
        (!tracker || i.tracker === tracker) &&
        (!actor || i.actor === actor) &&
        (!kind || i.kind === kind),
    );
    return json(200, {
      ...ACTIVITY_RESPONSE,
      items,
      next: items.length > 0 ? ACTIVITY_RESPONSE.next : null,
    });
  }
  return null;
}

// — Rapport Charge (L52) —————————————————————————————————————————————————————

/** `GET /v1/projects/:p/allocations` simulé : une allocation nominative, un besoin générique. */
export const ALLOCATIONS_RESPONSE = [
  {
    id: 'a1',
    project: 'ARI',
    subject: 'ada.dev',
    team: null,
    roleLabel: null,
    from: '2026-01-05',
    to: null,
    fte: 0.5,
  },
  {
    id: 'a2',
    project: 'ARI',
    subject: null,
    team: 'plateforme',
    roleLabel: 'Développeur',
    from: '2026-02-01',
    to: '2026-06-30',
    fte: 2,
  },
];

/** `GET /v1/projects/:p/planned-vs-consumed?from=…&to=…&granularity=month` simulé : six mois. */
export const PLANNED_VS_CONSUMED_RESPONSE = {
  granularity: 'month',
  periods: [
    { key: '2026-09', plannedMinutes: 7488, consumedMinutes: 6240 },
    { key: '2026-10', plannedMinutes: 7488, consumedMinutes: 7200 },
    { key: '2026-11', plannedMinutes: 7488, consumedMinutes: 2880 },
    { key: '2026-12', plannedMinutes: 7488, consumedMinutes: 0 },
    { key: '2027-01', plannedMinutes: 7488, consumedMinutes: 0 },
    { key: '2027-02', plannedMinutes: 7488, consumedMinutes: 0 },
  ],
  byPerson: [{ subject: 'ada.dev', name: 'Ada', consumedMinutes: 16320 }],
};

/** `GET /v1/finance/projects/:p` simulé : deux catégories, une alerte de dépassement du réel. */
export const FINANCE_PROJECT_RESPONSE = {
  project: 'ARI',
  lines: [
    {
      category: 'dev',
      budget: 100000,
      committed: 60000,
      actual: 45000,
      forecast: 30000,
      eac: 75000,
      variance: 25000,
    },
    {
      category: 'licences',
      budget: 10000,
      committed: 8000,
      actual: 12000,
      forecast: 0,
      eac: 12000,
      variance: -2000,
    },
  ],
  totals: {
    budget: 110000,
    committed: 68000,
    actual: 57000,
    forecast: 30000,
    eac: 87000,
    variance: 23000,
  },
  alerts: [{ kind: 'exceeded', category: 'licences', excess: 2000 }],
  curve: [
    { period: '2026-10', actualCumulative: 45000, forecastCumulative: 75000 },
    { period: '2026-11', actualCumulative: 57000, forecastCumulative: 87000 },
  ],
};

/** `GET /v1/finance/projects/:p/time-cost` simulé : temps valorisé (taux en vigueur). */
export const TIME_COST_RESPONSE = { cost: 1224, minutes: 16320, unpricedMinutes: 0 };

/**
 * Répond aux lectures du rapport Charge (L52) ; `fail` force une 500 sur l'endpoint nommé, `moduleOff`
 * fait répondre 404 sur les finances (module `ppm.finance` inactif) et `forbidden` une 403.
 */
export function chargeResponse(
  method: string,
  url: string,
  opts: {
    fail?: 'allocations' | 'planned' | 'finance' | 'timeCost';
    moduleOff?: boolean;
    forbidden?: boolean;
  } = {},
): Response | null {
  const path = url.split('?')[0] ?? url;
  // les membres du projet nomment la personne d'une allocation (jamais son identifiant de compte)
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/members$/.test(path))
    return json(200, [
      { subject: 'ada.dev', username: 'ada.dev', displayName: 'Ada Lovelace', role: 'member' },
    ]);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/allocations$/.test(path))
    return opts.fail === 'allocations' ? json(500) : json(200, ALLOCATIONS_RESPONSE);
  if (method === 'GET' && /\/v1\/projects\/[^/]+\/planned-vs-consumed$/.test(path))
    return opts.fail === 'planned' ? json(500) : json(200, PLANNED_VS_CONSUMED_RESPONSE);
  if (method === 'GET' && /\/v1\/finance\/projects\/[^/]+\/time-cost$/.test(path)) {
    if (opts.fail === 'timeCost') return json(500);
    if (opts.moduleOff || opts.forbidden) return json(opts.forbidden ? 403 : 404);
    return json(200, TIME_COST_RESPONSE);
  }
  if (method === 'GET' && /\/v1\/finance\/projects\/[^/]+$/.test(path)) {
    if (opts.fail === 'finance') return json(500);
    if (opts.moduleOff) return json(404, { error: 'not_found', message: 'Module inactif.' });
    if (opts.forbidden) return json(403, { error: 'forbidden', message: 'Réservé à la finance.' });
    return json(200, FINANCE_PROJECT_RESPONSE);
  }
  return null;
}
