// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chart, type ChartMessages, type ChartProps } from './Chart';
import type { ChartSeries } from './chart-model';
import type { ChartInstance, PointEvent } from './chart-engine';
import { applyTokens, inheritCustomProperties, violationsOf } from './test-utils';

/** Le moteur est remplacé : ces tests vérifient le composant (états, tableau, export, liens). Le vrai moteur : `Chart.engine.test.tsx`. */
const engine = vi.hoisted(() => ({
  instances: [] as {
    render: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    hideTip: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    emit: (event: PointEvent) => void;
  }[],
  failures: 0,
}));

vi.mock('./chart-engine', () => ({
  createChart: (): ChartInstance => {
    if (engine.failures > 0) {
      engine.failures -= 1;
      throw new Error('moteur indisponible');
    }
    let handler: ((event: PointEvent) => void) | undefined;
    const instance = {
      render: vi.fn(),
      resize: vi.fn(),
      hideTip: vi.fn(),
      dispose: vi.fn(),
      emit: (event: PointEvent) => handler?.(event),
    };
    engine.instances.push(instance);
    return {
      render: instance.render,
      resize: instance.resize,
      hideTip: instance.hideTip,
      dispose: instance.dispose,
      onPoint: (h) => {
        handler = h;
      },
    };
  },
}));

const messages: ChartMessages = {
  viewTable: 'Vue tableau',
  exportCsv: 'Exporter en CSV',
  categoryHeader: 'Catégorie',
  legend: 'Légende',
  noValue: 'Aucune valeur',
  summary: (i) => `${i.kind}, ${i.series} séries sur ${i.categories} catégories.`,
  peak: (value, category) => `Maximum : ${value}, ${category}.`,
  seriesCapped: (shown, total) => `${shown} séries tracées sur ${total}.`,
  loading: 'Chargement du graphique',
  empty: 'Aucune donnée à tracer',
  emptyHint: 'Le graphique apparaît dès qu’une valeur existe.',
  loadError: 'Le graphique n’a pas pu être chargé',
  retry: 'Réessayer le chargement',
};

const categories = [
  { key: 'a', label: 'Exigences' },
  { key: 'b', label: 'Tests' },
];
const series: ChartSeries[] = [
  { key: 'v', label: 'Validé', values: [10, 20], hrefs: ['/p/a', '/p/b'] },
  { key: 't', label: 'À faire', values: [5, null] },
];

function setup(props: Partial<ChartProps> = {}) {
  return render(
    <Chart
      title="Avancement par tracker"
      kind="bar"
      categories={categories}
      series={series}
      locale="fr"
      messages={messages}
      {...props}
    />,
  );
}

/** jsdom n'a pas `Blob.text()` ; le BOM est conservé (un lecteur de texte l'ôterait). */
const textOf = (blob: Blob | undefined) =>
  new Promise<string>((resolve, reject) => {
    if (!blob) return reject(new Error('aucun fichier'));
    const reader = new FileReader();
    reader.onload = () =>
      resolve(new TextDecoder('utf-8', { ignoreBOM: true }).decode(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

/**
 * Clique un lien et dit si l'application a empêché la navigation. Le clic est arrêté ensuite, à la fin de sa propagation : un lien
 * ordinaire que rien n'intercepte ferait naviguer jsdom, qui ne sait pas le faire et le dit sur sa console (« Not implemented:
 * navigation »), après le test.
 */
function isPrevented(link: HTMLElement, init: MouseEventInit = {}): boolean {
  let prevented = false;
  const stop = (event: Event) => {
    prevented = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener('click', stop);
  fireEvent.click(link, init);
  document.removeEventListener('click', stop);
  return prevented;
}

/** Attend que le moteur soit chargé et ait tracé. */
async function ready() {
  await waitFor(() => expect(engine.instances.at(-1)?.render).toHaveBeenCalled());
}

beforeEach(() => {
  engine.instances.length = 0;
  engine.failures = 0;
  applyTokens('encre', 'light', 'normal');
  inheritCustomProperties();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-mode');
});

/** Un `ResizeObserver` que le test commande : jsdom n'a ni mise en page ni redimensionnement. */
const resizing = vi.hoisted(() => ({ callbacks: [] as (() => void)[], width: 0 }));

describe('Chart : redimensionnement et mise en page décrite', () => {
  beforeEach(() => {
    resizing.callbacks.length = 0;
    resizing.width = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resizing.callbacks.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => resizing.width,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['clientWidth'];
  });
  const resize = (width: number) =>
    act(() => {
      resizing.width = width;
      for (const callback of resizing.callbacks) callback();
    });

  it('un redimensionnement redessine avec la nouvelle largeur : des barres debout se couchent à 390 px', async () => {
    resizing.width = 1200;
    setup({ horizontal: false });
    await ready();
    const instance = engine.instances.at(-1)!;
    const first = instance.render.mock.calls.at(-1)![0];
    expect(first.xAxis.type).toBe('category');
    const before = instance.render.mock.calls.length;
    resize(120);
    await waitFor(() => expect(instance.render.mock.calls.length).toBeGreaterThan(before));
    expect(instance.resize).toHaveBeenCalled();
    const narrow = instance.render.mock.calls.at(-1)![0];
    expect(narrow.yAxis.type).toBe('category');
    resize(1200);
    await waitFor(() => expect(instance.render.mock.calls.at(-1)![0].xAxis.type).toBe('category'));
  });

  it('le résumé du lecteur d’écran suit la mise en page tracée, pas la demande', async () => {
    const summary = vi.fn(messages.summary);
    resizing.width = 1200;
    setup({ horizontal: false, messages: { ...messages, summary } });
    await ready();
    await waitFor(() => expect(summary).toHaveBeenCalled());
    expect(summary.mock.calls.at(-1)![0].horizontal).toBe(false);
    resize(120);
    await waitFor(() => expect(summary.mock.calls.at(-1)![0].horizontal).toBe(true));
    resize(1200);
    await waitFor(() => expect(summary.mock.calls.at(-1)![0].horizontal).toBe(false));
  });
});

describe('Chart : tracé', () => {
  it('le tracé est une image nommée par le titre et décrite (résumé et maximum)', async () => {
    setup();
    await ready();
    const plot = screen.getByRole('img', { name: 'Avancement par tracker' });
    const description = document.getElementById(plot.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toBe('bar, 2 séries sur 2 catégories. Maximum : 20, Tests.');
    expect(screen.getByRole('figure', { name: 'Avancement par tracker' })).toBeTruthy();
  });

  it('le moteur est chargé à la demande, une seule fois, et rendu à la fin', async () => {
    const { unmount } = setup();
    expect(engine.instances).toHaveLength(0);
    await ready();
    expect(engine.instances).toHaveLength(1);
    unmount();
    expect(engine.instances[0]?.dispose).toHaveBeenCalledTimes(1);
  });

  it('pendant le chargement du moteur, un squelette tient la place', async () => {
    setup();
    expect(screen.getByRole('status')).toHaveProperty('textContent', 'Chargement du graphique');
    await ready();
    await waitFor(() => expect(screen.queryByText('Chargement du graphique')).toBeNull());
  });

  it('l’option reçoit les données et les jetons lus sur la page', async () => {
    setup({ kind: 'line', stacked: false });
    await ready();
    const option = engine.instances[0]?.render.mock.calls[0]?.[0] as Record<string, any>;
    expect(option.series).toHaveLength(2);
    expect(option.series[0].type).toBe('line');
    expect(option.series[0].name).toBe('Validé');
    expect(option.series[0].itemStyle.color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('relit les jetons quand le mode change', async () => {
    setup();
    await ready();
    const render = engine.instances[0]?.render as ReturnType<typeof vi.fn>;
    const before = (render.mock.calls.at(-1)?.[0] as Record<string, any>).series[0].itemStyle.color;
    applyTokens('encre', 'dark', 'normal');
    act(() => {
      document.documentElement.setAttribute('data-mode', 'dark');
    });
    await waitFor(() => {
      const after = (render.mock.calls.at(-1)?.[0] as Record<string, any>).series[0].itemStyle
        .color;
      expect(after).not.toBe(before);
    });
  });

  it('une nouvelle série redessine sans recharger le moteur', async () => {
    const { rerender } = setup();
    await ready();
    const calls = engine.instances[0]?.render.mock.calls.length ?? 0;
    rerender(
      <Chart
        title="Avancement par tracker"
        kind="bar"
        categories={categories}
        series={[...series, { key: 'x', label: 'Revue', values: [1, 2] }]}
        messages={messages}
      />,
    );
    await waitFor(() =>
      expect(engine.instances[0]?.render.mock.calls.length).toBeGreaterThan(calls),
    );
    expect(engine.instances).toHaveLength(1);
  });

  it('le moteur qui ne se charge pas : une erreur, et une relance qui réessaie', async () => {
    engine.failures = 1;
    setup();
    expect(await screen.findByText('Le graphique n’a pas pu être chargé')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer le chargement' }));
    await ready();
    expect(screen.queryByText('Le graphique n’a pas pu être chargé')).toBeNull();
    expect(engine.instances).toHaveLength(1);
  });
});

describe('Chart : liens', () => {
  it('un clic sur un point lié navigue vers son adresse', async () => {
    const onNavigate = vi.fn();
    setup({ onNavigate });
    await ready();
    engine.instances[0]?.emit({ seriesIndex: 0, dataIndex: 1, newTab: false });
    expect(onNavigate).toHaveBeenCalledWith('/p/b');
  });

  it('Ctrl ou Cmd ouvre un autre onglet, sans donner l’opener', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const onNavigate = vi.fn();
    setup({ onNavigate });
    await ready();
    engine.instances[0]?.emit({ seriesIndex: 0, dataIndex: 0, newTab: true });
    expect(open).toHaveBeenCalledWith('/p/a', '_blank', 'noopener');
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('un point sans adresse, ou sans valeur, ne mène nulle part', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const onNavigate = vi.fn();
    setup({ onNavigate });
    await ready();
    engine.instances[0]?.emit({ seriesIndex: 1, dataIndex: 0, newTab: false });
    engine.instances[0]?.emit({ seriesIndex: 1, dataIndex: 1, newTab: false });
    engine.instances[0]?.emit({ seriesIndex: 9, dataIndex: 0, newTab: true });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('l’écouteur voit toujours les dernières données', async () => {
    const onNavigate = vi.fn();
    const { rerender } = setup({ onNavigate });
    await ready();
    rerender(
      <Chart
        title="Avancement par tracker"
        kind="bar"
        categories={categories}
        series={[{ key: 'v', label: 'Validé', values: [1, 2], hrefs: ['/n/a', '/n/b'] }]}
        onNavigate={onNavigate}
        messages={messages}
      />,
    );
    engine.instances[0]?.emit({ seriesIndex: 0, dataIndex: 0, newTab: false });
    expect(onNavigate).toHaveBeenCalledWith('/n/a');
  });
});

describe('Chart : adresses et infobulle', () => {
  const unsafe: ChartSeries[] = [
    {
      key: 'u',
      label: 'Piégé',
      values: [1, 2, 3],
      hrefs: ['javascript:alert(1)', 'data:text/html,x', 'https://exemple.test/a'],
    },
  ];
  const three = [...categories, { key: 'c', label: 'Tâches' }];

  it('une adresse refusée par safeHref n’est pas un lien : ni clic, ni lien dans le tableau', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const onNavigate = vi.fn();
    setup({ series: unsafe, categories: three, onNavigate });
    await ready();
    for (const dataIndex of [0, 1])
      for (const newTab of [false, true])
        engine.instances[0]?.emit({ seriesIndex: 0, dataIndex, newTab });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    engine.instances[0]?.emit({ seriesIndex: 0, dataIndex: 2, newTab: false });
    expect(onNavigate).toHaveBeenCalledWith('https://exemple.test/a');
    await userEvent.click(screen.getByRole('button', { name: 'Vue tableau' }));
    const links = within(screen.getByRole('table')).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['https://exemple.test/a']);
  });

  it('un lien du tableau respecte onNavigate au clic simple, et laisse le navigateur faire sinon', () => {
    const onNavigate = vi.fn();
    setup({ onNavigate, defaultView: 'table' });
    const link = within(screen.getByRole('table')).getAllByRole('link')[0] as HTMLElement;
    expect(isPrevented(link)).toBe(true); // preventDefault : le routeur de l'application navigue
    expect(onNavigate).toHaveBeenCalledWith('/p/a');
    onNavigate.mockClear();
    expect(isPrevented(link, { ctrlKey: true })).toBe(false);
    expect(isPrevented(link, { metaKey: true })).toBe(false);
    expect(isPrevented(link, { button: 1 })).toBe(false);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('sans onNavigate, le lien du tableau est un lien ordinaire', () => {
    setup({ defaultView: 'table' });
    const link = within(screen.getByRole('table')).getAllByRole('link')[0] as HTMLElement;
    expect(isPrevented(link)).toBe(false);
  });

  it('Échap ferme l’infobulle, où que soit le focus, et seulement quand le moteur est prêt', async () => {
    setup();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await ready();
    const hideTip = engine.instances[0]?.hideTip as ReturnType<typeof vi.fn>;
    expect(hideTip).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(hideTip).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(hideTip).toHaveBeenCalledTimes(1);
  });

  it('une largeur mesurée redessine : le tracé reçoit la largeur du conteneur', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(326);
    const many = Array.from({ length: 6 }, (_, i) => ({ key: `c${i}`, label: `Catégorie ${i}` }));
    setup({
      categories: many,
      series: [{ key: 'v', label: 'Validé', values: [1, 2, 3, 4, 5, 6] }],
    });
    await waitFor(() => {
      const option = engine.instances[0]?.render.mock.calls.at(-1)?.[0] as Record<string, any>;
      expect(option.yAxis.type).toBe('category'); // 326 px pour six catégories : barres couchées
    });
  });
});

describe('Chart : légende', () => {
  it('deux séries ou plus : une légende, la teinte portée par le rang', async () => {
    setup();
    await ready();
    const legend = screen.getByRole('list', { name: 'Légende' });
    const items = within(legend).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['Validé', 'À faire']);
    expect(items.map((i) => i.querySelector('svg')?.getAttribute('data-slot'))).toEqual(['1', '2']);
  });

  it('une seule série : pas de légende (le titre dit ce qui est tracé)', async () => {
    setup({ series: [series[0] as ChartSeries] });
    await ready();
    expect(screen.queryByRole('list', { name: 'Légende' })).toBeNull();
  });

  it('le rang d’une série est celui de son slot : une série filtrée ne repeint pas les autres', async () => {
    setup({
      series: [
        { ...(series[1] as ChartSeries), slot: 2 },
        { ...(series[0] as ChartSeries), slot: 5 },
      ],
    });
    await ready();
    const slots = [...document.querySelectorAll('.ath-chart__legend svg')].map((s) =>
      s.getAttribute('data-slot'),
    );
    expect(slots).toEqual(['2', '5']);
  });

  it('motifs actifs : chaque pastille de barre porte sa trame, chaque courbe sa forme de point', async () => {
    const { unmount } = setup({ decals: true });
    await ready();
    await waitFor(() =>
      expect(document.querySelectorAll('.ath-chart__legend pattern')).toHaveLength(2),
    );
    unmount();
    setup({ decals: true, kind: 'line' });
    await ready();
    await waitFor(() =>
      expect(document.querySelectorAll('.ath-chart__legend .ath-chart__point').length).toBe(2),
    );
    expect(document.querySelectorAll('.ath-chart__legend pattern')).toHaveLength(0);
  });

  it('sans motifs, aucune trame dans la légende', async () => {
    setup({ decals: false });
    await ready();
    expect(document.querySelectorAll('.ath-chart__legend pattern')).toHaveLength(0);
  });

  it('le thème de contraste élevé active les motifs d’office, le réglage explicite l’emporte', async () => {
    applyTokens('encre-contraste', 'light', 'normal');
    const { unmount } = setup();
    await ready();
    await waitFor(() => expect(screen.getByRole('img').getAttribute('data-decals')).toBe('on'));
    unmount();
    setup({ decals: false });
    await ready();
    expect(screen.getByRole('img').getAttribute('data-decals')).toBe('off');
  });

  it('les couleurs forcées activent aussi les motifs', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === '(forced-colors: active)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    try {
      setup();
      await ready();
      await waitFor(() => expect(screen.getByRole('img').getAttribute('data-decals')).toBe('on'));
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('Chart : vue tableau', () => {
  it('la bascule affiche les mêmes valeurs en texte, avec les liens', async () => {
    setup();
    await ready();
    const toggle = screen.getByRole('button', { name: 'Vue tableau' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    const table = screen.getByRole('table', { name: 'Avancement par tracker' });
    const rows = within(table).getAllByRole('row');
    expect(rows.map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent))).toEqual([
      ['Catégorie', 'Validé', 'À faire'],
      ['Exigences', '10 (Validé, Exigences)', '5'],
      ['Tests', '20 (Validé, Tests)', '—Aucune valeur'],
    ]);
    const link = within(table).getByRole('link', { name: /^10/ });
    expect(link.getAttribute('href')).toBe('/p/a');
    expect(within(table).getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByRole('img')).toBeNull();
    expect(engine.instances[0]?.dispose).toHaveBeenCalled();
  });

  it('revenir au tracé relance le moteur', async () => {
    setup();
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Vue tableau' }));
    await userEvent.click(screen.getByRole('button', { name: 'Vue tableau' }));
    await waitFor(() => expect(engine.instances).toHaveLength(2));
    expect(screen.getByRole('img')).toBeTruthy();
  });

  it('démarre en tableau si on le demande, et dit chaque changement de vue', async () => {
    const onViewChange = vi.fn();
    setup({ defaultView: 'table', onViewChange });
    expect(screen.getByRole('table')).toBeTruthy();
    expect(engine.instances).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Vue tableau' }));
    expect(onViewChange).toHaveBeenCalledWith('chart');
  });

  it('le tableau liste toutes les séries, y compris celles qu’on ne trace pas, et un avis le dit', async () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      key: `s${i}`,
      label: `Série ${i}`,
      values: [i, i + 1],
    }));
    setup({ series: many, defaultView: 'table' });
    expect(screen.getByText('8 séries tracées sur 10.')).toBeTruthy();
    expect(within(screen.getByRole('table')).getAllByRole('columnheader')).toHaveLength(11);
  });

  it('une région défilable au clavier, nommée', async () => {
    setup({ defaultView: 'table' });
    const region = screen.getByRole('region', { name: 'Avancement par tracker' });
    expect(region.getAttribute('tabindex')).toBe('0');
  });
});

describe('Chart : export CSV', () => {
  function captureDownload() {
    const blobs: Blob[] = [];
    const create = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return 'blob:test';
    });
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ download: this.download, href: this.href });
    });
    return { blobs, clicked, create, revoke };
  }

  it('télécharge un fichier CSV marqué, du nom du graphique, et le dit', async () => {
    const { blobs, clicked } = captureDownload();
    const onExport = vi.fn();
    setup({ marking: 'Diffusion restreinte', onExport });
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Exporter en CSV' }));
    expect(clicked).toEqual([{ download: 'avancement-par-tracker.csv', href: 'blob:test' }]);
    expect(blobs[0]?.type).toBe('text/csv;charset=utf-8');
    const text = await textOf(blobs[0]);
    expect(text).toBe(
      '﻿"Diffusion restreinte"\nCatégorie,Validé,À faire\nExigences,10,5\nTests,20,\n"Diffusion restreinte"\n',
    );
    expect(onExport).toHaveBeenCalledWith('avancement-par-tracker.csv');
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('sans marquage, le fichier n’en porte pas', async () => {
    const { blobs } = captureDownload();
    setup();
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Exporter en CSV' }));
    expect((await textOf(blobs[0]))?.startsWith('﻿Catégorie,')).toBe(true);
  });

  it('exporte toutes les séries, même au-delà de huit', async () => {
    const { blobs } = captureDownload();
    const many = Array.from({ length: 10 }, (_, i) => ({
      key: `s${i}`,
      label: `Série ${i}`,
      values: [i, i + 1],
    }));
    setup({ series: many });
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Exporter en CSV' }));
    expect((await textOf(blobs[0]))?.split('\n')[0]).toContain('Série 9');
  });
});

describe('Chart : états', () => {
  it('chargement des données : un squelette, ni barre d’outils ni moteur', () => {
    setup({ busy: true });
    expect(screen.getByRole('status').textContent).toBe('Chargement du graphique');
    expect(screen.queryByRole('button')).toBeNull();
    expect(engine.instances).toHaveLength(0);
    expect(screen.getByRole('figure').getAttribute('aria-busy')).toBe('true');
  });

  it('rien à tracer : un message, sans barre d’outils ni moteur', () => {
    setup({ series: [{ key: 'x', label: 'X', values: [null, null] }] });
    expect(screen.getByText('Aucune donnée à tracer')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(engine.instances).toHaveLength(0);
  });

  it('rien à tracer avec une action : l’état vide propose de la mener', async () => {
    const onPress = vi.fn();
    setup({ series: [], emptyAction: { label: 'Créer un ticket', onPress } });
    expect(screen.getByText('Le graphique apparaît dès qu’une valeur existe.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Créer un ticket' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('partiel et calculé le : le graphique reste affiché', async () => {
    setup({
      partial: 'Périmètre : les projets que vous pouvez voir.',
      computedAt: 'Calculé le 24 nov.',
    });
    await ready();
    expect(screen.getByText('Périmètre : les projets que vous pouvez voir.')).toBeTruthy();
    expect(screen.getByText('Calculé le 24 nov.')).toBeTruthy();
    expect(screen.getByRole('img')).toBeTruthy();
  });

  it('pas de mention de calcul quand il n’y a rien à tracer', () => {
    setup({ series: [], computedAt: 'Calculé le 24 nov.' });
    expect(screen.queryByText('Calculé le 24 nov.')).toBeNull();
  });
});

describe('Chart : accessibilité', () => {
  it('aucun défaut axe : tracé, tableau, états', async () => {
    const { container, unmount } = setup({
      partial: 'Périmètre.',
      computedAt: 'Calculé le 24 nov.',
    });
    await ready();
    expect(await violationsOf(container)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Vue tableau' }));
    expect(await violationsOf(container)).toEqual([]);
    unmount();
    const busy = setup({ busy: true });
    expect(await violationsOf(busy.container)).toEqual([]);
    busy.unmount();
    const empty = setup({ series: [] });
    expect(await violationsOf(empty.container)).toEqual([]);
  });

  it('la bascule se commande au clavier (Entrée et Espace)', async () => {
    setup();
    await ready();
    const toggle = screen.getByRole('button', { name: 'Vue tableau' });
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('table')).toBeTruthy();
    await userEvent.keyboard(' ');
    await waitFor(() => expect(screen.queryByRole('table')).toBeNull());
    fireEvent.keyDown(toggle, { key: 'Escape' });
  });
});
