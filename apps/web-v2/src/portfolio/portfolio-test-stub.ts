/**
 * Réponses simulées des écrans de portefeuille (L53-L54), pour les tests qui les montent : liste
 * (`GET /v1/portfolios/summary`), en-tête (`GET /v1/portfolios/:clé`), tableau de santé (`…/health`),
 * tendance (`…/trend`), alertes (`…/alerts`), risques (`…/risks`), roadmap consolidée (`…/roadmap`, L54),
 * tableau de passage (`…/gates`, L54) et tendance des jalons (`…/milestone-trend/:projet`, L54). À appeler dans
 * le `fetch` simulé avant le repli 404.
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

/** `GET /v1/portfolios/obs/roadmap` simulé (L54) : trois projets — SAT1 daté avec phases, revues et versions et une
 * baseline, CRY1 en gate à risque, SOL1 non planifié — plus un projet clos exclu (`hiddenByState`). */
export const ROADMAP_RESPONSE = {
  portfolio: { key: 'obs', name: 'Observation' },
  projects: [
    {
      key: 'SAT1',
      name: 'Logiciel de vol — observation',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      plannedStart: '2026-01-12',
      plannedEnd: '2027-06-30',
      calculatedEnd: '2027-07-09',
      baseline: { name: 'Préparation CDR', end: '2027-06-26', gapDays: 3 },
      phases: [
        {
          key: 'pdr',
          name: 'PDR',
          review: 'PDR',
          offTemplate: false,
          current: false,
          plannedStart: '2026-01-12',
          plannedEnd: '2026-04-02',
          reviewPlannedOn: '2026-04-02',
          reviewHeldOn: '2026-04-03',
          decision: 'go',
          undated: false,
          heldLate: true,
        },
        {
          key: 'cdr',
          name: 'CDR',
          review: 'CDR',
          offTemplate: false,
          current: true,
          plannedStart: '2026-04-03',
          plannedEnd: '2026-12-10',
          reviewPlannedOn: '2026-12-10',
          reviewHeldOn: null,
          decision: null,
          undated: false,
          heldLate: false,
        },
        {
          key: 'hors',
          name: 'Hors gabarit',
          review: '',
          offTemplate: true,
          current: false,
          plannedStart: null,
          plannedEnd: null,
          reviewPlannedOn: null,
          reviewHeldOn: null,
          decision: null,
          undated: true,
          heldLate: false,
        },
      ],
      releases: [
        { name: 'V1.4', startsOn: '2026-09-01', endsOn: '2026-09-20', state: 'released' },
        { name: 'V2.0 banc', startsOn: '2027-03-01', endsOn: '2027-03-15', state: 'planned' },
      ],
      unscheduled: false,
    },
    {
      key: 'CRY1',
      name: 'Boîtier de coupure SDLS',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      plannedStart: '2026-02-02',
      plannedEnd: '2027-01-30',
      calculatedEnd: '2027-02-20',
      baseline: null,
      phases: [
        {
          key: 'srr',
          name: 'SRR',
          review: 'SRR',
          offTemplate: false,
          current: true,
          plannedStart: '2026-02-02',
          plannedEnd: '2026-12-16',
          reviewPlannedOn: '2026-12-16',
          reviewHeldOn: null,
          decision: null,
          undated: false,
          heldLate: false,
        },
      ],
      releases: [],
      unscheduled: false,
    },
    {
      key: 'SOL1',
      name: 'Segment sol — contrôle mission',
      lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
      plannedStart: null,
      plannedEnd: null,
      calculatedEnd: null,
      baseline: null,
      phases: [],
      releases: [],
      unscheduled: true,
    },
  ],
  baselines: ['Préparation CDR', 'Avant gel'],
  hiddenByState: 1,
};

/** Le projet clos exclu de la roadmap simulée, rendu quand `?includeClosed=1`. */
const ROADMAP_CLOSED_PROJECT = {
  key: 'SAT2',
  name: 'Charge utile — imageur',
  lifecycle: { key: 'completed', name: 'Terminé', category: 'closed' },
  plannedStart: '2025-01-06',
  plannedEnd: '2026-05-29',
  calculatedEnd: null,
  baseline: null,
  phases: [],
  releases: [],
  unscheduled: false,
};

/** `GET /v1/portfolios/obs/gates` simulé (L54) : deux gates en cours. */
export const GATES_RESPONSE = {
  rows: [
    {
      project: 'SAT1',
      name: 'Logiciel de vol — observation',
      phase: 'cdr',
      phaseName: 'CDR',
      review: 'CDR',
      reviewPlannedOn: '2026-12-10',
      reviewHeldOn: null,
      decision: null,
      canAdvance: false,
      criteria: { total: 5, met: 3, manualPending: 1, automaticRemaining: 1 },
    },
    {
      project: 'CRY1',
      name: 'Boîtier de coupure SDLS',
      phase: 'srr',
      phaseName: 'SRR',
      review: 'SRR',
      reviewPlannedOn: '2026-12-16',
      reviewHeldOn: '2026-12-16',
      decision: 'go',
      canAdvance: true,
      criteria: { total: 4, met: 4, manualPending: 0, automaticRemaining: 0 },
    },
  ],
};

/** `GET /v1/portfolios/obs/milestone-trend/SAT1` simulé (L54) : deux séries, la fin prévue de la CDR glisse de 14 j. */
export const MILESTONE_TREND_RESPONSE = {
  series: [
    {
      phase: 'cdr',
      field: 'planned_end',
      points: [
        { at: '2026-09-01', planned: '2026-12-10' },
        { at: '2026-10-15', planned: '2026-12-17' },
        { at: '2026-11-20', planned: '2026-12-24' },
      ],
    },
    {
      phase: 'cdr',
      field: 'review_planned_on',
      points: [
        { at: '2026-09-01', planned: '2026-12-10' },
        { at: '2026-11-20', planned: '2026-12-10' },
      ],
    },
  ],
};

/**
 * Les lectures des écrans de portefeuille dans le `fetch` simulé ; `calls` consigne les GET (avec leur requête).
 * `roles` change le compte de la session (défaut : pm).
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
    const path = url.split('?')[0]!;
    const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
    if (url === '/v1/portfolios/summary') {
      calls.push(url);
      return json(SUMMARIES_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}`) {
      calls.push(url);
      return json(PORTFOLIO_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/health`) {
      calls.push(url);
      return json(HEALTH_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/trend`) {
      calls.push(url);
      return json(TREND_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/alerts`) {
      calls.push(url);
      return json(ALERTS_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/risks`) {
      calls.push(url);
      return json(RISKS_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/roadmap`) {
      calls.push(url);
      const params = new URLSearchParams(query);
      const includeClosed =
        params.get('includeClosed') === '1' || params.get('includeClosed') === 'true';
      const baseline = params.get('baseline');
      const projects = includeClosed
        ? [...ROADMAP_RESPONSE.projects, ROADMAP_CLOSED_PROJECT]
        : ROADMAP_RESPONSE.projects;
      return json({
        ...ROADMAP_RESPONSE,
        projects: projects.map((p) =>
          p.key === 'SAT1' && baseline !== null && ROADMAP_RESPONSE.baselines.includes(baseline)
            ? {
                ...p,
                baseline: { name: baseline, end: '2027-06-19', gapDays: 9 },
              }
            : p,
        ),
        hiddenByState: includeClosed ? 0 : ROADMAP_RESPONSE.hiddenByState,
      });
    }
    if (path === `/v1/portfolios/${key}/gates`) {
      calls.push(url);
      return json(GATES_RESPONSE);
    }
    if (path.startsWith(`/v1/portfolios/${key}/milestone-trend/`)) {
      calls.push(url);
      const project = path.slice(`/v1/portfolios/${key}/milestone-trend/`.length);
      return json(project === 'SAT1' ? MILESTONE_TREND_RESPONSE : { series: [] });
    }
    return null;
  };
}
