import { describe, expect, it } from 'vitest';
import {
  actionTotalsOf,
  compareQueryOf,
  convertBodyOf,
  dayNumOf,
  decisionCreateBodyOf,
  decisionsQueryOf,
  dependencyCellOf,
  dependencyCreateBodyOf,
  evChartGeometry,
  filterOf,
  friseScaleOf,
  HEALTH_RANK,
  isApplicableDecision,
  isMajor,
  majorsByProjectOf,
  majorRisksOf,
  modelBodyOf,
  modelVersionsOf,
  mtaGeometryOf,
  objectiveCreateBodyOf,
  objectiveLinkBodyOf,
  parseActions,
  parseAlerts,
  parseDecisions,
  parseDependencyGraph,
  parseEarnedValue,
  parseGates,
  parseHealthTable,
  parseMilestoneTrend,
  parseObjectiveFlow,
  parsePortfolioSummaries,
  parsePortfolioSummary,
  parsePropagation,
  parseRanking,
  parseReviewDossier,
  parseReviews,
  parseRoadmap,
  parseScenarioEvaluation,
  parseScenarioList,
  parseSnapshotCompare,
  parseSnapshotDetail,
  parseSnapshots,
  parseTrend,
  parseUsageReport,
  parseRequestDecision,
  propagateBodyOf,
  rankingQueryOf,
  refuseBodyOf,
  joursOf,
  usageChartGeometry,
  usageQueryOf,
  usageTotalsOf,
  readPpmRetention,
  retentionBodyOf,
  reviewCreateBodyOf,
  reviewHoldBodyOf,
  reviewIdOf,
  reviewSummaryBodyOf,
  roadmapMilestonesOf,
  roadmapQueryOf,
  roadmapVueOf,
  rowsOf,
  scenarioIdOf,
  scoreBodyOf,
  sectionOf,
  slipDaysOf,
  snapshotIdOf,
  snapshotTakeBodyOf,
  trendOf,
  versionOf,
  visibleChangesOf,
  withParam,
  type HealthRow,
  type PortfolioDecision,
  type RoadmapProject,
} from './portfolio-model';

/** Une ligne de santé de test. */
const row = (over: Partial<HealthRow> = {}): HealthRow => ({
  key: 'SAT1',
  name: 'Logiciel de vol',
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
  phase: 'cdr',
  nextReview: '2026-12-10',
  progress: 87,
  open: 12,
  late: 1,
  blocked: 0,
  dueSoon: 2,
  maxRisk: null,
  ...over,
});

const HEALTH_RESPONSE = {
  portfolio: {
    key: 'obs',
    name: 'Observation',
    description: 'Satellites',
    owner: 'Pierre',
    projects: 2,
  },
  rows: [
    row({
      key: 'SAT1',
      health: 'attention',
      computedHealth: 'ok',
      overridden: true,
      note: 'Forcée par le PMO',
      maxRisk: 20,
    }),
    row({ key: 'CRY1', health: 'critical', phase: 'srr', nextReview: '2026-12-16', late: 4 }),
  ],
  totals: {
    projects: 2,
    byHealth: { ok: 0, attention: 1, critical: 1 },
    gaps: 1,
    late: 5,
    blocked: 0,
    open: 12,
    progress: 60,
  },
  hiddenByState: 1,
};

describe('portfolio-model : synthèses (GET /v1/portfolios/summary, /:clé)', () => {
  it('refuse une forme illisible (pas un tableau)', () => {
    expect(parsePortfolioSummaries({})).toBeNull();
    expect(parsePortfolioSummaries('non')).toBeNull();
  });

  it('lit une synthèse seule (GET /v1/portfolios/:clé)', () => {
    const one = parsePortfolioSummary(HEALTH_RESPONSE);
    expect(one?.portfolio).toEqual({
      key: 'obs',
      name: 'Observation',
      description: 'Satellites',
      owner: 'Pierre',
      projects: 2,
    });
    expect(one?.totals.byHealth).toEqual({ ok: 0, attention: 1, critical: 1 });
    expect(parsePortfolioSummary({})).toBeNull();
    expect(parsePortfolioSummary('non')).toBeNull();
  });

  it('ignore les entrées sans clé ni nom dans la liste', () => {
    const list = parsePortfolioSummaries([HEALTH_RESPONSE, { portfolio: { key: 'x' } }, 42]);
    expect(list?.map((s) => s.portfolio.key)).toEqual(['obs']);
  });
});

describe('portfolio-model : tableau de santé (GET /v1/portfolios/:clé/health)', () => {
  it('lit les lignes complètes : forcée, note, phase, prochaine revue, risque maximal, exclus', () => {
    const h = parseHealthTable(HEALTH_RESPONSE);
    expect(h?.hiddenByState).toBe(1);
    const sat1 = h?.rows.find((r) => r.key === 'SAT1');
    expect(sat1?.overridden).toBe(true);
    expect(sat1?.note).toBe('Forcée par le PMO');
    expect(sat1?.computedHealth).toBe('ok');
    expect(sat1?.maxRisk).toBe(20);
    expect(sat1?.nextReview).toBe('2026-12-10');
    expect(parseHealthTable({ rows: 'non' })).toBeNull();
    expect(parseHealthTable({ portfolio: HEALTH_RESPONSE.portfolio })).toBeNull();
  });

  it('normalise les dates lisibles seulement en AAAA-MM-JJ', () => {
    const h = parseHealthTable({
      portfolio: { key: 'obs', name: 'Observation' },
      rows: [row({ nextReview: '10/12/2026', plannedStart: '2026-01-05' })],
      totals: {},
    });
    expect(h?.rows[0]?.nextReview).toBeNull();
    expect(h?.rows[0]?.plannedStart).toBe('2026-01-05');
  });
});

describe('portfolio-model : tendance (GET /v1/portfolios/:clé/trend)', () => {
  const TREND = {
    previous: {
      id: 's1',
      takenAt: '2026-11-12T09:00:00.000Z',
      kind: 'review',
      totals: {},
      lines: [
        { key: 'SAT1', health: 'ok' },
        { key: 'CRY1', health: 'attention' },
        { key: 'BSP1', health: 'ok' },
      ],
    },
    series: {},
  };

  it('lit l’instantané précédent et sa santé par projet ; `previous` nul accepté', () => {
    const t = parseTrend(TREND);
    expect(t?.previous?.kind).toBe('review');
    expect(t?.previous?.healthByKey.get('CRY1')).toBe('attention');
    expect(parseTrend({ previous: null, series: {} })?.previous).toBeNull();
    expect(parseTrend('non')).toBeNull();
    expect(parseTrend({ previous: { id: 's1' } })).toBeNull();
  });

  it('calcule la flèche : dégradation, amélioration, stable, ou rien sans instantané', () => {
    const prev = parseTrend(TREND)!.previous!;
    expect(trendOf(row({ key: 'SAT1', health: 'attention' }), prev)).toEqual({
      direction: 'down',
      was: 'ok',
    });
    expect(trendOf(row({ key: 'CRY1', health: 'critical' }), prev)).toEqual({
      direction: 'down',
      was: 'attention',
    });
    expect(trendOf(row({ key: 'BSP1', health: 'attention' }), prev)).toEqual({
      direction: 'down',
      was: 'ok',
    });
    expect(trendOf(row({ key: 'CRY1', health: 'ok' }), prev)).toEqual({
      direction: 'up',
      was: 'attention',
    });
    expect(trendOf(row({ key: 'BSP1', health: 'ok' }), prev)?.direction).toBe('stable');
    expect(trendOf(row({ key: 'INCONNU', health: 'ok' }), prev)).toBeNull();
    expect(trendOf(row({ key: 'SAT1', health: 'ok' }), null)).toBeNull();
    expect(HEALTH_RANK.critical).toBeGreaterThan(HEALTH_RANK.attention);
  });
});

describe('portfolio-model : alertes (GET /v1/portfolios/:clé/alerts)', () => {
  it('lit les cinq sortes d’alertes et ignore une sorte inconnue', () => {
    const alerts = parseAlerts({
      alerts: [
        { kind: 'review_late', project: 'CRY1', team: null, since: '2026-11-20', value: 24 },
        { kind: 'overload', project: null, team: 'bord', since: null, value: 118 },
        { kind: 'budget_exceeded', project: 'SAT1', team: null, since: null, value: 2000 },
        { kind: 'inconnue', project: 'X', team: null, since: null, value: 1 },
      ],
    });
    expect(alerts?.map((a) => a.kind)).toEqual(['review_late', 'overload', 'budget_exceeded']);
    expect(alerts?.[0]?.since).toBe('2026-11-20');
    expect(parseAlerts({})).toBeNull();
    expect(parseAlerts({ alerts: [{ kind: 'overload', since: 'hier' }] })?.[0]?.since).toBeNull();
  });
});

describe('portfolio-model : risques majeurs (GET /v1/portfolios/:clé/risks)', () => {
  const MATRIX = {
    cells: [{ probability: 4, impact: 5, count: 2 }],
    top: [
      { key: 'CRY1-RSK-0004', project: 'CRY1', probability: 4, impact: 5, criticality: 20 },
      { key: 'SAT1-RSK-0011', project: 'SAT1', probability: 4, impact: 4, criticality: 16 },
      { key: 'SAT2-RSK-0002', project: 'SAT2', probability: 3, impact: 3, criticality: 9 },
      { key: 'SAT1-RSK-0007', project: 'SAT1', probability: 2, impact: 2, criticality: 4 },
    ],
    total: 4,
  };

  it('un risque majeur est de palier élevé (10) ou critique (20), pas modéré (9)', () => {
    expect(isMajor(MATRIX.top[0]!)).toBe(true);
    expect(isMajor(MATRIX.top[1]!)).toBe(true);
    expect(isMajor(MATRIX.top[2]!)).toBe(false);
  });

  it('filtre les majeurs et compte par projet', async () => {
    // parse via le modèle des risques (forme partagée avec le rapport Risques, L50)
    const { parseRiskMatrix } = await import('../reports/risques-model');
    const matrix = parseRiskMatrix(MATRIX)!;
    expect(majorRisksOf(matrix).map((r) => r.key)).toEqual(['CRY1-RSK-0004', 'SAT1-RSK-0011']);
    const byProject = majorsByProjectOf(matrix);
    expect(byProject.get('CRY1')).toBe(1);
    expect(byProject.get('SAT1')).toBe(1);
    expect(byProject.get('SAT2')).toBeUndefined();
  });
});

describe('portfolio-model : filtres et sections', () => {
  it('le filtre `?sante=risque` ne garde que les projets ni « ok » ; toute autre valeur vaut « tous »', () => {
    expect(filterOf('?sante=risque')).toBe('atRisk');
    expect(filterOf('?sante=bogus')).toBe('all');
    expect(filterOf('')).toBe('all');
    const rows = [
      row({ key: 'A', health: 'ok' }),
      row({ key: 'B', health: 'attention' }),
      row({ key: 'C', health: 'critical' }),
    ];
    expect(rowsOf(rows, 'atRisk').map((r) => r.key)).toEqual(['B', 'C']);
    expect(rowsOf(rows, 'all')).toHaveLength(3);
  });

  it('la section se lit dans l’adresse : racine = santé, segment connu, sinon page introuvable', () => {
    expect(sectionOf('/portefeuilles/obs', 'obs')).toBe('sante');
    expect(sectionOf('/portefeuilles/obs/roadmap', 'obs')).toBe('roadmap');
    expect(sectionOf('/portefeuilles/obs/revues/r1', 'obs')).toBe('revues');
    expect(sectionOf('/portefeuilles/obs/valeur-acquise', 'obs')).toBe('valeur-acquise');
    expect(sectionOf('/portefeuilles/obs/inconnue', 'obs')).toBeNull();
    expect(sectionOf('/portefeuilles/autre', 'obs')).toBeNull();
  });
});

// — Roadmap consolidée (L54) ———————————————————————————————————————————————————

/** Un projet de roadmap de test. */
const roadmapProject = (over: Partial<RoadmapProject> = {}): RoadmapProject => ({
  key: 'SAT1',
  name: 'Logiciel de vol',
  lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
  plannedStart: '2026-01-12',
  plannedEnd: '2027-06-30',
  calculatedEnd: null,
  baseline: null,
  phases: [],
  releases: [],
  unscheduled: false,
  ...over,
});

describe('portfolio-model : roadmap consolidée (GET /v1/portfolios/:clé/roadmap, L54)', () => {
  it('lit la réponse : projets, phases, revues, versions, baseline et exclus', () => {
    const parsed = parseRoadmap({
      portfolio: { key: 'obs', name: 'Observation' },
      projects: [
        {
          key: 'SAT1',
          name: 'Logiciel de vol',
          lifecycle: { key: 'in_progress', name: 'En cours', category: 'active' },
          plannedStart: '2026-01-12',
          plannedEnd: '2027-06-30',
          calculatedEnd: '2027-07-09',
          baseline: { name: 'Préparation CDR', end: '2027-06-26', gapDays: 3 },
          phases: [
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
              decision: 'go_with_reserves',
              undated: false,
              heldLate: false,
            },
          ],
          releases: [
            { name: 'V2.0', startsOn: '2027-03-01', endsOn: '2027-03-15', state: 'released' },
          ],
          unscheduled: false,
        },
        { key: 'X' }, // sans name : écarté
      ],
      baselines: ['Préparation CDR'],
      hiddenByState: 2,
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.projects).toHaveLength(1);
    const p = parsed!.projects[0]!;
    expect(p.calculatedEnd).toBe('2027-07-09');
    expect(p.baseline).toEqual({ name: 'Préparation CDR', end: '2027-06-26', gapDays: 3 });
    expect(p.phases[0]!.decision).toBe('go_with_reserves');
    expect(p.releases[0]!.state).toBe('released');
    expect(parsed!.baselines).toEqual(['Préparation CDR']);
    expect(parsed!.hiddenByState).toBe(2);
    // formes illisibles
    expect(parseRoadmap(null)).toBeNull();
    expect(parseRoadmap({})).toBeNull();
    expect(parseRoadmap({ projects: 'x' })).toBeNull();
    expect(parseRoadmap({ projects: [{ key: 'A' }] })!.projects).toEqual([]); // sans name : écarté
    expect(
      parseRoadmap({
        projects: [
          {
            key: 'A',
            name: 'A',
            plannedEnd: '30/06/2027',
            baseline: { name: 'B', end: 'pas-une-date', gapDays: 1 },
            phases: [{ key: 'p', decision: 'bogus' }],
          },
        ],
      })!.projects[0],
    ).toMatchObject({ plannedEnd: null, baseline: null, phases: [{ decision: null }] });
  });

  it('les jalons consolidés mêlent revues des phases au gabarit et versions, triés par date prévue', () => {
    const projects = [
      roadmapProject({
        key: 'SAT1',
        phases: [
          {
            key: 'pdr',
            name: 'PDR',
            review: 'PDR',
            offTemplate: false,
            current: false,
            plannedStart: null,
            plannedEnd: null,
            reviewPlannedOn: '2026-04-02',
            reviewHeldOn: '2026-04-03',
            decision: 'go',
            undated: false,
            heldLate: true,
          },
          {
            key: 'hors',
            name: 'Hors',
            review: '',
            offTemplate: true,
            current: false,
            plannedStart: null,
            plannedEnd: null,
            reviewPlannedOn: '2026-05-01',
            reviewHeldOn: null,
            decision: null,
            undated: true,
            heldLate: false,
          },
        ],
        releases: [
          { name: 'V2.0', startsOn: '2027-03-01', endsOn: '2027-03-15', state: 'planned' },
        ],
      }),
    ];
    const ms = roadmapMilestonesOf(projects);
    // la phase hors gabarit n'a pas de jalon ; la revue tenue en retard est marquée
    expect(ms).toEqual([
      {
        project: 'SAT1',
        kind: 'review',
        label: 'PDR',
        planned: '2026-04-02',
        actual: '2026-04-03',
        late: true,
      },
      {
        project: 'SAT1',
        kind: 'release',
        label: 'V2.0',
        planned: '2027-03-15',
        actual: null,
        late: false,
      },
    ]);
    // une version livrée a sa date réelle posée
    const livree = roadmapMilestonesOf([
      roadmapProject({
        releases: [{ name: 'V1', startsOn: '2026-09-01', endsOn: '2026-09-20', state: 'released' }],
      }),
    ]);
    expect(livree[0]).toMatchObject({
      kind: 'release',
      planned: '2026-09-20',
      actual: '2026-09-20',
    });
  });

  it('les paramètres de l’adresse : vue, baseline et clos dans la requête de lecture', () => {
    expect(roadmapVueOf('?vue=projets')).toBe('projets');
    expect(roadmapVueOf('?vue=jalons')).toBe('jalons');
    expect(roadmapVueOf('?vue=frise')).toBe('frise');
    expect(roadmapVueOf('?vue=bogus')).toBe('frise');
    expect(roadmapVueOf('')).toBe('frise');
    expect(roadmapQueryOf('?clos=1&baseline=Avant%20gel')).toBe(
      '?includeClosed=1&baseline=Avant+gel',
    );
    expect(roadmapQueryOf('?clos=0')).toBe('');
    expect(roadmapQueryOf('?baseline=Avant+gel')).toBe('?baseline=Avant+gel');
    expect(roadmapQueryOf('?vue=projets')).toBe('');
    expect(withParam('?vue=frise', 'baseline', 'B')).toBe('?vue=frise&baseline=B');
    expect(withParam('?vue=frise&clos=1', 'clos', null)).toBe('?vue=frise');
  });

  it('l’échelle de la frise couvre les dates des projets et aujourd’hui, graduée en mois', () => {
    const today = new Date(Date.UTC(2026, 10, 20)); // 20 nov. 2026
    const scale = friseScaleOf(
      [roadmapProject({ plannedStart: '2026-01-12', plannedEnd: '2027-06-30' })],
      today,
      960,
      150,
      14,
    );
    expect(dayNumOf('2026-11-20')).toBe(scale.todayX > 0 ? dayNumOf('2026-11-20') : -1); // dayNumOf cohérent
    expect(scale.min).toBeLessThan(dayNumOf('2026-01-12'));
    expect(scale.max).toBeGreaterThan(dayNumOf('2027-06-30'));
    expect(scale.xOf('2026-01-12')).toBeGreaterThanOrEqual(scale.labelW);
    expect(scale.xOf('2027-06-30')).toBeGreaterThan(scale.xOf('2026-01-12'));
    expect(scale.todayX).toBe(scale.xOfDay(dayNumOf('2026-11-20')));
    // un début de mois dans le domaine
    expect(scale.months.length).toBeGreaterThan(10);
    expect(scale.months[0]).toBe(dayNumOf('2026-01-01'));
    // domaine vide : aujourd’hui ± 14 j
    const vide = friseScaleOf([], today);
    expect(vide.max - vide.min).toBe(28);
  });
});

// — Gates (L54) ————————————————————————————————————————————————————————————————

describe('portfolio-model : gates (GET /v1/portfolios/:clé/gates, L54)', () => {
  it('lit le tableau de passage : gate, revue, décision et critères', () => {
    const parsed = parseGates({
      rows: [
        {
          project: 'SAT1',
          name: 'Logiciel de vol',
          phase: 'cdr',
          phaseName: 'CDR',
          review: 'CDR',
          reviewPlannedOn: '2026-12-10',
          reviewHeldOn: null,
          decision: 'go',
          canAdvance: true,
          criteria: { total: 5, met: 5, manualPending: 0, automaticRemaining: 0 },
        },
        { project: 'X' },
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.rows).toHaveLength(2); // la ligne sans nom est gardée, avec un nom vide
    expect(parsed!.rows[0]).toMatchObject({
      project: 'SAT1',
      phaseName: 'CDR',
      decision: 'go',
      canAdvance: true,
      criteria: { total: 5, met: 5, manualPending: 0, automaticRemaining: 0 },
    });
    expect(parseGates(null)).toBeNull();
    expect(parseGates({ rows: 'x' })).toBeNull();
    expect(parseGates({ rows: [{ name: 'sans projet' }] })!.rows).toHaveLength(0);
    // décision illisible → null, dates illisibles → null
    const bad = parseGates({
      rows: [{ project: 'A', decision: 'bogus', reviewPlannedOn: '10/12/2026', canAdvance: 'oui' }],
    });
    expect(bad!.rows[0]).toMatchObject({
      decision: null,
      reviewPlannedOn: null,
      canAdvance: false,
    });
  });
});

// — MTA (L54) ——————————————————————————————————————————————————————————————————

describe('portfolio-model : tendance des jalons (GET /v1/portfolios/:clé/milestone-trend/:projet, L54)', () => {
  it('lit les séries MTA et calcule le glissement en jours', () => {
    const parsed = parseMilestoneTrend({
      series: [
        {
          phase: 'cdr',
          field: 'planned_end',
          points: [
            { at: '2026-11-20', planned: '2026-12-24' },
            { at: '2026-09-01', planned: '2026-12-10' },
          ],
        },
        { phase: 'pdr', field: 'review_planned_on', points: [{ at: 'x', planned: 'y' }] },
        { phase: 'inconnue', field: 'autre', points: [] },
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.series).toHaveLength(2); // champ inconnu écarté, points illisibles écartés
    const s = parsed!.series[0]!;
    expect(s.points.map((p) => p.at)).toEqual(['2026-09-01', '2026-11-20']); // triés par date de relevé
    expect(slipDaysOf(s)).toBe(14);
    expect(slipDaysOf(parsed!.series[1]!)).toBeNull(); // aucun point
    expect(parseMilestoneTrend(null)).toBeNull();
    expect(parseMilestoneTrend({})).toBeNull();
  });

  it('la géométrie du graphe MTA place les points et gradue les axes', () => {
    const g = mtaGeometryOf([
      {
        phase: 'cdr',
        field: 'planned_end',
        points: [
          { at: '2026-09-01', planned: '2026-12-10' },
          { at: '2026-11-20', planned: '2026-12-24' },
        ],
      },
    ]);
    expect(g).not.toBeNull();
    expect(g!.lines).toHaveLength(1);
    expect(g!.lines[0]!.points).toHaveLength(2);
    const [a, b] = g!.lines[0]!.points;
    expect(a!.x).toBeLessThan(b!.x); // le relevé le plus ancien à gauche
    expect(a!.y).toBeGreaterThan(b!.y); // la date prévue la plus tardive en haut (y inversé)
    expect(g!.xTicks.length).toBeGreaterThanOrEqual(2); // septembre à novembre
    expect(g!.yTicks).toHaveLength(4);
    expect(mtaGeometryOf([])).toBeNull();
    expect(mtaGeometryOf([{ phase: 'p', field: 'planned_end', points: [] }])).toBeNull();
    // domaine plat élargi de ± 7 j
    const plat = mtaGeometryOf([
      { phase: 'p', field: 'planned_end', points: [{ at: '2026-09-01', planned: '2026-12-10' }] },
    ]);
    expect(plat).not.toBeNull();
  });
});

// — Instantanés, comparaison et rétention (L55) ————————————————————————————————

describe('portfolio-model : instantanés (GET …/snapshots, L55)', () => {
  it('lit la liste : id, sorte, période, libellé, instant, auteur, projets ; sorte illisible = manuel', () => {
    const list = parseSnapshots([
      {
        id: 'a',
        kind: 'review',
        period: null,
        label: 'Revue',
        takenAt: '2026-12-12T14:00:00.000Z',
        takenBy: 'Pierre',
        projects: 5,
      },
      {
        id: 'b',
        kind: 'weekly',
        period: '2026-W48',
        label: '',
        takenAt: '2026-11-24T08:00:00.000Z',
        takenBy: 'système',
        projects: 4,
      },
      { id: 'c', kind: 'inconnue', takenAt: '2026-11-20T08:00:00.000Z' },
      { nom: 'sans id' },
    ]);
    expect(list).not.toBeNull();
    expect(list).toHaveLength(3);
    expect(list![0]).toMatchObject({ id: 'a', kind: 'review', label: 'Revue', projects: 5 });
    expect(list![2]).toMatchObject({
      id: 'c',
      kind: 'manual',
      period: null,
      label: '',
      takenBy: '',
      projects: 0,
    });
    expect(parseSnapshots({})).toBeNull();
  });

  it('lit le détail : lignes figées et totaux recalculés', () => {
    const detail = parseSnapshotDetail({
      id: 'a',
      kind: 'review',
      period: null,
      label: '',
      takenAt: '2026-12-12T14:00:00.000Z',
      takenBy: 'Pierre',
      projects: 2,
      lines: [
        {
          key: 'SAT1',
          name: 'Logiciel de vol',
          lifecycle: 'in_progress',
          health: 'attention',
          computedHealth: 'ok',
          overridden: true,
          declaredHealth: null,
          gap: false,
          phase: 'cdr',
          plannedEnd: '2027-06-30',
          nextReview: '2026-12-10',
          progress: 87,
          open: 30,
          late: 2,
          blocked: 0,
          maxRisk: 16,
        },
        {
          key: 'CRY1',
          name: 'Boîtier',
          lifecycle: 'in_progress',
          health: 'critical',
          computedHealth: 'critical',
          overridden: false,
          declaredHealth: 'attention',
          gap: true,
          phase: 'srr',
          plannedEnd: null,
          nextReview: null,
          progress: 41,
          open: 20,
          late: 3,
          blocked: 4,
          maxRisk: 20,
        },
      ],
      totals: {
        projects: 2,
        byHealth: { ok: 0, attention: 1, critical: 1 },
        late: 5,
        blocked: 4,
        open: 50,
        progress: 64,
      },
    });
    expect(detail).not.toBeNull();
    expect(detail!.lines).toHaveLength(2);
    expect(detail!.lines[0]!.plannedEnd).toBe('2027-06-30');
    expect(detail!.lines[1]!.plannedEnd).toBeNull(); // date illisible écartée
    expect(detail!.totals).toEqual({
      projects: 2,
      byHealth: { ok: 0, attention: 1, critical: 1 },
      late: 5,
      blocked: 4,
      open: 50,
      progress: 64,
    });
    expect(parseSnapshotDetail({ id: 'a' })).toBeNull(); // sans lignes
    expect(parseSnapshotDetail(null)).toBeNull();
  });

  it('lit la comparaison : from/to et écarts, dates validées, changements illisibles = « same »', () => {
    const cmp = parseSnapshotCompare({
      from: {
        id: 'a',
        kind: 'manual',
        period: null,
        label: '',
        takenAt: '2026-11-28T09:30:00.000Z',
        takenBy: 'Pierre',
        projects: 5,
      },
      to: {
        id: 'b',
        kind: 'review',
        period: null,
        label: '',
        takenAt: '2026-12-12T14:00:00.000Z',
        takenBy: 'Pierre',
        projects: 5,
      },
      changes: [
        {
          key: 'SAT1',
          name: 'SAT1',
          change: 'changed',
          health: { from: 'ok', to: 'attention' },
          phase: { from: 'cdr', to: 'cdr' },
          plannedEnd: { from: '2027-06-30', to: '2027-07-15' },
          late: { from: 0, to: 2 },
          progress: { from: 84, to: 87 },
        },
        {
          key: 'BSP1',
          name: 'BSP1',
          change: 'removed',
          health: { from: 'attention', to: null },
          phase: { from: null, to: null },
          plannedEnd: { from: 'nimp', to: null },
          late: { from: 0, to: null },
          progress: { from: 90, to: null },
        },
        {
          key: 'SOL1',
          name: 'SOL1',
          change: 'bizarre',
          health: { from: null, to: null },
          phase: { from: null, to: null },
          plannedEnd: { from: null, to: null },
          late: { from: null, to: null },
          progress: { from: null, to: null },
        },
      ],
    });
    expect(cmp).not.toBeNull();
    expect(cmp!.from.id).toBe('a');
    expect(cmp!.changes).toHaveLength(3);
    expect(cmp!.changes[0]!.plannedEnd).toEqual({ from: '2027-06-30', to: '2027-07-15' });
    expect(cmp!.changes[1]!.plannedEnd).toEqual({ from: null, to: null }); // « nimp » écarté
    expect(cmp!.changes[2]!.change).toBe('same');
    expect(visibleChangesOf(cmp!.changes).map((c) => c.key)).toEqual(['SAT1', 'BSP1']);
    expect(parseSnapshotCompare({ from: {}, to: {}, changes: [] })).toBeNull();
  });

  it('les paramètres d’adresse : `?id=` ouvre un instantané, `?a=&b=` distincts donnent la requête de comparaison', () => {
    expect(snapshotIdOf('?id=abc')).toBe('abc');
    expect(snapshotIdOf('')).toBeNull();
    expect(snapshotIdOf('?id=')).toBeNull();
    expect(compareQueryOf('?a=1&b=2')).toBe('?a=1&b=2');
    expect(compareQueryOf('?a=1&b=1')).toBeNull(); // identiques : pas de lecture
    expect(compareQueryOf('?a=1')).toBeNull();
    expect(compareQueryOf('')).toBeNull();
    expect(compareQueryOf('?a=1%20x&b=2')).toBe('?a=1+x&b=2'); // encodage
  });

  it('les corps d’écriture : instantané manuel, rétention bornée, revue (date valide, compte rendu tronqué)', () => {
    expect(snapshotTakeBodyOf('   ')).toEqual({ kind: 'manual' });
    expect(snapshotTakeBodyOf('  Avant comité  ')).toEqual({
      kind: 'manual',
      label: 'Avant comité',
    });
    expect(snapshotTakeBodyOf('x'.repeat(300)).label).toHaveLength(200);
    expect(retentionBodyOf(12, 120)).toEqual({ weeks: 12, reviewMonths: 120 });
    expect(retentionBodyOf(null, null)).toEqual({ weeks: null, reviewMonths: null });
    expect(retentionBodyOf(0, null)).toBeNull(); // bornes 1-520
    expect(retentionBodyOf(521, null)).toBeNull();
    expect(retentionBodyOf(null, 601)).toBeNull();
    expect(retentionBodyOf(12.5, null)).toBeNull(); // entier exigé
    expect(reviewCreateBodyOf('2026-12-12', '  CR  ')).toEqual({
      heldOn: '2026-12-12',
      summary: 'CR',
    });
    expect(reviewCreateBodyOf('2026-12-12', '   ')).toEqual({ heldOn: '2026-12-12' });
    expect(reviewCreateBodyOf('12/12/2026', '')).toBeNull();
    expect(reviewCreateBodyOf('2026-02-30', '')).toBeNull();
    expect(reviewCreateBodyOf('2026-13-01', '')).toBeNull();
    expect(reviewCreateBodyOf('2026-12-12', 'y'.repeat(5000))?.summary).toHaveLength(4000);
    expect(reviewHoldBodyOf()).toEqual({ state: 'held' });
    expect(reviewSummaryBodyOf('  CR  ')).toEqual({ summary: 'CR' });
  });

  it('lit les réglages PPM de rétention de l’organisation', () => {
    expect(
      readPpmRetention({ snapshotWeeklyRetentionWeeks: 12, snapshotReviewRetentionMonths: 120 }),
    ).toEqual({ weeks: 12, reviewMonths: 120 });
    expect(
      readPpmRetention({ snapshotWeeklyRetentionWeeks: 12, snapshotReviewRetentionMonths: null }),
    ).toEqual({ weeks: 12, reviewMonths: null });
    expect(readPpmRetention({})).toBeNull();
    expect(readPpmRetention('non')).toBeNull();
  });
});

describe('portfolio-model : revues et dossier (GET …/reviews, L55)', () => {
  it('lit la liste des revues ; état illisible = brouillon, date illisible écartée', () => {
    const list = parseReviews([
      {
        id: 'r1',
        heldOn: '2026-12-12',
        state: 'held',
        summary: 'CR',
        snapshotId: 's1',
        createdBy: 'Pierre',
        createdAt: '2026-12-12T14:00:00.000Z',
      },
      {
        id: 'r2',
        heldOn: 'bizarre',
        state: 'inconnu',
        summary: '',
        snapshotId: 's2',
        createdBy: 'Pierre',
        createdAt: '',
      },
    ]);
    expect(list).not.toBeNull();
    expect(list).toHaveLength(2);
    expect(list![0]).toMatchObject({ id: 'r1', state: 'held', snapshotId: 's1' });
    expect(list![1]).toMatchObject({ id: 'r2', state: 'draft', heldOn: '' });
    expect(parseReviews({})).toBeNull();
  });

  it('lit le dossier : revue + portefeuille + instantané figé', () => {
    const dossier = parseReviewDossier({
      review: {
        id: 'r1',
        heldOn: '2026-12-12',
        state: 'held',
        summary: 'CR',
        snapshotId: 's1',
        createdBy: 'Pierre',
        createdAt: '2026-12-12T14:00:00.000Z',
      },
      portfolio: { key: 'obs', name: 'Observation' },
      snapshot: {
        id: 's1',
        kind: 'review',
        period: null,
        label: '',
        takenAt: '2026-12-12T14:00:00.000Z',
        takenBy: 'Pierre',
        projects: 1,
        lines: [{ key: 'SAT1', name: 'SAT1', health: 'ok' }],
        totals: {},
      },
    });
    expect(dossier).not.toBeNull();
    expect(dossier!.portfolio).toEqual({ key: 'obs', name: 'Observation' });
    expect(dossier!.review.state).toBe('held');
    expect(dossier!.snapshot.lines).toHaveLength(1);
    expect(dossier!.snapshot.lines[0]!.health).toBe('ok');
    expect(parseReviewDossier({ review: {}, portfolio: {}, snapshot: {} })).toBeNull();
  });

  it('l’adresse du dossier : `reviewIdOf` lit le troisième segment de `/portefeuilles/:clé/revues/:id`', () => {
    expect(reviewIdOf('/portefeuilles/obs/revues/r1', 'obs')).toBe('r1');
    expect(reviewIdOf('/portefeuilles/obs/revues', 'obs')).toBeNull();
    expect(reviewIdOf('/portefeuilles/obs/revues/r1/extra', 'obs')).toBeNull();
    expect(reviewIdOf('/portefeuilles/obs/instantanes', 'obs')).toBeNull();
    expect(reviewIdOf('/portefeuilles/autre/revues/r1', 'obs')).toBeNull();
    expect(sectionOf('/portefeuilles/obs/revues/r1', 'obs')).toBe('revues');
    expect(sectionOf('/portefeuilles/obs/revues/r1/extra', 'obs')).toBeNull();
  });
});

describe('portfolio-model : suivi des actions (GET /v1/portfolios/:clé/actions, L56)', () => {
  it('lit les projets et les retards ; formes illisibles écartées, total nul', () => {
    const tracking = parseActions({
      projects: [
        { project: 'CRY1', open: 4, late: 2, closed: 7 },
        { project: 'SAT1', open: 3, late: 0, closed: 12 },
        { project: '', open: 1, late: 1, closed: 1 },
        'bizarre',
      ],
      overdue: [
        { key: 'CRY1-ACT-0007', project: 'CRY1', due: '2026-11-30', assignee: 'Léa' },
        { key: 'SAT1-ACT-0003', project: 'SAT1', due: 'bizarre', assignee: null },
        { key: '', project: 'SAT1', due: '2026-12-05', assignee: null },
      ],
    });
    expect(tracking).not.toBeNull();
    expect(tracking!.projects).toHaveLength(2);
    expect(tracking!.overdue).toHaveLength(2);
    expect(tracking!.overdue[1]).toMatchObject({ key: 'SAT1-ACT-0003', due: '', assignee: null });
    expect(parseActions({ projects: [] })).toBeNull();
    expect(parseActions({ projects: [], overdue: [] })).toEqual({ projects: [], overdue: [] });
    expect(actionTotalsOf(tracking!)).toEqual({ open: 7, late: 2, closed: 19 });
  });
});

describe('portfolio-model : décisions (GET/POST …/decisions, L56)', () => {
  const decision = (over: Partial<PortfolioDecision> = {}): PortfolioDecision => ({
    id: 'd1',
    project: 'CRY1',
    kind: 'change',
    rationale: 'Avenant',
    conditions: '',
    owner: null,
    dueOn: '2027-01-30',
    reviewId: null,
    costDelta: 45000,
    scheduleDeltaDays: 15,
    budgetCategory: 'opex',
    appliedAt: null,
    decidedBy: 'Pierre',
    decidedAt: '2026-12-18T10:00:00.000Z',
    proposedState: null,
    ...over,
  });

  it('lit le journal ; sorte illisible écartée, date illisible écartée', () => {
    const list = parseDecisions([
      decision(),
      decision({
        id: 'd2',
        kind: 'suspend',
        proposedState: 'on_hold',
        costDelta: null,
        budgetCategory: null,
        dueOn: 'bizarre',
      }),
      decision({ id: '', kind: 'stop' }),
      decision({ id: 'd3', kind: 'inconnu' as PortfolioDecision['kind'] }),
    ]);
    expect(list).not.toBeNull();
    expect(list).toHaveLength(2);
    expect(list![0]).toMatchObject({
      id: 'd1',
      kind: 'change',
      costDelta: 45000,
      budgetCategory: 'opex',
    });
    expect(list![1]).toMatchObject({
      id: 'd2',
      kind: 'suspend',
      proposedState: 'on_hold',
      dueOn: null,
    });
    expect(parseDecisions({})).toBeNull();
  });

  it('seul un changement chiffré avec catégorie est appliquable', () => {
    expect(isApplicableDecision(decision())).toBe(true);
    expect(isApplicableDecision(decision({ costDelta: null }))).toBe(false);
    expect(isApplicableDecision(decision({ budgetCategory: null }))).toBe(false);
    expect(
      isApplicableDecision(decision({ kind: 'suspend', costDelta: null, budgetCategory: null })),
    ).toBe(false);
  });

  it('la requête déduite de l’adresse : `?projet=` et `?sorte=` valides seulement', () => {
    expect(decisionsQueryOf('')).toBe('');
    expect(decisionsQueryOf('?projet=CRY1')).toBe('?project=CRY1');
    expect(decisionsQueryOf('?sorte=suspend')).toBe('?kind=suspend');
    expect(decisionsQueryOf('?sorte=inconnu')).toBe('');
    // seuls `projet` et `sorte` sont repris, dans cet ordre
    expect(decisionsQueryOf('?projet=CRY1&sorte=change&autre=1')).toBe('?project=CRY1&kind=change');
    expect(decisionsQueryOf('?sorte=change&projet=CRY1')).toBe('?project=CRY1&kind=change');
    expect(decisionsQueryOf('?projet=CRY1&sorte=change')).toBe('?project=CRY1&kind=change');
  });

  it('valide le corps de création comme l’API : motif obligatoire, bornes, catégorie exigée avec un coût', () => {
    const base = {
      project: 'CRY1',
      kind: 'change',
      rationale: 'Avenant fournisseur',
      conditions: '',
      owner: '',
      dueOn: '',
      costDelta: '45000',
      scheduleDeltaDays: '15',
      budgetCategory: 'opex',
    };
    expect(decisionCreateBodyOf(base)).toEqual({
      project: 'CRY1',
      kind: 'change',
      rationale: 'Avenant fournisseur',
      costDelta: 45000,
      scheduleDeltaDays: 15,
      budgetCategory: 'opex',
    });
    // virgule acceptée, champs facultatifs absents
    expect(
      decisionCreateBodyOf({
        ...base,
        costDelta: '-1,5',
        conditions: '  ',
        owner: ' Bruno ',
        dueOn: '2027-01-30',
      }),
    ).toEqual({
      project: 'CRY1',
      kind: 'change',
      rationale: 'Avenant fournisseur',
      owner: 'Bruno',
      dueOn: '2027-01-30',
      costDelta: -1.5,
      scheduleDeltaDays: 15,
      budgetCategory: 'opex',
    });
    // coût sans catégorie → refusé ; montant hors bornes → refusé ; délai non entier → refusé
    expect(decisionCreateBodyOf({ ...base, budgetCategory: '' })).toBeNull();
    expect(decisionCreateBodyOf({ ...base, costDelta: '2e9' })).toBeNull();
    expect(decisionCreateBodyOf({ ...base, scheduleDeltaDays: '1.5' })).toBeNull();
    // motif vide ou trop long, projet invalide, sorte inconnue, date invalide → refusés
    expect(decisionCreateBodyOf({ ...base, rationale: '   ' })).toBeNull();
    expect(decisionCreateBodyOf({ ...base, rationale: 'x'.repeat(2001) })).toBeNull();
    expect(decisionCreateBodyOf({ ...base, project: 'cry1' })).toBeNull();
    expect(decisionCreateBodyOf({ ...base, kind: 'inconnu' })).toBeNull();
    expect(decisionCreateBodyOf({ ...base, dueOn: '2027-02-30' })).toBeNull();
    // les champs chiffrés ne sont posés que pour un changement chiffré
    expect(
      decisionCreateBodyOf({
        ...base,
        kind: 'suspend',
        costDelta: '100',
        budgetCategory: 'opex',
        scheduleDeltaDays: '5',
      }),
    ).toEqual({ project: 'CRY1', kind: 'suspend', rationale: 'Avenant fournisseur' });
  });
});

describe('portfolio-model : dépendances (GET …/dependencies, POST …/propagate, L57)', () => {
  it('lit le graphe : projets, liens avec marge et criticité, matrice ; formes illisibles écartées', () => {
    const graph = parseDependencyGraph({
      projects: ['SAT1', 'CRY1', ''],
      links: [
        {
          id: 'l1',
          from: { key: 'SAT1-REQ-0001', project: 'SAT1' },
          to: { key: 'CRY1-REQ-0002', project: 'CRY1' },
          lagDays: 5,
          slackDays: 3,
          critical: false,
        },
        {
          id: 'l2',
          from: { key: 'SOL1-REQ-0001', project: 'SOL1' },
          to: { key: 'SAT1-REQ-0009', project: 'SAT1' },
          lagDays: 0,
          slackDays: 0,
          critical: true,
        },
        { id: '', from: { key: 'X', project: 'SAT1' }, to: { key: 'Y', project: 'CRY1' } },
        { id: 'l3', from: null, to: { key: 'Y', project: 'CRY1' }, slackDays: 'bizarre' },
      ],
      matrix: [
        { from: 'SAT1', to: 'CRY1', count: 1, critical: 0 },
        { from: '', to: 'CRY1', count: 1, critical: 0 },
      ],
    });
    expect(graph).not.toBeNull();
    expect(graph!.projects).toEqual(['SAT1', 'CRY1']);
    expect(graph!.links).toHaveLength(2);
    expect(graph!.links[1]).toMatchObject({ id: 'l2', slackDays: 0, critical: true });
    expect(graph!.matrix).toEqual([{ from: 'SAT1', to: 'CRY1', count: 1, critical: 0 }]);
    expect(parseDependencyGraph({ links: 'non' })).toBeNull();
    expect(parseDependencyGraph(null)).toBeNull();
    expect(dependencyCellOf(graph!, 'SAT1', 'CRY1')).toMatchObject({ count: 1 });
    expect(dependencyCellOf(graph!, 'CRY1', 'SAT1')).toBeNull();
  });

  it('lit la propagation : origine, glissement, impacts avec dates valides seulement', () => {
    const prop = parsePropagation({
      origin: 'SAT1-REQ-0001',
      shiftDays: 5,
      impacts: [
        {
          key: 'CRY1-REQ-0002',
          project: 'CRY1',
          shiftDays: 5,
          newStart: '2027-01-12',
          newEnd: '2027-02-02',
        },
        { key: 'SOL1-REQ-0004', project: 'SOL1', shiftDays: 2, newStart: 'bizarre', newEnd: null },
        { key: '', project: 'SOL1', shiftDays: 1 },
      ],
    });
    expect(prop).not.toBeNull();
    expect(prop!.impacts).toHaveLength(2);
    expect(prop!.impacts[1]).toMatchObject({ newStart: null, newEnd: null });
    expect(parsePropagation({ impacts: [] })).toBeNull();
  });

  it('valide les corps d’écriture comme l’API : tickets distincts, bornes entières', () => {
    expect(
      dependencyCreateBodyOf({ from: 'SAT1-REQ-0001', to: 'CRY1-REQ-0002', lagDays: '5' }),
    ).toEqual({ from: 'SAT1-REQ-0001', to: 'CRY1-REQ-0002', lagDays: 5 });
    expect(dependencyCreateBodyOf({ from: 'A-1', to: 'B-2', lagDays: '' })).toEqual({
      from: 'A-1',
      to: 'B-2',
      lagDays: 0,
    });
    expect(dependencyCreateBodyOf({ from: 'A-1', to: 'A-1', lagDays: '0' })).toBeNull();
    expect(dependencyCreateBodyOf({ from: 'A-1', to: 'B-2', lagDays: '366' })).toBeNull();
    expect(dependencyCreateBodyOf({ from: 'A-1', to: 'B-2', lagDays: '1.5' })).toBeNull();
    expect(propagateBodyOf({ ticket: 'SAT1-REQ-0001', shiftDays: '-10' })).toEqual({
      ticket: 'SAT1-REQ-0001',
      shiftDays: -10,
    });
    expect(propagateBodyOf({ ticket: ' ', shiftDays: '3' })).toBeNull();
    expect(propagateBodyOf({ ticket: 'SAT1-REQ-0001', shiftDays: '' })).toBeNull();
    expect(propagateBodyOf({ ticket: 'SAT1-REQ-0001', shiftDays: '400' })).toBeNull();
  });
});

describe('portfolio-model : objectifs (GET …/objectives, POST /v1/objectives, L57)', () => {
  it('lit le flux : objectifs, liens pondérés, projets sans objectif ; formes illisibles écartées', () => {
    const flow = parseObjectiveFlow({
      objectives: [
        { key: 'croissance', name: 'Croissance' },
        { key: '', name: 'ignoré' },
        { key: 'fiabilite' },
      ],
      projects: ['SAT1', ''],
      links: [
        { objective: 'croissance', project: 'SAT1', weight: 3 },
        { objective: 'fiabilite', project: '', weight: 1 },
        'bizarre',
      ],
      unlinked: ['SOL1', 42],
    });
    expect(flow).not.toBeNull();
    expect(flow!.objectives).toEqual([
      { key: 'croissance', name: 'Croissance' },
      { key: 'fiabilite', name: 'fiabilite' },
    ]);
    expect(flow!.projects).toEqual(['SAT1']);
    expect(flow!.links).toEqual([{ objective: 'croissance', project: 'SAT1', weight: 3 }]);
    expect(flow!.unlinked).toEqual(['SOL1']);
    expect(parseObjectiveFlow({ objectives: [] })).toBeNull();
  });

  it('valide les corps d’écriture comme l’API : clé d’objectif, clé de projet, poids positif borné', () => {
    expect(objectiveCreateBodyOf({ key: 'croissance', name: 'Croissance' })).toEqual({
      key: 'croissance',
      name: 'Croissance',
    });
    expect(objectiveCreateBodyOf({ key: 'Croissance', name: 'x' })).toBeNull();
    expect(objectiveCreateBodyOf({ key: 'c', name: 'x' })).toBeNull();
    expect(objectiveCreateBodyOf({ key: 'croissance', name: '  ' })).toBeNull();
    expect(objectiveLinkBodyOf({ project: 'CRY1', weight: '2,5' })).toEqual({
      project: 'CRY1',
      weight: 2.5,
    });
    expect(objectiveLinkBodyOf({ project: 'cry1', weight: '1' })).toBeNull();
    expect(objectiveLinkBodyOf({ project: 'CRY1', weight: '0' })).toBeNull();
    expect(objectiveLinkBodyOf({ project: 'CRY1', weight: '1001' })).toBeNull();
    expect(objectiveLinkBodyOf({ project: 'CRY1', weight: '' })).toBeNull();
  });
});

describe('portfolio-model : scoring versionné et classement (GET …/ranking, L57)', () => {
  it('lit le modèle et le classement ; direction et état normalisés, formes illisibles écartées', () => {
    const ranking = parseRanking({
      model: {
        id: 'm1',
        version: 2,
        createdAt: '2026-11-02T09:00:00.000Z',
        criteria: [
          {
            key: 'valeur',
            label: 'Valeur métier',
            weight: 3,
            scaleMin: 0,
            scaleMax: 10,
            direction: 'higher',
          },
          {
            key: 'risque',
            label: 'Risque',
            weight: 2,
            scaleMin: 0,
            scaleMax: 5,
            direction: 'bizarre',
          },
          { key: '', label: 'ignoré' },
        ],
      },
      requests: [
        {
          key: 'SAT1-DEM-0003',
          project: 'SAT1',
          title: 'Imageur',
          score: 86.67,
          completeness: 100,
          incomplete: false,
          contributions: [{ criterion: 'valeur', points: 60 }],
          converted: null,
          decisionDays: null,
        },
        {
          key: 'SOL1-DEM-0002',
          project: 'SOL1',
          title: 'Station',
          score: null,
          completeness: 0,
          incomplete: true,
          contributions: [],
          converted: 'refused',
          decisionDays: 30,
        },
        {
          key: 'CRY1-DEM-0001',
          project: 'CRY1',
          title: 'Coupure',
          score: 53.33,
          completeness: 50,
          incomplete: false,
          contributions: [],
          converted: 'inconnu',
          decisionDays: 'x',
        },
        { key: '', project: 'CRY1', title: 'ignorée' },
      ],
    });
    expect(ranking).not.toBeNull();
    expect(ranking!.model!.version).toBe(2);
    // direction illisible → higher
    expect(ranking!.model!.criteria[1]!.direction).toBe('higher');
    expect(ranking!.requests).toHaveLength(3);
    // état de conversion illisible et jours non numériques → null
    expect(ranking!.requests[2]).toMatchObject({ converted: null, decisionDays: null });
    expect(parseRanking({})).toBeNull();
    expect(parseRanking({ requests: [], model: null })).toEqual({ model: null, requests: [] });
  });

  it('la version se lit dans l’adresse : `?version=` entier positif seulement', () => {
    expect(versionOf('')).toBeNull();
    expect(versionOf('?version=2')).toBe(2);
    expect(versionOf('?version=0')).toBeNull();
    expect(versionOf('?version=-1')).toBeNull();
    expect(versionOf('?version=2.5')).toBeNull();
    expect(versionOf('?version=abc')).toBeNull();
    expect(rankingQueryOf('')).toBe('');
    expect(rankingQueryOf('?version=3')).toBe('?version=3');
    expect(rankingQueryOf('?version=abc&autre=1')).toBe('');
    expect(modelVersionsOf({ id: '', version: 3, criteria: [], createdAt: '' })).toEqual([1, 2, 3]);
    expect(modelVersionsOf({ id: '', version: 1, criteria: [], createdAt: '' })).toEqual([1]);
  });

  it('valide le corps de publication du modèle : lignes clé;libellé;poids;min;max;direction', () => {
    expect(
      modelBodyOf({ text: 'valeur;Valeur métier;3;0;10;higher\nrisque;Risque;2;0;5;lower' }),
    ).toEqual({
      criteria: [
        {
          key: 'valeur',
          label: 'Valeur métier',
          weight: 3,
          scaleMin: 0,
          scaleMax: 10,
          direction: 'higher',
        },
        { key: 'risque', label: 'Risque', weight: 2, scaleMin: 0, scaleMax: 5, direction: 'lower' },
      ],
    });
    // direction par défaut = higher ; virgule acceptée
    expect(modelBodyOf({ text: 'valeur;Valeur;3;0;10' })!.criteria[0]!.direction).toBe('higher');
    expect(modelBodyOf({ text: 'valeur;Valeur;3,5;0;10' })!.criteria[0]!.weight).toBe(3.5);
    // refusés : clé en double ou invalide, poids nul, max ≤ min, direction inconnue, 13 critères, texte vide
    expect(modelBodyOf({ text: 'a;A;1;0;1\na;A;1;0;1' })).toBeNull();
    expect(modelBodyOf({ text: 'a;A;0;0;1' })).toBeNull();
    expect(modelBodyOf({ text: 'a;A;1;2;1' })).toBeNull();
    expect(modelBodyOf({ text: 'a;A;1;0;1;sideways' })).toBeNull();
    expect(modelBodyOf({ text: 'A;A;1;0;1' })).toBeNull();
    expect(modelBodyOf({ text: '' })).toBeNull();
    expect(
      modelBodyOf({ text: Array.from({ length: 13 }, (_, i) => `c${i};C${i};1;0;1`).join('\n') }),
    ).toBeNull();
  });

  it('valide le corps de notation : critère du modèle, valeur dans son échelle', () => {
    const criteria = [
      {
        key: 'valeur',
        label: 'Valeur',
        weight: 3,
        scaleMin: 0,
        scaleMax: 10,
        direction: 'higher' as const,
      },
      {
        key: 'risque',
        label: 'Risque',
        weight: 2,
        scaleMin: 0,
        scaleMax: 5,
        direction: 'lower' as const,
      },
    ];
    expect(
      scoreBodyOf({ ticket: 'SAT1-DEM-0003', criterion: 'valeur', value: '8' }, criteria),
    ).toEqual({
      ticket: 'SAT1-DEM-0003',
      criterion: 'valeur',
      value: 8,
    });
    expect(
      scoreBodyOf({ ticket: 'SAT1-DEM-0003', criterion: 'valeur', value: '11' }, criteria),
    ).toBeNull();
    expect(
      scoreBodyOf({ ticket: 'SAT1-DEM-0003', criterion: 'inconnu', value: '1' }, criteria),
    ).toBeNull();
    expect(scoreBodyOf({ ticket: '', criterion: 'valeur', value: '1' }, criteria)).toBeNull();
    expect(
      scoreBodyOf({ ticket: 'SAT1-DEM-0003', criterion: 'valeur', value: 'abc' }, criteria),
    ).toBeNull();
  });
});

describe('portfolio-model : scénarios en lecture (GET …/scenarios, …/evaluate, L57)', () => {
  it('lit la liste ; `?id=` ouvre l’évaluation dans l’adresse', () => {
    const list = parseScenarioList([
      {
        id: 's1',
        name: 'Retard fournisseur',
        author: 'Pierre',
        createdAt: '2026-12-15T10:00:00.000Z',
        changeCount: 1,
      },
      { id: '', name: 'ignoré' },
      {
        id: 's2',
        name: 'Sans compteur',
        author: 'A',
        createdAt: '',
        changes: [{ kind: 'budget_delta', project: 'CRY1', amount: 1 }],
      },
      'bizarre',
    ]);
    expect(list).not.toBeNull();
    expect(list).toHaveLength(2);
    // repli sur la longueur de `changes` sans `changeCount`
    expect(list![1]!.changeCount).toBe(1);
    expect(parseScenarioList({})).toBeNull();
    expect(scenarioIdOf('')).toBeNull();
    expect(scenarioIdOf('?id=s1')).toBe('s1');
    expect(scenarioIdOf('?id=')).toBeNull();
  });

  it('lit l’évaluation : changements typés, glissements, charge et budget calculés', () => {
    const ev = parseScenarioEvaluation({
      scenario: {
        id: 's1',
        name: 'Retard',
        author: 'Pierre',
        createdAt: '2026-12-15T10:00:00.000Z',
        changes: [
          { kind: 'shift_ticket', ticket: 'CRY1-REQ-0002', shiftDays: 10 },
          {
            kind: 'allocate',
            team: 'bord',
            project: 'CRY1',
            from: '2027-01-01',
            to: 'bizarre',
            fte: 1,
          },
          {
            kind: 'allocate',
            team: 'bord',
            project: 'CRY1',
            from: '2027-01-01',
            to: '2027-03-01',
            fte: 1.5,
          },
          { kind: 'budget_delta', project: 'CRY1', amount: -12000 },
          { kind: 'inconnu' },
        ],
      },
      result: {
        shifts: [
          {
            ticket: 'CRY1-REQ-0002',
            shiftDays: 10,
            impacts: [
              {
                key: 'SOL1-REQ-0004',
                project: 'SOL1',
                shiftDays: 10,
                newStart: '2027-01-20',
                newEnd: null,
              },
            ],
          },
        ],
        capacity: [
          {
            team: 'bord',
            project: 'CRY1',
            periods: [
              {
                period: '2027-01',
                capacityMinutes: 9360,
                before: 7800,
                after: 8800,
                beforeLevel: 83,
                afterLevel: 94,
              },
            ],
          },
        ],
        budget: [
          {
            project: 'CRY1',
            budget: 500000,
            eacBefore: 480000,
            varianceBefore: 20000,
            varianceAfter: 8000,
            amount: -12000,
          },
        ],
      },
    });
    expect(ev).not.toBeNull();
    // l’« allocate » à date illisible et la sorte inconnue sont écartés
    expect(ev!.scenario.changes).toHaveLength(3);
    expect(ev!.scenario.changes[1]).toMatchObject({ kind: 'allocate', fte: 1.5 });
    expect(ev!.result.shifts[0]!.impacts[0]).toMatchObject({ key: 'SOL1-REQ-0004', newEnd: null });
    expect(ev!.result.capacity[0]!.periods[0]).toMatchObject({ beforeLevel: 83, afterLevel: 94 });
    expect(ev!.result.budget[0]).toMatchObject({ varianceAfter: 8000, amount: -12000 });
    expect(parseScenarioEvaluation({ scenario: {}, result: {} })).toBeNull();
  });
});

describe('portfolio-model : valeur acquise (GET …/earned-value, L57)', () => {
  it('lit les lignes : BAC/PV/EV/AC, CPI/SPI, quadrant normalisé', () => {
    const rows = parseEarnedValue({
      rows: [
        {
          project: 'SAT1',
          name: 'SAT1',
          bac: 800000,
          pv: 400000,
          ev: 696000,
          ac: 650000,
          cpi: 1.07,
          spi: 1.74,
          quadrant: 'on_track',
        },
        {
          project: 'BSP1',
          name: 'BSP',
          bac: 300000,
          pv: 0,
          ev: 0,
          ac: 0,
          cpi: null,
          spi: null,
          quadrant: 'bizarre',
        },
        { project: '', name: 'ignorée' },
      ],
    });
    expect(rows).not.toBeNull();
    expect(rows).toHaveLength(2);
    expect(rows![1]).toMatchObject({ cpi: null, spi: null, quadrant: 'unknown' });
    expect(parseEarnedValue({})).toBeNull();
    expect(parseEarnedValue({ rows: [] })).toEqual([]);
  });

  it('la géométrie du nuage CPI × SPI : domaine [0, 2], références à 1, points sans CPI/SPI exclus', () => {
    const rows = parseEarnedValue({
      rows: [
        {
          project: 'A',
          name: 'A',
          bac: 1,
          pv: 1,
          ev: 1,
          ac: 1,
          cpi: 0.5,
          spi: 1.5,
          quadrant: 'late_under_budget',
        },
        {
          project: 'B',
          name: 'B',
          bac: 1,
          pv: 1,
          ev: 1,
          ac: 1,
          cpi: null,
          spi: 1,
          quadrant: 'unknown',
        },
        {
          project: 'C',
          name: 'C',
          bac: 1,
          pv: 1,
          ev: 1,
          ac: 1,
          cpi: 5,
          spi: -2,
          quadrant: 'unknown',
        },
      ],
    })!;
    const geo = evChartGeometry(rows);
    expect(geo.points).toHaveLength(2); // B sans CPI exclu
    expect(geo.xOf(0)).toBe(geo.pad);
    expect(geo.xOf(2)).toBe(geo.width - geo.pad);
    expect(geo.xOf(5)).toBe(geo.width - geo.pad); // borné à 2
    expect(geo.yOf(2)).toBe(geo.pad);
    expect(geo.yOf(-2)).toBe(geo.height - geo.pad); // borné à 0
    expect(geo.points[1]).toMatchObject({ project: 'C' });
  });
});

describe('portfolio-model : demandes — conversion en projet et refus (POST /v1/requests/:ticket/convert|refuse, L58)', () => {
  it('convertBodyOf suit ConvertInput : clé en capitales, nom 1..100, gabarit facultatif en minuscules', () => {
    // la clé est mise en capitales avant validation, comme la v1
    expect(convertBodyOf({ project: 'nova2', name: 'Nouveau segment', template: '' })).toEqual({
      project: 'NOVA2',
      name: 'Nouveau segment',
    });
    expect(
      convertBodyOf({ project: 'NOVA2', name: 'Nouveau segment', template: 'spatial-project' }),
    ).toEqual({ project: 'NOVA2', name: 'Nouveau segment', template: 'spatial-project' });
    expect(convertBodyOf({ project: 'N', name: 'x', template: '' })).toBeNull(); // 1 caractère
    expect(convertBodyOf({ project: 'A234567890B', name: 'x', template: '' })).toBeNull(); // 11 caractères
    expect(convertBodyOf({ project: '1ABC', name: 'x', template: '' })).toBeNull(); // commence par un chiffre
    expect(convertBodyOf({ project: 'NOVA2!', name: 'x', template: '' })).toBeNull();
    expect(convertBodyOf({ project: 'NOVA2', name: '', template: '' })).toBeNull();
    expect(convertBodyOf({ project: 'NOVA2', name: 'x'.repeat(101), template: '' })).toBeNull();
    expect(convertBodyOf({ project: 'NOVA2', name: 'x', template: 'Spatial' })).toBeNull(); // capitale
    expect(convertBodyOf({ project: 'NOVA2', name: 'x', template: '-spatial' })).toBeNull();
  });

  it('refuseBodyOf suit RefuseInput : motif obligatoire, 1..2000 caractères', () => {
    expect(refuseBodyOf({ reason: '  Hors périmètre 2027  ' })).toEqual({
      reason: 'Hors périmètre 2027',
    });
    expect(refuseBodyOf({ reason: '' })).toBeNull();
    expect(refuseBodyOf({ reason: '   ' })).toBeNull();
    expect(refuseBodyOf({ reason: 'x'.repeat(2001) })).toBeNull();
  });

  it('parseRequestDecision lit la décision rendue (convertie avec projet, ou refusée avec motif)', () => {
    expect(
      parseRequestDecision({
        ticket: 'SAT1-DEM-0003',
        outcome: 'converted',
        project: 'NOVA2',
        template: 'spatial-project',
        reason: '',
      }),
    ).toEqual({
      ticket: 'SAT1-DEM-0003',
      outcome: 'converted',
      project: 'NOVA2',
      template: 'spatial-project',
      reason: '',
    });
    expect(
      parseRequestDecision({
        ticket: 'SAT1-DEM-0003',
        outcome: 'refused',
        project: null,
        template: null,
        reason: 'Hors périmètre',
      }),
    ).toMatchObject({ outcome: 'refused', reason: 'Hors périmètre' });
    expect(parseRequestDecision({ ticket: 'X', outcome: 'autre' })).toBeNull();
    expect(parseRequestDecision({ outcome: 'refused' })).toBeNull();
    expect(parseRequestDecision('non')).toBeNull();
  });
});

describe('portfolio-model : journal d’usage (GET /v1/portfolios/usage?days=…, L58)', () => {
  const raw = {
    rows: [
      { day: '2026-12-20', role: 'pmo', route: 'health', hits: 4 },
      { day: '2026-12-20', role: 'admin', route: 'list', hits: 1 },
      { day: '2026-12-19', role: 'pm', route: 'health', hits: 5 },
      { day: '2026-12-18', role: 'inconnu', route: 'route-inconnue', hits: 2 },
      { day: '', role: 'pm', route: 'list', hits: 1 }, // jour vide : ignoré
      { day: '2026-12-17', role: 'pm', route: 'list', hits: 'x' }, // hits non numérique : ignoré
    ],
  };

  it('parseUsageReport lit les lignes, avec repli des rôle/route inconnus', () => {
    const rows = parseUsageReport(raw)!;
    expect(rows).toHaveLength(4);
    expect(rows[3]).toEqual({ day: '2026-12-18', role: 'other', route: 'list', hits: 2 });
    expect(parseUsageReport({})).toBeNull();
    expect(parseUsageReport('non')).toBeNull();
  });

  it('joursOf lit `?jours=` (7, 30, 90, 365) et retombe sur 30 ; usageQueryOf rend toujours `?days=N` explicite', () => {
    expect(joursOf('')).toBe(30);
    expect(joursOf('?jours=7')).toBe(7);
    expect(joursOf('?jours=365')).toBe(365);
    expect(joursOf('?jours=13')).toBe(30); // hors liste
    expect(joursOf('?jours=abc')).toBe(30);
    expect(joursOf('?jours=7&onglet=journal-usage')).toBe(7);
    expect(usageQueryOf('')).toBe('?days=30');
    expect(usageQueryOf('?jours=90')).toBe('?days=90');
  });

  it('usageTotalsOf agrège par route et par jour trié ; usageChartGeometry rend une barre par jour', () => {
    const rows = parseUsageReport(raw)!;
    const totals = usageTotalsOf(rows);
    expect(totals.total).toBe(12);
    expect(totals.byRoute['health']).toBe(9);
    expect(totals.byRoute['list']).toBe(3);
    expect(totals.byRoute['summary']).toBe(0);
    expect(totals.byDay).toEqual([
      { day: '2026-12-18', hits: 2 },
      { day: '2026-12-19', hits: 5 },
      { day: '2026-12-20', hits: 5 },
    ]);
    const geo = usageChartGeometry(rows);
    expect(geo.bars).toHaveLength(3);
    expect(geo.bars[2]).toMatchObject({
      day: '2026-12-20',
      hits: 5,
      h: geo.height - 2 * geo.pad - 12,
    }); // le max en pleine hauteur
    expect(usageChartGeometry([]).bars).toHaveLength(0);
  });
});
