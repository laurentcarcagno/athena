import { describe, expect, it } from 'vitest';
import {
  MAX_SERIES,
  csvCell,
  csvFileName,
  hasData,
  hrefAt,
  isPlottable,
  numberFormatter,
  peak,
  plotted,
  slotOf,
  toCsv,
  type ChartCategory,
  type ChartSeries,
} from './chart-model';

const categories: ChartCategory[] = [
  { key: 'a', label: 'Exigences' },
  { key: 'b', label: 'Tests' },
  { key: 'c', label: 'Tâches' },
];
const valid: ChartSeries = { key: 'v', label: 'Validé', values: [10, 20, null] };
const todo: ChartSeries = { key: 't', label: 'À faire', values: [5, null, 30] };

describe('valeurs tracées', () => {
  it('seul un nombre fini se trace', () => {
    expect(isPlottable(0)).toBe(true);
    expect(isPlottable(-3.5)).toBe(true);
    for (const v of [null, undefined, Number.NaN, Infinity, -Infinity, '3' as unknown as number])
      expect(isPlottable(v)).toBe(false);
  });

  it('hasData : au moins un point à tracer', () => {
    expect(hasData([valid])).toBe(true);
    expect(hasData([])).toBe(false);
    expect(hasData([{ key: 'x', label: 'X', values: [null, Number.NaN] }])).toBe(false);
  });

  it('le rang de teinte suit le slot, borné de 1 à 8, sinon la place de la série', () => {
    expect(slotOf(valid, 0)).toBe(1);
    expect(slotOf(valid, 3)).toBe(4);
    expect(slotOf({ ...valid, slot: 6 }, 0)).toBe(6);
    expect(slotOf({ ...valid, slot: 0 }, 0)).toBe(1);
    expect(slotOf({ ...valid, slot: 99 }, 0)).toBe(MAX_SERIES);
    expect(slotOf({ ...valid, slot: Number.NaN }, 5)).toBe(1);
    expect(slotOf({ ...valid, slot: 2.9 }, 0)).toBe(2);
  });

  it('huit séries au plus sont tracées, les autres restent dans le tableau', () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ ...valid, key: `s${i}` }));
    expect(plotted(many)).toHaveLength(8);
    expect(plotted(many)[0]?.key).toBe('s0');
  });

  it('un point est un lien seulement s’il a une valeur et une adresse', () => {
    const s: ChartSeries = { ...valid, hrefs: ['/p/a', undefined, '/p/c'] };
    expect(hrefAt(s, 0)).toBe('/p/a');
    expect(hrefAt(s, 1)).toBeUndefined();
    expect(hrefAt(s, 2)).toBeUndefined(); // valeur nulle : rien n'est tracé, donc rien à ouvrir
    expect(hrefAt({ ...valid, hrefs: [''] }, 0)).toBeUndefined();
    expect(hrefAt(valid, 0)).toBeUndefined();
  });
});

describe('maximum', () => {
  it('hors pile, la plus grande valeur d’une série', () => {
    expect(peak(categories, [valid, todo], false)).toEqual({ value: 30, category: categories[2] });
  });

  it('en pile, la plus grande somme', () => {
    expect(peak(categories, [valid, todo], true)).toEqual({ value: 30, category: categories[2] });
    expect(peak(categories, [valid, { ...todo, values: [30, null, 1] }], true)?.category.key).toBe(
      'a',
    );
  });

  it('rien à tracer : pas de maximum', () => {
    expect(peak(categories, [], false)).toBeUndefined();
    expect(peak(categories, [{ ...valid, values: [null, null, null] }], true)).toBeUndefined();
  });
});

describe('export CSV', () => {
  it('les mêmes lignes que la vue tableau, valeurs écrites pour une machine', () => {
    const csv = toCsv('Catégorie', categories, [valid, todo]);
    expect(csv).toBe('﻿Catégorie,Validé,À faire\nExigences,10,5\nTests,20,\nTâches,,30\n');
  });

  it('le marquage de l’instance est en première et en dernière ligne, le BOM reste en tête', () => {
    const csv = toCsv('Catégorie', categories, [valid], 'Diffusion restreinte');
    const lines = csv.replace('﻿', '').trimEnd().split('\n');
    expect(csv.startsWith('﻿"Diffusion restreinte"\n')).toBe(true);
    expect(lines[0]).toBe('"Diffusion restreinte"');
    expect(lines[1]).toBe('Catégorie,Validé');
    expect(lines.at(-1)).toBe('"Diffusion restreinte"');
    expect(lines).toHaveLength(categories.length + 3);
  });

  it('un marquage ne peut pas casser le format : sauts de ligne et guillemets', () => {
    const csv = toCsv('C', categories, [valid], 'DR\nINJECTÉ "x"');
    expect(csv.replace('﻿', '').split('\n')[0]).toBe('"DR INJECTÉ ""x"""');
    expect(toCsv('C', categories, [valid], '   ')).toBe(toCsv('C', categories, [valid]));
  });

  it('toutes les séries sont exportées, y compris au-delà de huit', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ ...valid, key: `s${i}`, label: `S${i}` }));
    expect(toCsv('C', categories, many).split('\n')[0]).toContain('S9');
  });

  it('une cellule qui ressemble à une formule est neutralisée, un séparateur met entre guillemets', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell('Exigences')).toBe('Exigences');
    const csv = toCsv(
      'C',
      [{ key: 'x', label: '=cmd|calc' }],
      [{ ...valid, label: '@s', values: [1] }],
    );
    expect(csv).toContain("'@s");
    expect(csv).toContain("'=cmd|calc");
  });

  it('le nom du fichier vient du titre, sans accent ni caractère interdit', () => {
    expect(csvFileName('Avancement par tracker')).toBe('avancement-par-tracker.csv');
    expect(csvFileName('Charge : équipe / été')).toBe('charge-equipe-ete.csv');
    expect(csvFileName('???')).toBe('graphique.csv');
    expect(csvFileName('')).toBe('graphique.csv');
  });
});

describe('nombres', () => {
  it('suit la langue, deux décimales au plus, l’unité après une espace insécable', () => {
    expect(numberFormatter('en', undefined)(1234.567)).toBe('1,234.57');
    expect(numberFormatter('fr', '%')(12)).toBe('12 %');
    expect(numberFormatter('en', 'd')(3)).toBe('3 d');
  });

  it('une langue illisible retombe sur celle du navigateur', () => {
    expect(() => numberFormatter('xx-invalid-locale-zz', undefined)(1)).not.toThrow();
  });
});

describe('adresses refusées', () => {
  it('seuls http(s), mailto et les adresses relatives sont des liens', () => {
    const s: ChartSeries = {
      key: 'x',
      label: 'X',
      values: [1, 1, 1, 1, 1, 1, 1],
      hrefs: [
        'javascript:alert(1)',
        ' JaVaScRiPt:alert(1)',
        'data:text/html,x',
        'java\tscript:alert(1)',
        'https://exemple.test/a',
        '/p/SAT1/a/SAT1-REQ-0042',
        'mailto:a@b.test',
      ],
    };
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => hrefAt(s, i))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      'https://exemple.test/a',
      '/p/SAT1/a/SAT1-REQ-0042',
      'mailto:a@b.test',
    ]);
  });
});

describe('marquage d’un export', () => {
  it('une formule en tête du marquage est neutralisée comme une cellule', () => {
    for (const level of ['=cmd|calc', '+1', '-2', '@x'])
      expect(toCsv('C', categories, [valid], level).replace('\uFEFF', '').split('\n')[0]).toBe(
        `"'${level}"`,
      );
    expect(toCsv('C', categories, [valid], 'Diffusion restreinte').split('\n')[0]).toBe(
      '\uFEFF"Diffusion restreinte"',
    );
  });
});
