import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_KINDS,
  activityPathOf,
  filtersKeyOf,
  filtersOf,
  parseActivityFeed,
  withFilter,
} from './activite-model';

describe('parseActivityFeed', () => {
  it('lit les événements, le curseur et les personnes', () => {
    const feed = parseActivityFeed({
      items: [
        {
          id: 'e1',
          kind: 'created',
          at: '2026-11-29T10:00:00.000Z',
          key: 'ARI-REQ-0001',
          tracker: 'REQ',
          actor: 'u1',
          actorName: 'Alice',
          fields: [],
          from: null,
          to: null,
        },
        {
          id: 'e2',
          kind: 'transition',
          at: '2026-11-29T11:00:00.000Z',
          key: 'ARI-REQ-0001',
          tracker: 'REQ',
          actor: 'u2',
          actorName: 'Bob',
          fields: [],
          from: 'open',
          to: 'in_progress',
        },
        {
          id: 'e3',
          kind: 'updated',
          at: '2026-11-29T12:00:00.000Z',
          key: 'ARI-BUG-0002',
          tracker: 'BUG',
          actor: 'u1',
          actorName: 'Alice',
          fields: ['title', 'priority'],
          from: null,
          to: null,
        },
        {
          id: 'e4',
          kind: 'inconnu',
          at: '2026-11-29T13:00:00.000Z',
          key: 'ARI-BUG-0003',
          tracker: 'BUG',
          actor: 'u1',
        },
        { at: 'sans id' }, // écarté
      ],
      next: '2026-11-29T10:00:00.000Z|e1',
      people: [{ subject: 'u1', name: 'Alice' }, { subject: 'u2' }, 'inutile'],
    });
    expect(feed?.items).toHaveLength(4);
    expect(feed?.items[3]).toMatchObject({ kind: 'updated', actorName: 'u1' }); // kind inconnu → updated, actorName retombe sur actor
    expect(feed?.next).toBe('2026-11-29T10:00:00.000Z|e1');
    expect(feed?.people).toEqual([
      { subject: 'u1', name: 'Alice' },
      { subject: 'u2', name: 'u2' },
    ]);
  });

  it('vaut null si la forme est illisible, et un flux vide lisible sinon', () => {
    expect(parseActivityFeed(null)).toBeNull();
    expect(parseActivityFeed({})).toBeNull();
    expect(parseActivityFeed({ items: [] })).toEqual({ items: [], next: null, people: [] });
  });
});

describe('filtres de l’adresse', () => {
  it('lit ?t=, ?a= et ?k= ; une valeur illisible retombe sur aucun filtre', () => {
    expect(filtersOf('?t=REQ&a=u1&k=comment')).toEqual({
      tracker: 'REQ',
      actor: 'u1',
      kind: 'comment',
    });
    expect(filtersOf('?t=req!&k=inconnu')).toEqual({ tracker: '', actor: '', kind: '' });
    expect(filtersOf('')).toEqual({ tracker: '', actor: '', kind: '' });
    expect(ACTIVITY_KINDS).toEqual(['created', 'updated', 'transition', 'comment']);
  });

  it('pose ou retire un filtre dans l’adresse en gardant les autres paramètres', () => {
    expect(withFilter('?jours=30', 't', 'REQ')).toBe('?jours=30&t=REQ');
    expect(withFilter('?t=REQ&a=u1', 't', null)).toBe('?a=u1');
    expect(withFilter('?a=u1', 'a', '')).toBe('');
    expect(filtersKeyOf(filtersOf('?t=REQ'))).toBe('REQ||');
  });
});

describe('activityPathOf', () => {
  it('construit le chemin de la lecture avec filtres et curseur', () => {
    expect(activityPathOf('ARI', { tracker: '', actor: '', kind: '' }, null)).toBe(
      '/v1/projects/ARI/activity',
    );
    expect(
      activityPathOf('ARI', { tracker: 'REQ', actor: 'u 1', kind: 'transition' }, '2026-11-29|abc'),
    ).toBe(
      '/v1/projects/ARI/activity?tracker=REQ&actor=u+1&kind=transition&before=2026-11-29%7Cabc',
    );
  });
});
