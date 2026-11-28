import { describe, expect, it } from 'vitest';
import {
  allVisibleKeysOf,
  filterOf,
  laneNameOf,
  laneOf,
  lanesOf,
  massItemOf,
  readBoardView,
  readBoards,
  searchWithBlocked,
  searchWithLane,
  searchWithMine,
  searchWithQ,
  visibleCardsOf,
  visibleOf,
  type BoardCard,
  type BoardColumn,
} from './board-model';

const card = (key: string, extra: Partial<BoardCard> = {}): BoardCard => ({
  key,
  tracker: 'TSK',
  title: `Titre de ${key}`,
  status: 'todo',
  statusName: 'À faire',
  statusColor: null,
  assignee: null,
  version: 1,
  trackerName: 'Tâches',
  assigneeName: null,
  priority: null,
  priorityLabel: null,
  due: null,
  estimate: null,
  estimateLabel: null,
  blocked: false,
  blockedBy: null,
  suspect: false,
  mr: null,
  branch: null,
  ...extra,
});

const column = (
  name: string,
  cards: BoardCard[],
  extra: Partial<BoardColumn> = {},
): BoardColumn => ({
  name,
  statuses: [],
  color: null,
  wipLimit: null,
  count: cards.length,
  overLimit: false,
  creatable: false,
  cards,
  ...extra,
});

describe('board-model : lecture défensive', () => {
  it('readBoards lit clé, nom et trackers ; une ligne illisible est écartée', () => {
    expect(
      readBoards([
        { key: 'sprint-14', name: 'Sprint 14', trackerKeys: ['TSK'] },
        { key: '' },
        null,
        { name: 'x' },
      ]),
    ).toEqual([{ key: 'sprint-14', name: 'Sprint 14', trackerKeys: ['TSK'] }]);
    expect(readBoards('non')!).toEqual([]);
  });

  it('readBoardView normalise colonnes et cartes, écarte les entrées sans clé', () => {
    const view = readBoardView({
      key: 'kanban',
      name: 'Kanban',
      unmapped: 2,
      trackers: ['TSK'],
      columns: [
        {
          name: 'À faire',
          statuses: ['todo'],
          color: 'blue',
          wipLimit: 2,
          count: 1,
          overLimit: false,
          creatable: true,
          cards: [{ key: 'A-TSK-0001', title: 'A' }, { title: 'sans clé' }],
        },
        { name: '', cards: [] },
      ],
    });
    expect(view).toMatchObject({ key: 'kanban', name: 'Kanban', unmapped: 2, trackers: ['TSK'] });
    expect(view!.columns).toHaveLength(1);
    expect(view!.columns[0]).toMatchObject({
      name: 'À faire',
      statuses: ['todo'],
      color: 'blue',
      wipLimit: 2,
      creatable: true,
    });
    expect(view!.columns[0]!.cards).toHaveLength(1);
    // valeurs par défaut d'une carte
    expect(view!.columns[0]!.cards[0]).toMatchObject({
      key: 'A-TSK-0001',
      title: 'A',
      version: 1,
      blocked: false,
      suspect: false,
      mr: null,
    });
    expect(readBoardView({ columns: 'non' })).toBeNull();
    expect(readBoardView(null)).toBeNull();
  });

  it('readBoardView lit les enrichissements : estimate, blockedBy, suspect, mr, branch', () => {
    const view = readBoardView({
      key: 'k',
      name: 'k',
      columns: [
        {
          name: 'C',
          cards: [
            {
              key: 'A-TSK-0001',
              estimate: '5',
              estimateLabel: 'Points',
              blocked: true,
              blockedBy: 'A-SPR-0057',
              suspect: true,
              mr: { ref: '412', state: 'opened', pipeline: 'success' },
              branch: { ref: 'develop', pipeline: '' },
            },
          ],
        },
      ],
    });
    expect(view!.columns[0]!.cards[0]).toMatchObject({
      estimate: '5',
      estimateLabel: 'Points',
      blocked: true,
      blockedBy: 'A-SPR-0057',
      suspect: true,
      mr: { ref: '412', state: 'opened', pipeline: 'success' },
      branch: { ref: 'develop', pipeline: null },
    });
  });
});

describe('board-model : paramètres de l’adresse', () => {
  it('couloir, q, moi, bloques se lisent et s’écrivent', () => {
    expect(laneOf('?couloir=assignee')).toBe('assignee');
    expect(laneOf('?couloir=tracker')).toBe('tracker');
    expect(laneOf('?couloir=bogus')).toBe('none');
    expect(laneOf('')).toBe('none');
    expect(filterOf('?q=reset&moi=1&bloques=1')).toEqual({
      q: 'reset',
      mine: true,
      blockedOnly: true,
    });
    expect(filterOf('')).toEqual({ q: '', mine: false, blockedOnly: false });
    // les paramètres se posent et se retirent sans toucher aux autres
    expect(searchWithQ('?atql=x', 'reset')).toBe('?atql=x&q=reset');
    expect(searchWithQ('?q=reset&tri=key', null)).toBe('?tri=key');
    expect(searchWithMine('?q=a', true)).toBe('?q=a&moi=1');
    expect(searchWithMine('?moi=1', false)).toBe('');
    expect(searchWithBlocked('?moi=1', true)).toBe('?moi=1&bloques=1');
    expect(searchWithLane('?q=a', 'tracker')).toBe('?q=a&couloir=tracker');
    expect(searchWithLane('?couloir=tracker', null)).toBe('');
    expect(searchWithLane('?couloir=tracker', 'none')).toBe('');
  });
});

describe('board-model : visibilité et couloirs', () => {
  const columns = [
    column('À faire', [
      card('A-TSK-0001', { title: 'Reset watchdog', assignee: 'ada', assigneeName: 'Ada' }),
    ]),
    column('En cours', [
      card('A-TSK-0002', { status: 'doing', blocked: true }),
      card('A-TSK-0003', {
        status: 'doing',
        assignee: 'bob',
        assigneeName: 'Bob',
        trackerName: 'Tâches',
      }),
    ]),
  ];

  it('visibleOf : texte sur clé ou titre, à moi, bloqués', () => {
    const all = filterOf('');
    expect(visibleOf(columns[0]!.cards[0]!, all, 'ada')).toBe(true);
    expect(visibleOf(columns[0]!.cards[0]!, filterOf('?q=watchdog'), 'ada')).toBe(true);
    expect(visibleOf(columns[0]!.cards[0]!, filterOf('?q=horloge'), 'ada')).toBe(false);
    expect(visibleOf(columns[0]!.cards[0]!, filterOf('?q=A-TSK'), 'ada')).toBe(true); // la clé aussi
    expect(visibleOf(columns[0]!.cards[0]!, filterOf('?moi=1'), 'ada')).toBe(true);
    expect(visibleOf(columns[0]!.cards[0]!, filterOf('?moi=1'), 'bob')).toBe(false);
    expect(visibleOf(columns[1]!.cards[0]!, filterOf('?bloques=1'), 'ada')).toBe(true);
    expect(visibleOf(columns[1]!.cards[1]!, filterOf('?bloques=1'), 'ada')).toBe(false);
  });

  it('visibleCardsOf et allVisibleKeysOf suivent les filtres', () => {
    expect(visibleCardsOf(columns[1]!, filterOf('?bloques=1'), 'ada').map((c) => c.key)).toEqual([
      'A-TSK-0002',
    ]);
    expect(allVisibleKeysOf(columns, filterOf(''), 'ada')).toEqual([
      'A-TSK-0001',
      'A-TSK-0002',
      'A-TSK-0003',
    ]);
  });

  it('couloirs : par responsable ou par tracker, triés, « sans responsable » en tête de tri alphabétique', () => {
    expect(laneNameOf(columns[0]!.cards[0]!, 'assignee', 'Sans responsable')).toBe('Ada');
    expect(laneNameOf(columns[1]!.cards[0]!, 'assignee', 'Sans responsable')).toBe(
      'Sans responsable',
    );
    expect(laneNameOf(columns[1]!.cards[1]!, 'tracker', 'Sans responsable')).toBe('Tâches');
    expect(lanesOf(columns, filterOf(''), 'ada', 'none', 'Sans responsable')).toEqual(['']);
    expect(lanesOf(columns, filterOf(''), 'ada', 'assignee', 'Sans responsable')).toEqual([
      'Ada',
      'Bob',
      'Sans responsable',
    ]);
    expect(lanesOf(columns, filterOf(''), 'ada', 'tracker', 'Sans responsable')).toEqual([
      'Tâches',
    ]);
    // un filtre réduit les couloirs visibles
    expect(lanesOf(columns, filterOf('?bloques=1'), 'ada', 'assignee', 'Sans responsable')).toEqual(
      ['Sans responsable'],
    );
  });

  it('massItemOf porte la clé, la version, l’état et le tracker de la carte', () => {
    expect(massItemOf(card('A-TSK-0009', { version: 7, status: 'doing', tracker: 'TSK' }))).toEqual(
      {
        key: 'A-TSK-0009',
        version: 7,
        status: 'doing',
        values: {},
        tracker: 'TSK',
      },
    );
  });
});
