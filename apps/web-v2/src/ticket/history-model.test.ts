import { describe, expect, it } from 'vitest';
import {
  baselineIncluding,
  compareDiff,
  fieldDiffsOf,
  namesBetween,
  parseBaselines,
  parseRevisions,
  readingOf,
  shortSha,
  transitionOf,
  type HistoryRevision,
} from './history-model';

const WORDS = { yes: 'Oui', no: 'Non' };

describe('parseRevisions', () => {
  it('lit les révisions et les rend de la plus récente à la première, sans les lignes illisibles', () => {
    const rows = parseRevisions([
      {
        version: 2,
        diff: { priority: { from: 'Haute', to: 'Basse' } },
        gitSha: 'abc',
        at: '2026-11-26',
        actor: 'Chloé R.',
      },
      {
        version: 4,
        diff: {},
        gitSha: null,
        at: '2026-11-27',
        actor: 'Laurent C.',
        names: { 'u-1': 'Laurent C.' },
      },
      { version: 1, diff: { title: { from: null, to: 'Titre' } }, at: '2026-11-01', actor: 'Ada' },
      { version: 'x', diff: {} },
      'non',
      { diff: {} },
    ]);
    expect(rows.map((r) => r.version)).toEqual([4, 2, 1]);
    expect(rows[0]).toMatchObject({
      gitSha: null,
      actor: 'Laurent C.',
      names: { 'u-1': 'Laurent C.' },
    });
    expect(rows[1]!.gitSha).toBe('abc');
  });

  it('une entrée non liste donne aucune révision', () => {
    expect(parseRevisions({})).toEqual([]);
    expect(parseRevisions(null)).toEqual([]);
  });
});

describe('transitions et champs', () => {
  it('une révision dont la seule différence est le statut est une transition', () => {
    const rev: HistoryRevision = {
      version: 3,
      diff: { status: { from: 'draft', to: 'review' } },
      gitSha: null,
      at: '',
      actor: 'Chloé R.',
    };
    expect(transitionOf(rev)).toEqual({ from: 'draft', to: 'review' });
    expect(fieldDiffsOf(rev)).toEqual([]);
    const both: HistoryRevision = {
      ...rev,
      diff: { status: { from: 'draft', to: 'review' }, title: { from: 'a', to: 'b' } },
    };
    expect(transitionOf(both)).toBeNull();
    expect(fieldDiffsOf(both)).toEqual([['title', { from: 'a', to: 'b' }]]);
  });
});

describe('compareDiff', () => {
  const rows: HistoryRevision[] = [
    {
      version: 4,
      diff: { description: { from: '2 s', to: '3 s' }, priority: { from: 'Haute', to: 'Basse' } },
      gitSha: null,
      at: '',
      actor: 'L',
    },
    {
      version: 3,
      diff: { description: { from: '5 s', to: '2 s' } },
      gitSha: null,
      at: '',
      actor: 'C',
    },
    {
      version: 2,
      diff: { description: { from: '10 s', to: '5 s' } },
      gitSha: null,
      at: '',
      actor: 'C',
    },
    {
      version: 1,
      diff: { description: { from: null, to: '10 s' } },
      gitSha: null,
      at: '',
      actor: 'A',
    },
  ];

  it('compose la différence entre deux versions : départ de la première révision touchée, arrivée de la dernière', () => {
    expect(compareDiff(rows, 2, 4)).toEqual({
      description: { from: '5 s', to: '3 s' },
      priority: { from: 'Haute', to: 'Basse' },
    });
    expect(compareDiff(rows, 3, 4)).toEqual({
      description: { from: '2 s', to: '3 s' },
      priority: { from: 'Haute', to: 'Basse' },
    });
    // un champ non touché dans l'intervalle n'apparaît pas
    expect(compareDiff(rows, 4, 4)).toEqual({});
    // l'intervalle inclut la borne haute, exclut la borne basse
    expect(compareDiff(rows, 1, 2)).toEqual({ description: { from: '10 s', to: '5 s' } });
    expect(compareDiff(rows, 0, 1)).toEqual({ description: { from: null, to: '10 s' } });
  });

  it('namesBetween rassemble les noms des révisions de l’intervalle', () => {
    const withNames: HistoryRevision[] = [
      { version: 2, diff: {}, gitSha: null, at: '', actor: 'L', names: { 'u-1': 'Laurent C.' } },
      { version: 1, diff: {}, gitSha: null, at: '', actor: 'A', names: { 'u-2': 'Chloé R.' } },
    ];
    expect(namesBetween(withNames, 0, 2)).toEqual({ 'u-1': 'Laurent C.', 'u-2': 'Chloé R.' });
    expect(namesBetween(withNames, 1, 1)).toEqual({});
  });
});

describe('baselines', () => {
  it('parseBaselines écarte les lignes sans nom', () => {
    expect(
      parseBaselines([
        {
          name: 'URD v1.3 — PDR',
          gitTag: 'baseline/URD-v1.3',
          gitSha: 'abc',
          createdAt: '2026-11-20T10:00:00Z',
        },
        { name: '', createdAt: '2026-11-21T10:00:00Z' },
        'non',
      ]).map((b) => b.name),
    ).toEqual(['URD v1.3 — PDR']);
  });

  it('la baseline qui inclut une révision est la première créée après sa date', () => {
    const baselines = parseBaselines([
      { name: 'PDR', createdAt: '2026-10-05T10:00:00Z' },
      { name: 'CDR', createdAt: '2026-11-20T10:00:00Z' },
    ]);
    // une révision d'avant PDR est dans PDR (et donc aussi dans CDR : la première gagne)
    expect(baselineIncluding(baselines, '2026-10-02T08:00:00Z')?.name).toBe('PDR');
    expect(baselineIncluding(baselines, '2026-11-01T08:00:00Z')?.name).toBe('CDR');
    // une révision postérieure à toutes les baselines n'est dans aucune
    expect(baselineIncluding(baselines, '2026-12-01T08:00:00Z')).toBeNull();
    expect(baselineIncluding([], '2026-11-01T08:00:00Z')).toBeNull();
  });
});

describe('lecture des valeurs', () => {
  it('shortSha coupe à 7 caractères', () => {
    expect(shortSha('a41f9c2d4e5f')).toBe('a41f9c2');
    expect(shortSha(null)).toBe('');
  });

  it('readingOf résout un identifiant de compte cité, sinon relit la valeur telle quelle', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    expect(readingOf(uuid, { [uuid]: 'Laurent C.' }, WORDS)).toBe('Laurent C.');
    expect(readingOf(uuid, {}, WORDS)).toBe(uuid);
    expect(readingOf('texte', undefined, WORDS)).toBe('texte');
    expect(readingOf(true, undefined, WORDS)).toBe('Oui');
    expect(readingOf(false, undefined, WORDS)).toBe('Non');
    expect(readingOf(['a', 2], undefined, WORDS)).toBe('a, 2');
    expect(readingOf(null, undefined, WORDS)).toBe('');
    expect(readingOf({ r: 1 }, undefined, WORDS)).toBe('{"r":1}');
  });
});
