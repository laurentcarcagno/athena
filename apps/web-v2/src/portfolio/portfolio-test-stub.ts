/**
 * Réponses simulées des écrans de portefeuille (L53-L55), pour les tests qui les montent : liste
 * (`GET /v1/portfolios/summary`), en-tête (`GET /v1/portfolios/:clé`), tableau de santé (`…/health`),
 * tendance (`…/trend`), alertes (`…/alerts`), risques (`…/risks`), roadmap consolidée (`…/roadmap`, L54),
 * tableau de passage (`…/gates`, L54), tendance des jalons (`…/milestone-trend/:projet`, L54), instantanés
 * (`…/snapshots`, `…/snapshots/:id`, `…/snapshots/compare`, L55) et revues (`…/reviews`, `…/reviews/:id`, L55),
 * puis en L56 le suivi des actions (`…/actions`), les décisions (`…/decisions[?project=&kind=]`,
 * `POST …/decisions`, `POST …/decisions/:id/apply`).
 * À appeler dans le `fetch` simulé avant le repli 404.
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

/** L'identifiant (forme UUID) de l'instantané de revue figé par la revue simulée (L55). */
export const SNAPSHOT_REVIEW_ID = '11111111-1111-4111-8111-111111111111';
/** L'identifiant de l'instantané manuel simulé (L55). */
export const SNAPSHOT_MANUAL_ID = '22222222-2222-4222-8222-222222222222';
/** L'identifiant de l'instantané hebdomadaire simulé (L55). */
export const SNAPSHOT_WEEKLY_ID = '33333333-3333-4333-8333-333333333333';
/** L'identifiant de la revue simulée (L55). */
export const REVIEW_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
/** L'identifiant de la revue en brouillon simulée (L55). */
export const REVIEW_DRAFT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

/** `GET /v1/portfolios/obs/snapshots` simulé (L55) : trois instantanés, du plus récent au plus ancien. */
export const SNAPSHOTS_RESPONSE = [
  {
    id: SNAPSHOT_REVIEW_ID,
    kind: 'review',
    period: null,
    label: 'Revue du 2026-12-12',
    takenAt: '2026-12-12T14:00:00.000Z',
    takenBy: 'Pierre',
    projects: 5,
  },
  {
    id: SNAPSHOT_MANUAL_ID,
    kind: 'manual',
    period: null,
    label: 'Avant comité',
    takenAt: '2026-11-28T09:30:00.000Z',
    takenBy: 'Pierre',
    projects: 5,
  },
  {
    id: SNAPSHOT_WEEKLY_ID,
    kind: 'weekly',
    period: '2026-W48',
    label: '',
    takenAt: '2026-11-24T08:00:00.000Z',
    takenBy: 'système',
    projects: 4,
  },
];

/** Les lignes figées d'un instantané simulé (L55) : sous-ensemble des lignes de `HEALTH_RESPONSE`. */
const SNAPSHOT_LINES = HEALTH_RESPONSE.rows.map((r) => ({
  key: r.key,
  name: r.name,
  lifecycle: r.lifecycle.key,
  health: r.health,
  computedHealth: r.computedHealth,
  overridden: r.overridden,
  declaredHealth: r.declaredHealth,
  gap: r.gap,
  phase: r.phase,
  plannedEnd: r.plannedEnd,
  nextReview: r.nextReview,
  progress: r.progress,
  open: r.open,
  late: r.late,
  blocked: r.blocked,
  maxRisk: r.maxRisk,
}));

/** `GET /v1/portfolios/obs/snapshots/:id` simulé (L55) : l'instantané de revue, avec ses lignes et totaux figés. */
export const SNAPSHOT_DETAIL_RESPONSE = {
  ...SNAPSHOTS_RESPONSE[0],
  lines: SNAPSHOT_LINES,
  totals: {
    projects: 5,
    byHealth: { ok: 3, attention: 1, critical: 1 },
    late: 5,
    blocked: 4,
    open: 75,
    progress: 72,
  },
};

/** `GET /v1/portfolios/obs/snapshots/compare?a=…&b=…` simulé (L55) : écarts entre l'instantané manuel et celui de revue. */
export const COMPARE_RESPONSE = {
  from: SNAPSHOTS_RESPONSE[1],
  to: SNAPSHOTS_RESPONSE[0],
  changes: [
    {
      key: 'SAT1',
      name: 'Logiciel de vol — observation',
      change: 'changed',
      health: { from: 'ok', to: 'attention' },
      phase: { from: 'cdr', to: 'cdr' },
      plannedEnd: { from: '2027-06-30', to: '2027-07-15' },
      late: { from: 0, to: 2 },
      progress: { from: 84, to: 87 },
    },
    {
      key: 'CRY1',
      name: 'Boîtier de coupure SDLS',
      change: 'changed',
      health: { from: 'attention', to: 'critical' },
      phase: { from: 'srr', to: 'srr' },
      plannedEnd: { from: null, to: null },
      late: { from: 3, to: 3 },
      progress: { from: 38, to: 41 },
    },
    {
      key: 'SOL1',
      name: 'Segment sol — contrôle mission',
      change: 'same',
      health: { from: 'ok', to: 'ok' },
      phase: { from: 'pdr', to: 'pdr' },
      plannedEnd: { from: null, to: null },
      late: { from: 0, to: 0 },
      progress: { from: 72, to: 72 },
    },
    {
      key: 'BSP1',
      name: 'BSP Linux embarqué Zynq',
      change: 'removed',
      health: { from: 'attention', to: null },
      phase: { from: 'qr', to: null },
      plannedEnd: { from: null, to: null },
      late: { from: 0, to: null },
      progress: { from: 90, to: null },
    },
  ],
};

/** `GET /v1/portfolios/obs/reviews` simulé (L55) : une revue tenue et un brouillon. */
export const REVIEWS_RESPONSE = [
  {
    id: REVIEW_ID,
    heldOn: '2026-12-12',
    state: 'held',
    summary: 'CDR tenue : go avec réserves sur SAT1.',
    snapshotId: SNAPSHOT_REVIEW_ID,
    createdBy: 'Pierre',
    createdAt: '2026-12-12T14:00:00.000Z',
  },
  {
    id: REVIEW_DRAFT_ID,
    heldOn: '2027-01-15',
    state: 'draft',
    summary: '',
    snapshotId: SNAPSHOT_MANUAL_ID,
    createdBy: 'Pierre',
    createdAt: '2026-12-20T10:00:00.000Z',
  },
];

/** `GET /v1/portfolios/obs/reviews/:id` simulé (L55) : le dossier de la revue tenue — la revue et son instantané figé. */
export const DOSSIER_RESPONSE = {
  review: REVIEWS_RESPONSE[0],
  portfolio: { key: 'obs', name: 'Observation' },
  snapshot: SNAPSHOT_DETAIL_RESPONSE,
};

/** `GET /v1/portfolios/obs/actions` simulé (L56) : trois projets suivis, trois actions en retard. */
export const ACTIONS_RESPONSE = {
  projects: [
    { project: 'CRY1', open: 4, late: 2, closed: 7 },
    { project: 'SAT1', open: 3, late: 1, closed: 12 },
    { project: 'SOL1', open: 2, late: 0, closed: 5 },
  ],
  overdue: [
    { key: 'CRY1-ACT-0007', project: 'CRY1', due: '2026-11-30', assignee: 'Léa' },
    { key: 'SAT1-ACT-0003', project: 'SAT1', due: '2026-12-05', assignee: null },
    { key: 'CRY1-ACT-0002', project: 'CRY1', due: '2026-12-10', assignee: 'Bruno' },
  ],
};

/** L'identifiant du changement chiffré simulé (L56), appliquable. */
export const DECISION_CHANGE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
/** L'identifiant de la suspension simulée (L56), à transition proposée. */
export const DECISION_SUSPEND_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
/** L'identifiant de la décision créée par le POST simulé (L56). */
export const DECISION_CREATED_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

/** `GET /v1/portfolios/obs/decisions` simulé (L56) : un changement chiffré appliquable et une suspension. */
export const DECISIONS_RESPONSE = [
  {
    id: DECISION_CHANGE_ID,
    project: 'CRY1',
    kind: 'change',
    rationale: 'Avenant pour recaler le fournisseur crypto',
    conditions: 'livraison du banc avant le SRR',
    owner: 'Bruno',
    dueOn: '2027-01-30',
    reviewId: null,
    costDelta: 45000,
    scheduleDeltaDays: 15,
    budgetCategory: 'opex',
    appliedAt: null,
    decidedBy: 'Pierre',
    decidedAt: '2026-12-18T10:00:00.000Z',
    proposedState: null,
  },
  {
    id: DECISION_SUSPEND_ID,
    project: 'SAT1',
    kind: 'suspend',
    rationale: 'Suspension pendant la revue CDR',
    conditions: '',
    owner: null,
    dueOn: null,
    reviewId: REVIEW_ID,
    costDelta: null,
    scheduleDeltaDays: null,
    budgetCategory: null,
    appliedAt: null,
    decidedBy: 'Pierre',
    decidedAt: '2026-12-12T15:00:00.000Z',
    proposedState: 'on_hold',
  },
];

/**
 * Les lectures des écrans de portefeuille dans le `fetch` simulé ; `calls` consigne les GET (avec leur requête)
 * et les écritures (avec leur méthode). Les écritures simulées : `POST …/snapshots` (instantané manuel créé),
 * `POST …/reviews` (revue créée), `PATCH …/reviews/:id` (compte rendu / tenue), `PUT …/snapshot-retention`
 * (écho du corps), et en L56 `POST …/decisions` (décision créée) et `POST …/decisions/:id/apply` (avenant appliqué).
 * `roles` change le compte de la session (défaut : pm).
 */
export function portfolioResponses(
  calls: string[],
  options: { roles?: string[]; key?: string } = {},
) {
  const key = options.key ?? 'obs';
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  return (method: string, url: string, body?: unknown): Response | null => {
    const path = url.split('?')[0]!;
    const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
    if (method !== 'GET') {
      const record = (typeof body === 'object' && body !== null ? body : {}) as Record<
        string,
        unknown
      >;
      if (method === 'POST' && path === `/v1/portfolios/${key}/snapshots`) {
        calls.push(`POST ${url}`);
        return json(
          {
            id: '44444444-4444-4444-8444-444444444444',
            kind: 'manual',
            period: null,
            label: typeof record['label'] === 'string' ? record['label'] : '',
            takenAt: '2026-12-20T12:00:00.000Z',
            takenBy: 'Pierre',
            projects: 5,
            created: true,
          },
          201,
        );
      }
      if (method === 'POST' && path === `/v1/portfolios/${key}/reviews`) {
        calls.push(`POST ${url}`);
        return json(
          {
            ...REVIEWS_RESPONSE[1],
            heldOn:
              typeof record['heldOn'] === 'string' ? record['heldOn'] : REVIEWS_RESPONSE[1]!.heldOn,
            summary: typeof record['summary'] === 'string' ? record['summary'] : '',
          },
          201,
        );
      }
      if (method === 'PATCH' && path.startsWith(`/v1/portfolios/${key}/reviews/`)) {
        calls.push(`PATCH ${url}`);
        return json({
          ...REVIEWS_RESPONSE[1],
          state: record['state'] === 'held' ? 'held' : REVIEWS_RESPONSE[1]!.state,
          summary:
            typeof record['summary'] === 'string'
              ? record['summary']
              : REVIEWS_RESPONSE[1]!.summary,
        });
      }
      if (method === 'PUT' && path === `/v1/portfolios/${key}/snapshot-retention`) {
        calls.push(`PUT ${url}`);
        return json({
          weeks:
            typeof record['weeks'] === 'number' || record['weeks'] === null ? record['weeks'] : 12,
          reviewMonths:
            typeof record['reviewMonths'] === 'number' || record['reviewMonths'] === null
              ? record['reviewMonths']
              : 120,
        });
      }
      if (method === 'POST' && path === `/v1/portfolios/${key}/decisions`) {
        calls.push(`POST ${url}`);
        return json(
          {
            id: DECISION_CREATED_ID,
            project: typeof record['project'] === 'string' ? record['project'] : 'SAT1',
            kind: typeof record['kind'] === 'string' ? record['kind'] : 'continue',
            rationale: typeof record['rationale'] === 'string' ? record['rationale'] : '',
            conditions: typeof record['conditions'] === 'string' ? record['conditions'] : '',
            owner: typeof record['owner'] === 'string' ? record['owner'] : null,
            dueOn: typeof record['dueOn'] === 'string' ? record['dueOn'] : null,
            reviewId: null,
            costDelta: typeof record['costDelta'] === 'number' ? record['costDelta'] : null,
            scheduleDeltaDays:
              typeof record['scheduleDeltaDays'] === 'number' ? record['scheduleDeltaDays'] : null,
            budgetCategory:
              typeof record['budgetCategory'] === 'string' ? record['budgetCategory'] : null,
            appliedAt: null,
            decidedBy: 'Pierre',
            decidedAt: '2026-12-20T12:00:00.000Z',
            proposedState:
              record['kind'] === 'suspend'
                ? 'on_hold'
                : record['kind'] === 'stop'
                  ? 'cancelled'
                  : record['kind'] === 'close'
                    ? 'completed'
                    : null,
          },
          201,
        );
      }
      if (
        method === 'POST' &&
        path.startsWith(`/v1/portfolios/${key}/decisions/`) &&
        path.endsWith('/apply')
      ) {
        calls.push(`POST ${url}`);
        const id = path.slice(`/v1/portfolios/${key}/decisions/`.length, -'/apply'.length);
        if (id === DECISION_CHANGE_ID)
          return json({ ...DECISIONS_RESPONSE[0], appliedAt: '2026-12-20T12:00:00.000Z' });
        return json({ error: 'not found' }, 404);
      }
      return null;
    }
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
    if (path === `/v1/portfolios/${key}/snapshots`) {
      calls.push(url);
      return json(SNAPSHOTS_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/snapshots/compare`) {
      calls.push(url);
      const params = new URLSearchParams(query);
      const a = params.get('a');
      const b = params.get('b');
      if (a === SNAPSHOT_MANUAL_ID && b === SNAPSHOT_REVIEW_ID) return json(COMPARE_RESPONSE);
      return json({ from: SNAPSHOTS_RESPONSE[2], to: SNAPSHOTS_RESPONSE[2], changes: [] });
    }
    if (path === `/v1/portfolios/${key}/snapshots/${SNAPSHOT_REVIEW_ID}`) {
      calls.push(url);
      return json(SNAPSHOT_DETAIL_RESPONSE);
    }
    if (path.startsWith(`/v1/portfolios/${key}/snapshots/`)) {
      calls.push(url);
      return json(SNAPSHOT_DETAIL_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/reviews`) {
      calls.push(url);
      return json(REVIEWS_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/reviews/${REVIEW_ID}`) {
      calls.push(url);
      return json(DOSSIER_RESPONSE);
    }
    if (path.startsWith(`/v1/portfolios/${key}/reviews/`)) {
      calls.push(url);
      return json({
        review: REVIEWS_RESPONSE[1],
        portfolio: { key, name: 'Observation' },
        snapshot: SNAPSHOT_DETAIL_RESPONSE,
      });
    }
    if (path === `/v1/portfolios/${key}/actions`) {
      calls.push(url);
      return json(ACTIONS_RESPONSE);
    }
    if (path === `/v1/portfolios/${key}/decisions`) {
      calls.push(url);
      const params = new URLSearchParams(query);
      const project = params.get('project');
      const kind = params.get('kind');
      return json(
        DECISIONS_RESPONSE.filter(
          (d) => (project === null || d.project === project) && (kind === null || d.kind === kind),
        ),
      );
    }
    return null;
  };
}
