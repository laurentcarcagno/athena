import { describe, expect, it } from 'vitest';
import {
  arrange,
  clampWidth,
  columnTemplate,
  compareValues,
  extendSelection,
  nextSort,
  rangeIds,
  visibleRowIds,
  type Entry,
} from './table-model';

const entries = (...ids: string[]): Entry<{ id: string; group: string }>[] =>
  ids.map((id) => ({ id, row: { id, group: id[0]! } }));

describe('tri', () => {
  it('croissant, décroissant, puis retour à l’ordre des données ; une autre colonne repart du croissant', () => {
    expect(nextSort(null, 'title')).toEqual({ id: 'title', direction: 'asc' });
    expect(nextSort({ id: 'title', direction: 'asc' }, 'title')).toEqual({
      id: 'title',
      direction: 'desc',
    });
    expect(nextSort({ id: 'title', direction: 'desc' }, 'title')).toBeNull();
    expect(nextSort({ id: 'title', direction: 'desc' }, 'state')).toEqual({
      id: 'state',
      direction: 'asc',
    });
  });

  it('compare les nombres comme des nombres, le texte avec les chiffres en nombres, sans tenir compte de la casse ni des accents', () => {
    expect(compareValues(2, 10)).toBeLessThan(0);
    expect(compareValues('REQ-9', 'REQ-10')).toBeLessThan(0);
    expect(compareValues('étape', 'Etape')).toBe(0);
    expect(['b', 'A', 'c'].sort((a, b) => compareValues(a, b))).toEqual(['A', 'b', 'c']);
  });
});

describe('plages de sélection', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];

  it('une plage va d’une borne à l’autre, dans les deux sens, bornes comprises', () => {
    expect(rangeIds(order, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeIds(order, 'd', 'b')).toEqual(['b', 'c', 'd']);
    expect(rangeIds(order, 'c', 'c')).toEqual(['c']);
  });

  it('une borne absente de la liste (ligne repliée, filtrée) laisse l’autre seule, deux absentes ne donnent rien', () => {
    expect(rangeIds(order, 'zz', 'c')).toEqual(['c']);
    expect(rangeIds(order, 'c', 'zz')).toEqual(['c']);
    expect(rangeIds(order, 'y', 'zz')).toEqual([]);
  });

  it('étendre ajoute la plage à la sélection d’avant, reculer la raccourcit', () => {
    const base = new Set(['a']);
    expect([...extendSelection(base, order, 'c', 'e')].sort()).toEqual(['a', 'c', 'd', 'e']);
    expect([...extendSelection(base, order, 'c', 'd')].sort()).toEqual(['a', 'c', 'd']);
  });
});

describe('groupes', () => {
  const rows = entries('a1', 'b1', 'a2', 'c1', 'b2');
  const sorted = [...rows].reverse();
  const key = (row: { group: string }) => row.group;

  it('sans regroupement, les lignes dans l’ordre trié', () => {
    expect(arrange(rows, sorted, undefined, new Set()).map((i) => i.id)).toEqual(
      sorted.map((e) => e.id),
    );
  });

  it('les groupes gardent l’ordre des données, les lignes celui du tri', () => {
    const items = arrange(rows, sorted, key, new Set());
    expect(items.map((i) => i.id)).toEqual([
      'group:a',
      'a2',
      'a1',
      'group:b',
      'b2',
      'b1',
      'group:c',
      'c1',
    ]);
    expect(
      items.filter((i) => i.kind === 'group').map((i) => (i.kind === 'group' ? i.count : 0)),
    ).toEqual([2, 2, 1]);
  });

  it('un groupe replié garde son en-tête et son compte, et perd ses lignes', () => {
    const items = arrange(rows, sorted, key, new Set(['b']));
    expect(items.map((i) => i.id)).toEqual(['group:a', 'a2', 'a1', 'group:b', 'group:c', 'c1']);
    const group = items.find((i) => i.id === 'group:b');
    expect(group).toMatchObject({ kind: 'group', collapsed: true, count: 2 });
  });

  it('les lignes visibles écartent les en-têtes et les groupes repliés', () => {
    expect(visibleRowIds(arrange(rows, rows, key, new Set(['a'])))).toEqual(['b1', 'b2', 'c1']);
  });
});

describe('colonnes', () => {
  it('chaque colonne lit le jeton de son cran ; la colonne souple reste à `1fr` tant qu’elle n’est pas redimensionnée', () => {
    const { template, min } = columnTemplate(
      [
        { id: 'key', width: 'lg' },
        { id: 'title', width: 'grow' },
      ],
      {},
      false,
    );
    expect(template).toBe('var(--ath-table-col-lg) minmax(var(--ath-table-col-grow), 1fr)');
    expect(min).toContain('var(--ath-table-col-lg) + var(--ath-table-col-grow)');
    expect(min).toContain('1 * var(--ath-table-cell-gap)');
    expect(min).toContain('2 * var(--ath-table-row-padding-x)');
  });

  it('une colonne redimensionnée prend des pixels, la colonne de cases vient en premier', () => {
    const { template } = columnTemplate(
      [
        { id: 'key', width: 'lg' },
        { id: 'title', width: 'grow' },
      ],
      { title: 312 },
      true,
    );
    expect(template).toBe('var(--table-select-w) var(--ath-table-col-lg) 312px');
  });

  it('une largeur est ramenée entre ses bornes, au pixel', () => {
    expect(clampWidth(10, 64, 640)).toBe(64);
    expect(clampWidth(1000, 64, 640)).toBe(640);
    expect(clampWidth(200.4, 64, 640)).toBe(200);
  });
});
