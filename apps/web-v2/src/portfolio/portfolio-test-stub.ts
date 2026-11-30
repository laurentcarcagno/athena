/**
 * Réponses simulées des écrans de portefeuille (L53), pour les tests qui les montent : liste
 * (`GET /v1/portfolios/summary`), en-tête (`GET /v1/portfolios/:clé`), tableau de santé (`…/health`),
 * tendance (`…/trend`), alertes (`…/alerts`) et risques (`…/risks`). À appeler dans le `fetch` simulé
 * avant le repli 404.
 */

/** `GET /v1/portfolios/summary` simulé : deux portefeuilles. */
export const SUMMARIES_RESPONSE = [
  {
    portfolio: {
      key: 'obs',
      name: 'Observation',
      description: 'Satellites d’observation',
      owner: 'Pierre',
      projects: 5,
    },
    projects: [],
    totals: {
      projects: 5,
      byHealth: { ok: 3, attention: 1, critical: 1 },
      progress: 76,
      open: 40,
      late: 5,
      blocked: 1,
    },
  },
  {
    portfolio: { key: 'spatial', name: 'Spatial', description: '', owner: null, projects: 1 },
    projects: [],
    totals: {
      projects: 1,
      byHealth: { ok: 0, attention: 1, critical: 0 },
      progress: 37,
      open: 9,
      late: 0,
      blocked: 0,
    },
  },
];

/** `GET /v1/portfolios/obs` simulé : l’en-tête du portefeuille. */
export const PORTFOLIO_RESPONSE = SUMMARIES_RESPONSE[0];

/** `GET /v1/portfolios/obs/health` simulé : cinq projets, une santé forcée avec note (maquette). */
export const HEALTH_RESPONSE = {
  portfolio: {
    key: 'obs',
    name: 'Observation',
    description: 'Satellites d’observation',
    owner: 'Pierre',
    projects: 5,
  },
  rows: [
    {
      key: 'SAT1',
      name: 'Logiciel de vol — observation',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      health: 'attention',
      computedHealth: 'ok',
      overridden: true,
      declaredHealth: null,
      gap: false,
      reasons: [],
      note: 'Forcée « à surveiller » par le PMO après la revue CDR',
      plannedStart: '2026-01-12',
      plannedEnd: '2027-06-30',
      sponsor: 'Bruno',
      phase: 'cdr',
      nextReview: '2026-12-10',
      progress: 87,
      open: 30,
      late: 2,
      blocked: 0,
      dueSoon: 3,
      maxRisk: 16,
    },
    {
      key: 'SOL1',
      name: 'Segment sol — contrôle mission',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      health: 'ok',
      computedHealth: 'ok',
      overridden: false,
      declaredHealth: 'ok',
      gap: false,
      reasons: [],
      note: '',
      plannedStart: null,
      plannedEnd: null,
      sponsor: null,
      phase: 'pdr',
      nextReview: '2027-01-28',
      progress: 72,
      open: 12,
      late: 0,
      blocked: 0,
      dueSoon: 1,
      maxRisk: null,
    },
    {
      key: 'CRY1',
      name: 'Boîtier de coupure SDLS',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      health: 'critical',
      computedHealth: 'critical',
      overridden: false,
      declaredHealth: 'attention',
      gap: true,
      reasons: ['4 tickets bloqués'],
      note: '',
      plannedStart: null,
      plannedEnd: null,
      sponsor: null,
      phase: 'srr',
      nextReview: '2026-12-16',
      progress: 41,
      open: 20,
      late: 3,
      blocked: 4,
      dueSoon: 2,
      maxRisk: 20,
    },
    {
      key: 'BSP1',
      name: 'BSP Linux embarqué Zynq',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      health: 'ok',
      computedHealth: 'attention',
      overridden: false,
      declaredHealth: null,
      gap: false,
      reasons: [],
      note: '',
      plannedStart: null,
      plannedEnd: null,
      sponsor: null,
      phase: 'qr',
      nextReview: '2027-03-03',
      progress: 94,
      open: 5,
      late: 0,
      blocked: 0,
      dueSoon: 0,
      maxRisk: null,
    },
    {
      key: 'SAT2',
      name: 'Charge utile — imageur',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      health: 'ok',
      computedHealth: 'ok',
      overridden: false,
      declaredHealth: null,
      gap: false,
      reasons: [],
      note: '',
      plannedStart: null,
      plannedEnd: null,
      sponsor: null,
      phase: 'srr',
      nextReview: '2027-04-14',
      progress: 63,
      open: 8,
      late: 0,
      blocked: 0,
      dueSoon: 1,
      maxRisk: 12,
    },
  ],
  totals: {
    projects: 5,
    byHealth: { ok: 3, attention: 1, critical: 1 },
    gaps: 1,
    late: 5,
    blocked: 4,
    open: 75,
    progress: 72,
  },
  hiddenByState: 0,
};

/** `GET /v1/portfolios/obs/trend` simulé : instantané de revue précédent, santés différentes (flèches). */
export const TREND_RESPONSE = {
  previous: {
    id: 'snap-1',
    takenAt: '2026-11-12T09:00:00.000Z',
    kind: 'review',
    totals: {},
    lines: [
      { key: 'SAT1', health: 'ok' },
      { key: 'SOL1', health: 'ok' },
      { key: 'CRY1', health: 'attention' },
      { key: 'BSP1', health: 'attention' },
      { key: 'SAT2', health: 'ok' },
    ],
  },
  series: {},
};

/** `GET /v1/portfolios/obs/alerts` simulé : trois alertes. */
export const ALERTS_RESPONSE = {
  alerts: [
    { kind: 'review_late', project: 'CRY1', team: null, since: '2026-11-20', value: 24 },
    { kind: 'budget_exceeded', project: 'SAT1', team: null, since: null, value: 2000 },
    { kind: 'overload', project: null, team: 'bord', since: null, value: 118 },
  ],
};

/** `GET /v1/portfolios/obs/risks` simulé : deux majeurs (20, 16), un élevé (12), un modéré (9, exclu). */
export const RISKS_RESPONSE = {
  cells: [
    { probability: 4, impact: 5, count: 1 },
    { probability: 4, impact: 4, count: 1 },
    { probability: 3, impact: 4, count: 1 },
    { probability: 3, impact: 3, count: 1 },
  ],
  top: [
    { key: 'CRY1-RSK-0004', project: 'CRY1', probability: 4, impact: 5, criticality: 20 },
    { key: 'SAT1-RSK-0011', project: 'SAT1', probability: 4, impact: 4, criticality: 16 },
    { key: 'SAT2-RSK-0002', project: 'SAT2', probability: 3, impact: 4, criticality: 12 },
    { key: 'SAT1-RSK-0009', project: 'SAT1', probability: 3, impact: 3, criticality: 9 },
  ],
  total: 4,
};

/**
 * Les lectures des écrans de portefeuille dans le `fetch` simulé ; `calls` consigne les GET. `roles` change
 * le compte de la session (défaut : pm).
 */
export function portfolioResponses(
  calls: string[],
  options: { roles?: string[]; key?: string } = {},
) {
  const key = options.key ?? 'obs';
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  return (url: string): Response | null => {
    if (url === '/v1/portfolios/summary') {
      calls.push(url);
      return json(SUMMARIES_RESPONSE);
    }
    if (url === `/v1/portfolios/${key}`) {
      calls.push(url);
      return json(PORTFOLIO_RESPONSE);
    }
    if (url === `/v1/portfolios/${key}/health`) {
      calls.push(url);
      return json(HEALTH_RESPONSE);
    }
    if (url === `/v1/portfolios/${key}/trend`) {
      calls.push(url);
      return json(TREND_RESPONSE);
    }
    if (url === `/v1/portfolios/${key}/alerts`) {
      calls.push(url);
      return json(ALERTS_RESPONSE);
    }
    if (url === `/v1/portfolios/${key}/risks`) {
      calls.push(url);
      return json(RISKS_RESPONSE);
    }
    return null;
  };
}
