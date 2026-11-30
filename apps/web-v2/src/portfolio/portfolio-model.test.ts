import { describe, expect, it } from 'vitest';
import {
  filterOf,
  HEALTH_RANK,
  isMajor,
  majorsByProjectOf,
  majorRisksOf,
  parseAlerts,
  parseHealthTable,
  parsePortfolioSummaries,
  parsePortfolioSummary,
  parseTrend,
  rowsOf,
  sectionOf,
  trendOf,
  type HealthRow,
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
