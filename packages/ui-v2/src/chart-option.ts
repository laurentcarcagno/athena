import {
  hrefAt,
  isPlottable,
  slotOf,
  type ChartCategory,
  type ChartKind,
  type ChartSeries,
} from './chart-model';
import type { ChartTheme } from './chart-theme';

/**
 * Construction de l'option du tracé (ECharts) depuis le modèle et les jetons lus. Rien ici n'importe ECharts : l'option est un objet,
 * le moteur est chargé à la demande par `Chart` (`chart-engine.ts`).
 *
 * Règles de tracé (dataviz) : barres de 24 px au plus, extrémité arrondie de 4 px et pied droit sur la ligne de base, un intervalle de
 * la couleur du fond entre deux marques qui se touchent et un anneau autour d'un point ; traits de 2 px, points de 8 px au moins ;
 * grille et axes en filets continus ; texte dans l'encre, jamais dans la teinte de la série ; aucune animation (le mouvement réduit
 * est donc respecté sans écouter la préférence). Le moteur n'injecte aucune balise `<style>`, animation ou non (mesuré dans Chromium
 * sous les en-têtes de production) : la CSP de production l'interdirait.
 */

export interface ChartSpec {
  kind: ChartKind;
  stacked: boolean;
  horizontal: boolean;
  categories: readonly ChartCategory[];
  /** Les séries tracées (huit au plus). */
  series: readonly ChartSeries[];
  /** Écrit une valeur pour l'affichage (axe, infobulle). */
  format: (value: number) => string;
  /** Motifs actifs : les séries portent une trame ou une forme de point en plus de leur teinte. */
  decals: boolean;
  /** Largeur du tracé en pixels, 0 si elle n'est pas connue : elle décide de la place d'une étiquette de catégorie. */
  width: number;
}

export interface Layout {
  /** Barres couchées : demandées par l'appelant, ou imposées quand les catégories ne tiennent pas côte à côte. */
  horizontal: boolean;
  /** Largeur d'une étiquette de catégorie (elle passe à la ligne au-delà), `undefined` quand elle n'est pas contrainte. */
  labelWidth: number | undefined;
}

/**
 * Largeur du plus long des nombres écrits sur l'axe des valeurs (le plus grand total, le plus petit nombre, zéro, tels que `format`
 * les écrit), à la largeur moyenne d'un caractère (`glyphRatio`, un jeton).
 */
export function valueLabelWidth(spec: ChartSpec, theme: ChartTheme): number {
  const totals: number[] = [0];
  spec.categories.forEach((_, index) => {
    const values = spec.series
      .map((s) => s.values[index])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (values.length === 0) return;
    totals.push(spec.stacked ? values.reduce((sum, v) => sum + v, 0) : Math.max(...values));
    totals.push(Math.min(...values));
  });
  const chars = Math.max(
    ...[Math.max(...totals), Math.min(...totals)].map((v) => spec.format(v).length),
  );
  return chars * theme.labelSize * theme.glyphRatio;
}

/**
 * Largeur réservée à l'axe des valeurs sous des barres debout : le plus long des nombres écrits (`valueLabelWidth`) plus la marge
 * de l'axe. Une valeur longue (« 12 500 tickets ») prend donc sa place, au lieu de quatre corps de texte fixes.
 */
export function valueAxisWidth(spec: ChartSpec, theme: ChartTheme): number {
  return valueLabelWidth(spec, theme) + theme.plotInset;
}

/**
 * Marge droite sous des barres couchées : la dernière graduation de l'axe des valeurs déborde de moitié sur la droite, d'une demi-
 * largeur du plus long des nombres écrits (`valueLabelWidth`), jamais moins que la marge du tracé.
 */
export function horizontalRightMargin(spec: ChartSpec, theme: ChartTheme): number {
  return Math.max(theme.plotInset, Math.ceil(valueLabelWidth(spec, theme) / 2));
}

/**
 * Place des étiquettes de catégorie sous des barres debout : chaque bande reçoit sa largeur moins un intervalle, et l'étiquette
 * passe à la ligne dans cette largeur. Quand une bande fait moins de trois fois l'épaisseur d'une barre, les noms se chevaucheraient :
 * les barres se couchent, les noms sont alors à gauche, lisibles en entier. La largeur de l'axe des valeurs vient des nombres écrits
 * (`valueAxisWidth`).
 */
export function layoutOf(spec: ChartSpec, theme: ChartTheme): Layout {
  const { kind, horizontal, categories, width } = spec;
  if (kind !== 'bar' || horizontal || width <= 0 || categories.length === 0 || theme.barMax <= 0)
    return { horizontal, labelWidth: undefined };
  const band = (width - valueAxisWidth(spec, theme) - theme.plotInset) / categories.length;
  if (band < theme.barMax * 3) return { horizontal: true, labelWidth: undefined };
  return { horizontal: false, labelWidth: Math.floor(band - theme.plotInset) };
}

/** Motif d'une série. Les rayures sont à 45° ou 135°, jamais à l'horizontale ni à la verticale (elles se lisent comme une grille). */
export interface DecalSpec {
  shape: 'stripe' | 'dot' | 'diamond';
  /** Angle des rayures, en degrés (45 ou 135) ; sans objet pour un point. */
  angle: number;
  /** Période du motif, en multiples de l'intervalle des jetons (`chart.gap-width`). */
  period: number;
}

/**
 * Huit motifs distincts, un par rang de teinte : deux angles et deux espacements de rayures, puis des points et des losanges. Le
 * poids visuel reste voisin d'un rang à l'autre. Les courbes et les aires n'ont pas de remplissage assez dense pour une trame : leur point change de forme (`MARKERS`).
 */
export const DECALS: readonly DecalSpec[] = [
  { shape: 'stripe', angle: 45, period: 3 },
  { shape: 'stripe', angle: 135, period: 3 },
  { shape: 'stripe', angle: 45, period: 6 },
  { shape: 'stripe', angle: 135, period: 6 },
  { shape: 'dot', angle: 0, period: 3 },
  { shape: 'dot', angle: 0, period: 6 },
  { shape: 'diamond', angle: 0, period: 3 },
  { shape: 'diamond', angle: 0, period: 6 },
];

/** Formes de point des courbes quand les motifs sont actifs : quatre formes, répétées sur les rangs 5 à 8 avec une autre teinte. */
export const MARKERS = ['circle', 'rect', 'triangle', 'diamond'] as const;
export type Marker = (typeof MARKERS)[number];

export const markerOf = (slot: number): Marker => MARKERS[(slot - 1) % MARKERS.length] as Marker;

type Option = Record<string, unknown>;

/** Une décalque ECharts depuis un motif : une rayure (ou un point) répété, tourné, dans la couleur du fond. */
function decalOf(spec: DecalSpec, theme: ChartTheme): Option {
  const unit = theme.gap;
  const period = unit * spec.period;
  const base = { symbolKeepAspect: true, color: theme.decalColor, backgroundColor: null };
  if (spec.shape === 'stripe') {
    return {
      ...base,
      symbol: 'rect',
      symbolSize: 1,
      dashArrayX: [1, 0],
      dashArrayY: [unit, period - unit],
      rotation: (spec.angle * Math.PI) / 180,
    };
  }
  return {
    ...base,
    symbol: spec.shape === 'dot' ? 'circle' : 'rect',
    symbolSize: unit,
    dashArrayX: [period - unit],
    dashArrayY: [period - unit],
    rotation: spec.shape === 'diamond' ? Math.PI / 4 : 0,
  };
}

/** Rayon de l'extrémité d'une barre : arrondie du côté de la valeur, droite sur la ligne de base. */
function barRadius(value: number, horizontal: boolean, r: number): number[] {
  if (horizontal) return value >= 0 ? [0, r, r, 0] : [r, 0, 0, r];
  return value >= 0 ? [r, r, 0, 0] : [0, 0, r, r];
}

/**
 * Dans une pile, seule la dernière part visible d'une catégorie est arrondie : les autres se touchent à angle droit, séparées par
 * l'intervalle. Hors pile, chaque barre est arrondie.
 */
function topOfStack(series: readonly ChartSeries[], category: number): number {
  for (let i = series.length - 1; i >= 0; i--)
    if (isPlottable(series[i]?.values[category])) return i;
  return -1;
}

export interface TipRow {
  slot: number;
  label: string;
  value: string;
}

/** Infobulle : le nom de la catégorie, puis une ligne par série qui a une valeur. Du DOM, pas du HTML (aucun attribut `style`). */
export function tooltipElement(heading: string, rows: readonly TipRow[]): HTMLElement {
  const root = document.createElement('div');
  root.className = 'ath-chart-tip';
  const title = document.createElement('div');
  title.className = 'ath-chart-tip__heading';
  title.textContent = heading;
  root.append(title);
  for (const row of rows) {
    const line = document.createElement('div');
    line.className = 'ath-chart-tip__row';
    const swatch = document.createElement('span');
    swatch.className = 'ath-chart-tip__swatch';
    swatch.dataset['slot'] = String(row.slot);
    const label = document.createElement('span');
    label.className = 'ath-chart-tip__label';
    label.textContent = row.label;
    const value = document.createElement('span');
    value.className = 'ath-chart-tip__value';
    value.textContent = row.value;
    line.append(swatch, label, value);
    root.append(line);
  }
  return root;
}

interface TipParam {
  seriesIndex?: number;
  dataIndex?: number;
}

export function buildOption(spec: ChartSpec, theme: ChartTheme): Option {
  const { kind, stacked, categories, series, format, decals } = spec;
  const { horizontal, labelWidth } = layoutOf(spec, theme);
  const font = { fontFamily: theme.fontFamily };
  const category = {
    type: 'category',
    data: categories.map((c) => c.label),
    inverse: horizontal,
    boundaryGap: kind === 'bar',
    axisLine: {
      show: true,
      lineStyle: { color: theme.axisLine, width: theme.lineThin, type: 'solid' },
    },
    axisTick: { show: false },
    axisLabel: {
      ...font,
      color: theme.labelFg,
      fontSize: theme.labelSize,
      fontWeight: theme.labelWeight,
      margin: theme.plotInset,
      // La hauteur de ligne des jetons : sans elle, le bas des lettres à jambage (g, q, p) est rogné par le bord du tracé.
      lineHeight: theme.labelLineHeight,
      // Barres : chaque catégorie est nommée, aucune n'est omise pour gagner de la place (la vue tableau les liste toutes). Un nom
      // trop long pour sa bande passe à la ligne, ou les barres se couchent (`layoutOf`).
      ...(kind === 'bar' ? { interval: 0 } : {}),
      ...(labelWidth !== undefined ? { width: labelWidth, overflow: 'break' } : {}),
    },
  };
  const value = {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: {
      ...font,
      color: theme.labelFg,
      fontSize: theme.labelSize,
      fontWeight: theme.labelWeight,
      margin: theme.plotInset,
      formatter: (n: number) => format(n),
    },
    splitLine: {
      show: true,
      lineStyle: { color: theme.gridLine, width: theme.lineThin, type: 'solid' },
    },
    ...(kind === 'bar' || kind === 'area' ? { min: 0 } : {}),
  };

  const echartsSeries = series.map((s, index) => {
    const slot = slotOf(s, index);
    const color = theme.series[slot - 1] ?? theme.neutral;
    const linked = s.values.some((_, i) => hrefAt(s, i) !== undefined);
    const common = {
      name: s.label,
      stack: stacked ? 'total' : undefined,
      cursor: linked ? 'pointer' : 'default',
      emphasis: { focus: 'none', itemStyle: { borderColor: theme.hoverStroke } },
    };
    if (kind === 'bar') {
      return {
        ...common,
        type: 'bar',
        barMaxWidth: theme.barMax,
        // Le motif est donné série par série : la palette de motifs d'ECharts les attribue par nom de série, dans une table commune
        // à tous les graphiques de la page, donc dans un ordre qui change d'un graphique à l'autre.
        itemStyle: {
          color,
          borderColor: theme.surface,
          borderWidth: theme.gap,
          ...(decals ? { decal: decalOf(DECALS[slot - 1] as DecalSpec, theme) } : {}),
        },
        data: s.values.map((v, ci) =>
          isPlottable(v)
            ? {
                value: v,
                itemStyle: {
                  borderRadius:
                    !stacked || topOfStack(series, ci) === index
                      ? barRadius(v, horizontal, theme.barRadius)
                      : [0, 0, 0, 0],
                },
              }
            : { value: null },
        ),
      };
    }
    return {
      ...common,
      type: 'line',
      connectNulls: false,
      symbol: decals ? markerOf(slot) : 'circle',
      symbolSize: theme.symbolSize,
      lineStyle: { color, width: theme.lineWidth, cap: 'round', join: 'round' },
      itemStyle: { color, borderColor: theme.surface, borderWidth: theme.gap },
      ...(kind === 'area' ? { areaStyle: { color, opacity: theme.areaOpacity } } : {}),
      data: s.values.map((v) => (isPlottable(v) ? v : null)),
    };
  });

  const tooltipFormatter = (raw: unknown): HTMLElement => {
    const params = (Array.isArray(raw) ? raw : [raw]) as TipParam[];
    const at = params[0]?.dataIndex ?? 0;
    const rows: TipRow[] = [];
    series.forEach((s, index) => {
      const v = s.values[at];
      if (isPlottable(v)) rows.push({ slot: slotOf(s, index), label: s.label, value: format(v) });
    });
    return tooltipElement(categories[at]?.label ?? '', rows);
  };

  return {
    animation: false,
    textStyle: { ...font },
    // Les motifs passent par `itemStyle.decal` de chaque série ; la description est écrite par `Chart` (langue de l'interface).
    aria: { enabled: true, label: { enabled: false } },
    grid: {
      left: 0,
      // La dernière graduation d'un axe horizontal déborde de moitié sur la droite : de la place pour ses chiffres, mesurée sur les nombres écrits.
      right: horizontal ? horizontalRightMargin(spec, theme) : theme.plotInset,
      top: theme.plotInset,
      // De la place sous la dernière ligne d'étiquettes, la même qu'au-dessus du tracé.
      bottom: theme.plotInset,
      containLabel: true,
    },
    tooltip: {
      trigger: 'axis',
      confine: true,
      // WCAG 1.4.13 : l'infobulle reste quand le pointeur passe dessus (`enterable`), se ferme par Échap (`Chart`), et n'a pas de fondu.
      enterable: true,
      transitionDuration: 0,
      className: 'ath-chart-tip-host',
      backgroundColor: theme.tipBg,
      borderWidth: 0,
      padding: [theme.tipPaddingY, theme.tipPaddingX],
      textStyle: {
        ...font,
        color: theme.tipFg,
        fontSize: theme.tipSize,
        fontWeight: theme.tipWeight,
      },
      // Aucune ombre : un décalage et un flou nuls, dans la couleur du fond de l'infobulle.
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      shadowColor: theme.tipBg,
      extraCssText: `border-radius:${theme.tipRadius}px`,
      axisPointer: {
        type: 'line',
        lineStyle: { color: theme.axisLine, width: theme.lineThin, type: 'solid' },
      },
      formatter: tooltipFormatter,
    },
    xAxis: horizontal ? value : category,
    yAxis: horizontal ? category : value,
    series: echartsSeries,
  };
}
