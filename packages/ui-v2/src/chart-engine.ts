import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';

/**
 * Moteur de tracé : Apache ECharts 5.6, seulement ce que `Chart` emploie (barres, courbes, grille, infobulle, `aria` et motifs) et
 * le rendu SVG. Ce fichier est le seul à importer ECharts, et seul `Chart.tsx` l'atteint, par `import('./chart-engine')` : le moteur
 * forme un paquet à part, chargé au premier graphique affiché, jamais dans le paquet d'entrée (test : `chart-bundle.test.ts`).
 * Le rendu SVG ne passe pas par un canevas : il reste net à l'impression et se pose sous la CSP de production (`style-src 'self'`).
 */
echarts.use([BarChart, LineChart, AriaComponent, GridComponent, TooltipComponent, SVGRenderer]);

export interface PointEvent {
  seriesIndex: number;
  dataIndex: number;
  /** Clic avec `Ctrl` ou `Cmd` : l'appelant ouvre le lien dans un autre onglet. */
  newTab: boolean;
}

export interface ChartInstance {
  /** Remplace entièrement le tracé : les séries retirées disparaissent, rien n'est fusionné. */
  render(option: Record<string, unknown>): void;
  resize(): void;
  /** Ferme l'infobulle ouverte. */
  hideTip(): void;
  /** Un clic sur un point (barre ou point de courbe). */
  onPoint(handler: (event: PointEvent) => void): void;
  dispose(): void;
}

interface ClickParams {
  componentType?: string;
  seriesIndex?: number;
  dataIndex?: number;
  event?: { event?: MouseEvent };
}

export function createChart(host: HTMLElement): ChartInstance {
  const chart = echarts.init(host, undefined, { renderer: 'svg' });
  return {
    render: (option) => chart.setOption(option as echarts.EChartsCoreOption, { notMerge: true }),
    resize: () => chart.resize(),
    hideTip: () => chart.dispatchAction({ type: 'hideTip' }),
    onPoint: (handler) => {
      chart.on('click', (raw: unknown) => {
        const p = raw as ClickParams;
        if (
          p.componentType !== 'series' ||
          p.seriesIndex === undefined ||
          p.dataIndex === undefined
        )
          return;
        const native = p.event?.event;
        handler({
          seriesIndex: p.seriesIndex,
          dataIndex: p.dataIndex,
          newTab: Boolean(native?.ctrlKey || native?.metaKey),
        });
      });
    },
    dispose: () => chart.dispose(),
  };
}
