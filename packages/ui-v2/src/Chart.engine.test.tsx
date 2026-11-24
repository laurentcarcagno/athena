// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chart, type ChartMessages } from './Chart';
import type { ChartSeries } from './chart-model';
import { getInstanceByDom } from 'echarts/core';
import { fireEvent } from '@testing-library/react';
import { resolved } from '@athena/tokens-v2';
import { applyTokens, inheritCustomProperties } from './test-utils';

/**
 * Le vrai moteur (ECharts, rendu SVG) dans jsdom : il trace sans canevas et sans balise `<style>`. Les contrôles de CSP faits ici
 * sont ceux qu'un test peut voir ; la politique elle-même est vérifiée dans Chromium sous les en-têtes de production (PROGRESS, L15b).
 */
const messages: ChartMessages = {
  viewTable: 'Vue tableau',
  exportCsv: 'Exporter en CSV',
  categoryHeader: 'Catégorie',
  legend: 'Légende',
  noValue: 'Aucune valeur',
  summary: () => 'Résumé.',
  peak: () => '',
  seriesCapped: () => '',
  loading: 'Chargement du graphique',
  empty: 'Aucune donnée',
  loadError: 'Erreur',
  retry: 'Réessayer',
};

const categories = [
  { key: 'a', label: 'Exigences' },
  { key: 'b', label: 'Tests' },
  { key: 'c', label: 'Tâches' },
];
const series: ChartSeries[] = [
  { key: 'v', label: 'Validé', values: [10, 20, 5] },
  { key: 't', label: 'À faire', values: [5, 4, 30] },
];

const SIZE = { width: 600, height: 280 };

beforeEach(() => {
  applyTokens('encre', 'light', 'normal');
  inheritCustomProperties();
  // jsdom n'a pas de canevas : le moteur y mesure la largeur du texte (une largeur de six pixels par caractère suffit ici).
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        font: '',
        measureText: (text: string) => ({ width: text.length * 6 }),
      }) as unknown as CanvasRenderingContext2D,
  );
  // jsdom ne mesure rien : le moteur lit la taille de son conteneur.
  for (const [name, value] of [
    ['clientWidth', SIZE.width],
    ['clientHeight', SIZE.height],
    ['offsetWidth', SIZE.width],
    ['offsetHeight', SIZE.height],
  ] as const)
    vi.spyOn(HTMLElement.prototype, name, 'get').mockReturnValue(value);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('style');
});

async function drawn(props: Partial<Parameters<typeof Chart>[0]> = {}) {
  const view = render(
    <Chart
      title="Avancement"
      kind="bar"
      categories={categories}
      series={series}
      messages={messages}
      {...props}
    />,
  );
  await waitFor(() => expect(view.container.querySelector('.ath-chart__plot svg')).not.toBeNull(), {
    timeout: 10_000,
  });
  const svg = view.container.querySelector('.ath-chart__plot svg') as SVGSVGElement;
  await waitFor(() => expect(svg.querySelectorAll('path').length).toBeGreaterThan(3));
  return { ...view, svg };
}

describe('Chart avec le moteur', () => {
  it('trace des barres SVG aux teintes des jetons, sans canevas', async () => {
    const { svg, container } = await drawn();
    expect(container.querySelector('canvas')).toBeNull();
    const fills = [...svg.querySelectorAll('path')].map((p) =>
      p.getAttribute('fill')?.toLowerCase(),
    );
    const table = resolved.encre.light.normal as Record<string, string>;
    expect(fills).toContain(table['--ath-chart-series-1']?.toLowerCase());
    expect(fills).toContain(table['--ath-chart-series-2']?.toLowerCase());
  });

  it('aucune balise <style> et aucun attribut de style posé par setAttribute (CSP style-src self)', async () => {
    const written: string[] = [];
    const original = Element.prototype.setAttribute;
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (name.toLowerCase() === 'style') written.push(`${this.tagName}:${value}`);
      return original.call(this, name, value);
    });
    const { container } = await drawn({ decals: true });
    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(container.querySelectorAll('.ath-chart__plot style')).toHaveLength(0);
    expect(written).toEqual([]);
  });

  it('le moteur n’écrit pas de description : aucun aria-label sur le tracé, sauf celui du composant', async () => {
    const { container } = await drawn();
    const plot = container.querySelector('.ath-chart__plot') as HTMLElement;
    expect(plot.getAttribute('aria-label')).toBe('Avancement');
    expect(plot.getAttribute('role')).toBe('img');
  });

  it('motifs actifs : des trames dans le SVG, une par série', async () => {
    const { svg } = await drawn({ decals: true });
    expect(svg.querySelectorAll('pattern').length).toBeGreaterThanOrEqual(2);
  });

  it('sans motifs : aucune trame', async () => {
    const { svg } = await drawn({ decals: false });
    expect(svg.querySelectorAll('pattern')).toHaveLength(0);
  });

  it('courbes et aires se tracent aussi', async () => {
    for (const kind of ['line', 'area'] as const) {
      const { svg, unmount } = await drawn({ kind, stacked: kind === 'area' });
      expect(svg.querySelectorAll('path').length).toBeGreaterThan(4);
      unmount();
    }
  });

  it('un changement de mode redessine avec les teintes du mode', async () => {
    const { svg } = await drawn();
    const before = new Set([...svg.querySelectorAll('[fill]')].map((e) => e.getAttribute('fill')));
    applyTokens('encre', 'dark', 'normal');
    document.documentElement.setAttribute('data-mode', 'dark');
    await waitFor(() => {
      const now = new Set(
        [...document.querySelectorAll('.ath-chart__plot svg [fill]')].map((e) =>
          e.getAttribute('fill'),
        ),
      );
      expect([...now].some((f) => !before.has(f))).toBe(true);
    });
    document.documentElement.removeAttribute('data-mode');
  });

  it('démonter libère le moteur : plus de SVG', async () => {
    const { unmount } = await drawn();
    unmount();
    expect(document.querySelector('.ath-chart__plot')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });
  it('infobulle : le contenu est du DOM construit, aucun attribut de style posé par setAttribute, Échap la ferme', async () => {
    const written: string[] = [];
    const original = Element.prototype.setAttribute;
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (name.toLowerCase() === 'style') written.push(`${this.tagName}:${value}`);
      return original.call(this, name, value);
    });
    const { container } = await drawn();
    const host = container.querySelector('.ath-chart__plot') as HTMLElement;
    const chart = getInstanceByDom(host);
    expect(chart).toBeTruthy();
    chart?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 });
    await waitFor(() => expect(host.querySelector('.ath-chart-tip')).not.toBeNull());
    const tip = host.querySelector('.ath-chart-tip') as HTMLElement;
    expect(tip.querySelector('.ath-chart-tip__heading')?.textContent).toBe('Tests');
    expect([...tip.querySelectorAll('.ath-chart-tip__value')].map((v) => v.textContent)).toEqual([
      '20',
      '4',
    ]);
    const shell = tip.closest('.ath-chart-tip-host') as HTMLElement;
    expect(shell.style.visibility).not.toBe('hidden');
    expect(shell.style.boxShadow).toMatch(/^0px 0px 0px/);
    expect(shell.style.transition).toBe('');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(shell.style.visibility).toBe('hidden'));
    expect(written).toEqual([]);
    expect(document.querySelectorAll('style')).toHaveLength(0);
  });
});
