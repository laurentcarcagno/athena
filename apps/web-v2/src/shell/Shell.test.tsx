// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { setFeatures } from '@athena/web-core';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../App';
import { fr } from '../i18n/fr';
import { COLLAPSE_KEY } from './collapse';
import { reloadSettings } from './keys/settings';
import { DELIVERED_SCREENS, type ScreenId } from './routes';
import { notify } from './toasts';

/** Livre un écran le temps d'un test : `DELIVERED_SCREENS` est un `Set` ordinaire, l'API le déclare en lecture seule. */
const deliver = (...screens: ScreenId[]) => {
  const set = DELIVERED_SCREENS as Set<ScreenId>;
  screens.forEach((s) => set.add(s));
  return () => screens.forEach((s) => set.delete(s));
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

interface World {
  roles?: string[];
  protectionLevel?: string;
  features?: Response | Record<string, boolean>;
  modules?: string[] | Response;
  trackers?: unknown;
  pins?: unknown;
}

/** L'API de développement, simulée : session, préférences, interrupteurs, favoris, modules et trackers du projet. */
function stubApi(world: World = {}) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(url);
    if (url === '/auth/session')
      return json(200, {
        authenticated: true,
        csrf: 'x',
        user: {
          username: 'ada',
          name: 'Ada',
          email: null,
          roles: world.roles ?? ['athena-pm', 'athena-team-member'],
          groups: [],
        },
        ...(world.protectionLevel ? { protectionLevel: world.protectionLevel } : {}),
      });
    if (url === '/v1/features') {
      const features = world.features ?? {};
      return features instanceof Response ? features.clone() : json(200, features);
    }
    if (url === '/v1/me/pins') return json(200, world.pins ?? { favorites: [], recents: [] });
    if (/^\/v1\/projects\/[^/]+\/modules$/.test(url)) {
      const modules = world.modules ?? ['overview', 'trackers', 'planning', 'activity', 'members'];
      return modules instanceof Response ? modules.clone() : json(200, { modules });
    }
    if (/^\/v1\/projects\/[^/]+\/trackers$/.test(url)) return json(200, world.trackers ?? []);
    const artifact = /^\/v1\/projects\/[^/]+\/artifacts\/([^/]+)$/.exec(url);
    if (artifact)
      return json(200, {
        id: 'a1',
        key: decodeURIComponent(artifact[1]!),
        trackerKey: 'SRS',
        status: 'review',
        version: 3,
        values: { title: 'Délai de reprise' },
      });
    if (/^\/v1\/projects\/[^/]+\/trackers\/SRS$/.test(url))
      return json(200, {
        key: 'SRS',
        name: 'Exigences logicielles',
        fields: [],
        statuses: [{ id: 's1', key: 'review', name: 'En revue', category: 'doing' }],
        transitions: [],
      });
    return json(404, {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls };
}

const open = (path: string) => window.history.pushState({}, '', `/v2${path}`);

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  setFeatures(null);
  open('/profil');
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('coque', () => {
  it('encadre l’écran demandé : repère de navigation, zone de la page, lien d’évitement, emplacement des plugins', async () => {
    stubApi();
    const { container } = render(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.profile }),
    ).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: fr.shell.rail.label });
    expect(nav).toBeTruthy();
    expect(screen.getByRole('main').id).toBe('content');
    expect(screen.getByRole('link', { name: fr.shell.skip }).getAttribute('href')).toBe('#content');
    expect(container.querySelector('[data-slot="menuItem"]')).not.toBeNull();
  });

  it('aucun écran de contenu n’est livré : le rail n’a aucune entrée, mais le nom et le rôle de la personne', async () => {
    stubApi();
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: fr.shell.rail.label });
    // Le seul lien du rail est celui de l’instance (logo et nom) ; aucune entrée du contrat n’est visible.
    expect(within(nav).getAllByRole('link')).toHaveLength(1);
    expect(nav.textContent).toContain(fr.shell.rail.tagline('Ada', 'Chef de projet'));
    expect(within(nav).queryByRole('link', { name: fr.shell.rail.entries.work })).toBeNull();
  });

  it('le bandeau de marquage vient de la session, en haut seulement, avec son détail', async () => {
    stubApi({ protectionLevel: 'Diffusion restreinte' });
    const { container } = render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    const note = screen.getByRole('note');
    expect(note.textContent).toBe(`Diffusion restreinte${fr.shell.markingDetail}`);
    expect(container.querySelectorAll('.ath-marking')).toHaveLength(1);
    expect(container.querySelector('.ath-shell__marking + .ath-shell__rail')).not.toBeNull();
  });

  it('sans niveau de protection, aucun bandeau', async () => {
    stubApi();
    const { container } = render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    expect(container.querySelector('.ath-marking')).toBeNull();
  });

  it('le repli du rail se garde dans le navigateur et se retrouve au prochain chargement', async () => {
    stubApi();
    const user = userEvent.setup();
    const first = render(<App />);
    await user.click(await screen.findByRole('button', { name: fr.shell.rail.collapse }));
    expect(first.container.querySelector('.ath-shell')?.getAttribute('data-rail')).toBe(
      'collapsed',
    );
    expect(localStorage.getItem(COLLAPSE_KEY)).toBe('collapsed');
    first.unmount();
    const second = render(<App />);
    await screen.findByRole('button', { name: fr.shell.rail.expand });
    expect(second.container.querySelector('.ath-shell')?.getAttribute('data-rail')).toBe(
      'collapsed',
    );
  });

  it('une région des toasts est montée : un message annoncé y apparaît', async () => {
    stubApi();
    render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    act(() => {
      notify({ message: '3 tickets passés à « Validé »' });
    });
    expect(await screen.findByText('3 tickets passés à « Validé »')).toBeTruthy();
    expect(screen.getByRole('region', { name: fr.shell.toasts })).toBeTruthy();
  });

  it('lit les interrupteurs, les favoris, et pas les modules d’un projet hors projet', async () => {
    const { calls } = stubApi();
    render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    await waitFor(() => expect(calls).toContain('/v1/me/pins'));
    expect(calls).toContain('/v1/features');
    expect(calls.filter((u) => u.includes('/modules'))).toEqual([]);
  });

  it('un compte finance seul ne lit ni les interrupteurs ni les favoris (B-04)', async () => {
    const { calls } = stubApi({ roles: ['athena-finance'] });
    render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    expect(calls).not.toContain('/v1/features');
    expect(calls).not.toContain('/v1/me/pins');
  });

  it('sans écran livré, le rail n’attend rien : ni « Chargement du menu » ni panne, même si les interrupteurs échouent', async () => {
    stubApi({ features: json(500, {}) });
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: fr.shell.rail.label });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(nav).queryByText(fr.shell.rail.loading)).toBeNull();
    expect(within(nav).queryByText(fr.shell.rail.loadError)).toBeNull();
  });

  it('le lien de la marque annonce sa destination, et la couche du rail a un autre nom que le repère', async () => {
    stubApi();
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: fr.shell.rail.label });
    expect(
      within(nav).getByRole('link', {
        name: fr.shell.rail.brand('Athena', fr.shell.rail.entries.work),
      }),
    ).toBeTruthy();
    expect(fr.shell.menu).not.toBe(fr.shell.rail.label);
  });

  it('une panne des interrupteurs est dite dans le rail (un écran de module livré), avec « Réessayer » qui relit', async () => {
    onTestFinished(deliver('finances'));
    const { calls } = stubApi({ features: json(500, {}) });
    const user = userEvent.setup();
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: fr.shell.rail.label });
    await within(nav).findByText(fr.shell.rail.loadError);
    const before = calls.filter((u) => u === '/v1/features').length;
    await user.click(within(nav).getByRole('button', { name: fr.shell.rail.retry }));
    await waitFor(() =>
      expect(calls.filter((u) => u === '/v1/features').length).toBeGreaterThan(before),
    );
  });

  it('dans un projet, lit ses modules et ses trackers', async () => {
    open('/p/SAT1/documents');
    const { calls } = stubApi({ modules: ['overview', 'trackers', 'planning', 'documents'] });
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.documents });
    expect(calls).toContain('/v1/projects/SAT1/modules');
    expect(calls).toContain('/v1/projects/SAT1/trackers');
  });

  it('axe : aucun défaut sur la coque et son squelette', async () => {
    stubApi({ protectionLevel: 'Diffusion restreinte' });
    const { container } = render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    const result = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
  });
});

describe('routes : squelettes, redirections, accès', () => {
  it('une route du contrat sans écran livré affiche son squelette et le lien vers l’interface actuelle', async () => {
    open('/p/SAT1/backlog?tri=-key');
    stubApi();
    render(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.backlog }),
    ).toBeTruthy();
    expect(screen.getByText(fr.shell.skeleton.body)).toBeTruthy();
    const link = screen.getByRole('link', { name: fr.shell.skeleton.openCurrent });
    expect(link.getAttribute('href')).toBe(`${window.location.origin}/p/SAT1/backlog?tri=-key`);
    expect(link.getAttribute('target')).toBe('_top');
  });

  it('les routes qui portent une clé (:clé) sont trouvées : la fiche d’un ticket et un portefeuille', async () => {
    open('/p/SAT1/a/SAT1-REQ-0042');
    stubApi();
    const first = render(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.ticket }),
    ).toBeTruthy();
    first.unmount();
    open('/portefeuilles/PF1');
    render(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.portfolio }),
    ).toBeTruthy();
  });

  it('une adresse inconnue affiche « Page introuvable » et le retour à Mon travail, par le routeur', async () => {
    open('/n-importe-quoi');
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.notFound });
    const back = screen.getByRole('link', { name: fr.shell.notFound.back });
    expect(back.getAttribute('href')).toMatch(/^\/v2\/?$/);
    await user.click(back);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.work });
    expect(window.location.pathname).toMatch(/^\/v2\/?$/);
  });

  it('une adresse inconnue d’un projet est aussi introuvable', async () => {
    open('/p/SAT1/zzz');
    stubApi();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.notFound });
  });

  it.each([
    ['/me', '/', fr.shell.screens.work],
    ['/org', '/admin', fr.shell.screens.admin],
    ['/p/SAT1/dashboard', '/p/SAT1', fr.shell.screens.overview],
    ['/p/SAT1/membres?x=1', '/p/SAT1/parametres/membres?x=1', fr.shell.screens.projectSettings],
    ['/p/SAT1/roadmap?z=2', '/p/SAT1/planning?vue=versions&z=2', fr.shell.screens.planning],
    [
      '/p/SAT1/trackers/SRS/config',
      '/p/SAT1/parametres/trackers/SRS',
      fr.shell.screens.trackerSettings,
    ],
    ['/p/SAT1/t/SRS?filtre=a', '/p/SAT1/t/SRS/tableau?filtre=a', fr.shell.screens.trackerViews],
  ])(
    '%s mène à %s, requête conservée, sans empiler d’entrée d’historique',
    async (from, to, title) => {
      open(from);
      stubApi({ roles: ['athena-admin', 'athena-team-member'] });
      const before = window.history.length;
      render(<App />);
      await screen.findByRole('heading', { level: 1, name: title });
      expect(
        `${window.location.pathname}${window.location.search}`.replace(/^\/v2\/(?=$|\?)/, '/v2'),
      ).toBe(to === '/' ? '/v2' : `/v2${to}`);
      expect(window.history.length).toBe(before);
    },
  );

  it('une valeur de :vue inconnue mène au tableau, requête conservée (D-04)', async () => {
    open('/p/SAT1/t/SRS/zzz?filtre=a');
    stubApi();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.trackerViews });
    expect(window.location.pathname).toBe('/v2/p/SAT1/t/SRS/tableau');
    expect(window.location.search).toBe('?filtre=a');
  });

  it.each(['tableau', 'board', 'arbre', 'matrice', 'document', 'timeline', 'calendrier'])(
    'la valeur de :vue %s reste telle quelle (la v1 acceptait aussi matrice)',
    async (vue) => {
      open(`/p/SAT1/t/SRS/${vue}`);
      stubApi();
      render(<App />);
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.trackerViews });
      expect(window.location.pathname).toBe(`/v2/p/SAT1/t/SRS/${vue}`);
    },
  );

  it('un rôle qui n’ouvre pas la route voit « Adresse refusée » avec qui peut agir, jamais une redirection', async () => {
    open('/admin');
    stubApi({ roles: ['athena-team-member'] });
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: fr.shell.refused.title });
    expect(window.location.pathname).toBe('/v2/admin');
    expect(screen.getByText('Administrateur')).toBeTruthy();
    expect(screen.getByRole('link', { name: fr.shell.refused.back }).getAttribute('href')).toMatch(
      /^\/v2\/?$/,
    );
  });

  it('un module d’organisation inactif est dit, et nomme où le réactiver', async () => {
    open('/finances');
    stubApi({ features: { 'ppm.finance': false } });
    render(<App />);
    await screen.findByRole('heading', {
      level: 2,
      name: fr.shell.refused.moduleTitle('Finances'),
    });
    expect(screen.getByText(fr.shell.refused.moduleBody)).toBeTruthy();
  });

  it('un module d’organisation actif ouvre la route', async () => {
    open('/finances');
    stubApi({ features: { 'ppm.finance': true } });
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.finances });
    expect(screen.getByText(fr.shell.skeleton.body)).toBeTruthy();
  });

  it('attend la fin de la lecture des modules avant de refuser : un squelette, pas un refus', async () => {
    open('/finances');
    let release: (response: Response) => void = () => undefined;
    const gate = new Promise<Response>((resolve) => (release = resolve));
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: { username: 'ada', name: 'Ada', email: null, roles: ['athena-pm'], groups: [] },
        });
      if (url === '/v1/features') return gate;
      return json(404, {});
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByText(fr.shell.skeleton.loading);
    expect(screen.queryByText(fr.shell.refused.moduleBody)).toBeNull();
    release(json(200, { 'ppm.finance': false }));
    await screen.findByRole('heading', {
      level: 2,
      name: fr.shell.refused.moduleTitle('Finances'),
    });
  });

  it('un projet inconnu (404) est « Projet introuvable », page et rail, sans « Réessayer »', async () => {
    onTestFinished(deliver('overview'));
    open('/p/NOPE/backlog');
    stubApi({ modules: json(404, { message: 'Projet introuvable' }) });
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.projectNotFound.title });
    expect(screen.getByText(fr.shell.projectNotFound.body('NOPE'))).toBeTruthy();
    expect(screen.queryByText(fr.shell.rail.loadError)).toBeNull();
    expect(screen.queryByRole('button', { name: fr.shell.rail.retry })).toBeNull();
  });

  it('un rapport : le rôle et le module du rapport sont gardés, un rapport inconnu est introuvable', async () => {
    open('/p/SAT1/rapports/risques');
    stubApi({ roles: ['athena-team-member'] });
    const first = render(<App />);
    await screen.findByRole('heading', { level: 2, name: fr.shell.refused.title });
    first.unmount();

    open('/p/SAT1/rapports/finances');
    stubApi({ features: { 'ppm.finance': false } });
    const second = render(<App />);
    await screen.findByRole('heading', {
      level: 2,
      name: fr.shell.refused.moduleTitle('Finances'),
    });
    second.unmount();

    open('/p/SAT1/rapports/inconnu');
    stubApi();
    const third = render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.notFound });
    third.unmount();

    open('/p/SAT1/rapports/avancement');
    stubApi();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.reports });
  });

  it('un rapport d’un module de projet inactif est dit avec le module du projet', async () => {
    open('/p/SAT1/rapports/tracabilite');
    stubApi({ modules: ['overview', 'trackers', 'planning', 'activity', 'members'] });
    render(<App />);
    await screen.findByRole('heading', {
      level: 2,
      name: fr.shell.refused.moduleTitle('Traçabilité'),
    });
  });

  it('un module de projet inactif est dit avec qui peut l’activer', async () => {
    open('/p/SAT1/documents');
    stubApi({ modules: ['overview', 'trackers', 'planning', 'activity', 'members'] });
    render(<App />);
    await screen.findByRole('heading', {
      level: 2,
      name: fr.shell.refused.moduleTitle('Documents'),
    });
    expect(screen.getByText(fr.shell.refused.projectModuleBody)).toBeTruthy();
  });

  it('une panne de lecture du projet est une erreur avec « Réessayer », qui relit', async () => {
    open('/p/SAT1/backlog');
    const { calls } = stubApi({ modules: json(500, {}) });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.backlog });
    const alert = within(screen.getByRole('main')).getByRole('alert');
    const before = calls.filter((u) => u.endsWith('/modules')).length;
    await user.click(within(alert).getByRole('button', { name: fr.shell.rail.retry }));
    await waitFor(() =>
      expect(calls.filter((u) => u.endsWith('/modules')).length).toBeGreaterThan(before),
    );
  });
});

describe('galerie de la coque (développement)', () => {
  it('montre le rail complet quand tout est livré : global, favoris, récents, projet, trackers, Administration', async () => {
    open('/_coque?role=admin&ecran=/p/SAT1/board');
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: fr.shell.rail.label });
    const names = within(nav)
      .getAllByRole('link')
      .map((l) => l.textContent ?? '');
    expect(names.some((n) => n.startsWith('Mon travail'))).toBe(true);
    // un projet favori : sa clé en police à chasse fixe, puis son nom
    expect(names).toContain('SAT1Logiciel de vol');
    expect(nav.querySelectorAll('.ath-rail__key').length).toBeGreaterThan(2);
    expect(names).toContain('Matrice SRS × tests');
    expect(names).toContain('Exigences logicielles');
    expect(names.at(-1)).toBe('Administration');
    expect(
      within(nav).getByRole('link', { name: 'Matrice SRS × tests' }).getAttribute('href'),
    ).toMatch(/\/p\/SAT1\/t\/SRS\/tableau\?filtre=v1$/);
    const current = within(nav)
      .getAllByRole('link')
      .filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current.map((l) => l.textContent)).toEqual(['Board']);
  });

  it('un rôle sans accès ne voit pas les entrées qui lui sont fermées', async () => {
    open('/_coque?role=team-member');
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: fr.shell.rail.label });
    expect(within(nav).queryByRole('link', { name: fr.shell.rail.entries.finances })).toBeNull();
    expect(within(nav).queryByRole('link', { name: fr.shell.rail.entries.admin })).toBeNull();
    expect(within(nav).getByRole('link', { name: fr.shell.rail.entries.capacity })).toBeTruthy();
  });

  it('replié par l’adresse : le rail ne montre que les pictogrammes, et la bascule le déplie', async () => {
    open('/_coque?replie=1');
    const user = userEvent.setup();
    const { container } = render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    expect(container.querySelector('.ath-shell')?.getAttribute('data-rail')).toBe('collapsed');
    await user.click(screen.getByRole('button', { name: fr.shell.rail.expand }));
    expect(container.querySelector('.ath-shell')?.getAttribute('data-rail')).toBe('expanded');
  });

  it('l’emplacement du tiroir est à droite de la zone, nommé', async () => {
    open('/_coque?tiroir=1');
    render(<App />);
    const aside = await screen.findByRole('complementary', {
      name: fr.shell.ticketDrawer.label('SAT1-REQ-0042'),
    });
    expect(aside.closest('.ath-shell__body')?.querySelector('main')).not.toBeNull();
  });

  it('axe : aucun défaut sur la coque complète', async () => {
    open('/_coque?role=admin&ecran=/p/SAT1&marquage=Diffusion%20restreinte&tiroir=1');
    const { container } = render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    const result = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
  });
});

describe('tiroir de détail piloté par l’adresse', () => {
  const drawerName = fr.shell.ticketDrawer.label('SAT1-REQ-0042');

  it('`?ticket=` ouvre le tiroir à côté de la page, nommé du ticket, sans quitter l’écran', async () => {
    open('/projets?tri=-key&ticket=SAT1-REQ-0042');
    stubApi();
    render(<App />);
    const aside = await screen.findByRole('complementary', { name: drawerName });
    expect(aside.getAttribute('data-slot')).toBe('drawer');
    expect(
      await within(aside).findByRole('heading', { level: 2, name: 'Délai de reprise' }),
    ).toBeTruthy();
    expect(within(aside).getByText('En revue')).toBeTruthy();
    // La page reste là, son adresse aussi.
    expect(screen.getByRole('heading', { level: 1, name: fr.shell.screens.projects })).toBeTruthy();
    expect(window.location.pathname).toBe('/v2/projets');
  });

  it('sans ticket, ou avec une clé mal formée, aucun tiroir', async () => {
    open('/projets?ticket=../../x');
    stubApi();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.projects });
    expect(screen.queryByRole('complementary', { name: /Détail/ })).toBeNull();
  });

  it('Échap ferme le tiroir : la requête perd `ticket` et garde le reste ; le focus revient à la page', async () => {
    open('/projets?tri=-key&ticket=SAT1-REQ-0042');
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('complementary', { name: drawerName });
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: /Détail de/ })).toBeNull(),
    );
    expect(window.location.search).toBe('?tri=-key');
    expect(document.activeElement?.id).toBe('content');
  });

  it('le bouton Fermer ferme aussi ; « Ouvrir en pleine page » mène à la fiche du contrat', async () => {
    open('/projets?ticket=SAT1-REQ-0042');
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    const aside = await screen.findByRole('complementary', { name: drawerName });
    await user.click(within(aside).getByRole('button', { name: fr.shell.ticketDrawer.openPage }));
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.ticket });
    expect(window.location.pathname).toBe('/v2/p/SAT1/a/SAT1-REQ-0042');
    expect(window.location.search).toBe('');
    expect(screen.queryByRole('complementary', { name: /Détail de/ })).toBeNull();
  });

  it('le bouton Retour du navigateur ferme un tiroir ouvert depuis la page', async () => {
    open('/projets');
    stubApi();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.projects });
    act(() => {
      window.history.pushState({}, '', '/v2/projets?ticket=SAT1-REQ-0042');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await screen.findByRole('complementary', { name: drawerName });
    act(() => {
      window.history.back();
    });
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: /Détail de/ })).toBeNull(),
    );
  });

  it('axe : aucun défaut sur la coque avec le tiroir ouvert', async () => {
    open('/projets?ticket=SAT1-REQ-0042');
    stubApi();
    const { container } = render(<App />);
    const aside = await screen.findByRole('complementary', { name: drawerName });
    await within(aside).findByRole('heading', { level: 2 });
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
  });
});

describe('tiroir de détail sous 1024 px : la page est inerte, le focus lui revient à la fermeture', () => {
  afterEach(() => document.documentElement.style.removeProperty('--ath-breakpoint-rail-overlay'));

  it('le focus d’un lien de la page, le tiroir ouvert puis Échap : le lien le retrouve (la page n’est plus inerte à ce moment)', async () => {
    document.documentElement.style.setProperty('--ath-breakpoint-rail-overlay', '1024px');
    window.matchMedia = (() => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    open('/projets');
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.projects });
    const main = screen.getByRole('main');
    // Un élément focalisable de la page : une ligne de liste, ici un bouton posé dans la zone.
    const link = document.createElement('button');
    link.textContent = 'Une ligne';
    main.append(link);
    link.focus();
    expect(document.activeElement).toBe(link);
    act(() => {
      window.history.pushState({}, '', '/v2/projets?ticket=SAT1-REQ-0042');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await screen.findByRole('complementary', {
      name: fr.shell.ticketDrawer.label('SAT1-REQ-0042'),
    });
    expect(main.hasAttribute('inert')).toBe(true);
    expect(main.contains(document.activeElement)).toBe(false);
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: /Détail de/ })).toBeNull(),
    );
    expect(main.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(link);
  });
});
