import { describe, expect, it } from 'vitest';
import {
  addWorkingDays,
  alignToWorkingDay,
  critiqueOf,
  daysFromDelta,
  lagOf,
  linkTargetsOf,
  moveChangeOf,
  precedesBodyOf,
  readApplyResult,
  restorePlanOf,
  saisieOf,
  stretchChangeOf,
  withCritique,
  workCalOf,
  wouldCycle,
} from './gantt-edit-model';
import type { GanttTask } from './gantt-model';

/** Calendrier lun-ven, 25 décembre férié (comme le stub). */
const cal = workCalOf({
  workDays: [1, 2, 3, 4, 5],
  holidays: [{ day: '2026-12-25', label: 'Noël' }],
});

const task = (over: Partial<GanttTask>): GanttTask => ({
  key: 'ARI-TASK-0001',
  title: 'Tâche',
  parent: null,
  summary: false,
  milestone: false,
  scheduled: true,
  start: '2026-12-01',
  end: '2026-12-08',
  plannedStart: '2026-12-01',
  plannedEnd: '2026-12-08',
  duration: 6,
  moved: false,
  slack: 2,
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

describe('gantt-edit-model : calendrier ouvré (miroir du serveur)', () => {
  it('addWorkingDays compte les jours ouvrés, en avant et en arrière, fériés déduits', () => {
    // 2026-12-01 est un mardi ; +5 j ouvrés = mardi 2026-12-08
    expect(addWorkingDays(cal, '2026-12-01', 5)).toBe('2026-12-08');
    // vendredi + 1 = lundi suivant
    expect(addWorkingDays(cal, '2026-12-04', 1)).toBe('2026-12-07');
    // -1 depuis lundi = vendredi précédent
    expect(addWorkingDays(cal, '2026-12-07', -1)).toBe('2026-12-04');
    // férié : jeudi 24 → vendredi 25 férié → lundi 28
    expect(addWorkingDays(cal, '2026-12-24', 1)).toBe('2026-12-28');
    // 0 rend la date telle quelle
    expect(addWorkingDays(cal, '2026-12-25', 0)).toBe('2026-12-25');
  });

  it('alignToWorkingDay ramène sur le jour ouvré suivant', () => {
    expect(alignToWorkingDay(cal, '2026-12-05')).toBe('2026-12-07'); // samedi → lundi
    expect(alignToWorkingDay(cal, '2026-12-25')).toBe('2026-12-28'); // férié vendredi → lundi
    expect(alignToWorkingDay(cal, '2026-12-01')).toBe('2026-12-01');
  });

  it('workCalOf retombe sur lun-ven sans férié sans calendrier lu', () => {
    const def = workCalOf(null);
    expect(addWorkingDays(def, '2026-12-04', 1)).toBe('2026-12-07');
  });
});

describe('gantt-edit-model : adresse `critique`', () => {
  it('allumée par défaut, `critique=0` l’éteint, les autres paramètres sont conservés', () => {
    expect(critiqueOf('')).toBe(true);
    expect(critiqueOf('?vue=gantt&zoom=mois')).toBe(true);
    expect(critiqueOf('?critique=0')).toBe(false);
    expect(critiqueOf('?critique=1')).toBe(true);
    expect(withCritique('?vue=gantt&zoom=mois', false)).toBe('?vue=gantt&zoom=mois&critique=0');
    expect(withCritique('?vue=gantt&critique=0', true)).toBe('?vue=gantt');
  });
});

describe('gantt-edit-model : lecture des écritures', () => {
  it('readApplyResult lit { moved, keys, batch }', () => {
    expect(readApplyResult({ moved: 3, keys: ['A-1', 'A-2'], batch: 'b1' })).toEqual({
      moved: 3,
      keys: ['A-1', 'A-2'],
      batch: 'b1',
    });
    expect(readApplyResult({ moved: 0, keys: [], batch: null })).toEqual({
      moved: 0,
      keys: [],
      batch: null,
    });
    expect(readApplyResult(null)).toBeNull();
    expect(readApplyResult({ moved: 'x' })).toEqual({ moved: 0, keys: [], batch: null });
  });

  it('precedesBodyOf porte le type « précède » et le décalage', () => {
    expect(precedesBodyOf('ARI-MS-0004', 2)).toEqual({
      to: 'ARI-MS-0004',
      type: 'precedes',
      lagDays: 2,
    });
  });

  it('lagOf n’accepte qu’un entier de -365 à 365', () => {
    expect(lagOf('0')).toBe(0);
    expect(lagOf('-3')).toBe(-3);
    expect(lagOf('365')).toBe(365);
    expect(lagOf('366')).toBeNull();
    expect(lagOf('1.5')).toBeNull();
    expect(lagOf('abc')).toBeNull();
  });
});

describe('gantt-edit-model : glisser → changement', () => {
  it('daysFromDelta traduit des pixels en jours selon la largeur d’un jour du zoom', () => {
    expect(daysFromDelta(24, 8)).toBe(3);
    expect(daysFromDelta(-17, 8)).toBe(-2);
    expect(daysFromDelta(100, 0)).toBe(0); // largeur illisible : aucun déplacement
  });

  it('moveChangeOf déplace par le début (durée conservée), un jalon par sa date', () => {
    expect(moveChangeOf(task({}), 3, cal)).toEqual({ start: '2026-12-04' }); // +3 j ouvrés depuis le 1er déc
    expect(
      moveChangeOf(
        task({ milestone: true, start: null, plannedStart: null, plannedEnd: '2026-12-18' }),
        1,
        cal,
      ),
    ).toEqual({
      due: '2026-12-21',
    });
    expect(moveChangeOf(task({}), 0, cal)).toBeNull();
    expect(
      moveChangeOf(task({ scheduled: false, plannedStart: null, plannedEnd: null }), 2, cal),
    ).toBeNull();
  });

  it('stretchChangeOf change la fin, et refuse une fin avant le début', () => {
    expect(stretchChangeOf(task({}), 2, cal)).toEqual({ due: '2026-12-10' });
    // reculer de 10 j depuis le 8 déc donnerait le 24 nov < début 1er déc : refusé côté client
    expect(stretchChangeOf(task({}), -10, cal)).toBeNull();
    expect(stretchChangeOf(task({}), 0, cal)).toBeNull();
  });
});

describe('gantt-edit-model : lier et cycle', () => {
  const links = [
    { id: 'l1', from: 'A-1', to: 'A-2', lag: 0 },
    { id: 'l2', from: 'A-2', to: 'A-3', lag: 0 },
  ];

  it('wouldCycle détecte un cycle direct ou transitif', () => {
    expect(wouldCycle(links, 'A-1', 'A-2')).toBe(false);
    expect(wouldCycle(links, 'A-3', 'A-1')).toBe(true); // A-1 atteint A-3 en suivant les liens
    expect(wouldCycle(links, 'A-2', 'A-1')).toBe(true);
    expect(wouldCycle(links, 'A-1', 'A-1')).toBe(true); // soi-même
  });

  it('linkTargetsOf exclut soi-même, les non planifiées et les cibles cycliques', () => {
    const tasks = [
      task({ key: 'A-1', scheduled: true }),
      task({ key: 'A-2', scheduled: true }),
      task({ key: 'A-3', scheduled: true }),
      task({ key: 'A-4', scheduled: false, plannedStart: null, plannedEnd: null }),
    ];
    // lier A-3 à… : A-1 et A-2 créeraient un cycle (A-3 ← A-2 ← A-1), A-4 n'est pas planifiée
    expect(linkTargetsOf(tasks, links, 'A-3').map((t) => t.key)).toEqual([]);
    // lier A-1 à… : A-2 et A-3 sont atteignables sans cycle, A-4 non planifiée
    expect(linkTargetsOf(tasks, links, 'A-1').map((t) => t.key)).toEqual(['A-2', 'A-3']);
  });
});

describe('gantt-edit-model : annulation d’une replanification', () => {
  it('restorePlanOf rend les dates saisies d’avant : début, ou date du jalon', () => {
    const before = saisieOf([
      task({ key: 'A-1', start: '2026-12-01', end: '2026-12-08' }),
      task({
        key: 'A-MS',
        milestone: true,
        start: null,
        end: '2026-12-18',
        plannedStart: null,
        plannedEnd: '2026-12-18',
      }),
    ]);
    expect(restorePlanOf(['A-1', 'A-MS', 'INCONNUE'], before)).toEqual([
      { key: 'A-1', change: { start: '2026-12-01' } },
      { key: 'A-MS', change: { due: '2026-12-18' } },
    ]);
    expect(restorePlanOf([], before)).toEqual([]);
  });
});
