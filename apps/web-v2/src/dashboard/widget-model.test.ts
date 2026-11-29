import { describe, expect, it } from 'vitest';
import type { Hit } from '@athena/web-core';
import {
  activityTextOf,
  chartHrefOf,
  dayLabelOf,
  dueDateOf,
  fieldOf,
  flowAreaOf,
  formOf,
  indicatorTilesOf,
  milestonesOf,
  nextReleaseOf,
  partsOf,
  partsOfTracker,
  projectMilestonesOf,
  projectsParamOf,
  readActivity,
  readApprovals,
  readCapacity,
  readDash,
  readFinance,
  readFlow,
  readKpis,
  readOverview,
  readPhaseStatus,
  readPipelines,
  readPlatformStatus,
  readPortfolioHealth,
  readPortfolioRoadmap,
  readQuality,
  readReleases,
  readRiskMatrix,
  readVelocity,
  riskBandOf,
  riskCellOf,
  rowsOfHits,
  sumTotalsOf,
  upcomingMilestonesOf,
  velocityBarsOf,
  type ActivityEntry,
} from './widget-model';
import type { Widget } from './dashboard-model';
import { fr } from '../i18n/fr';

const hit = (over: Partial<Hit> = {}): Hit => ({
  key: 'ARI-BUG-0001',
  project: 'ARI',
  tracker: 'BUG',
  title: 'Crash au démarrage',
  status: 'open',
  statusName: 'Ouvert',
  statusColor: 'blue',
  category: 'todo',
  values: {},
  version: 1,
  updatedAt: '2026-11-24T10:00:00.000Z',
  ...over,
});

describe('widget-model : liste et échéances', () => {
  it('dueDateOf lit la date la plus tardive des valeurs (rôle sémantique dueDate)', () => {
    expect(dueDateOf(hit({ values: { title: 'x', echeance: '2026-12-10' } }))).toBe('2026-12-10');
    expect(dueDateOf(hit({ values: { debut: '2026-11-01', echeance: '2026-12-10' } }))).toBe(
      '2026-12-10',
    );
    expect(dueDateOf(hit({ values: { severity: 3, title: 'x' } }))).toBeNull();
    expect(dueDateOf(hit({ values: { note: 'pas une date' } }))).toBeNull();
  });

  it('rowsOfHits garde l’ordre de la recherche et expose statut et échéance', () => {
    const rows = rowsOfHits([hit(), hit({ key: 'ARI-TSK-0002', values: { due: '2026-11-20' } })]);
    expect(rows.map((r) => r.key)).toEqual(['ARI-BUG-0001', 'ARI-TSK-0002']);
    expect(rows[1]!.due).toBe('2026-11-20');
    expect(rows[0]!.statusName).toBe('Ouvert');
  });

  it('dayLabelOf : échéance en jours relatifs (J-2, aujourd’hui, J+3), sinon temps écoulé', () => {
    const now = Date.parse('2026-11-26T12:00:00Z');
    const labels = {
      today: fr.dashboard.card.due.today,
      late: fr.dashboard.card.due.late,
      in: fr.dashboard.card.due.in,
      ago: () => 'il y a 2 h',
    };
    const row = (due?: string) => ({
      key: 'ARI-BUG-0001',
      project: 'ARI',
      title: 't',
      statusKey: 'open',
      statusName: 'Ouvert',
      statusColor: null,
      ...(due ? { due } : {}),
      updatedAt: '2026-11-26T10:00:00.000Z',
    });
    expect(dayLabelOf(row('2026-11-24'), now, labels)).toBe('J-2');
    expect(dayLabelOf(row('2026-11-26'), now, labels)).toBe('aujourd’hui');
    expect(dayLabelOf(row('2026-11-29'), now, labels)).toBe('J+3');
    expect(dayLabelOf(row(), now, labels)).toBe('il y a 2 h');
  });
});

describe('widget-model : graphique (anneau, barres, indicateur)', () => {
  const w: Widget = {
    id: 'c1',
    kind: 'chart',
    query: 'category != done ORDER BY updated desc',
    field: 'status',
    form: 'donut',
  };

  it('formOf et fieldOf : indicateur chiffré par défaut, `status` par défaut', () => {
    expect(formOf({ id: 'x', kind: 'chart' })).toBe('count');
    expect(formOf({ id: 'x', kind: 'chart', form: 'bars' })).toBe('bars');
    expect(fieldOf({ id: 'x', kind: 'chart' })).toBe('status');
  });

  it('partsOf : buckets + « autres », parts de 100, rangs de couleur 1 à 8 bouclés', () => {
    const parts = partsOf({
      field: 'status',
      total: 12,
      buckets: [
        { value: 'open', label: 'Ouvert', count: 7 },
        { value: 'review', label: 'En revue', count: 5 },
      ],
      others: 0,
    });
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ key: 'open', count: 7, slot: 1 });
    expect(parts[0]!.share).toBeCloseTo((7 / 12) * 100);
    const withOthers = partsOf({
      field: 'status',
      total: 13,
      buckets: [{ value: 'open', label: 'Ouvert', count: 7 }],
      others: 6,
    });
    expect(withOthers[1]).toMatchObject({ key: '', count: 6, slot: 2 });
  });

  it('chartHrefOf : la source de la carte, restreinte à une valeur du champ quand une part est donnée', () => {
    const scope = {};
    expect(chartHrefOf(w, scope, 'ada')).toBe(
      `/recherche?atql=${encodeURIComponent('category != done ORDER BY updated desc')}`,
    );
    const one = chartHrefOf(w, scope, 'ada', 'open');
    const atql = new URL(`http://x${one}`).searchParams.get('atql')!;
    expect(atql).toContain('status = open');
    expect(atql).toContain('ORDER BY updated desc');
    // en projet : la recherche du projet
    expect(chartHrefOf(w, { project: 'ARI' }, 'ada', 'open')).toContain('/p/ARI/recherche?atql=');
  });
});

describe('widget-model : activité', () => {
  it('readActivity lit le fil, écarte les lignes illisibles, vaut null sinon', () => {
    const feed = readActivity({
      items: [
        {
          id: '1',
          kind: 'created',
          at: '2026-11-26T10:00:00.000Z',
          key: 'ARI-BUG-0001',
          tracker: 'BUG',
          actor: 'a',
          actorName: 'Alice',
          fields: [],
          from: null,
          to: null,
        },
        {
          id: '2',
          kind: 'transition',
          at: '2026-11-26T09:00:00.000Z',
          key: 'ARI-BUG-0002',
          tracker: 'BUG',
          actor: 'b',
          actorName: 'Bruno',
          fields: [],
          from: 'Ouvert',
          to: 'En revue',
        },
        { nope: true },
      ],
      next: 'x',
      people: [],
    });
    expect(feed).not.toBeNull();
    expect(feed!.items).toHaveLength(2);
    expect(feed!.next).toBe('x');
    expect(readActivity({})).toBeNull();
    expect(readActivity(null)).toBeNull();
  });

  it('activityTextOf : une phrase par genre, dans la langue de l’interface', () => {
    const L = fr.dashboard.card.activity;
    const base: ActivityEntry = {
      id: '1',
      kind: 'updated',
      at: '',
      key: 'ARI-BUG-0001',
      tracker: 'BUG',
      actorName: 'Alice',
      fields: ['severity', 'title'],
      from: null,
      to: null,
    };
    expect(activityTextOf({ ...base, kind: 'created' }, L)).toBe('Alice a ouvert ARI-BUG-0001');
    expect(activityTextOf(base, L)).toBe('Alice a modifié 2 champs de ARI-BUG-0001');
    expect(activityTextOf({ ...base, kind: 'transition', from: 'Ouvert', to: 'En revue' }, L)).toBe(
      'Alice a passé ARI-BUG-0001 de « Ouvert » à « En revue »',
    );
    expect(activityTextOf({ ...base, kind: 'comment' }, L)).toBe('Alice a commenté ARI-BUG-0001');
  });
});

describe('widget-model : périmètre', () => {
  it('projectsParamOf : les projets de la carte, sinon celui de la portée', () => {
    expect(projectsParamOf({ id: 'a', kind: 'search', projects: ['ARI', 'NOVA'] }, {})).toBe(
      'ARI,NOVA',
    );
    expect(projectsParamOf({ id: 'a', kind: 'search' }, { project: 'ARI' })).toBe('');
    expect(projectsParamOf({ id: 'a', kind: 'chart', project: 'ARI' }, {})).toBe('ARI');
  });
});

describe('widget-model : cartes de pilotage (L37)', () => {
  it('readApprovals ne garde que les lignes nommées (projet + clé)', () => {
    expect(
      readApprovals({
        items: [
          { project: 'ARI', key: 'ARI-BUG-0001', tracker: 'BUG', step: 'Revue QA' },
          { project: '', key: 'X' },
          'non',
        ],
      }),
    ).toEqual({
      items: [{ project: 'ARI', key: 'ARI-BUG-0001', tracker: 'BUG', step: 'Revue QA' }],
    });
    expect(readApprovals({})).toBeNull();
  });

  it('readKpis lit le projet, l’avancement, la santé et le sprint', () => {
    const k = readKpis({
      project: {
        key: 'ARI',
        name: 'Ariane',
        createdAt: '2026-01-01T00:00:00Z',
        members: 4,
        managers: ['pm'],
      },
      progress: { total: 10, done: 4, inProgress: 3, todo: 3, percent: 40 },
      late: 1,
      blocked: 2,
      dueSoon: 3,
      open: 6,
      workload: [{ assignee: 'ada', count: 2 }],
      velocity: { average: 5, forecast: 6, sprints: 3 },
      sprint: {
        id: 's1',
        name: 'S1',
        endsOn: '2026-12-01',
        items: 5,
        doneItems: 2,
        totalPoints: 10,
        donePoints: 4,
        percent: 40,
        daysLeft: 3,
      },
      health: { state: 'attention', reasons: ['retards'] },
    });
    expect(k).not.toBeNull();
    expect(k!.progress.percent).toBe(40);
    expect(k!.health.state).toBe('attention');
    expect(k!.sprint!.daysLeft).toBe(3);
    expect(readKpis({ project: {} })).toBeNull();
  });

  it('readOverview + partsOfTracker répartissent par catégorie de statut', () => {
    const o = readOverview({
      trackers: [
        {
          key: 'BUG',
          name: 'Anomalies',
          artifacts: 5,
          statuses: [
            { category: 'todo', count: 2 },
            { category: 'in_progress', count: 1 },
            { category: 'done', count: 2 },
          ],
        },
      ],
    });
    expect(o!.trackers[0]!.artifacts).toBe(5);
    expect(partsOfTracker(o!.trackers[0]!).map((x) => x.value)).toEqual([2, 1, 2]);
    expect(readOverview({ trackers: 'non' })).toBeNull();
  });

  it('readFlow + flowAreaOf : le polygone d’une couche borne le flux', () => {
    const days = readFlow([
      { date: '2026-11-25', todo: 1, in_progress: 1, done: 1 },
      { date: '2026-11-26', todo: 2, in_progress: 1, done: 2 },
    ]);
    expect(days).toHaveLength(2);
    const area = flowAreaOf(days!, 2);
    expect(area.split(' ').length).toBe(4); // 2 points aller + 2 retour
    expect(readFlow('non')).toBeNull();
  });

  it('readDash + indicatorTilesOf : ouverts = à faire + en cours, variation depuis le premier jour', () => {
    const dash = readDash({ byCategory: { todo: 3, in_progress: 2, done: 5 } })!;
    const flow = readFlow([
      { date: '2026-11-19', todo: 4, in_progress: 1, done: 2 },
      { date: '2026-11-26', todo: 3, in_progress: 2, done: 5 },
    ])!;
    const tiles = indicatorTilesOf(dash, flow);
    expect(tiles.map((t) => [t.key, t.value, t.delta])).toEqual([
      ['open', 5, 0],
      ['inProgress', 2, 1],
      ['done', 5, 3],
    ]);
    expect(indicatorTilesOf(dash, null)[0]!.delta).toBeNull();
  });

  it('readVelocity + velocityBarsOf : derniers sprints avec du mouvement', () => {
    const v = readVelocity({
      sprints: [
        { sprint: 'S1', committed: 0, completed: 0 },
        { sprint: 'S2', committed: 5, completed: 4 },
        { sprint: 'S3', committed: 6, completed: 6 },
      ],
      average: 5,
      forecast: 5,
    })!;
    expect(velocityBarsOf(v).map((s) => s.sprint)).toEqual(['S2', 'S3']);
    expect(readVelocity({})).toBeNull();
  });

  it('readReleases + nextReleaseOf : prochaine version non publiée, jours restants, retard de rythme', () => {
    const releases = readReleases([
      {
        id: 'r1',
        name: 'v1',
        startsOn: '2026-11-01',
        endsOn: '2026-11-10',
        state: 'released',
        items: 2,
        doneItems: 2,
        totalPoints: 4,
        donePoints: 4,
        progress: 1,
      },
      {
        id: 'r2',
        name: 'v2',
        startsOn: '2026-11-20',
        endsOn: '2026-11-30',
        state: 'planned',
        items: 4,
        doneItems: 1,
        totalPoints: 8,
        donePoints: 1,
        progress: 0.125,
      },
    ])!;
    const now = Date.parse('2026-11-26T12:00:00Z');
    const next = nextReleaseOf(releases, now)!;
    expect(next.release.name).toBe('v2');
    expect(next.daysLeft).toBe(4);
    expect(next.late).toBe(true);
    expect(nextReleaseOf([], now)).toBeNull();
  });

  it('readPipelines + readQuality : dépôts avec exécutions, mesures qualité', () => {
    const p = readPipelines({
      configured: true,
      successRate: 80,
      running: true,
      repos: [
        {
          repo: 'ariane',
          successRate: 80,
          running: false,
          last: 'success',
          runs: [
            { id: 1, state: 'failed', ref: 'main', url: 'https://x/1' },
            { id: 2, state: 'running', ref: 'main' },
          ],
        },
      ],
    })!;
    expect(p.repos[0]!.runs).toHaveLength(1); // sans url, l’exécution est écartée
    expect(readPipelines({})).toBeNull();
    const q = readQuality({
      connected: true,
      provider: 'sonar',
      measures: {
        gate: 'passed',
        coverage: 91,
        bugs: 1,
        vulnerabilities: 0,
        smells: 3,
        debtMinutes: null,
        analyzedAt: null,
      },
    })!;
    expect(q.measures!.coverage).toBe(91);
    expect(readQuality(null)).toBeNull();
  });

  it('readFinance + sumTotalsOf : totaux du projet et du portefeuille', () => {
    const f = readFinance({
      project: 'ARI',
      lines: [
        {
          category: 'dev',
          budget: 100,
          committed: 80,
          actual: 70,
          forecast: 90,
          eac: 95,
          variance: -5,
        },
      ],
      totals: { budget: 100, committed: 80, actual: 70, forecast: 90, eac: 95, variance: -5 },
      alerts: [],
      curve: [],
    })!;
    expect(f.totals.eac).toBe(95);
    expect(
      sumTotalsOf([
        f,
        { ...f, totals: { budget: 50, committed: 0, actual: 0, forecast: 0, eac: 0, variance: 0 } },
      ]).budget,
    ).toBe(150);
    expect(readFinance({})).toBeNull();
  });

  it('readCapacity : équipes, cellules et goulots', () => {
    const c = readCapacity({
      periods: [],
      teams: [
        {
          team: 't1',
          name: 'Plateforme',
          cells: [
            { period: '2026-W48', capacityMinutes: 2400, freeMinutes: 600, level: 'overload' },
          ],
        },
      ],
      bottlenecks: [
        {
          team: 't1',
          name: 'Plateforme',
          period: '2026-W48',
          saturationPercent: 75,
          projects: [{ project: 'ARI', minutes: 1800 }],
        },
      ],
    })!;
    expect(c.teams[0]!.cells[0]!.level).toBe('overload');
    expect(readCapacity({})).toBeNull();
  });

  it('readPhaseStatus : phase en cours, revue et critères', () => {
    const s = readPhaseStatus({
      templateKey: 'space-software',
      phaseCheck: {
        key: 'pdr',
        name: 'PDR',
        review: 'PDR',
        next: 'CDR',
        canAdvance: false,
        criteria: [
          { label: 'RID clos', stage: 'exit', manual: false, met: true },
          { label: 'Revue tenue', stage: 'exit', manual: true, met: false },
        ],
      },
      phases: [
        {
          key: 'pdr',
          name: 'PDR',
          review: 'pdr',
          offTemplate: false,
          record: { reviewPlannedOn: '2026-12-01', reviewHeldOn: null },
        },
      ],
    })!;
    expect(s.phaseCheck!.criteria).toHaveLength(2);
    expect(readPhaseStatus(null)).toBeNull();
  });

  it('readPortfolioHealth : tuiles et lignes de santé', () => {
    const h = readPortfolioHealth({
      portfolio: { key: 'spatial', name: 'Spatial', projects: 1 },
      rows: [
        {
          key: 'LUMEN',
          name: 'Lumen',
          health: 'attention',
          overridden: true,
          progress: 55,
          open: 3,
          late: 1,
          blocked: 0,
          dueSoon: 0,
          maxRisk: 12,
        },
      ],
      totals: {
        projects: 1,
        byHealth: { ok: 0, attention: 1, critical: 0 },
        gaps: 1,
        late: 1,
        blocked: 0,
        open: 3,
        progress: 55,
      },
      hiddenByState: 0,
    })!;
    expect(h.rows[0]!.health).toBe('attention');
    expect(h.totals.byHealth.attention).toBe(1);
    expect(readPortfolioHealth({ rows: 'non' })).toBeNull();
  });

  it('readPortfolioRoadmap + milestonesOf + upcomingMilestonesOf : jalons triés, retards signalés', () => {
    const r = readPortfolioRoadmap({
      projects: [
        {
          key: 'LUMEN',
          phases: [
            {
              name: 'PDR',
              review: 'pdr',
              offTemplate: false,
              reviewPlannedOn: '2026-12-01',
              reviewHeldOn: null,
              heldLate: false,
            },
          ],
          releases: [{ name: 'v1', endsOn: '2026-11-30', state: 'planned' }],
        },
      ],
    })!;
    const ms = milestonesOf(r.projects);
    expect(ms.map((m) => m.kind).sort()).toEqual(['release', 'review']);
    const now = Date.parse('2026-11-26T12:00:00Z');
    expect(upcomingMilestonesOf(ms, now)).toHaveLength(2);
    expect(upcomingMilestonesOf(ms, now, 1)).toHaveLength(0); // hors de la fenêtre d’un jour
    const past = upcomingMilestonesOf(
      [
        {
          project: 'LUMEN',
          kind: 'release',
          label: 'v0',
          planned: '2026-11-01',
          actual: null,
          late: false,
        },
      ],
      now,
    );
    expect(past[0]!.late).toBe(true);
  });

  it('projectMilestonesOf : versions + revues d’un projet, triées par date', () => {
    const ms = projectMilestonesOf(
      readReleases([
        {
          id: 'r1',
          name: 'v2',
          startsOn: '2026-11-20',
          endsOn: '2999-11-30',
          state: 'planned',
          items: 1,
          doneItems: 0,
          totalPoints: 1,
          donePoints: 0,
          progress: 0,
        },
      ])!,
      readPhaseStatus({
        templateKey: 'x',
        phaseCheck: null,
        phases: [
          {
            key: 'p',
            name: 'P',
            review: 'srr',
            offTemplate: false,
            record: { reviewPlannedOn: '2999-10-01', reviewHeldOn: null },
          },
        ],
      })!,
      'ARI',
    );
    expect(ms.map((m) => m.label)).toEqual(['SRR', 'v2']);
  });

  it('readRiskMatrix + riskBandOf + riskCellOf : bandes et compte des cellules', () => {
    const m = readRiskMatrix({
      cells: [{ probability: 5, impact: 4, count: 2 }],
      top: [{ key: 'ARI-RSK-0001', project: 'ARI', probability: 5, impact: 4, criticality: 20 }],
      total: 2,
    })!;
    expect(riskCellOf(m, 5, 4)).toBe(2);
    expect(riskCellOf(m, 1, 1)).toBe(0);
    expect(riskBandOf(20)).toBe('critical');
    expect(riskBandOf(10)).toBe('high');
    expect(riskBandOf(5)).toBe('moderate');
    expect(riskBandOf(4)).toBe('low');
    expect(readRiskMatrix({})).toBeNull();
  });

  it('readPlatformStatus : compteurs de la plateforme', () => {
    const s = readPlatformStatus({
      history: { pending: 3, oldestMinutes: 42, reconcileErrors: 1 },
      webhooks: { failed: 2, late: 1 },
      plugins: { installed: 4, disabled: 1 },
      tokens: { expiring: 2 },
    })!;
    expect(s.history.pending).toBe(3);
    expect(s.plugins.disabled).toBe(1);
    expect(readPlatformStatus({})).toBeNull();
  });
});
