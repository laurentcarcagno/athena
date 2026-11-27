import { describe, expect, it } from 'vitest';
import { canRemoveEntry, figureOf, parseWorklog, totalsByPerson } from './time-model';

const ROWS = {
  rows: [
    { id: 'w1', subject: 'u-1', person: 'Ada', day: '2026-11-25', minutes: 300, comment: 'revue' },
    { id: 'w2', subject: 'u-2', person: 'Chloé R.', day: '2026-11-24', minutes: 120, comment: '' },
    { id: 'w3', subject: 'u-1', person: 'Ada', day: '2026-11-23', minutes: 96, comment: '' },
  ],
  totalMinutes: 999,
};

describe('temps passé', () => {
  it('lit les saisies et recalcule le total sur ce qui est listé', () => {
    const log = parseWorklog(ROWS);
    expect(log.rows).toHaveLength(3);
    expect(log.totalMinutes).toBe(516);
  });

  it('écarte une saisie sans identifiant, sans jour valide ou aux minutes absurdes', () => {
    const log = parseWorklog({
      rows: [
        { id: '', subject: 'u', day: '2026-11-25', minutes: 5 },
        { id: 'a', subject: 'u', day: 'hier', minutes: 5 },
        { id: 'b', subject: 'u', day: '2026-11-25', minutes: -1 },
        { id: 'c', subject: 'u', day: '2026-11-25', minutes: 5 },
      ],
    });
    expect(log.rows.map((r) => r.id)).toEqual(['c']);
    expect(parseWorklog(null).rows).toEqual([]);
  });

  it('totalise par personne, la plus chargée d’abord', () => {
    expect(totalsByPerson(parseWorklog(ROWS).rows).map((p) => [p.person, p.minutes])).toEqual([
      ['Ada', 396],
      ['Chloé R.', 120],
    ]);
  });

  it('on supprime ses saisies, l’administration toutes', () => {
    const row = { subject: 'u-2' };
    expect(canRemoveEntry(row, 'u-2', ['athena-team-member'])).toBe(true);
    expect(canRemoveEntry(row, 'u-1', ['athena-team-member'])).toBe(false);
    expect(canRemoveEntry(row, 'u-1', ['athena-admin'])).toBe(true);
  });
});

describe('estimé et reste', () => {
  const fields = [
    { key: 'points', label: 'Points', semanticRole: 'estimate', readRoles: null },
    {
      key: 'rest',
      label: 'Reste à faire (jours)',
      semanticRole: 'remaining',
      readRoles: ['athena-pm'],
    },
  ];

  it('lit le nombre du champ de rôle sémantique, avec son libellé qui porte l’unité', () => {
    expect(figureOf(fields, { points: 3.5 }, 'estimate', [])).toEqual({
      label: 'Points',
      value: 3.5,
    });
    expect(figureOf(fields, { points: '8' }, 'estimate', [])?.value).toBe(8);
    expect(figureOf(fields, {}, 'estimate', [])?.value).toBeNull();
    expect(figureOf(fields, { points: 'beaucoup' }, 'estimate', [])?.value).toBeNull();
  });

  it('rien quand le tracker n’a pas le champ ou que la personne ne peut pas le lire', () => {
    expect(figureOf([], { points: 1 }, 'estimate', [])).toBeUndefined();
    expect(figureOf(fields, { rest: 2 }, 'remaining', ['athena-team-member'])).toBeUndefined();
    expect(figureOf(fields, { rest: 2 }, 'remaining', ['athena-pm'])?.value).toBe(2);
  });
});
