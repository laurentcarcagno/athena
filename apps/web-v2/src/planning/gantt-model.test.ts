import { describe, expect, it } from 'vitest';
import {
  GANTT_DEFAULT_ZOOM,
  barOf,
  baselineOf,
  boardColumnsOf,
  depthOf,
  durationLabelOf,
  filterScheduleOf,
  ganttAxisOf,
  ghostOf,
  matchesFilterOf,
  milestoneAtOf,
  projectVarianceOf,
  readBaselines,
  readCalendar,
  readSchedule,
  slackLabelOf,
  summaryBarOf,
  varianceLabelOf,
  withBaseline,
  withZoom,
  zoomOf,
  type GanttSchedule,
  type GanttTask,
  type PlanningFilterInput,
} from './gantt-model';

const task = (over: Partial<GanttTask>): GanttTask => ({
  key: 'ARI-TASK-0001',
  title: 'Tâche',
  parent: null,
  summary: false,
  milestone: false,
  scheduled: true,
  start: '2026-12-01',
  end: '2026-12-10',
  plannedStart: '2026-12-01',
  plannedEnd: '2026-12-10',
  duration: 8,
  moved: false,
  slack: 4,
  critical: false,
  progress: null,
  remaining: null,
  tracker: 'TASK',
  version: 1,
  status: { key: 'open', name: 'Ouvert', category: 'todo', color: null },
  assignee: null,
  baselineStart: null,
  baselineEnd: null,
  variance: null,
  ...over,
});

const SCHEDULE: GanttSchedule = {
  tasks: [
    task({
      key: 'ARI-TASK-0001',
      title: 'Parente',
      summary: true,
      critical: true,
      plannedStart: '2026-12-01',
      plannedEnd: '2026-12-20',
      slack: 0,
    }),
    task({
      key: 'ARI-TASK-0002',
      title: 'Enfant A',
      parent: 'ARI-TASK-0001',
      plannedStart: '2026-12-01',
      plannedEnd: '2026-12-08',
      critical: true,
      slack: 0,
      baselineStart: '2026-12-01',
      baselineEnd: '2026-12-05',
      variance: 3,
    }),
    task({
      key: 'ARI-MS-0001',
      title: 'Jalon',
      milestone: true,
      duration: 0,
      plannedStart: null,
      plannedEnd: '2026-12-20',
      slack: 0,
      critical: true,
    }),
    task({
      key: 'ARI-TASK-0003',
      title: 'Non planifiée',
      scheduled: false,
      start: null,
      end: null,
      plannedStart: null,
      plannedEnd: null,
      duration: 0,
      slack: null,
    }),
  ],
  links: [{ id: 'l1', from: 'ARI-TASK-0002', to: 'ARI-MS-0001', lag: 0 }],
  projectEnd: '2026-12-20',
  criticalPath: ['ARI-TASK-0002', 'ARI-MS-0001'],
  moved: 1,
  baseline: null,
};

describe('zoomOf / withZoom / baselineOf / withBaseline (paramètres du Gantt)', () => {
  it('le zoom par défaut est `semaines`, toute valeur inconnue y retombe', () => {
    expect(GANTT_DEFAULT_ZOOM).toBe('semaines');
    expect(zoomOf('?vue=gantt')).toBe('semaines');
    expect(zoomOf('?zoom=jours')).toBe('jours');
    expect(zoomOf('?zoom=mois')).toBe('mois');
    expect(zoomOf('?zoom=inconnu')).toBe('semaines');
    expect(withZoom('?vue=gantt', 'jours')).toBe('?vue=gantt&zoom=jours');
    expect(withZoom('?zoom=mois', 'semaines')).toBe('?zoom=semaines');
  });

  it('baseline se lit et se pose dans l’adresse, les autres paramètres conservés', () => {
    expect(baselineOf('?vue=gantt')).toBeNull();
    expect(baselineOf('?vue=gantt&baseline=CDR')).toBe('CDR');
    expect(withBaseline('?vue=gantt', 'CDR')).toBe('?vue=gantt&baseline=CDR');
    expect(withBaseline('?vue=gantt&baseline=CDR', null)).toBe('?vue=gantt');
  });
});

describe('readSchedule / readBaselines / readCalendar (lecteurs)', () => {
  it('lit le planning : tâches, liens, chemin critique, baseline', () => {
    const raw = {
      tasks: [
        {
          key: 'ARI-TASK-0002',
          title: 'Enfant A',
          parent: 'ARI-TASK-0001',
          summary: false,
          milestone: false,
          scheduled: true,
          start: '2026-12-01',
          end: '2026-12-08',
          plannedStart: '2026-12-01',
          plannedEnd: '2026-12-08',
          duration: 6,
          moved: true,
          slack: 0,
          critical: true,
          progress: 0.5,
          remaining: 2,
          tracker: 'TASK',
          version: 3,
          status: { key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
          assignee: 'u1',
          baselineStart: '2026-12-01',
          baselineEnd: '2026-12-05',
          variance: 3,
        },
      ],
      links: [{ id: 'l1', from: 'A', to: 'B', lag: 2 }],
      projectEnd: '2026-12-08',
      criticalPath: ['ARI-TASK-0002'],
      moved: 1,
      baseline: { name: 'CDR', createdAt: '2026-11-01T10:00:00.000Z' },
    };
    const read = readSchedule(raw);
    expect(read).not.toBeNull();
    expect(read!.tasks).toHaveLength(1);
    expect(read!.tasks[0]).toMatchObject({
      key: 'ARI-TASK-0002',
      parent: 'ARI-TASK-0001',
      critical: true,
      progress: 0.5,
      status: { key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
      baselineEnd: '2026-12-05',
      variance: 3,
    });
    expect(read!.links).toEqual([{ id: 'l1', from: 'A', to: 'B', lag: 2 }]);
    expect(read!.criticalPath).toEqual(['ARI-TASK-0002']);
    expect(read!.baseline).toEqual({ name: 'CDR', createdAt: '2026-11-01T10:00:00.000Z' });
    // formes illisibles
    expect(readSchedule(null)).toBeNull();
    expect(readSchedule({})).toBeNull();
    expect(readSchedule({ tasks: [{ title: 'sans clé' }] })!.tasks).toHaveLength(0);
  });

  it('lit les baselines et le calendrier', () => {
    expect(
      readBaselines([{ name: 'CDR', createdAt: '2026-11-01', tasks: 12 }, { nope: 1 }]),
    ).toEqual([{ name: 'CDR', createdAt: '2026-11-01', tasks: 12 }]);
    expect(readBaselines(null)).toBeNull();
    expect(
      readCalendar({ workDays: [1, 2, 3, 4, 5], holidays: [{ day: '2026-12-25', label: 'Noël' }] }),
    ).toEqual({
      workDays: [1, 2, 3, 4, 5],
      holidays: [{ day: '2026-12-25', label: 'Noël' }],
    });
    expect(readCalendar({})).toBeNull();
  });
});

describe('ganttAxisOf (échelle de temps)', () => {
  const tasks = SCHEDULE.tasks;

  it('le domaine couvre toutes les dates des tâches et le jour courant, avec une marge d’un jour', () => {
    const axis = ganttAxisOf(tasks, '2026-12-10', 'semaines');
    expect(axis.from).toBe('2026-11-30'); // 2026-12-01 moins un jour
    expect(axis.to).toBe('2026-12-21'); // 2026-12-20 plus un jour
    expect(axis.span).toBe(21);
    expect(axis.atOf('2026-11-30')).toBe(0);
    expect(axis.atOf('2026-12-01')).toBe(1);
    expect(axis.atOf('2026-12-21')).toBe(21);
    expect(axis.atOf('2026-12-20')).toBe(20);
    expect(axis.todayAt).toBe(10);
  });

  it('les graduations suivent le zoom : chaque jour, chaque lundi, chaque premier du mois', () => {
    const jours = ganttAxisOf(tasks, '2026-12-10', 'jours');
    expect(jours.ticks).toHaveLength(22); // un par jour du domaine
    const semaines = ganttAxisOf(tasks, '2026-12-10', 'semaines');
    // 2026-11-30 est un lundi
    expect(semaines.ticks.map((t) => t.date)).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
    ]);
    const mois = ganttAxisOf(tasks, '2026-12-10', 'mois');
    expect(mois.ticks.map((t) => t.date)).toEqual(['2026-11-30', '2026-12-01']);
  });

  it('une échelle sans tâche contient toujours aujourd’hui (domaine d’un jour autour)', () => {
    const axis = ganttAxisOf([], '2026-12-10', 'jours');
    expect(axis.span).toBe(2); // veille → lendemain
    expect(axis.todayAt).toBe(1);
    expect(ganttAxisOf([], 'pas-une-date', 'jours').todayAt).toBeNull();
  });
});

describe('barres, fantômes, jalons, profondeurs', () => {
  const axis = ganttAxisOf(SCHEDULE.tasks, '2026-12-10', 'semaines');

  it('la barre va du début planifié à la fin planifiée incluse (fin + 1 jour)', () => {
    const bar = barOf(SCHEDULE.tasks[1]!, axis); // 2026-12-01 → 2026-12-08
    expect(bar).not.toBeNull();
    // domaine 2026-11-30 → 2026-12-21, 21 jours ; 12-01 = rang 1, 12-08 = rang 8, fin incluse = 9
    expect(bar!.x).toBeCloseTo((1 / 21) * 100, 5);
    expect(bar!.w).toBeCloseTo((9 / 21) * 100 - (1 / 21) * 100, 5);
  });

  it('pas de barre pour un jalon, une tâche non planifiée ou une parente', () => {
    expect(barOf(SCHEDULE.tasks[2]!, axis)).toBeNull(); // jalon
    expect(barOf(SCHEDULE.tasks[3]!, axis)).toBeNull(); // non planifiée
    expect(barOf(SCHEDULE.tasks[0]!, axis)).toBeNull(); // parente
    expect(milestoneAtOf(SCHEDULE.tasks[2]!, axis)).toBeCloseTo((20 / 21) * 100, 5);
    expect(milestoneAtOf(SCHEDULE.tasks[1]!, axis)).toBeNull();
  });

  it('le fantôme de baseline et la barre parente (depuis les enfants)', () => {
    const ghost = ghostOf(SCHEDULE.tasks[1]!, axis); // baseline 12-01 → 12-05
    expect(ghost).not.toBeNull();
    expect(ghost!.x).toBeCloseTo((1 / 21) * 100, 5);
    expect(ghost!.w).toBeCloseTo((6 / 21) * 100 - (1 / 21) * 100, 5);
    expect(ghostOf(SCHEDULE.tasks[0]!, axis)).toBeNull(); // pas de baseline sur la parente
    const summary = summaryBarOf(SCHEDULE.tasks[0]!, SCHEDULE.tasks, axis);
    expect(summary).not.toBeNull(); // enfant 12-01 → 12-08, fin incluse rang 9
    expect(summary!.x).toBeCloseTo((1 / 21) * 100, 5);
    expect(summary!.w).toBeCloseTo((8 / 21) * 100, 5);
  });

  it('la profondeur hiérarchique sert au retrait de la ligne', () => {
    const byKey = new Map(SCHEDULE.tasks.map((t) => [t.key, t]));
    expect(depthOf(SCHEDULE.tasks[0]!, byKey)).toBe(0);
    expect(depthOf(SCHEDULE.tasks[1]!, byKey)).toBe(1);
  });
});

describe('écarts et libellés', () => {
  it('l’écart du projet est celui de la tâche qui termine le projet', () => {
    const withVar = {
      ...SCHEDULE,
      tasks: SCHEDULE.tasks.map((t) => (t.key === 'ARI-MS-0001' ? { ...t, variance: 3 } : t)),
    };
    expect(projectVarianceOf(withVar)).toBe(3);
    expect(projectVarianceOf(SCHEDULE)).toBe(3); // la tâche de fin a variance 3 via enfant ? non : max des écarts
    expect(
      projectVarianceOf({
        ...SCHEDULE,
        tasks: SCHEDULE.tasks.map((t) => ({ ...t, variance: null })),
      }),
    ).toBeNull();
  });

  it('libellés de durée, marge et écart', () => {
    expect(durationLabelOf(SCHEDULE.tasks[1]!)).toBe('8 j');
    expect(durationLabelOf(SCHEDULE.tasks[2]!)).toBe('—'); // jalon
    expect(durationLabelOf(SCHEDULE.tasks[3]!)).toBe('—'); // non planifiée
    expect(slackLabelOf(SCHEDULE.tasks[1]!)).toBe('0 j');
    expect(slackLabelOf(SCHEDULE.tasks[3]!)).toBe('—');
    expect(varianceLabelOf(3)).toBe('+3 j');
    expect(varianceLabelOf(-2)).toBe('-2 j');
    expect(varianceLabelOf(0)).toBe('0 j');
    expect(varianceLabelOf(null)).toBeNull();
  });
});

describe('filtres du périmètre (L46 : communs au Gantt, au Board et à la Liste)', () => {
  const base: PlanningFilterInput = {
    q: '',
    filtre: null,
    moi: false,
    me: 'admin.dev',
    today: '2026-12-15',
  };

  it('sans filtre, le planning est rendu tel quel (même référence)', () => {
    expect(filterScheduleOf(SCHEDULE, base)).toBe(SCHEDULE);
  });

  it('le texte cherche la clé ou le titre, insensible à la casse', () => {
    expect(matchesFilterOf(SCHEDULE.tasks[1]!, { ...base, q: 'enfant a' })).toBe(true);
    expect(matchesFilterOf(SCHEDULE.tasks[1]!, { ...base, q: 'ARI-TASK-0002' })).toBe(true);
    expect(matchesFilterOf(SCHEDULE.tasks[1]!, { ...base, q: 'jalon' })).toBe(false);
  });

  it('« en retard » : échéance passée et statut non terminé ; « critique » ; « jalons » ; « à moi »', () => {
    const late = task({
      key: 'ARI-TASK-0010',
      end: '2026-12-10',
      status: { key: 'open', name: 'Ouvert', category: 'todo', color: null },
    });
    const lateDone = {
      ...late,
      status: { key: 'done', name: 'Fait', category: 'done', color: null },
    };
    const future = { ...late, key: 'ARI-TASK-0011', end: '2026-12-20' };
    expect(matchesFilterOf(late, { ...base, filtre: 'retard' })).toBe(true);
    expect(matchesFilterOf(lateDone, { ...base, filtre: 'retard' })).toBe(false);
    expect(matchesFilterOf(future, { ...base, filtre: 'retard' })).toBe(false);
    expect(matchesFilterOf(SCHEDULE.tasks[0]!, { ...base, filtre: 'critique' })).toBe(true);
    expect(matchesFilterOf(SCHEDULE.tasks[3]!, { ...base, filtre: 'critique' })).toBe(false);
    expect(matchesFilterOf(SCHEDULE.tasks[2]!, { ...base, filtre: 'jalons' })).toBe(true);
    expect(matchesFilterOf(SCHEDULE.tasks[1]!, { ...base, filtre: 'jalons' })).toBe(false);
    const mine = task({ key: 'ARI-TASK-0012', assignee: 'admin.dev' });
    expect(matchesFilterOf(mine, { ...base, moi: true })).toBe(true);
    expect(matchesFilterOf(SCHEDULE.tasks[1]!, { ...base, moi: true })).toBe(false);
  });

  it('filterScheduleOf garde les parents des tâches retenues et fait tomber les liens coupés', () => {
    const shown = filterScheduleOf(SCHEDULE, { ...base, q: 'enfant a' });
    // l’enfant retenu entraîne sa parente
    expect(shown.tasks.map((t) => t.key)).toEqual(['ARI-TASK-0001', 'ARI-TASK-0002']);
    // le lien vers le jalon (non retenu) tombe
    expect(shown.links).toEqual([]);
    const all = filterScheduleOf(SCHEDULE, { ...base, q: 'rien ne correspond' });
    expect(all.tasks).toEqual([]);
    expect(all.links).toEqual([]);
    // le résumé du projet (fin prévue, écart) n’est pas filtré
    expect(all.projectEnd).toBe('2026-12-20');
  });
});

describe('boardColumnsOf (vue Board du planning, L46)', () => {
  it('groupe les tâches planifiées non parentes par catégorie, dans l’ordre todo, en cours, terminé puis les autres', () => {
    const tasks = [
      task({ key: 'A', status: { key: 'done', name: 'Fait', category: 'done', color: null } }),
      task({ key: 'B', status: { key: 'open', name: 'Ouvert', category: 'todo', color: null } }),
      task({ key: 'C', parent: 'P', summary: true }), // parente : écartée
      task({ key: 'D', scheduled: false }), // non planifiée : écartée
      task({
        key: 'E',
        status: { key: 'wip', name: 'En cours', category: 'in_progress', color: null },
      }),
      task({ key: 'F', status: { key: 'x', name: 'Spécial', category: 'custom', color: null } }),
      task({ key: 'G', status: { key: 'open2', name: 'Ouvert 2', category: 'todo', color: null } }),
    ];
    const columns = boardColumnsOf(tasks);
    expect(columns.map((c) => c.category)).toEqual(['todo', 'in_progress', 'done', 'custom']);
    expect(columns[0]!.tasks.map((t) => t.key)).toEqual(['B', 'G']);
    expect(columns[2]!.tasks.map((t) => t.key)).toEqual(['A']);
  });

  it('une catégorie connue sans tâche n’apparaît pas', () => {
    expect(boardColumnsOf([task({ key: 'A' })])).toEqual([
      { category: 'todo', tasks: [expect.objectContaining({ key: 'A' })] },
    ]);
    expect(boardColumnsOf([])).toEqual([]);
  });
});
