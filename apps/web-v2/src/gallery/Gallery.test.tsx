// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolved, THEMES } from '@athena/tokens-v2';
import { Providers } from '../App';
import { readContext } from '../preferences/apply';
import { STORAGE_KEY } from '../preferences/storage';
import Gallery from './Gallery';
import { GALLERY_MESSAGES } from './messages';

/** Le texte tel que Testing Library le compare : toute espace, insécable comprise, devient une espace ordinaire. */
const plain = (text: string): string => text.replace(/\s+/g, ' ');

const root = document.documentElement;
const anonymous = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ authenticated: false }), { status: 200 })),
  );
const mount = () =>
  render(
    <Providers>
      <Gallery />
    </Providers>,
  );

beforeEach(() => {
  // ECharts mesure son texte sur un canevas, que jsdom n'a pas : un contexte qui mesure suffit à la galerie.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        font: '',
        measureText: (text: string) => ({ width: text.length * 6 }),
      }) as unknown as CanvasRenderingContext2D,
  );
  localStorage.clear();
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  anonymous();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Délai d'un test qui lance axe sur la galerie : l'analyse seule prend plus de 5 s (le délai par défaut de Vitest). */
const AXE_TIMEOUT = 30_000;

describe('galerie des jetons', () => {
  it('montre ses onze sections, chacune nommée par son titre', () => {
    mount();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(GALLERY_MESSAGES.fr.title);
    const titles = Object.values(GALLERY_MESSAGES.fr.sections);
    expect(titles).toHaveLength(11);
    for (const title of titles)
      expect(screen.getByRole('region', { name: title }), title).toBeTruthy();
  });

  it('montre les vingt-huit sections des composants de L10 à L15b, chacune nommée par son titre', () => {
    mount();
    const titles = Object.values(GALLERY_MESSAGES.fr.components.sections);
    expect(titles).toHaveLength(28);
    for (const title of titles)
      expect(screen.getByRole('region', { name: title }), title).toBeTruthy();
    expect(GALLERY_MESSAGES.en.components.sections).not.toEqual(
      GALLERY_MESSAGES.fr.components.sections,
    );
  });

  it('champs : le verrouillé est en lecture seule (pas inactif), la recherche garde son libellé visible', () => {
    mount();
    const f = GALLERY_MESSAGES.fr.components.fields;
    const locked = screen.getByLabelText(f.locked) as HTMLInputElement;
    expect(locked.readOnly).toBe(true);
    expect(locked.disabled).toBe(false);
    expect(locked.value).not.toMatch(/gate/i);
    const search = screen.getByLabelText(f.search);
    const label = document.querySelector(`label[for="${search.id}"]`);
    expect(label?.textContent).toBe(f.search);
    expect(label?.className).not.toContain('visually-hidden');
  });

  it('pastilles : les douze teintes et les cinq états ont chacun leur libellé écrit', () => {
    mount();
    const m = GALLERY_MESSAGES.fr.components;
    const section = screen.getByRole('region', { name: m.sections.pills });
    const tones = within(section).getByRole('group', { name: m.pills.tones });
    expect(tones.querySelectorAll('.ath-pill')).toHaveLength(12);
    for (const label of Object.values(m.pills.tone))
      expect(within(tones).getByText(label), label).toBeTruthy();
    const states = within(section).getByRole('group', { name: m.pills.states });
    expect(states.querySelectorAll('.ath-pill')).toHaveLength(5);
    for (const label of Object.values(m.pills.state))
      expect(within(states).getByText(label), label).toBeTruthy();
    // La teinte seule ne porte jamais le sens : aucune pastille sans texte.
    for (const pill of section.querySelectorAll('.ath-pill'))
      expect((pill.textContent ?? '').trim(), pill.className).not.toBe('');
  });

  it('compteurs, clés et avatars : un nombre trop grand devient 99+, le lecteur d’écran lit le libellé', () => {
    mount();
    const m = GALLERY_MESSAGES.fr.components.counters;
    const section = screen.getByRole('region', {
      name: GALLERY_MESSAGES.fr.components.sections.counters,
    });
    expect(section.textContent).toContain('99+');
    expect(within(section).getByText(m.overflow)).toBeTruthy();
    expect(within(section).getByText(m.unread(5))).toBeTruthy();
    expect(within(section).getByRole('img', { name: m.me }).textContent).toBe('LC');
    expect(section.querySelector('.ath-key--boxed')?.textContent).toBe(m.keyProject);
  });

  it('puces de filtre : la croix retire le filtre, « + Filtre » le remet', async () => {
    const user = userEvent.setup();
    mount();
    const m = GALLERY_MESSAGES.fr.components.chips;
    const section = screen.getByRole('region', {
      name: GALLERY_MESSAGES.fr.components.sections.chips,
    });
    const remove = () => within(section).getByRole('button', { name: m.remove(m.state) });
    await user.click(remove());
    expect(within(section).queryByRole('button', { name: m.remove(m.state) })).toBeNull();
    await user.click(within(section).getByRole('button', { name: m.add }));
    expect(remove()).toBeTruthy();
    // Le libellé modifie le filtre, la croix le retire : deux boutons, deux noms. La priorité se retire aussi.
    expect(within(section).getByRole('button', { name: m.edit(m.priority) })).toBeTruthy();
    await user.click(within(section).getByRole('button', { name: m.remove(m.priority) }));
    expect(within(section).queryByRole('button', { name: m.edit(m.priority) })).toBeNull();
  });

  it('jauges, anneau et barres empilées : la valeur est écrite, le jugement aussi, chaque barre nomme ses parts', () => {
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.measures;
    const section = screen.getByRole('region', { name: g.sections.measures });
    const rules = within(section).getByRole('list', { name: m.rules });
    const meters = within(rules).getAllByRole('meter');
    expect(meters).toHaveLength(4);
    for (const meter of meters) {
      expect(meter.getAttribute('aria-valuetext')).toMatch(/\d+\s?%, \S/);
      expect(meter.textContent).toMatch(/\d+\s?%/);
    }
    const ring = within(section).getByRole('meter', { name: m.ring });
    expect(ring.getAttribute('aria-valuetext')).toContain(m.ringState);
    expect(ring.textContent).toContain('87');
    for (const label of [m.requirements, m.interfaces, m.tasks, m.tests, m.anomalies]) {
      const bar = within(section).getByRole('img', { name: label });
      const description = document.getElementById(bar.getAttribute('aria-describedby') ?? '');
      for (const part of [m.done, m.doing, m.review, m.todo])
        expect(description?.textContent, label).toContain(part);
    }
    const legend = within(section).getByRole('list', { name: m.legend });
    expect(legend.querySelectorAll('li')).toHaveLength(4);
  });

  it('barre à sept états : chaque part est nommée et chiffrée, la légende suit, les rangs de couleurs forcées se répètent', () => {
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.measures;
    const section = screen.getByRole('region', { name: g.sections.measures });
    const bar = within(section).getByRole('img', { name: m.sevenBar });
    const description = document.getElementById(bar.getAttribute('aria-describedby') ?? '');
    for (const label of [m.done, m.doing, m.review, m.todo, m.arbitrate, m.blocked, m.deferred])
      expect(description?.textContent).toContain(label);
    const legend = within(section).getByRole('list', { name: m.sevenLegend });
    expect(legend.querySelectorAll('li')).toHaveLength(7);
    const slots = (root: Element, selector: string) =>
      Array.from(root.querySelectorAll(selector)).map((e) => e.getAttribute('data-slot'));
    expect(slots(bar, '.ath-stack__part')).toEqual(['1', '2', '3', '4', '1', '2', '3']);
    expect(slots(legend, '.ath-legend__swatch')).toEqual(['1', '2', '3', '4', '1', '2', '3']);
  });

  it('toast : l’action « Annuler » est un vrai bouton, appelle l’action et retire le toast', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.toast;
    const section = screen.getByRole('region', { name: g.sections.toasts });
    await user.click(within(section).getByRole('button', { name: m.trigger }));
    const region = screen.getByRole('region', { name: m.region });
    expect(within(region).getByText(plain(m.message))).toBeTruthy();
    expect(within(region).queryByRole('button', { name: m.close })).toBeNull();
    await user.click(within(region).getByRole('button', { name: m.action }));
    await waitFor(() => expect(screen.queryByText(plain(m.message))).toBeNull());
    expect(await screen.findByText(m.undone)).toBeTruthy();
  });

  it('toast persistant : il reste jusqu’à sa fermeture, qui a un bouton nommé', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.toast;
    const section = screen.getByRole('region', { name: g.sections.toasts });
    await user.click(within(section).getByRole('button', { name: m.persistentTrigger }));
    const region = screen.getByRole('region', { name: m.region });
    expect(within(region).getByText(m.persistent)).toBeTruthy();
    await user.click(within(region).getByRole('button', { name: m.close }));
    await waitFor(() => expect(screen.queryByText(m.persistent)).toBeNull());
  });

  it('menu : l’action choisie est annoncée, Échap ferme et le focus revient au bouton', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.menus;
    const section = screen.getByRole('region', { name: g.sections.menus });
    const trigger = within(section).getByRole('button', { name: m.actions });
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: new RegExp(m.copy) }));
    expect(within(section).getByText(m.last(m.copy))).toBeTruthy();
    await user.click(trigger);
    await screen.findByRole('menu', { name: m.actionsMenu });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('menu de choix : le choix change le libellé du bouton et se coche au prochain affichage', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.menus;
    const section = screen.getByRole('region', { name: g.sections.menus });
    await user.click(
      within(section).getByRole('button', { name: m.baselineTrigger(m.baselineCdr) }),
    );
    await user.click(await screen.findByRole('menuitemradio', { name: m.baselinePdr }));
    const trigger = within(section).getByRole('button', { name: m.baselineTrigger(m.baselinePdr) });
    await user.click(trigger);
    const checked = (await screen.findAllByRole('menuitemradio')).filter(
      (item) => item.getAttribute('aria-checked') === 'true',
    );
    expect(checked.map((item) => item.textContent)).toEqual([m.baselinePdr]);
  });

  it('popover : le contenu libre se règle, « Appliquer » ferme le panneau et le dit', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.menus;
    const section = screen.getByRole('region', { name: g.sections.menus });
    await user.click(within(section).getByRole('button', { name: m.filter }));
    const panel = await screen.findByRole('dialog', { name: m.filterPanel });
    await user.click(within(panel).getByRole('checkbox', { name: g.pills.draft }));
    await user.click(within(panel).getByRole('button', { name: m.filterApply }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(section).getByText(m.filterApplied(2))).toBeTruthy();
  });

  it('onglets : la rangée de la fiche garde le plugin en dernier, avec sa mention et ses nombres lus', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.tabs;
    const section = screen.getByRole('region', { name: g.sections.tabs });
    const list = within(section).getByRole('tablist', { name: m.ticket });
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.at(-1)?.textContent).toContain(`· ${m.plugin}`);
    expect(within(list).getByRole('tab', { name: new RegExp(m.linksCount(4)) })).toBeTruthy();
    await user.click(within(list).getByRole('tab', { name: new RegExp(m.testsCount(2)) }));
    expect(within(section).getByText(m.panelTests)).toBeTruthy();
    const planning = within(section).getByRole('tablist', { name: m.planning });
    expect(within(planning).getByRole('tab', { name: m.board }).hasAttribute('aria-disabled')).toBe(
      true,
    );
  });

  it('bascules : aria-pressed suit le clic et le texte d’état le dit', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.toggles;
    const section = screen.getByRole('region', { name: g.sections.toggles });
    const critical = within(section).getByRole('button', { name: m.criticalPath });
    expect(critical.getAttribute('aria-pressed')).toBe('true');
    await user.click(critical);
    expect(critical.getAttribute('aria-pressed')).toBe('false');
    expect(within(section).getByText(new RegExp(m.state(m.criticalPath, m.off)))).toBeTruthy();
  });

  it('navigation de section : une seule page courante, les liens sont groupés et nommés', () => {
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.sectionNav;
    const section = screen.getByRole('region', { name: g.sections.sectionNav });
    const nav = within(section).getByRole('navigation', { name: m.label });
    const current = within(nav)
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.map((link) => link.textContent)).toEqual([m.members]);
    expect(within(nav).getByRole('list', { name: m.workflow })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: new RegExp(m.pending(3)) })).toBeTruthy();
  });

  it('fil d’Ariane : les parents sont des liens, la page courante n’en est pas un, et ses voisines se choisissent', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.breadcrumbs;
    const section = screen.getByRole('region', { name: g.sections.breadcrumbs });
    const nav = within(section).getByRole('navigation', { name: m.label });
    expect(within(nav).getAllByRole('link').length).toBe(3);
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    await user.click(within(nav).getByRole('button', { name: m.trackersLabel }));
    const menu = await screen.findByRole('menu', { name: m.trackersLabel });
    const checked = within(menu)
      .getAllByRole('menuitemradio')
      .filter((item) => item.getAttribute('aria-checked') === 'true');
    expect(checked.map((item) => item.textContent)).toEqual([m.tracker]);
    const ticket = within(section).getByRole('navigation', { name: m.ticketLabel });
    expect(
      within(ticket).getByText(m.ticket).classList.contains('ath-breadcrumbs__text--mono'),
    ).toBe(true);
  });

  it('barre de vues : une vue est sélectionnée, « + Vue » vient après la liste, un plugin vient en dernier', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.viewBar;
    const section = screen.getByRole('region', { name: g.sections.viewBar });
    const list = within(section).getByRole('tablist', { name: m.label });
    expect(
      within(list)
        .getAllByRole('tab')
        .filter((tab) => tab.getAttribute('aria-selected') === 'true')
        .map((tab) => tab.textContent),
    ).toEqual([g.tabs.list]);
    expect(within(list).getByRole('tab', { name: g.tabs.matrix }).getAttribute('href')).toBe(
      '#gal-components-view-bar',
    );
    const plugin = within(section).getByRole('tablist', { name: m.pluginLabel });
    expect(within(plugin).getAllByRole('tab').at(-1)?.textContent).toContain(`· ${m.plugin}`);
    await user.click(within(section).getAllByRole('button', { name: m.addName })[0]!);
    expect(within(section).getByText(m.added)).toBeTruthy();
  });

  it('modale : le focus revient au bouton, la confirmation attend une réponse, la page est masquée', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.modals;
    const section = screen.getByRole('region', { name: g.sections.modal });
    const open = within(section).getByRole('button', { name: m.openCreate });
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: m.createTitle });
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: m.create }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(section).getByText(new RegExp(m.created))).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(open));
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();

    await user.click(within(section).getByRole('button', { name: m.openDelete }));
    const alert = await screen.findByRole('alertdialog', { name: m.deleteTitle });
    await user.click(alert.parentElement as HTMLElement);
    expect(screen.queryByRole('alertdialog')).toBe(alert);
    await user.click(within(alert).getByRole('button', { name: m.keep }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(within(section).getByText(new RegExp(m.kept))).toBeTruthy();
  });

  it('modale : la liste du sélecteur s’ouvre dans la modale sans la fermer', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.modals;
    const section = screen.getByRole('region', { name: g.sections.modal });
    await user.click(within(section).getByRole('button', { name: m.openCreate }));
    const dialog = await screen.findByRole('dialog', { name: m.createTitle });
    await user.click(within(dialog).getByRole('button', { name: new RegExp(m.trackerField) }));
    await user.click(await screen.findByRole('option', { name: g.breadcrumbs.trackerRisk }));
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(screen.getByRole('dialog', { name: m.createTitle })).toBeTruthy();
  });

  it('tiroir : la poignée change la largeur, qui est gardée pour la prochaine ouverture', async () => {
    const user = userEvent.setup();
    // jsdom ne charge pas la feuille de jetons : les mesures que le tiroir lit sont posées ici, celles du thème (480, 720, 16).
    const table = resolved.encre.light.normal as Record<string, string>;
    const tokens = document.createElement('style');
    tokens.textContent = `*{${[
      '--ath-drawer-width',
      '--ath-drawer-width-max',
      '--ath-drawer-resize-step',
    ]
      .map((name) => `${name}:${table[name]}`)
      .join(';')}}`;
    document.head.append(tokens);
    try {
      mount();
      const g = GALLERY_MESSAGES.fr.components;
      const m = g.drawerDemo;
      const section = screen.getByRole('region', { name: g.sections.drawer });
      expect(within(section).getByText(m.widthNone)).toBeTruthy();
      const open = within(section).getByRole('button', { name: m.open });
      await user.click(open);
      const dialog = await screen.findByRole('dialog', { name: m.label });
      const handle = within(dialog).getByRole('separator', { name: m.resize });
      const start = Number(handle.getAttribute('aria-valuenow'));
      expect(start).toBe(Number.parseFloat(table['--ath-drawer-width']!));
      handle.focus();
      await user.keyboard('{ArrowLeft}{ArrowLeft}');
      const step = Number.parseFloat(table['--ath-drawer-resize-step']!);
      expect(Number(handle.getAttribute('aria-valuenow'))).toBe(start + 2 * step);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(open));
      expect(within(section).getByText(m.width(start + 2 * step))).toBeTruthy();
      await user.click(open);
      const again = await screen.findByRole('separator', { name: m.resize });
      expect(Number(again.getAttribute('aria-valuenow'))).toBe(start + 2 * step);
    } finally {
      tokens.remove();
    }
  });

  it('jauges : la carte de synthèse sans valeur écrite reste neutre, les parts de la barre portent la teinte de leur statut', () => {
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const m = g.measures;
    const section = screen.getByRole('region', { name: g.sections.measures });
    const card = within(section).getByRole('meter', { name: m.kpi });
    expect(card.className).toContain('ath-tone--neutral');
    expect(card.querySelector('.ath-gauge__value')).toBeNull();
    // « En revue » est orange comme son statut, pas la teinte du risque.
    const legend = within(section).getByRole('list', { name: m.legend });
    const toneOf = (label: string) =>
      within(legend).getByText(label).querySelector('.ath-legend__swatch')?.className ?? '';
    expect(toneOf(m.done)).toContain('ath-tone--green');
    expect(toneOf(m.doing)).toContain('ath-tone--blue');
    expect(toneOf(m.review)).toContain('ath-tone--orange');
    expect(toneOf(m.todo)).toContain('ath-tone--gray');
    expect(legend.innerHTML).not.toContain('ath-tone--at-risk');
  });

  it('les seuils de média de la galerie sont ceux des jetons breakpoint.*', () => {
    const css = readFileSync(join(import.meta.dirname, 'gallery.css'), 'utf8');
    const table = resolved.encre.light.normal as Record<string, string>;
    const allowed = new Set([
      table['--ath-breakpoint-narrow'],
      table['--ath-breakpoint-rail-overlay'],
    ]);
    const written = [...css.matchAll(/@media\s*\((?:max|min)-width:\s*([^)]+)\)/g)].map((m) =>
      m[1]!.trim(),
    );
    expect(written.length).toBeGreaterThan(0);
    for (const width of written) expect(allowed.has(width), width).toBe(true);
    // Le seuil de repli des barres de la galerie est `breakpoint.narrow`.
    expect(written).toContain(table['--ath-breakpoint-narrow']);
  });

  it('marquage : le bandeau du haut est une note avec son détail, celui du bas est une copie masquée', () => {
    mount();
    const g = GALLERY_MESSAGES.fr;
    const section = screen.getByRole('region', { name: g.sections.marking });
    const top = within(section).getByRole('note');
    expect(top.textContent).toContain(g.labels.markingText);
    expect(top.textContent).toContain(g.labels.markingDetail);
    const bottom = section.querySelector('.ath-marking--bottom');
    expect(bottom?.getAttribute('aria-hidden')).toBe('true');
    expect(bottom?.textContent).toBe(g.labels.markingText);
    expect(section.querySelector('.gal__marking-band')).toBeNull();
  });

  it('densités des composants : le nombre et l’unité sont séparés par une espace insécable', () => {
    mount();
    const section = screen.getByRole('region', {
      name: GALLERY_MESSAGES.fr.components.sections.densities,
    });
    // getByText normalise les espaces : on lit le texte brut.
    expect(section.textContent).toContain('ligne de 40 px');
    expect(section.textContent).toContain('ligne de 32 px');
  });

  for (const theme of THEMES)
    for (const mode of ['light', 'dark'] as const)
      it(`affiche les valeurs du générateur pour ${theme}, ${mode}`, () => {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ family: theme, mode, density: 'normal', locale: 'fr' }),
        );
        mount();
        expect(readContext(root)).toEqual({ theme, mode, density: 'normal' });
        const table = resolved[theme][mode].normal;
        const surfaces = screen.getByRole('region', {
          name: GALLERY_MESSAGES.fr.sections.surfaces,
        });
        const row = within(surfaces).getByText('color-bg-surface').closest('li') as HTMLElement;
        expect(within(row).getByText(table['--ath-color-bg-surface'])).toBeTruthy();
        const states = screen.getByRole('region', { name: GALLERY_MESSAGES.fr.sections.states });
        expect(
          within(states).getByText(
            `${table['--ath-color-state-blocking-bg']} / ${table['--ath-color-state-blocking-fg']}`,
          ),
        ).toBeTruthy();
      });

  it('change de thème, de mode, de densité et de langue sans rechargement, sans toucher au réglage gardé', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('radio', { name: 'Encre, contraste élevé' }));
    await user.click(screen.getByRole('radio', { name: 'Sombre' }));
    await user.click(screen.getByRole('radio', { name: 'Compacte' }));
    expect(readContext(root)).toEqual({
      theme: 'encre-contraste',
      mode: 'dark',
      density: 'compact',
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(document.querySelector('.gal__status')!.textContent).toContain(
      'Appliqué : Encre, contraste élevé, sombre',
    );
    await user.click(screen.getByRole('radio', { name: 'English' }));
    expect(root.getAttribute('lang')).toBe('en');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(GALLERY_MESSAGES.en.title);
    await user.click(screen.getByRole('button', { name: GALLERY_MESSAGES.en.reset }));
    await waitFor(() => expect(root.getAttribute('data-theme')).toBe('encre'));
    expect(root.getAttribute('lang')).toBe('fr');
  });

  it('montre les deux densités sur des éléments qui portent leurs trois attributs', () => {
    mount();
    const densities = screen.getByRole('region', { name: GALLERY_MESSAGES.fr.sections.densities });
    const tables = [...densities.querySelectorAll('[data-density]')];
    expect(tables.map((t) => t.getAttribute('data-density'))).toEqual(['normal', 'compact']);
    for (const t of tables) {
      expect(t.getAttribute('data-theme')).toBe(root.getAttribute('data-theme'));
      expect(t.getAttribute('data-mode')).toBe(root.getAttribute('data-mode'));
    }
  });

  it(
    'n’a aucun défaut d’accessibilité détectable hors contraste (le contraste est mesuré par le script de contrôle)',
    async () => {
      const { container } = mount();
      const result = await axe.run(container, {
        rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
      });
      expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
      // La galerie compte 27 sections de composants : axe sur la page entière dépasse les 5 s de Vitest (5,1 s mesurées avec
      // l'éditeur et le graphe), d'où ce délai.
    },
    AXE_TIMEOUT,
  );

  it('déclare la langue de chaque nom de langue (WCAG 3.1.2), quelle que soit la langue de la page', async () => {
    const user = userEvent.setup();
    mount();
    const group = screen.getByRole('group', { name: 'Langue' });
    const names = within(group)
      .getAllByRole('radio')
      .map((r) => r.closest('label')!.querySelector('span')!);
    expect(names.map((n) => [n.textContent, n.getAttribute('lang')])).toEqual([
      ['Français', 'fr'],
      ['English', 'en'],
    ]);
    await user.click(screen.getByRole('radio', { name: 'English' }));
    const english = within(screen.getByRole('group', { name: 'Language' }))
      .getAllByRole('radio')
      .map((r) => r.closest('label')!.querySelector('span')!);
    expect(english.map((n) => n.getAttribute('lang'))).toEqual(['fr', 'en']);
  });

  it('écrit le réglage appliqué et la ligne de tableau en casse de phrase, ponctuation dans le dictionnaire', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ family: 'encre', mode: 'dark', density: 'normal', locale: 'fr' }),
    );
    mount();
    expect(document.querySelector('.gal__status')!.textContent).toContain(
      'Appliqué : Encre, sombre, densité normale.',
    );
    const densities = screen.getByRole('region', { name: GALLERY_MESSAGES.fr.sections.densities });
    expect(within(densities).getByText(/^Ligne de tableau : normale, /)).toBeTruthy();
    expect(within(densities).getByText(/^Ligne de tableau : compacte, /)).toBeTruthy();
  });

  it('dessine les dimensions de la coque à l’échelle, dans une zone qui défile', () => {
    mount();
    const shell = screen.getByRole('region', { name: GALLERY_MESSAGES.fr.sections.shell });
    const scroll = within(shell).getByRole('group', { name: GALLERY_MESSAGES.fr.shellScroll });
    expect(scroll.getAttribute('tabindex')).toBe('0');
    const bars = [...scroll.querySelectorAll<HTMLElement>('.gal__bar--shell')];
    expect(bars.length).toBeGreaterThan(5);
    const css = readFileSync(join(import.meta.dirname, 'gallery.css'), 'utf8');
    expect(css).toMatch(/\.gal__scroll\s*{[^}]*overflow-x:\s*auto/);
    // la barre prend la dimension du jeton, jamais « au plus la largeur de la colonne »
    expect(css).toMatch(/\.gal__bar--shell\s*{[^}]*inline-size:\s*var\(--gal-size\)/);
    expect(css).not.toMatch(/\.gal__bar--shell\s*{[^}]*min\(/);
  });

  it('n’écrit aucun style en ligne autre qu’une propriété personnalisée, hors le masquage visuel de React Aria', () => {
    const { container } = mount();
    // React Aria cache les `<input>` natifs des cases, boutons radio, interrupteurs et le `<select>` miroir du sélecteur avec
    // son composant `VisuallyHidden` : un style posé par le DOM (CSSOM), que la CSP de production laisse passer, pas une
    // balise ni un attribut HTML. On le reconnaît à son jeu exact de propriétés ; tout autre style en ligne reste refusé.
    const HIDDEN = new Set([
      'border',
      'clip-path',
      'height',
      'margin',
      'overflow',
      'padding',
      'position',
      'width',
      'white-space',
      'top',
      'left',
    ]);
    const hiddenOnly = (style: CSSStyleDeclaration) =>
      [...Array(style.length).keys()].every((i) => HIDDEN.has(style.item(i))) &&
      style.getPropertyValue('clip-path') === 'inset(50%)';
    // cmdk (palette de commandes) cache de même le libellé de son champ (`<label cmdk-label>`), par `clip` : posé lui aussi par le DOM
    // (CSSOM), jamais par un attribut HTML (`csp.test.ts` d'`ui-v2` le contrôle). Seul cet élément y échappe.
    const CMDK_LABEL = new Set([...HIDDEN, 'clip', 'border-width']);
    const cmdkLabel = (el: Element, style: CSSStyleDeclaration) =>
      el.hasAttribute('cmdk-label') &&
      [...Array(style.length).keys()].every((i) => CMDK_LABEL.has(style.item(i)));
    // Le champ de date de React Aria pose `unicode-bidi: isolate` sur son conteneur de segments et `caret-color: transparent` sur
    // chaque segment, de même par le DOM (CSSOM) : jamais un attribut HTML. Seuls ces deux éléments y échappent.
    const dateField = (el: Element, style: CSSStyleDeclaration) =>
      style.length === 1 &&
      ((el.classList.contains('ath-datefield__input') && style.item(0) === 'unicode-bidi') ||
        (el.classList.contains('ath-datefield__segment') && style.item(0) === 'caret-color'));
    let hidden = 0;
    for (const el of container.querySelectorAll('[style]')) {
      const style = (el as HTMLElement).style;
      if (dateField(el, style)) continue;
      if (hiddenOnly(style) || cmdkLabel(el, style)) {
        hidden++;
        continue;
      }
      for (let i = 0; i < style.length; i++) expect(style.item(i), el.outerHTML).toMatch(/^--/);
    }
    expect(hidden).toBeGreaterThan(5);
  });

  it('tableau : la liste des exigences monte sa fenêtre, une modification de titre se lit sous le tableau, 10 000 lignes ne montent que la fenêtre', async () => {
    const user = userEvent.setup();
    // jsdom ne calcule aucune mise en page : la fenêtre du tableau et les hauteurs des sondes sont posées ici.
    const heights: Record<string, number> = { row: 40, group: 36, head: 36 };
    const proto = HTMLElement.prototype;
    const saved = {
      offsetHeight: Object.getOwnPropertyDescriptor(proto, 'offsetHeight'),
      clientHeight: Object.getOwnPropertyDescriptor(proto, 'clientHeight'),
      offsetWidth: Object.getOwnPropertyDescriptor(proto, 'offsetWidth'),
      rect: proto.getBoundingClientRect,
      scrollTo: Element.prototype.scrollTo,
    };
    const inTable = (el: HTMLElement) => el.classList.contains('ath-table');
    for (const [name, value] of [
      ['offsetHeight', 480],
      ['clientHeight', 480],
      ['offsetWidth', 900],
    ] as const)
      Object.defineProperty(proto, name, {
        configurable: true,
        get(this: HTMLElement) {
          return inTable(this) ? value : 0;
        },
      });
    proto.getBoundingClientRect = function (this: HTMLElement) {
      const height = heights[this.dataset['probe'] ?? ''] ?? 0;
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: height,
        width: 0,
        height,
        toJSON() {},
      };
    };
    Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
      this.scrollTop = typeof options === 'object' ? (options.top ?? 0) : 0;
      this.dispatchEvent(new Event('scroll'));
    } as Element['scrollTo'];
    try {
      mount();
      const g = GALLERY_MESSAGES.fr.components;
      const m = g.tables;
      const section = screen.getByRole('region', { name: g.sections.table });
      const grid = await within(section).findByRole('treegrid', { name: m.requirements.label });
      // Sept exigences en deux groupes : les clés de la planche Tracker y sont toutes.
      for (const key of ['0040', '0042', '0064'])
        expect(within(grid).getByText(`SAT1-REQ-${key}`)).toBeTruthy();
      expect(within(grid).getByText(m.requirements.moduleRecovery)).toBeTruthy();
      // La ligne ouverte au départ est celle du tiroir de la planche.
      expect(within(section).getByText(m.opened('SAT1-REQ-0042'), { exact: false })).toBeTruthy();
      // Une modification de titre : F2 ouvre le champ, Entrée valide, la note sous le tableau le dit.
      const title = within(grid).getByText(m.requirements.t0045);
      await user.click(title);
      await user.keyboard('{F2}');
      const field = within(grid).getByRole('textbox', {
        name: m.requirements.titleOf('SAT1-REQ-0045'),
      });
      await user.clear(field);
      await user.type(field, 'Nouveau titre{Enter}');
      expect(
        within(section).getByText(m.edited('SAT1-REQ-0045', 'Nouveau titre'), { exact: false }),
      ).toBeTruthy();
      // Le grand jeu : seule la fenêtre est montée.
      await user.click(within(section).getByRole('button', { name: m.many }));
      await waitFor(() =>
        expect(within(section).getByText(m.manyStatus('10 000'), { exact: false })).toBeTruthy(),
      );
      const mounted = within(grid).queryAllByRole('row').length;
      expect(mounted).toBeGreaterThan(5);
      expect(mounted).toBeLessThan(60);
      // Le tableau du portefeuille : cinq projets, un seul arrêt de Tab, la jauge nomme son projet.
      const projects = within(section).getByRole('grid', { name: m.portfolio.label });
      expect(within(projects).getByText('CRY1')).toBeTruthy();
      expect(
        within(projects).getByRole('meter', { name: m.portfolio.coverageOf('CRY1') }),
      ).toBeTruthy();
    } finally {
      for (const name of ['offsetHeight', 'clientHeight', 'offsetWidth'] as const) {
        const original = saved[name];
        if (original) Object.defineProperty(proto, name, original);
        else delete (proto as unknown as Record<string, unknown>)[name];
      }
      proto.getBoundingClientRect = saved.rect;
      Element.prototype.scrollTo = saved.scrollTo;
    }
  });

  it('cartes : chaque carte a son lien vers la recherche source, nommé par son titre', () => {
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const c = g.cards;
    const section = screen.getByRole('region', { name: g.sections.cards });
    const coverage = within(section).getByRole('link', { name: new RegExp(`^${c.kpiCoverage} `) });
    expect(coverage.getAttribute('href')).toBe('#gal-components-cards');
    // Le chiffre clé de la revue est un lien lui aussi (prompt § 3.3 et § 11).
    expect(within(section).getByRole('link', { name: new RegExp(c.kpiReview) })).toBeTruthy();
    // Aucune carte sans lien vers sa recherche source : quatre chiffres clés (4), deux cartes de contenu (2), six cartes de largeur (6).
    expect(within(section).getAllByRole('link')).toHaveLength(4 + 2 + 6);
    for (const group of within(section).getAllByRole('group'))
      expect(within(group).getByRole('link')).toBeTruthy();
    const mine = within(section).getByRole('group', { name: `${c.mine} 3` });
    expect(within(mine).getByRole('link', { name: `${c.seeAll} ${c.mine}` })).toBeTruthy();
    // Les largeurs de la planche : 3, 3, 6, 4, 8 et 12 colonnes.
    const spans = within(section)
      .getAllByRole('group')
      .map((r) => (r as HTMLElement).style.getPropertyValue('--card-span'));
    expect(spans).toEqual(['8', '4', '3', '3', '6', '4', '8', '12']);
  });

  it('états : la carte passe par les sept états, avec l’action nommée de chacun', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const v = g.viewStates;
    const section = screen.getByRole('region', { name: g.sections.viewStates });
    const card = () => within(section).getAllByRole('group', { name: v.card })[0]!;
    const pick = (label: string) => user.click(within(section).getByRole('radio', { name: label }));
    // Au départ : chargement, la carte est occupée et le squelette est annoncé.
    expect(card().getAttribute('aria-busy')).toBe('true');
    // Le lien vers la recherche source reste rendu pendant le chargement.
    expect(within(card()).getByRole('link', { name: `${g.cards.seeAll} ${v.card}` })).toBeTruthy();
    expect(within(card()).getByRole('status').textContent).toBe(v.loadingLabel);
    await pick(v.empty);
    expect(card().hasAttribute('aria-busy')).toBe(false);
    expect(within(card()).getByRole('button', { name: v.emptyAction })).toBeTruthy();
    await pick(v.error);
    expect(within(card()).getByRole('alert').textContent).toContain(v.errorTitle);
    expect(within(card()).getByText(v.errorReferenceValue).tagName).toBe('CODE');
    await pick(v.forbidden);
    const who = within(card()).getByRole('list', { name: v.who });
    expect(
      within(who)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([v.whoRole, v.whoPerson]);
    await pick(v.offline);
    expect(within(card()).getByRole('status').textContent).toContain(v.offlineSync);
    await pick(v.partial);
    expect(within(card()).getByRole('status').textContent).toContain(v.partialMessage);
    expect(within(card()).getByText(v.ticketReview)).toBeTruthy();
    // « Réessayer le chargement » ramène à l'état prêt.
    await pick(v.error);
    await user.click(within(card()).getByRole('button', { name: v.errorRetry }));
    expect(within(card()).getByText(v.ticketReview)).toBeTruthy();
    expect(within(card()).queryByRole('alert')).toBeNull();
  });

  it('palette : le cadre filtre et surligne, le bouton ouvre la modale et rend la sélection', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const c = g.command;
    const section = screen.getByRole('region', { name: g.sections.command });
    // Le cadre en ligne montre la recherche de la planche : trois tickets, trois actions, deux vues, « watchdog » surligné.
    const frame = within(section).getByRole('combobox', { name: c.palette.inputLabel });
    expect((frame as HTMLInputElement).value).toBe(c.keyword);
    expect(within(section).getAllByRole('option')).toHaveLength(8);
    expect(section.querySelectorAll('mark').length).toBeGreaterThan(0);
    // Un « > » ne garde que les actions.
    await user.clear(frame);
    await user.type(frame, '>');
    expect(within(section).getAllByRole('option')).toHaveLength(3);
    // Rien ne correspond : seules restent les deux actions qui portent sur le résultat du dessus (toujours affichées).
    await user.clear(frame);
    await user.type(frame, 'zzzz');
    expect(within(section).getAllByRole('option')).toHaveLength(2);
    // Le bouton ouvre la palette : le focus entre dans le champ, Entrée choisit la ligne et ferme.
    await user.click(within(section).getByRole('button', { name: new RegExp(c.open) }));
    const dialog = await screen.findByRole('dialog', { name: c.palette.label });
    const field = within(dialog).getByRole('combobox');
    expect(document.activeElement).toBe(field);
    await user.type(field, 'matrice');
    // Les actions toujours affichées passent avant la vue : la première ligne est « Passer … à Validée ».
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      within(section).getByText(plain(c.picked(c.items.transition)), { exact: false }),
    ).toBeTruthy();
  });

  it('dates : le calendrier ouvré barre les jours non ouvrés, la borne suit le début, la troisième date est dans l’autre langue', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const section = screen.getByRole('region', { name: g.sections.dates });
    const groups = within(section).getAllByRole('group');
    expect(groups).toHaveLength(3);
    // Début : 24 novembre 2026 en français ; Fin vide ; livraison au 18 décembre, mois en premier ou non selon la langue anglaise.
    expect(
      within(groups[0]!)
        .getAllByRole('spinbutton')
        .map((x) => x.textContent),
    ).toEqual(['24', '11', '2026']);
    expect(
      within(groups[2]!)
        .getAllByRole('spinbutton')
        .map((x) => x.textContent),
    ).toEqual(['18', '12', '2026']);
    expect(
      within(section).getByText(g.dates.value('2026-11-24', g.dates.empty), { exact: false }),
    ).toBeTruthy();
    // Le calendrier de « Fin » : le jeudi 26 (absence) et le week-end sont barrés, le jour du début est la borne.
    await user.click(within(groups[1]!).getByRole('button', { name: /calendrier/i }));
    const dialog = await screen.findByRole('dialog');
    const cell = (label: RegExp) => within(dialog).getByRole('button', { name: label });
    expect(cell(/ 26 novembre 2026/).hasAttribute('data-unavailable')).toBe(true);
    expect(cell(/ 28 novembre 2026/).hasAttribute('data-unavailable')).toBe(true);
    expect(cell(/ 25 novembre 2026/).hasAttribute('data-unavailable')).toBe(false);
    expect(cell(/ 23 novembre 2026/).hasAttribute('data-disabled')).toBe(true);
    await user.click(cell(/ 27 novembre 2026/));
    expect(
      await within(section).findByText(g.dates.value('2026-11-24', '2026-11-27'), { exact: false }),
    ).toBeTruthy();
  });

  it('chronomètre : l’appui met en pause puis reprend, la durée se fige et l’action est annoncée', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const section = screen.getByRole('region', { name: g.sections.timer });
    const running = within(section).getByRole('button', {
      name: g.timer.messages.running(g.timer.ticketKey),
    });
    expect(running.textContent).toContain(g.timer.ticketKey);
    expect(running.textContent).toMatch(/1:24:\d\d/);
    await user.click(running);
    const resume = within(section).getByRole('button', {
      name: g.timer.messages.paused(g.timer.ticketKey),
    });
    const frozen = resume.textContent;
    expect(within(section).getByText(/Mis en pause à 1:24:\d\d/)).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(resume.textContent).toBe(frozen);
    await user.click(resume);
    expect(within(section).getByText(/Repris à 1:24:\d\d/)).toBeTruthy();
    // Le chronomètre déjà en pause montre sa durée et se reprend ; un chronomètre se démarre puis se retire.
    expect(
      within(section).getByRole('button', {
        name: g.timer.messages.paused(g.timer.otherKey),
      }).textContent,
    ).toContain('0:42:18');
    await user.click(within(section).getByRole('button', { name: g.timer.start }));
    expect(within(section).getAllByRole('button', { name: /en cours/ })).toHaveLength(2);
    await user.click(within(section).getByRole('button', { name: g.timer.stop }));
    expect(within(section).getByRole('button', { name: g.timer.start })).toBeTruthy();
  });

  it('éditeur : la mise en forme, la mention choisie dans la liste et le rendu de la fiche suivent le texte', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const section = screen.getByRole('region', { name: g.sections.editor });
    const area = within(section).getByRole('textbox', {
      name: g.editor.label,
    }) as HTMLTextAreaElement;
    expect(area.value).toBe(g.editor.initial);
    // Le rendu de la fiche : « doit » et « 2 s » en gras, la clé en lien, la mention au nom de la personne.
    const rendered = section.querySelector('.ath-prose')!;
    expect([...rendered.querySelectorAll('strong')].map((x) => x.textContent)).toEqual([
      'doit',
      '2 s',
    ]);
    expect(
      within(rendered as HTMLElement).getByRole('link', { name: 'SAT1-SYS-0012' }),
    ).toBeTruthy();
    expect(rendered.querySelector('.ath-prose__mention')?.textContent).toBe('@Chloé Rivière');
    expect(
      within(section).getByText(g.editor.length(g.editor.initial.length), { exact: false }),
    ).toBeTruthy();
    // Une mention : @ propose les trois personnes, un choix au clavier écrit l'identifiant.
    await user.click(area);
    await user.keyboard('{Control>}{End}{/Control} @');
    const options = within(section).getAllByRole('option');
    expect(options).toHaveLength(3);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(area.value.endsWith(' @laurent.c ')).toBe(true);
    expect(rendered.querySelectorAll('.ath-prose__mention')).toHaveLength(2);
    // Aperçu : le texte mis en forme remplace la zone.
    await user.click(within(section).getByRole('button', { name: g.editor.messages.preview }));
    expect(
      within(section).getByRole('group', { name: g.editor.messages.previewOf(g.editor.label) }),
    ).toBeTruthy();
  });

  it('graphique : quatre tracés dans leur carte, la vue tableau, les états chargement et vide', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const section = screen.getByRole('region', { name: g.sections.chart });
    const titles = [
      g.chart.progressTitle,
      g.chart.burndownTitle,
      g.chart.flowTitle,
      g.chart.loadTitle,
    ];
    for (const title of titles)
      await waitFor(() => expect(within(section).getByRole('img', { name: title })).toBeTruthy());
    // Les deux états sans tracé : un squelette (carte occupée) et le vide.
    expect(within(section).getByText(g.chart.messages.empty)).toBeTruthy();
    expect(
      within(section)
        .getAllByRole('status')
        .some((x) => x.textContent === g.chart.messages.loading),
    ).toBe(true);
    // La vue tableau du premier graphique : toutes les catégories, les valeurs en liens.
    await user.click(
      within(section).getAllByRole('button', { name: g.chart.messages.viewTable })[0]!,
    );
    const table = within(section).getByRole('table', { name: g.chart.progressTitle });
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expect(within(table).getAllByRole('link').length).toBe(20);
    // Les motifs se règlent sur la page : l'interrupteur les impose aux trois tracés des cartes (le premier est en vue tableau).
    const decalled = () => section.querySelectorAll('.ath-chart__plot[data-decals="on"]').length;
    expect(decalled()).toBe(0);
    await user.click(within(section).getByRole('switch', { name: g.chart.decalsLabel }));
    await waitFor(() => expect(decalled()).toBe(3));
  });

  it('mini-graphe : amont, centre et aval, un lien suspect, et un nœud qui résume au-delà de trois liens', async () => {
    const user = userEvent.setup();
    mount();
    const g = GALLERY_MESSAGES.fr.components;
    const section = screen.getByRole('region', { name: g.sections.graph });
    const graph = within(section).getByRole('group', { name: g.graph.messages.label });
    const sides = within(graph).getAllByRole('group');
    expect(sides).toHaveLength(2);
    expect(within(sides[0]!).getByText(g.graph.messages.upstream)).toBeTruthy();
    expect(within(sides[1]!).getAllByRole('link')).toHaveLength(3);
    const suspect = within(sides[0]!).getByRole('link', { name: /SAT1-SYS-0012/ });
    expect(suspect.textContent).toContain(g.graph.messages.suspect);
    expect(suspect.className).toContain('ath-graph__node--suspect');
    expect(graph.querySelector('[data-graph-center]')?.textContent).toContain(g.graph.center.title);
    // Un quatrième test en aval : au-delà de trois nœuds par côté, « + 1 autre lien » les résume.
    await user.click(within(section).getByRole('button', { name: g.graph.add }));
    expect(within(sides[1]!).getAllByRole('link')).toHaveLength(4);
    expect(within(section).getByRole('link', { name: g.graph.messages.more(1) })).toBeTruthy();
  });

  it(
    'cartes, états, palette, dates, chronomètre, éditeur, graphe et graphique : aucun défaut d’accessibilité, en français et en anglais',
    async () => {
      const check = async (name: string) => {
        const section = screen.getByRole('region', { name });
        const result = await axe.run(section, {
          rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
        });
        expect(
          result.violations.map((x) => `${x.id} : ${x.nodes.length}`),
          name,
        ).toEqual([]);
      };
      const { unmount } = mount();
      await check(GALLERY_MESSAGES.fr.components.sections.cards);
      await check(GALLERY_MESSAGES.fr.components.sections.viewStates);
      await check(GALLERY_MESSAGES.fr.components.sections.command);
      await check(GALLERY_MESSAGES.fr.components.sections.dates);
      await check(GALLERY_MESSAGES.fr.components.sections.timer);
      await check(GALLERY_MESSAGES.fr.components.sections.editor);
      await check(GALLERY_MESSAGES.fr.components.sections.graph);
      await check(GALLERY_MESSAGES.fr.components.sections.chart);
      unmount();
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ family: 'encre', mode: 'light', density: 'normal', locale: 'en' }),
      );
      mount();
      await check(GALLERY_MESSAGES.en.components.sections.cards);
      await check(GALLERY_MESSAGES.en.components.sections.viewStates);
      await check(GALLERY_MESSAGES.en.components.sections.command);
      await check(GALLERY_MESSAGES.en.components.sections.dates);
      await check(GALLERY_MESSAGES.en.components.sections.timer);
      await check(GALLERY_MESSAGES.en.components.sections.editor);
      await check(GALLERY_MESSAGES.en.components.sections.graph);
      await check(GALLERY_MESSAGES.en.components.sections.chart);
    },
    AXE_TIMEOUT,
  );
});
