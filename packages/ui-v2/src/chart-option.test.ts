// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  DECALS,
  MARKERS,
  buildOption,
  horizontalRightMargin,
  layoutOf,
  markerOf,
  tooltipElement,
  valueAxisWidth,
  valueLabelWidth,
  type ChartSpec,
} from './chart-option';
import { readChartTheme } from './chart-theme';
import type { ChartSeries } from './chart-model';
import { applyTokens } from './test-utils';

applyTokens('encre', 'light', 'normal');
const theme = readChartTheme(document.documentElement);

const categories = [
  { key: 'a', label: 'Exigences' },
  { key: 'b', label: 'Tests' },
];
const series: ChartSeries[] = [
  { key: 'v', label: 'Validé', values: [10, 20], hrefs: ['/a', '/b'] },
  { key: 't', label: 'À faire', values: [5, null] },
  { key: 'r', label: 'Revue', values: [1, 2], slot: 6 },
];

const spec = (over: Partial<ChartSpec> = {}): ChartSpec => ({
  kind: 'bar',
  stacked: false,
  horizontal: false,
  categories,
  series,
  format: (n) => `${n} u`,
  decals: false,
  width: 0,
  ...over,
});

type Opt = Record<string, any>;
const option = (over: Partial<ChartSpec> = {}) => buildOption(spec(over), theme) as Opt;

describe('option du tracé', () => {
  it('aucune animation (le mouvement réduit est respecté sans écouter la préférence)', () => {
    expect(option().animation).toBe(false);
  });

  it('les teintes viennent des jetons, par rang et non par place', () => {
    const o = option();
    expect(o.series[0].itemStyle.color).toBe(theme.series[0]);
    expect(o.series[1].itemStyle.color).toBe(theme.series[1]);
    expect(o.series[2].itemStyle.color).toBe(theme.series[5]);
  });

  it('barres : 24 px au plus, intervalle de la couleur du fond, extrémité arrondie de 4 px, pied droit', () => {
    const o = option();
    expect(o.series[0].barMaxWidth).toBe(24);
    expect(o.series[0].itemStyle.borderColor).toBe(theme.surface);
    expect(o.series[0].itemStyle.borderWidth).toBe(2);
    expect(o.series[0].data[0].itemStyle.borderRadius).toEqual([4, 4, 0, 0]);
  });

  it('barres couchées : l’extrémité arrondie est à droite, la première catégorie en haut', () => {
    const o = option({ horizontal: true });
    expect(o.series[0].data[0].itemStyle.borderRadius).toEqual([0, 4, 4, 0]);
    expect(o.yAxis.type).toBe('category');
    expect(o.yAxis.inverse).toBe(true);
    expect(o.xAxis.type).toBe('value');
  });

  it('une valeur négative est arrondie du côté de la valeur', () => {
    const o = buildOption(
      spec({ series: [{ key: 'n', label: 'N', values: [-3, 4] }] }),
      theme,
    ) as Opt;
    expect(o.series[0].data[0].itemStyle.borderRadius).toEqual([0, 0, 4, 4]);
    expect(o.series[0].data[1].itemStyle.borderRadius).toEqual([4, 4, 0, 0]);
  });

  it('pile : seule la dernière part visible d’une catégorie est arrondie', () => {
    const o = option({ stacked: true });
    const radius = (s: number, c: number) => o.series[s].data[c].itemStyle?.borderRadius;
    expect(o.series[0].stack).toBe('total');
    // catégorie 0 : trois parts, la dernière (Revue) est arrondie
    expect(radius(0, 0)).toEqual([0, 0, 0, 0]);
    expect(radius(1, 0)).toEqual([0, 0, 0, 0]);
    expect(radius(2, 0)).toEqual([4, 4, 0, 0]);
    // catégorie 1 : « À faire » n'a pas de valeur, la dernière part visible reste « Revue »
    expect(o.series[1].data[1]).toEqual({ value: null });
  });

  it('une valeur absente ne trace rien', () => {
    const o = option();
    expect(o.series[1].data[1]).toEqual({ value: null });
    const line = option({ kind: 'line' });
    expect(line.series[1].data).toEqual([5, null]);
    expect(line.series[1].connectNulls).toBe(false);
  });

  it('courbes : trait de 2 px arrondi, points de 8 px au moins avec anneau du fond, aire à environ 10 %', () => {
    const o = option({ kind: 'area', stacked: true });
    const s = o.series[0];
    expect(s.type).toBe('line');
    expect(s.lineStyle).toMatchObject({ width: 2, cap: 'round', join: 'round' });
    expect(s.symbolSize).toBeGreaterThanOrEqual(8);
    expect(s.itemStyle.borderColor).toBe(theme.surface);
    expect(s.areaStyle.opacity).toBeCloseTo(0.1);
    expect(option({ kind: 'line' }).series[0].areaStyle).toBeUndefined();
  });

  it('un nom de catégorie reste affiché pour chaque barre, une graduation de courbe peut être omise', () => {
    expect(option().xAxis.axisLabel.interval).toBe(0);
    expect(option({ kind: 'line' }).xAxis.axisLabel.interval).toBeUndefined();
  });

  it('grille et axes : filets continus, texte dans l’encre', () => {
    const o = option();
    expect(o.yAxis.splitLine.lineStyle.type).toBe('solid');
    expect(o.yAxis.splitLine.lineStyle.color).toBe(theme.gridLine);
    expect(o.xAxis.axisLabel.color).toBe(theme.labelFg);
    expect(o.yAxis.axisLabel.formatter(5)).toBe('5 u');
    expect(o.yAxis.min).toBe(0);
    expect(option({ kind: 'line' }).yAxis.min).toBeUndefined();
  });

  it('un point lié a le curseur d’un lien, une série sans adresse non', () => {
    const o = option();
    expect(o.series[0].cursor).toBe('pointer');
    expect(o.series[1].cursor).toBe('default');
  });

  it('infobulle : aucune ombre, fond et texte des jetons, aucun HTML en chaîne', () => {
    const tip = option().tooltip;
    expect(tip.shadowBlur).toBe(0);
    expect(tip.shadowOffsetX).toBe(0);
    expect(tip.backgroundColor).toBe(theme.tipBg);
    expect(tip.textStyle.color).toBe(theme.tipFg);
    const out = tip.formatter([{ dataIndex: 0 }]);
    expect(out).toBeInstanceOf(HTMLElement);
  });

  it('la description est celle de l’interface : le moteur n’écrit pas d’aria-label en anglais', () => {
    expect(option().aria).toEqual({ enabled: true, label: { enabled: false } });
  });
});

describe('motifs', () => {
  it('huit motifs, deux angles de rayure à 45° et 135°, jamais à l’horizontale ni à la verticale', () => {
    expect(DECALS).toHaveLength(8);
    const stripes = DECALS.filter((d) => d.shape === 'stripe');
    expect(new Set(stripes.map((d) => d.angle))).toEqual(new Set([45, 135]));
    const keys = DECALS.map((d) => `${d.shape}/${d.angle}/${d.period}`);
    expect(new Set(keys).size).toBe(8);
  });

  it('sans motifs, aucune trame ; avec, chaque barre a la sienne, par rang', () => {
    expect(option().series[0].itemStyle.decal).toBeUndefined();
    const o = option({ decals: true });
    expect(o.series[0].itemStyle.decal.rotation).toBeCloseTo(Math.PI / 4);
    expect(o.series[1].itemStyle.decal.rotation).toBeCloseTo((3 * Math.PI) / 4);
    expect(o.series[0].itemStyle.decal.color).toBe(theme.decalColor);
    // le rang 6 garde son motif quelle que soit sa place dans la liste
    expect(o.series[2].itemStyle.decal.symbol).toBe('circle');
  });

  it('courbes : la forme du point change avec le rang quand les motifs sont actifs', () => {
    const o = option({ kind: 'line', decals: true });
    expect(o.series.map((s: Opt) => s.symbol)).toEqual(['circle', 'rect', 'rect']);
    expect(option({ kind: 'line' }).series.map((s: Opt) => s.symbol)).toEqual([
      'circle',
      'circle',
      'circle',
    ]);
    expect(MARKERS).toHaveLength(4);
    expect(markerOf(5)).toBe(markerOf(1));
  });
});

describe('infobulle', () => {
  it('une ligne par série, la teinte portée par une classe et un attribut, jamais par un style', () => {
    const el = tooltipElement('Exigences', [
      { slot: 1, label: 'Validé', value: '10 u' },
      { slot: 3, label: 'Revue', value: '1 u' },
    ]);
    expect(el.querySelector('.ath-chart-tip__heading')?.textContent).toBe('Exigences');
    const rows = [...el.querySelectorAll('.ath-chart-tip__row')];
    expect(rows).toHaveLength(2);
    expect(rows[1]?.querySelector<HTMLElement>('.ath-chart-tip__swatch')?.dataset['slot']).toBe(
      '3',
    );
    expect(el.outerHTML).not.toMatch(/style=/);
  });

  it('le texte d’une série ou d’une catégorie reste du texte', () => {
    const el = tooltipElement('<img src=x onerror=alert(1)>', [
      { slot: 1, label: '<b>x</b>', value: '1' },
    ]);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('b')).toBeNull();
    expect(el.textContent).toContain('<b>x</b>');
  });

  it('le formateur ne liste que les séries qui ont une valeur', () => {
    const tip = option().tooltip;
    const el = tip.formatter([{ dataIndex: 1 }]) as HTMLElement;
    expect(el.querySelectorAll('.ath-chart-tip__row')).toHaveLength(2);
    expect(el.querySelector('.ath-chart-tip__heading')?.textContent).toBe('Tests');
  });
});

describe('place des étiquettes de catégorie', () => {
  const wide = 900;
  const phone = 326;

  it('largeur inconnue ou barres demandées couchées : rien n’est contraint', () => {
    expect(layoutOf(spec({ width: 0 }), theme)).toEqual({
      horizontal: false,
      labelWidth: undefined,
    });
    expect(layoutOf(spec({ width: phone, horizontal: true }), theme)).toEqual({
      horizontal: true,
      labelWidth: undefined,
    });
    expect(layoutOf(spec({ width: phone, kind: 'line' }), theme).horizontal).toBe(false);
  });

  it('assez de place : l’étiquette passe à la ligne dans la largeur de sa bande, moins un intervalle', () => {
    const layout = layoutOf(spec({ width: wide }), theme);
    expect(layout.horizontal).toBe(false);
    const band = (wide - valueAxisWidth(spec(), theme) - theme.plotInset) / categories.length;
    expect(layout.labelWidth).toBe(Math.floor(band - theme.plotInset));
    const axis = option({ width: wide }).xAxis.axisLabel;
    expect(axis.width).toBe(layout.labelWidth);
    expect(axis.overflow).toBe('break');
    expect(axis.interval).toBe(0);
  });

  it('une bande de moins de trois épaisseurs de barre : les barres se couchent, les noms ne se chevauchent pas', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ key: `c${i}`, label: `Catégorie ${i}` }));
    const layout = layoutOf(spec({ width: phone, categories: many }), theme);
    expect(layout).toEqual({ horizontal: true, labelWidth: undefined });
    const o = buildOption(spec({ width: phone, categories: many }), theme) as Opt;
    expect(o.yAxis.type).toBe('category');
    expect(o.yAxis.inverse).toBe(true);
    expect(o.series[0].data[0].itemStyle.borderRadius).toEqual([0, 4, 4, 0]);
    expect(o.yAxis.axisLabel.width).toBeUndefined();
  });

  it('l’axe des valeurs réserve la place des nombres écrits : une valeur longue élargit l’axe et réduit les bandes', () => {
    const short = valueAxisWidth(spec(), theme);
    const long = valueAxisWidth(spec({ format: (n) => `${n * 1000} tickets bloqués` }), theme);
    expect(long).toBeGreaterThan(short);
    // Un caractère de plus coûte la largeur moyenne d'un caractère, un jeton.
    const one = valueAxisWidth(spec({ format: (n) => `${n}` }), theme);
    const two = valueAxisWidth(spec({ format: (n) => `${n}.` }), theme);
    expect(two - one).toBeCloseTo(theme.labelSize * theme.glyphRatio, 5);
    const narrow = layoutOf(
      spec({ width: wide, format: (n) => `${n * 1000} tickets bloqués` }),
      theme,
    );
    const roomy = layoutOf(spec({ width: wide }), theme);
    expect(narrow.horizontal || (narrow.labelWidth ?? 0) < (roomy.labelWidth ?? 0)).toBe(true);
  });

  it('barres couchées : la marge droite est la demi-largeur du plus long nombre écrit, pas un multiple du corps de texte', () => {
    const horizontal = (over: Partial<ChartSpec> = {}) => spec({ horizontal: true, ...over });
    const longFormat = (n: number) => `${n * 1000} tickets bloqués`;
    const short = option({ horizontal: true }).grid.right;
    const long = option({ horizontal: true, format: longFormat }).grid.right;
    expect(short).toBe(horizontalRightMargin(horizontal(), theme));
    expect(long).toBe(Math.ceil(valueLabelWidth(horizontal({ format: longFormat }), theme) / 2));
    // Un nombre long déborde plus : la marge suit les nombres écrits.
    expect(long).toBeGreaterThan(short);
    // Jamais moins que la marge du tracé ; des barres debout gardent cette marge.
    expect(short).toBeGreaterThanOrEqual(theme.plotInset);
    expect(option().grid.right).toBe(theme.plotInset);
  });

  it('le seuil est une bande de trois épaisseurs de barre', () => {
    const n = categories.length;
    const edge = theme.barMax * 3 * n + valueAxisWidth(spec(), theme) + theme.plotInset;
    expect(layoutOf(spec({ width: edge }), theme).horizontal).toBe(false);
    expect(layoutOf(spec({ width: edge - 1 }), theme).horizontal).toBe(true);
  });

  it('le bas des lettres n’est pas rogné : marge basse et hauteur de ligne des jetons', () => {
    const o = option();
    expect(o.grid.bottom).toBe(theme.plotInset);
    expect(theme.labelLineHeight).toBeGreaterThan(theme.labelSize);
    expect(o.xAxis.axisLabel.lineHeight).toBe(theme.labelLineHeight);
  });
});

describe('infobulle : WCAG 1.4.13', () => {
  it('se déclenche par axe, reste dans la zone, se laisse survoler, sans fondu', () => {
    const tip = option().tooltip;
    expect(tip.trigger).toBe('axis');
    expect(tip.confine).toBe(true);
    expect(tip.enterable).toBe(true);
    expect(tip.transitionDuration).toBe(0);
  });
});
