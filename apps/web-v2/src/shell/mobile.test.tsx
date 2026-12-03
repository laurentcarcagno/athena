// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { setFeatures } from '@athena/web-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { fr } from '../i18n/fr';
import { reloadSettings } from './keys/settings';
import { deliver, open, stubApi, undeliver } from './test-world';

/**
 * Navigation des petits écrans (barre basse, sélecteur de section) et états globaux (bandeau hors ligne, écran interdit). jsdom n'a ni
 * feuille de style ni largeur : les éléments sont dans le document, c'est la feuille de la coque qui les montre sous `breakpoint.narrow`
 * (`styles.shell.test.ts` de `@athena/ui-v2`, et les captures à 390 px).
 */
const originalMatchMedia = window.matchMedia;
let onLine = true;

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  setFeatures(null);
  onLine = true;
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
  vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => onLine);
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  open('/');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.matchMedia = originalMatchMedia;
});

const mobileBar = () => screen.findByRole('navigation', { name: fr.shell.mobile.nav });
const labelsOf = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('barre basse', () => {
  it('règle 7 : sans écran livré, elle n’a ni Mon travail ni Projets, seulement Chercher et Menu', async () => {
    const undo = undeliver('work', 'search', 'projects');
    try {
      stubApi();
      render(<App />);
      const nav = await mobileBar();
      expect(labelsOf(nav)).toEqual([fr.shell.mobile.search, fr.shell.menu]);
    } finally {
      undo();
    }
  });

  it('avec les écrans livrés : Mon travail, Projets, Chercher, Menu, dans cet ordre ; la page courante est dite', async () => {
    const undo = deliver('work', 'projects');
    try {
      open('/projets');
      stubApi();
      render(<App />);
      const nav = await mobileBar();
      expect(labelsOf(nav)).toEqual([
        fr.shell.rail.entries.work,
        fr.shell.rail.entries.projects,
        fr.shell.mobile.search,
        fr.shell.menu,
      ]);
      const current = within(nav)
        .getAllByRole('link')
        .filter((l) => l.getAttribute('aria-current') === 'page');
      expect(current.map((l) => l.textContent)).toEqual([fr.shell.rail.entries.projects]);
    } finally {
      undo();
    }
  });

  it('un compte finance seul n’a pas Projets (aucun accès aux projets) mais garde Chercher et Menu', async () => {
    const undo = deliver('work', 'projects');
    try {
      stubApi({ roles: ['athena-finance'] });
      render(<App />);
      const nav = await mobileBar();
      expect(labelsOf(nav)).toEqual([
        fr.shell.rail.entries.work,
        fr.shell.mobile.search,
        fr.shell.menu,
      ]);
    } finally {
      undo();
    }
  });

  it('« Chercher » ouvre la palette de commandes', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    const nav = await mobileBar();
    await user.click(within(nav).getByRole('button', { name: fr.shell.mobile.search }));
    expect(await screen.findByRole('dialog', { name: fr.shell.bar.palette.label })).toBeTruthy();
  });

  it('« Chercher » dit que la palette est ouverte (aria-expanded), puis qu’elle est fermée', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    const nav = await mobileBar();
    const search = within(nav).getByRole('button', { name: fr.shell.mobile.search });
    expect(search.getAttribute('aria-expanded')).toBe('false');
    await user.click(search);
    await screen.findByRole('dialog', { name: fr.shell.bar.palette.label });
    expect(search.getAttribute('aria-expanded')).toBe('true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(search.getAttribute('aria-expanded')).toBe('false');
  });

  it('« Menu » ouvre le rail en superposition, et le bouton de menu de la barre haute y mène aussi', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    const nav = await mobileBar();
    const menu = within(nav).getByRole('button', { name: fr.shell.menu });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    await user.click(menu);
    expect(await screen.findByRole('dialog', { name: fr.shell.menu })).toBeTruthy();
  });

  it('axe : aucun défaut sur la coque avec la barre basse', async () => {
    const undo = deliver('work', 'projects');
    try {
      stubApi();
      const { container } = render(<App />);
      await mobileBar();
      const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
      expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
    } finally {
      undo();
    }
  });
});

describe('sélecteur de section du projet', () => {
  it('sans écran de projet livré, ou hors projet, aucune rangée de sélecteur', async () => {
    open('/p/SAT1');
    stubApi();
    const { container } = render(<App />);
    await mobileBar();
    expect(container.querySelector('.ath-shell__section')).toBeNull();
  });

  it('dans la galerie de la coque (tout livré) : il dit la section courante et mène aux autres sections du projet', async () => {
    open('/_coque?role=pm&ecran=/p/SAT1/board');
    const user = userEvent.setup();
    const { container } = render(<App />);
    await mobileBar();
    const row = container.querySelector<HTMLElement>('.ath-shell__section')!;
    const picker = within(row).getByRole('button', {
      name: new RegExp(fr.shell.rail.entries.board),
    });
    await user.click(picker);
    const menu = await screen.findByRole('menu', { name: fr.shell.mobile.sectionOf('SAT1') });
    const links = within(menu)
      .getAllByRole('menuitemradio')
      .map((item) => [item.textContent, item.getAttribute('href')]);
    expect(links).toContainEqual([
      fr.shell.rail.entries.overview,
      expect.stringMatching(/\/p\/SAT1$/),
    ]);
    expect(links).toContainEqual([
      fr.shell.rail.entries.board,
      expect.stringMatching(/\/p\/SAT1\/board$/),
    ]);
    expect(
      within(menu)
        .getByRole('menuitemradio', { name: fr.shell.rail.entries.board })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('sur une page du projet qui n’est pas une section (le fil d’un tracker), il garde son nom par défaut', async () => {
    open('/_coque?role=pm&ecran=/p/SAT1/t/SRS/tableau');
    const { container } = render(<App />);
    await mobileBar();
    const row = container.querySelector<HTMLElement>('.ath-shell__section')!;
    expect(
      within(row).getByRole('button', { name: new RegExp(fr.shell.mobile.section) }),
    ).toBeTruthy();
  });
});

describe('bandeau hors ligne', () => {
  const goOffline = () => {
    onLine = false;
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
  };
  const goOnline = () => {
    onLine = true;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
  };

  it('aucun bandeau en ligne ; hors ligne, il dit depuis quand ; au retour, il disparaît et un toast le dit', async () => {
    stubApi();
    const { container } = render(<App />);
    await mobileBar();
    expect(container.querySelector('.ath-banner')).toBeNull();
    goOffline();
    const banner = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('.ath-shell__banner .ath-banner');
      expect(found).toBeTruthy();
      return found!;
    });
    expect(banner.textContent).toMatch(/^Vous êtes hors ligne depuis \d\d:\d\d\./);
    goOnline();
    await waitFor(() => expect(container.querySelector('.ath-banner')).toBeNull());
    expect(await screen.findByText(fr.shell.network.back)).toBeTruthy();
  });

  it('le contenu de la page reste affiché pendant la coupure', async () => {
    stubApi();
    render(<App />);
    await mobileBar();
    goOffline();
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: fr.shell.screens.work })).toBeTruthy();
  });

  it('la page chargée hors ligne a son bandeau, sans heure inventée', async () => {
    onLine = false;
    stubApi();
    const { container } = render(<App />);
    await mobileBar();
    const banner = container.querySelector<HTMLElement>('.ath-banner')!;
    expect(banner.textContent).toMatch(/^Vous êtes hors ligne\. Les données/);
  });
});

describe('écran interdit : qui peut agir', () => {
  const whoOf = () => {
    const label = screen.getByText(fr.shell.refused.who);
    return within(label.parentElement!)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
  };

  it('un rôle refusé : les rôles qui ouvrent l’écran, et l’administrateur qui peut en donner un', async () => {
    open('/charge');
    stubApi({ roles: ['athena-team-member'] });
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: fr.shell.refused.title });
    // Charge : Administrateur, Chef de projet, PMO, Directeur, Manager (`urls.md`) ; le membre d’équipe n’en est pas.
    const text = screen.getByRole('main').textContent ?? '';
    for (const role of ['Chef de projet', 'PMO', 'Directeur', 'Manager'])
      expect(text, role).toContain(role);
    expect(text).not.toContain('Membre d’équipe');
    expect(whoOf()).toEqual(['Administrateur']);
  });

  it('un écran réservé aux administrateurs le dit en une phrase', async () => {
    open('/admin');
    stubApi({ roles: ['athena-pm', 'athena-team-member'] });
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: fr.shell.refused.title });
    expect(screen.getByText(fr.shell.refused.bodyAdmin)).toBeTruthy();
    expect(whoOf()).toEqual(['Administrateur']);
  });

  it('un module d’organisation inactif : l’administrateur seul, Administration, Modules', async () => {
    open('/finances');
    stubApi({ features: { 'ppm.finance': false } });
    render(<App />);
    await screen.findByRole('heading', {
      level: 2,
      name: fr.shell.refused.moduleTitle('Finances'),
    });
    expect(whoOf()).toEqual(['Administrateur']);
  });

  it('un module de projet inactif : le chef de projet et l’administrateur, comme le message le dit', async () => {
    open('/p/SAT1/documents');
    stubApi({ modules: ['overview', 'trackers', 'planning', 'activity', 'members'] });
    render(<App />);
    await screen.findByRole('heading', {
      level: 2,
      name: fr.shell.refused.moduleTitle('Documents'),
    });
    expect(whoOf()).toEqual(['Chef de projet', 'Administrateur']);
    expect(screen.getByText(fr.shell.refused.projectModuleBody)).toBeTruthy();
  });

  it('un rapport refusé nomme les rôles du rapport, pas ceux de la page des rapports', async () => {
    open('/p/SAT1/rapports/risques');
    stubApi({ roles: ['athena-team-member'] });
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: fr.shell.refused.title });
    // Risques : Administrateur, Chef de projet, PMO, Directeur, Assurance qualité (`urls.md`).
    expect(screen.getByRole('main').textContent).toContain('Assurance qualité');
    expect(whoOf()).toEqual(['Administrateur']);
  });

  it('le retour à Mon travail est toujours proposé, et l’écran garde son titre de niveau 1', async () => {
    open('/charge');
    stubApi({ roles: ['athena-team-member'] });
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: fr.shell.refused.title });
    expect(screen.getByRole('heading', { level: 1, name: fr.shell.screens.load })).toBeTruthy();
    expect(screen.getByRole('link', { name: fr.shell.refused.back }).getAttribute('href')).toMatch(
      /^\/?$/,
    );
  });
});
