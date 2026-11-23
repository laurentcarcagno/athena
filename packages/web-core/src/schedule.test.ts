import { describe, expect, it } from 'vitest';
import {
  AXIS_MIN_DAYS,
  axisOf,
  dayNumber,
  filterSchedule,
  isoOf,
  nonWorkingRuns,
  shiftTo,
  VIRTUALIZE_ABOVE,
  visibleWindow,
  wbsOrder,
  weekdayOf,
  workingPredicate,
  xOf,
  type ScheduleData,
  type ScheduleTask,
} from './schedule';

const task = (key: string, over: Partial<ScheduleTask> = {}): ScheduleTask => ({
  key,
  title: `Tâche ${key}`,
  tracker: 'TSK',
  parent: null,
  summary: false,
  milestone: false,
  scheduled: true,
  start: null,
  end: null,
  plannedStart: null,
  plannedEnd: null,
  duration: 1,
  moved: false,
  slack: null,
  critical: false,
  progress: null,
  remaining: null,
  version: 1,
  status: { key: 'open', name: 'Ouvert', category: 'todo', color: null },
  assignee: null,
  ...over,
});

describe('jours et semaines', () => {
  it('convertit entre date ISO et numéro de jour', () => {
    expect(dayNumber('1970-01-01')).toBe(0);
    expect(isoOf(dayNumber('2026-11-23'))).toBe('2026-11-23');
    expect(isoOf(dayNumber('2028-02-29') + 1)).toBe('2028-03-01');
  });

  it('donne le jour ISO (1 = lundi … 7 = dimanche)', () => {
    expect(weekdayOf(dayNumber('1970-01-01'))).toBe(4);
    expect(weekdayOf(dayNumber('2026-11-23'))).toBe(1);
    expect(weekdayOf(dayNumber('2026-11-29'))).toBe(7);
    expect(weekdayOf(dayNumber('1969-12-31'))).toBe(3);
  });

  it('jours ouvrés : semaine par défaut du lundi au vendredi, jours fériés exclus', () => {
    const ordinary = workingPredicate(null);
    expect(ordinary(dayNumber('2026-11-23'))).toBe(true);
    expect(ordinary(dayNumber('2026-11-28'))).toBe(false);
    const withHoliday = workingPredicate({
      workDays: [1, 2, 3, 4],
      holidays: [{ day: '2026-11-24', label: 'Férié' }],
    });
    expect(withHoliday(dayNumber('2026-11-24'))).toBe(false);
    expect(withHoliday(dayNumber('2026-11-27'))).toBe(false);
    expect(withHoliday(dayNumber('2026-11-25'))).toBe(true);
  });

  it('décale vers le jour ouvré le plus proche, vers l’avant ou vers l’arrière', () => {
    const working = workingPredicate(null);
    expect(shiftTo(working, '2026-11-27', 1)).toBe('2026-11-30');
    expect(shiftTo(working, '2026-11-30', -1)).toBe('2026-11-27');
    expect(shiftTo(working, '2026-11-23', 0)).toBe('2026-11-23');
    expect(shiftTo(() => false, '2026-11-23', 1)).toBe(isoOf(dayNumber('2026-11-23') + 1 + 3660));
  });
});

describe('hiérarchie WBS', () => {
  it('range chaque tâche sous son parent, les racines dans l’ordre reçu', () => {
    const rows = wbsOrder([
      task('B'),
      task('A1', { parent: 'A' }),
      task('A'),
      task('A1a', { parent: 'A1' }),
      task('Z', { parent: 'inconnu' }),
    ]);
    expect(rows.map((r) => [r.task.key, r.depth])).toEqual([
      ['B', 0],
      ['A', 0],
      ['A1', 1],
      ['A1a', 2],
      ['Z', 0],
    ]);
  });

  it('ne boucle pas sur un cycle de parents', () => {
    const rows = wbsOrder([task('A', { parent: 'B' }), task('B', { parent: 'A' })]);
    expect(rows).toEqual([]);
  });
});

describe('axe du temps', () => {
  it('prend la marge avant et après, et au moins trois semaines', () => {
    expect(axisOf([task('A')], 20)).toBeNull();
    const axis = axisOf([task('A', { plannedStart: '2026-11-23', plannedEnd: '2026-11-25' })], 20)!;
    expect(axis.first).toBe(dayNumber('2026-11-23') - 2);
    expect(axis.days).toBe(AXIS_MIN_DAYS);
    expect(axis.width).toBe(AXIS_MIN_DAYS * 20);
    const long = axisOf([task('A', { plannedStart: '2026-01-01', plannedEnd: '2026-12-31' })], 20)!;
    expect(long.days).toBe(dayNumber('2026-12-31') + 6 - (dayNumber('2026-01-01') - 2) + 1);
  });

  it('compte les dates de la baseline dans l’étendue', () => {
    const axis = axisOf(
      [
        task('A', {
          plannedStart: '2026-11-23',
          plannedEnd: '2026-11-24',
          baselineStart: '2026-10-01',
          baselineEnd: '2026-12-31',
        }),
      ],
      10,
    )!;
    expect(axis.first).toBe(dayNumber('2026-10-01') - 2);
  });

  it('la largeur d’un jour vient de l’appelant, jamais de la logique', () => {
    const t = [task('A', { plannedStart: '2026-11-23', plannedEnd: '2026-11-24' })];
    const narrow = axisOf(t, 8)!;
    const wide = axisOf(t, 16)!;
    expect(xOf(wide, '2026-11-30')).toBe(2 * xOf(narrow, '2026-11-30'));
    expect(xOf(narrow, '2026-11-23')).toBe(2 * 8);
  });

  it('fusionne les jours non ouvrés contigus', () => {
    const axis = axisOf([task('A', { plannedStart: '2026-11-23', plannedEnd: '2026-11-27' })], 10)!;
    // L'axe commence le samedi 21 novembre : trois week-ends, de deux jours chacun.
    expect(nonWorkingRuns(axis, workingPredicate(null))).toEqual([
      [0, 2],
      [7, 2],
      [14, 2],
    ]);
  });
});

describe('fenêtre de lignes', () => {
  it('dessine tout quand les lignes sont peu nombreuses', () => {
    expect(visibleWindow(VIRTUALIZE_ABOVE, 5000, 400, 32)).toEqual({
      from: 0,
      to: VIRTUALIZE_ABOVE,
    });
  });

  it('au-delà, dessine le défilement plus une marge, selon la hauteur de ligne donnée', () => {
    expect(visibleWindow(500, 3200, 320, 32, 8)).toEqual({ from: 92, to: 118 });
    expect(visibleWindow(500, 4000, 400, 40, 8)).toEqual({ from: 92, to: 118 });
    expect(visibleWindow(500, 0, 320, 32, 8)).toEqual({ from: 0, to: 18 });
    expect(visibleWindow(500, 15900, 320, 32, 8)).toEqual({ from: 488, to: 500 });
  });

  it('une hauteur de ligne nulle dessine tout plutôt que de diviser par zéro', () => {
    expect(visibleWindow(500, 100, 300, 0)).toEqual({ from: 0, to: 500 });
  });
});

describe('filtre du planning', () => {
  const data: ScheduleData = {
    tasks: [
      task('P', { summary: true, title: 'Phase 1' }),
      task('P1', {
        parent: 'P',
        title: 'Spécifier',
        critical: true,
        end: '2026-11-01',
        assignee: 'alice',
      }),
      task('P2', {
        parent: 'P',
        title: 'Réaliser',
        end: '2026-11-01',
        status: { key: 'done', name: 'Fait', category: 'done', color: null },
      }),
      task('J1', { milestone: true, title: 'Jalon' }),
    ],
    links: [
      { id: 'l1', from: 'P1', to: 'P2', lag: 0 },
      { id: 'l2', from: 'P2', to: 'J1', lag: 0 },
    ],
    projectEnd: null,
    criticalPath: ['P1'],
    moved: 0,
  };
  const filter = (f: Parameters<typeof filterSchedule>[1]['f'], q = '') =>
    filterSchedule(data, { q, f, me: 'alice', today: '2026-11-23' });

  it('sans texte ni critère, renvoie les données telles quelles', () => {
    expect(filter('all')).toBe(data);
  });

  it('garde les parents des tâches retenues et fait tomber les liens orphelins', () => {
    const critical = filter('critical');
    expect(critical.tasks.map((t) => t.key)).toEqual(['P', 'P1']);
    expect(critical.links).toEqual([]);
  });

  it('retard : fin passée et pas terminé', () => {
    expect(filter('late').tasks.map((t) => t.key)).toEqual(['P', 'P1']);
  });

  it('jalons, mes tâches et texte (clé ou titre, sans casse)', () => {
    expect(filter('milestones').tasks.map((t) => t.key)).toEqual(['J1']);
    expect(filter('mine').tasks.map((t) => t.key)).toEqual(['P', 'P1']);
    expect(filter('all', 'RÉALISER').tasks.map((t) => t.key)).toEqual(['P', 'P2']);
    expect(filter('all', 'j1').tasks.map((t) => t.key)).toEqual(['J1']);
    expect(filterSchedule(data, { q: '', f: 'mine', me: '', today: '2026-11-23' }).tasks).toEqual(
      [],
    );
  });
});
