import { describe, expect, it } from 'vitest';
import {
  activeSprintOf,
  afterForMove,
  BACKLOG_ATQL,
  burndownGeometry,
  backlogSearchHref,
  buildSprintInput,
  closeBodyOf,
  lastRemainingOf,
  maxOfBurndown,
  plannedSprintsOf,
  rankBodyOf,
  readBacklog,
  readBurndown,
  readSprint,
  readSprints,
  sprintTicketTone,
  SPRINT_STATE_PILL,
  type BacklogItem,
} from './backlog-model';

const item = (key: string, extra: Partial<BacklogItem> = {}): BacklogItem => ({
  key,
  tracker: 'TASK',
  title: `Titre ${key}`,
  status: 'open',
  statusName: 'Ouvert',
  statusColor: 'blue',
  category: 'todo',
  points: 3,
  assignee: 'alice',
  version: 1,
  ...extra,
});

describe('backlog-model : lecteurs', () => {
  it('readBacklog lit { items } et ignore les lignes illisibles', () => {
    const read = readBacklog({
      items: [
        {
          key: 'ARI-TASK-0001',
          tracker: 'TASK',
          title: 'Un',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: null,
          category: 'todo',
          points: 2,
          assignee: null,
          version: 4,
        },
        { title: 'sans clé' },
        'non',
      ],
    });
    expect(read).toHaveLength(1);
    expect(read![0]).toMatchObject({
      key: 'ARI-TASK-0001',
      points: 2,
      version: 4,
      statusColor: null,
    });
    expect(readBacklog({})).toBeNull();
    expect(readBacklog(null)).toBeNull();
  });

  it('readSprints lit la liste et ne garde que les états connus', () => {
    const rows = readSprints([
      {
        id: 's1',
        name: 'Sprint 1',
        goal: '',
        state: 'active',
        startsOn: '2026-11-24',
        endsOn: '2026-12-05',
      },
      { id: 's2', name: 'Sprint 2', goal: 'g', state: 'planned', startsOn: null, endsOn: null },
      { id: 's3', name: 'Bizarre', state: 'weird' },
    ]);
    expect(rows).toHaveLength(2);
    expect(activeSprintOf(rows!)?.id).toBe('s1');
    expect(plannedSprintsOf(rows!).map((r) => r.id)).toEqual(['s2']);
    expect(readSprints({})).toBeNull();
  });

  it('readSprint lit la vue avec ses tickets et ses totaux', () => {
    const view = readSprint({
      id: 's1',
      name: 'Sprint 1',
      goal: 'Livrer',
      state: 'active',
      startsOn: '2026-11-24',
      endsOn: '2026-12-05',
      items: [
        {
          key: 'ARI-TASK-0001',
          status: 'done',
          statusName: 'Fini',
          done: true,
          title: 'Un',
          points: 3,
        },
        {
          key: 'ARI-TASK-0002',
          status: 'open',
          statusName: 'Ouvert',
          done: false,
          title: 'Deux',
          points: 5,
        },
      ],
      totalPoints: 8,
      donePoints: 3,
    });
    expect(view).toMatchObject({ id: 's1', state: 'active', totalPoints: 8, donePoints: 3 });
    expect(view!.items).toHaveLength(2);
    // totaux recalculés si absents
    const noTotals = readSprint({
      id: 's1',
      state: 'planned',
      items: [{ key: 'K-1', status: 'open', statusName: 'O', done: true, title: 't', points: 2 }],
    });
    expect(noTotals).toMatchObject({ totalPoints: 2, donePoints: 2 });
    expect(readSprint({ state: 'active' })).toBeNull();
  });

  it('readBurndown lit les points ; géométrie du tracé : x par jour, y de 0 au maximum', () => {
    const points = readBurndown([
      { date: '2026-11-24', remaining: 10, ideal: 10 },
      { date: '2026-11-25', remaining: 5, ideal: 4 },
      { date: '2026-11-26' },
    ]);
    expect(points).toHaveLength(2);
    expect(lastRemainingOf(points!)).toBe(5);
    expect(maxOfBurndown(points!)).toBe(10);
    expect(maxOfBurndown([])).toBe(1);
    const g = burndownGeometry(points!, 600, 240, 28);
    expect(g.max).toBe(10);
    expect(g.xOf(0)).toBe(28);
    expect(g.xOf(1)).toBe(600 - 28);
    expect(g.yOf(10)).toBe(28); // le maximum en haut
    expect(g.yOf(0)).toBe(240 - 28); // zéro en bas
    expect(readBurndown({})).toBeNull();
  });
});

describe('backlog-model : réordonnancement', () => {
  const items = [item('A'), item('B'), item('C'), item('D')];

  it('afterForMove : monter / descendre d’une place rend le corps { key, after }', () => {
    // « A B C D » : monter B → placé après null (tête) ; monter C → après A ; descendre A → après B ; descendre D → aucun appel
    expect(afterForMove(items, 'B', 'up')).toEqual({ key: 'B', after: null });
    expect(afterForMove(items, 'C', 'up')).toEqual({ key: 'C', after: 'A' });
    expect(afterForMove(items, 'A', 'down')).toEqual({ key: 'A', after: 'B' });
    expect(afterForMove(items, 'D', 'down')).toBeNull();
    expect(afterForMove(items, 'A', 'up')).toBeNull();
    expect(afterForMove(items, 'Z', 'up')).toBeNull();
  });

  it('rankBodyOf : dépôt après une carte, ou en tête (after null)', () => {
    expect(rankBodyOf('A', 'C')).toEqual({ key: 'A', after: 'C' });
    expect(rankBodyOf('A', null)).toEqual({ key: 'A', after: null });
  });
});

describe('backlog-model : écritures de sprint', () => {
  it('buildSprintInput valide nom, dates et ordre ; goal facultatif', () => {
    expect(
      buildSprintInput({ name: '  ', goal: '', startsOn: '2026-12-01', endsOn: '2026-12-12' })
        .error,
    ).toBe('name');
    expect(
      buildSprintInput({ name: 'S15', goal: '', startsOn: null, endsOn: '2026-12-12' }).error,
    ).toBe('dates');
    expect(
      buildSprintInput({ name: 'S15', goal: '', startsOn: '2026-12-12', endsOn: '2026-12-01' })
        .error,
    ).toBe('order');
    const ok = buildSprintInput({
      name: 'S15',
      goal: '  Objectif  ',
      startsOn: '2026-12-01',
      endsOn: '2026-12-12',
    });
    expect(ok.error).toBeNull();
    expect(ok.body).toEqual({
      name: 'S15',
      goal: 'Objectif',
      startsOn: '2026-12-01',
      endsOn: '2026-12-12',
    });
    const noGoal = buildSprintInput({
      name: 'S15',
      goal: ' ',
      startsOn: '2026-12-01',
      endsOn: '2026-12-12',
    });
    expect(noGoal.body).toEqual({ name: 'S15', startsOn: '2026-12-01', endsOn: '2026-12-12' });
  });

  it('closeBodyOf : report vers un sprint (moveTo) ou retour au backlog (corps vide)', () => {
    expect(closeBodyOf('s2')).toEqual({ moveTo: 's2' });
    expect(closeBodyOf(null)).toEqual({});
  });
});

describe('backlog-model : divers', () => {
  it('états de sprint : pastille sémantique et teinte de ticket', () => {
    expect(SPRINT_STATE_PILL).toEqual({
      planned: 'in-progress',
      active: 'validated',
      closed: 'suspect',
    });
    expect(sprintTicketTone(true)).toBe('green');
    expect(sprintTicketTone(false)).toBe('blue');
  });

  it('requête ATQL figée du backlog, côté recherche du projet (Core_search)', () => {
    expect(BACKLOG_ATQL).toBe('type = "task" AND category != done');
    expect(backlogSearchHref('ARI')).toBe(
      `/p/ARI/recherche?atql=${encodeURIComponent(BACKLOG_ATQL)}`,
    );
  });
});
