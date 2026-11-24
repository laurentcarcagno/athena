import { MAX_SERIES } from './chart-model';

/**
 * Lecture des jetons par le tracé. Le tracé est un SVG dessiné par ECharts : ses couleurs, ses épaisseurs et ses corps de texte sont
 * des valeurs que le moteur doit recevoir en clair, pas des `var(--ath-…)`. On les lit donc sur l'élément du graphique (les jetons
 * de composant `chart.*` renvoient aux jetons sémantiques du thème, du mode et de la densité en vigueur) et on les relit quand le
 * thème, le mode ou la densité change. Aucune valeur n'est écrite ici : une variable absente donne une chaîne vide, et le moteur
 * prend alors sa valeur par défaut (les tests vérifient qu'aucune variable lue n'est absente des jetons).
 */
export interface ChartTheme {
  /** Teintes des huit rangs, puis la teinte neutre. */
  series: readonly string[];
  neutral: string;
  surface: string;
  decalColor: string;
  hoverStroke: string;
  axisLine: string;
  gridLine: string;
  labelFg: string;
  legendFg: string;
  tipBg: string;
  tipFg: string;
  fontFamily: string;
  labelSize: number;
  /** Hauteur de ligne d'une étiquette, en pixels. */
  labelLineHeight: number;
  labelWeight: string;
  legendSize: number;
  legendWeight: string;
  tipSize: number;
  tipWeight: string;
  barMax: number;
  barRadius: number;
  gap: number;
  lineWidth: number;
  lineThin: number;
  symbolSize: number;
  /** Marge du tracé (jeton `chart.plot-inset`) : au bord de la grille, entre une étiquette et son axe, entre deux étiquettes. */
  plotInset: number;
  /** Largeur moyenne d'un caractère d'étiquette, en fraction du corps du texte : elle réserve la place de l'axe des valeurs. */
  glyphRatio: number;
  areaOpacity: number;
  legendSwatchWidth: number;
  legendSwatchHeight: number;
  legendGap: number;
  tipRadius: number;
  tipPaddingX: number;
  tipPaddingY: number;
  /** 1 si le thème veut des motifs par défaut (contraste élevé), sinon 0. */
  decal: number;
}

/** Longueur CSS en pixels : `px`, ou `rem` et `em` ramenés à la taille de police de la racine. Une valeur illisible donne 0. */
export function cssPx(value: string, rootPx: number): number {
  const match = /^\s*(-?\d*\.?\d+)\s*(px|rem|em)?\s*$/.exec(value);
  if (!match) return 0;
  const amount = Number.parseFloat(match[1] as string);
  return match[2] === 'rem' || match[2] === 'em' ? amount * rootPx : amount;
}

/** Variables lues sur l'élément du graphique. Liste exhaustive : le test de la feuille vérifie qu'elles existent toutes. */
export const CHART_VARIABLES = [
  ...Array.from({ length: MAX_SERIES }, (_, i) => `--ath-chart-series-${i + 1}`),
  '--ath-chart-series-neutral',
  '--ath-chart-surface',
  '--ath-chart-decal-color',
  '--ath-chart-hover-stroke',
  '--ath-chart-axis-line',
  '--ath-chart-grid-line',
  '--ath-chart-label-fg',
  '--ath-chart-legend-fg',
  '--ath-chart-tip-bg',
  '--ath-chart-tip-fg',
  '--ath-chart-label-text-family',
  '--ath-chart-label-text-size',
  '--ath-chart-label-text-weight',
  '--ath-chart-label-text-line-height',
  '--ath-chart-legend-text-size',
  '--ath-chart-legend-text-weight',
  '--ath-chart-tip-text-size',
  '--ath-chart-tip-text-weight',
  '--ath-chart-bar-max',
  '--ath-chart-bar-radius',
  '--ath-chart-gap-width',
  '--ath-chart-line-width',
  '--ath-chart-line-thin',
  '--ath-chart-symbol-size',
  '--ath-chart-plot-inset',
  '--ath-chart-label-glyph-ratio',
  '--ath-chart-area-opacity',
  '--ath-chart-legend-swatch-width',
  '--ath-chart-legend-swatch-height',
  '--ath-chart-legend-gap',
  '--ath-chart-tip-radius',
  '--ath-chart-tip-padding-x',
  '--ath-chart-tip-padding-y',
  '--ath-chart-decal',
] as const;

/** Lit les jetons du graphique sur `element` (le style calculé résout les alias de jetons). */
export function readChartTheme(element: Element): ChartTheme {
  const style = getComputedStyle(element);
  const read = (name: (typeof CHART_VARIABLES)[number]) => style.getPropertyValue(name).trim();
  const rootPx = Number.parseFloat(
    getComputedStyle(element.ownerDocument.documentElement).fontSize,
  );
  const root = Number.isFinite(rootPx) && rootPx > 0 ? rootPx : 0;
  const px = (name: (typeof CHART_VARIABLES)[number]) => cssPx(read(name), root);
  const ratio = (name: (typeof CHART_VARIABLES)[number]) => {
    const n = Number.parseFloat(read(name));
    return Number.isFinite(n) ? n : 0;
  };
  return {
    series: Array.from({ length: MAX_SERIES }, (_, i) =>
      read(`--ath-chart-series-${i + 1}` as never),
    ),
    neutral: read('--ath-chart-series-neutral'),
    surface: read('--ath-chart-surface'),
    decalColor: read('--ath-chart-decal-color'),
    hoverStroke: read('--ath-chart-hover-stroke'),
    axisLine: read('--ath-chart-axis-line'),
    gridLine: read('--ath-chart-grid-line'),
    labelFg: read('--ath-chart-label-fg'),
    legendFg: read('--ath-chart-legend-fg'),
    tipBg: read('--ath-chart-tip-bg'),
    tipFg: read('--ath-chart-tip-fg'),
    fontFamily: read('--ath-chart-label-text-family'),
    labelSize: px('--ath-chart-label-text-size'),
    // La hauteur de ligne d'un jeton est un rapport (1,45) : elle se lit en pixels sur le corps du texte.
    labelLineHeight:
      ratio('--ath-chart-label-text-line-height') * px('--ath-chart-label-text-size'),
    labelWeight: read('--ath-chart-label-text-weight'),
    legendSize: px('--ath-chart-legend-text-size'),
    legendWeight: read('--ath-chart-legend-text-weight'),
    tipSize: px('--ath-chart-tip-text-size'),
    tipWeight: read('--ath-chart-tip-text-weight'),
    barMax: px('--ath-chart-bar-max'),
    barRadius: px('--ath-chart-bar-radius'),
    gap: px('--ath-chart-gap-width'),
    lineWidth: px('--ath-chart-line-width'),
    lineThin: px('--ath-chart-line-thin'),
    symbolSize: px('--ath-chart-symbol-size'),
    plotInset: px('--ath-chart-plot-inset'),
    glyphRatio: ratio('--ath-chart-label-glyph-ratio'),
    areaOpacity: ratio('--ath-chart-area-opacity'),
    legendSwatchWidth: px('--ath-chart-legend-swatch-width'),
    legendSwatchHeight: px('--ath-chart-legend-swatch-height'),
    legendGap: px('--ath-chart-legend-gap'),
    tipRadius: px('--ath-chart-tip-radius'),
    tipPaddingX: px('--ath-chart-tip-padding-x'),
    tipPaddingY: px('--ath-chart-tip-padding-y'),
    decal: ratio('--ath-chart-decal'),
  };
}
