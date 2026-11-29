import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SORT,
  listQuery,
  projectOf,
  readInboxList,
  readProjects,
  readSubscriptions,
  searchWithProject,
  searchWithSort,
  searchWithTab,
  searchWithType,
  searchWithUnread,
  sortItems,
  sortOf,
  tabOf,
  typeOf,
  unreadOnlyOf,
  type InboxItem,
} from './inbox-model';

const item = (id: string, createdAt: string, read = false, key = 'ARI-BUG-0001'): InboxItem => ({
  id,
  event: 'comment',
  project: 'ARI',
  key,
  actor: 'ada',
  actorName: 'Ada',
  payload: {},
  read,
  createdAt,
});

describe('modèle de la boîte de réception (L39)', () => {
  it('onglet : `?onglet=abonnements` ouvre Abonnements, toute autre valeur ouvre Notifications', () => {
    expect(tabOf('')).toBe('notifications');
    expect(tabOf('?onglet=abonnements')).toBe('abonnements');
    expect(tabOf('?onglet=zzz')).toBe('notifications');
    expect(searchWithTab('', 'abonnements')).toBe('?onglet=abonnements');
    expect(searchWithTab('?onglet=abonnements&type=mention', 'notifications')).toBe(
      '?type=mention',
    );
  });

  it('filtres : `type` n’accepte que les événements connus, `etat=nonlues` filtre les non lues', () => {
    expect(typeOf('?type=mention')).toBe('mention');
    expect(typeOf('?type=zzz')).toBeNull();
    expect(typeOf('')).toBeNull();
    expect(unreadOnlyOf('?etat=nonlues')).toBe(true);
    expect(unreadOnlyOf('?etat=toutes')).toBe(false);
    expect(searchWithType('?etat=nonlues', 'suspect')).toBe('?etat=nonlues&type=suspect');
    expect(searchWithType('?type=suspect', null)).toBe('');
    expect(searchWithUnread('', true)).toBe('?etat=nonlues');
    expect(searchWithUnread('?etat=nonlues', false)).toBe('');
  });

  it('tri : `?tri=date` croissant, `-date` (défaut) décroissant ; seul `date` est triable', () => {
    expect(sortOf('')).toEqual(DEFAULT_SORT);
    expect(sortOf('?tri=-date')).toEqual({ field: 'date', dir: 'desc' });
    expect(sortOf('?tri=date')).toEqual({ field: 'date', dir: 'asc' });
    expect(sortOf('?tri=zzz')).toEqual(DEFAULT_SORT);
    expect(searchWithSort('', { field: 'date', dir: 'asc' })).toBe('?tri=date');
    expect(searchWithSort('?tri=date', { field: 'date', dir: 'desc' })).toBe('?tri=-date');
    expect(searchWithSort('?tri=date', null)).toBe('');
  });

  it('projet de l’onglet Abonnements : `?projet=`', () => {
    expect(projectOf('?projet=ARI')).toBe('ARI');
    expect(projectOf('')).toBeNull();
    expect(searchWithProject('', 'ARI')).toBe('?projet=ARI');
    expect(searchWithProject('?projet=ARI&onglet=abonnements', null)).toBe('?onglet=abonnements');
  });

  it('la requête de lecture : `limit=200`, `event` et `unread` seulement quand posés', () => {
    expect(listQuery(null, false)).toBe('/v1/me/notifications?limit=200');
    expect(listQuery('mention', false)).toBe('/v1/me/notifications?limit=200&event=mention');
    expect(listQuery(null, true)).toBe('/v1/me/notifications?limit=200&unread=1');
    expect(listQuery('approval', true)).toBe(
      '/v1/me/notifications?limit=200&event=approval&unread=1',
    );
  });

  it('trie les notifications par date, sans modifier l’entrée', () => {
    const items = [
      item('a', '2026-11-24T10:00:00.000Z'),
      item('b', '2026-11-26T10:00:00.000Z'),
      item('c', '2026-11-25T10:00:00.000Z'),
    ];
    expect(sortItems(items, { field: 'date', dir: 'desc' }).map((i) => i.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(sortItems(items, { field: 'date', dir: 'asc' }).map((i) => i.id)).toEqual([
      'a',
      'c',
      'b',
    ]);
    expect(items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    // une date illisible vaut 0 et part en dernier au tri décroissant
    expect(
      sortItems([item('x', 'nulle'), item('y', '2026-11-26T10:00:00.000Z')], DEFAULT_SORT).map(
        (i) => i.id,
      ),
    ).toEqual(['y', 'x']);
  });

  it('lit la liste des notifications : `null` si la forme est illisible, les lignes sans id ni date écartées', () => {
    expect(readInboxList(null)).toBeNull();
    expect(readInboxList({})).toBeNull();
    expect(readInboxList({ items: 'x' })).toBeNull();
    const list = readInboxList({
      unread: 2,
      items: [
        {
          id: 'n1',
          event: 'mention',
          project: 'ARI',
          key: 'ARI-BUG-0001',
          actor: 'ada',
          actorName: 'Ada',
          payload: { commentId: 'c1' },
          read: false,
          createdAt: '2026-11-26T10:00:00.000Z',
        },
        {
          id: 'n2',
          event: 'weather',
          project: 'ARI',
          key: '',
          actor: '',
          actorName: '',
          payload: {},
          read: true,
          createdAt: '2026-11-25T10:00:00.000Z',
        },
        { event: 'comment', createdAt: '2026-11-24T10:00:00.000Z' },
        'x',
      ],
    });
    expect(list).not.toBeNull();
    expect(list!.unread).toBe(2);
    expect(list!.items).toHaveLength(2);
    expect(list!.items[0]).toMatchObject({
      id: 'n1',
      event: 'mention',
      key: 'ARI-BUG-0001',
      read: false,
    });
    expect(list!.items[1]).toMatchObject({
      id: 'n2',
      event: 'weather',
      key: '',
      read: true,
      payload: {},
    });
    // sans `unread`, le compte est dérivé des lignes
    expect(
      readInboxList({
        items: [
          { id: 'n1', read: false, createdAt: 'x' },
          { id: 'n2', read: true, createdAt: 'y' },
        ],
      })!.unread,
    ).toBe(1);
  });

  it('lit les abonnements : scope connu et champs lisibles seulement', () => {
    expect(readSubscriptions(null)).toEqual([]);
    expect(
      readSubscriptions([
        { id: 's1', scope: 'item', ref: 'ARI-BUG-0001', label: 'ARI-BUG-0001' },
        { id: 's2', scope: 'tracker', ref: 'BUG', label: 'BUG' },
        { id: 's3', scope: 'view', ref: 'f1', label: 'Mes ouverts' },
        { id: 's4', scope: 'zzz', ref: 'x', label: 'x' },
        { scope: 'item', ref: 'x', label: 'x' },
      ]),
    ).toEqual([
      { id: 's1', scope: 'item', ref: 'ARI-BUG-0001', label: 'ARI-BUG-0001' },
      { id: 's2', scope: 'tracker', ref: 'BUG', label: 'BUG' },
      { id: 's3', scope: 'view', ref: 'f1', label: 'Mes ouverts' },
    ]);
  });

  it('lit les projets : clé et nom obligatoires', () => {
    expect(readProjects(null)).toEqual([]);
    expect(readProjects([{ key: 'ARI', name: 'Ariane' }, { key: 'NOVA' }, 'x'])).toEqual([
      { key: 'ARI', name: 'Ariane' },
    ]);
  });
});
