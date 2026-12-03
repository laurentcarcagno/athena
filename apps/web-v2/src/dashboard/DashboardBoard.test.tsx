// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { PreferencesProvider } from '../preferences/provider';
import { AriaRouter } from '../App';
import { WorkScreen } from './DashboardBoard';
import { ProjectOverviewScreen } from '../overview/OverviewScreen';
import { overviewResponse } from '../overview/overview-test-stub';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const D = fr.dashboard;
const P = D.proposed;

/** Disposition de l’onglet principal : deux cartes posées sur la grille de 12 colonnes. */
const LAYOUT = {
  widgets: [
    {
      id: 'assigned',
      kind: 'search',
      query: 'assignee = currentUser() AND category != done',
      x: 0,
      y: 0,
      w: 7,
      h: 3,
    },
    { id: 'approvals', kind: 'approvals', x: 7, y: 0, w: 5, h: 3 },
  ],
  isDefault: true,
};
/** Onglet nommé « cdr » : une seule carte. */
const LAYOUT_CDR = {
  widgets: [
    {
      id: 'late',
      kind: 'search',
      title: 'En retard',
      query: 'late() ORDER BY dueDate',
      x: 0,
      y: 0,
      w: 12,
      h: 3,
    },
  ],
  isDefault: false,
};
const TABS = {
  tabs: [
    { id: '', title: null },
    { id: 'cdr', title: 'Préparation CDR' },
  ],
};
const CATALOG = {
  kinds: [
    { kind: 'search', project: false, size: 'M' },
    { kind: 'mentions', project: false, size: 'S' },
    { kind: 'health', project: true, size: 'M', h: 4 },
  ],
};
const SAVED = [{ id: 's1', name: 'Mes ouverts', query: 'status = "open"', projects: ['ARI'] }];

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** L’API du moteur de tableaux de bord, simulée ; les écritures sont consignées et l’état des onglets suit. */
function stubDashboard(): Calls {
  const calls: Calls = { urls: [], writes: [] };
  const tabs = TABS.tabs.map((t) => ({ ...t }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-pm', 'athena-team-member'],
            groups: [],
          },
        });
      if (url === '/v1/me/dashboard/catalog') return json(200, CATALOG);
      // préférences du compte : locale fr (sinon le fournisseur retombe sur la langue du navigateur)
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      // lectures des sections fixes de Mon travail (L38) : aucune saisie, journée de 468 min
      if (url.startsWith('/v1/ppm-settings')) return json(200, { workdayMinutes: 468 });
      if (url.startsWith('/v1/search?')) return json(200, { total: 0, hits: [] });
      if (url === '/v1/searches') return json(200, SAVED);
      // L82 : gabarits proposés et application (le classeur simulé garde ses onglets)
      if (url.startsWith('/v1/me/dashboard/templates')) {
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          return json(200, {
            mode: (body as { mode: string }).mode,
            tabs: [
              { id: 'qualite', title: 'Qualité' },
              { id: 'revues', title: 'Revues' },
            ],
            truncated: 0,
          });
        }
        return json(200, {
          templates: [
            {
              key: 'qa-suivi',
              name: 'Suivi qualité',
              description: 'Revues et non-conformités',
              tabs: [
                { name: 'Qualité', widgets: [{ kind: 'mentions' }, { kind: 'activity' }] },
                { name: 'Revues', widgets: [{ kind: 'approvals' }] },
              ],
            },
          ],
        });
      }
      if (url.startsWith('/v1/me/dashboard/tabs')) {
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          const made = { id: 'equipe-bord', title: (body as { title: string }).title };
          tabs.push(made);
          return json(201, made);
        }
        const one = /^\/v1\/me\/dashboard\/tabs\/([^/?]+)(\?.*)?$/.exec(url);
        if (one && method === 'PATCH') {
          calls.writes.push({ method, url, body });
          const id = decodeURIComponent(one[1]!);
          const at = tabs.findIndex((t) => t.id === id);
          if (at >= 0) tabs[at] = { id, title: (body as { title: string }).title };
          return json(200, { id, title: (body as { title: string }).title });
        }
        if (one && method === 'DELETE') {
          calls.writes.push({ method, url, body: null });
          const id = decodeURIComponent(one[1]!);
          const at = tabs.findIndex((t) => t.id === id);
          if (at >= 0) tabs.splice(at, 1);
          return new Response(null, { status: 204 });
        }
        return json(200, { tabs });
      }
      if (url.startsWith('/v1/me/dashboard')) {
        if (method === 'PUT') {
          calls.writes.push({ method, url, body });
          return json(200, { widgets: (body as { widgets: unknown[] }).widgets, isDefault: false });
        }
        if (method === 'DELETE') {
          calls.writes.push({ method, url, body: null });
          return new Response(null, { status: 204 });
        }
        const tab = new URL(`http://x${url}`).searchParams.get('tab');
        return json(200, tab === 'cdr' ? LAYOUT_CDR : LAYOUT);
      }
      const overview = overviewResponse(url);
      if (overview) return overview;
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

/** Contexte de coque pour la vue d'ensemble : rôle pm, projet ARI connu, modules de base actifs. */
const shell: ShellState = {
  roles: rolesOf(['athena-pm', 'athena-team-member']),
  features: { status: 'ready', features: {} },
  readableFeatures: true,
  project: {
    status: 'ready',
    value: {
      project: 'ARI',
      modules: new Set(['overview', 'trackers', 'planning', 'activity', 'members']),
      trackers: [],
    },
  },
  reloadProject: () => undefined,
  reloadFeatures: () => undefined,
  navigate: () => undefined,
};

function mount(path: string) {
  return render(
    <ShellContext.Provider value={shell}>
      <SessionProvider>
        <PreferencesProvider>
          <MemoryRouter initialEntries={[path]}>
            <AriaRouter>
              <Routes>
                <Route path="/" element={<WorkScreen />} />
                <Route path="/p/:p" element={<ProjectOverviewScreen />} />
              </Routes>
              <Where />
              <ToastRegion
                queue={toastQueue}
                label={fr.shell.toasts}
                closeLabel={fr.shell.closeToast}
              />
            </AriaRouter>
          </MemoryRouter>
        </PreferencesProvider>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

/** Les cartes rendues, avec leur position lue dans la propriété locale posée en style. */
const cardsOf = () =>
  [...document.querySelectorAll<HTMLElement>('.ath-dashboard__card')].map((el) => ({
    title: within(el).getByRole('heading', { level: 2 }).textContent,
    style: el.getAttribute('style') ?? '',
    link: el.querySelector('a.ath-card__link')?.getAttribute('href') ?? '',
  }));

/** L'élément de la carte dont le titre est donné. */
const cardByTitle = (title: string) =>
  screen
    .getByRole('heading', { level: 2, name: title })
    .closest('.ath-dashboard__card') as HTMLElement;

beforeEach(() => {
  resetSharedEventStream();
  // langue du navigateur déterministe : le fournisseur de préférences retombe dessus avant la réponse du compte
  Object.defineProperty(navigator, 'languages', { value: ['fr-FR'], configurable: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('moteur de tableaux de bord (L35) : lecture', () => {
  it('Mon travail rend la grille posée, les onglets et le lien source de chaque carte', async () => {
    const calls = stubDashboard();
    mount('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Mon travail' })).toBeTruthy();
    // onglets : principal + nommé, l’actif est le principal
    const tabs = await screen.findByRole('tablist', { name: D.tabs.label });
    expect(within(tabs).getByRole('tab', { name: 'Principal', selected: true })).toBeTruthy();
    expect(within(tabs).getByRole('tab', { name: 'Préparation CDR' })).toBeTruthy();
    // les deux cartes, posées en (0,0,7,3) et (7,0,5,3), chacune avec son lien source
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    const [assigned, approvals] = cardsOf();
    expect(assigned!.title).toBe('Mes tickets');
    expect(assigned!.style).toContain('--card-x: 0');
    expect(assigned!.style).toContain('--card-span: 7');
    expect(assigned!.link).toBe(
      '/recherche?atql=assignee%20%3D%20currentUser()%20AND%20category%20!%3D%20done',
    );
    expect(approvals!.title).toBe('À approuver');
    expect(approvals!.link).toBe('/notifications');
    // la lecture a porté sur la portée personnelle, sans paramètre
    expect(calls.urls.some((u) => u === 'GET /v1/me/dashboard')).toBe(true);
    expect(calls.urls.some((u) => u === 'GET /v1/me/dashboard/tabs')).toBe(true);
  });

  it('`?tab=cdr` lit la disposition de l’onglet nommé ; un clic sur l’onglet pose le paramètre', async () => {
    const calls = stubDashboard();
    const user = userEvent.setup();
    mount('/?tab=cdr');
    await waitFor(() => expect(cardsOf()).toHaveLength(1));
    expect(cardsOf()[0]!.title).toBe('En retard');
    expect(calls.urls.some((u) => u.includes('tab=cdr'))).toBe(true);
    // retour au principal par clic : le paramètre disparaît
    await user.click(screen.getByRole('tab', { name: 'Principal' }));
    expect(screen.getByTestId('where').textContent).toBe('/');
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
  });

  it('la Vue d’ensemble du projet monte le même moteur, borné au projet (`project=ARI`)', async () => {
    const calls = stubDashboard();
    mount('/p/ARI');
    // L41 : le titre est le nom du projet (lu dans les KPI), la clé est à côté
    expect(await screen.findByRole('heading', { level: 1, name: 'Ariane' })).toBeTruthy();
    expect(screen.getByText('ARI')).toBeTruthy();
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    expect(calls.urls.some((u) => u.startsWith('GET /v1/me/dashboard?project=ARI'))).toBe(true);
    expect(calls.urls.some((u) => u.startsWith('GET /v1/me/dashboard/tabs?project=ARI'))).toBe(
      true,
    );
  });

  it('état vide : message avec l’action « Organiser » ; panne : état d’erreur avec « Réessayer »', async () => {
    stubDashboard();
    const user = userEvent.setup();
    // onglet inconnu du serveur simulé : réponse 404 -> état d'erreur
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: { id: 'u1', username: 'ada', name: 'Ada', roles: ['athena-pm'] },
          });
        if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
        if (url === '/v1/appearance')
          return json(200, { defaultTheme: 'encre', allowedThemes: [] });
        if (url.startsWith('/v1/ppm-settings')) return json(200, { workdayMinutes: 468 });
        if (url.startsWith('/v1/search?')) return json(200, { total: 0, hits: [] });
        if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
        if (url === '/v1/appearance')
          return json(200, { defaultTheme: 'encre', allowedThemes: [] });
        if (url.startsWith('/v1/ppm-settings')) return json(200, { workdayMinutes: 468 });
        if (url.startsWith('/v1/search?')) return json(200, { total: 0, hits: [] });
        if (url.startsWith('/v1/me/dashboard/tabs')) return json(200, TABS);
        if (url.startsWith('/v1/me/dashboard')) return json(500, { message: 'panne' });
        return json(404, {});
      }),
    );
    mount('/?tab=cdr');
    // le « Réessayer » du moteur (les sections fixes de L38 ont le leur, dans leur propre état d'erreur)
    const retries = await screen.findAllByRole('button', { name: D.loadError.retry });
    expect(await screen.findByText(D.loadError.title)).toBeTruthy();
    expect(retries.length).toBeGreaterThanOrEqual(1);

    // onglet vide : l'état vide propose d'organiser
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: { id: 'u1', username: 'ada', name: 'Ada', roles: ['athena-pm'] },
          });
        if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
        if (url === '/v1/appearance')
          return json(200, { defaultTheme: 'encre', allowedThemes: [] });
        if (url.startsWith('/v1/ppm-settings')) return json(200, { workdayMinutes: 468 });
        if (url.startsWith('/v1/search?')) return json(200, { total: 0, hits: [] });
        if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
        if (url === '/v1/appearance')
          return json(200, { defaultTheme: 'encre', allowedThemes: [] });
        if (url.startsWith('/v1/ppm-settings')) return json(200, { workdayMinutes: 468 });
        if (url.startsWith('/v1/search?')) return json(200, { total: 0, hits: [] });
        if (url.startsWith('/v1/me/dashboard/tabs')) return json(200, TABS);
        if (url.startsWith('/v1/me/dashboard')) return json(200, { widgets: [], isDefault: true });
        return json(404, {});
      }),
    );
    mount('/?tab=cdr');
    const empty = await screen.findByText(D.empty);
    expect(empty).toBeTruthy();
    await user.click(screen.getByRole('button', { name: D.emptyAction }));
    // le mode édition s’ouvre : le catalogue est lu
    expect(await screen.findByRole('complementary', { name: D.catalog.label })).toBeTruthy();
  });
});

describe('moteur de tableaux de bord (L35) : organisation', () => {
  it('« Organiser » : ajouter depuis le catalogue, changer la largeur, retirer, enregistrer (PUT consigné)', async () => {
    const calls = stubDashboard();
    const user = userEvent.setup();
    mount('/');
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: D.organize }));
    // le catalogue du rôle est lu, la carte ajoutée y est posée à la première place libre
    const catalog = await screen.findByRole('complementary', { name: D.catalog.label });
    await user.click(within(catalog).getByRole('button', { name: D.catalog.add('Mentions') }));
    await waitFor(() => expect(cardsOf()).toHaveLength(3));
    const added = cardsOf().find((c) => c.title === 'Mentions')!;
    expect(added.style).toContain('--card-x: 0');
    expect(added.style).toContain('--card-y: 3');
    expect(added.style).toContain('--card-span: 4');
    // largeur via le menu de la carte : « Large » passe la carte « Mes tickets » en 8 colonnes
    await user.click(
      within(cardByTitle('Mes tickets')).getByRole('button', {
        name: D.catalog.menu('Mes tickets'),
      }),
    );
    await user.click(await screen.findByRole('menuitem', { name: D.catalog.widths.L }));
    await waitFor(() =>
      expect(cardsOf().find((c) => c.title === 'Mes tickets')!.style).toContain('--card-span: 8'),
    );
    // retrait d’une carte
    await user.click(
      within(cardByTitle('À approuver')).getByRole('button', {
        name: D.catalog.menu('À approuver'),
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: D.catalog.remove('À approuver') }),
    );
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    // enregistrement : PUT consigné avec les trois champs de position et la largeur
    await user.click(screen.getByRole('button', { name: D.save }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/me/dashboard')).toBe(
        true,
      ),
    );
    const put = calls.writes.find((w) => w.method === 'PUT')!;
    const widgets = (
      put.body as { widgets: { id: string; x: number; y: number; w: number; h: number }[] }
    ).widgets;
    expect(widgets.map((w) => w.id)).toContain('assigned');
    expect(widgets.filter((w) => /^mentions-/.test(w.id))).toHaveLength(1);
    expect(widgets.find((w) => w.id === 'assigned')).toMatchObject({ x: 0, y: 0, w: 8, h: 3 });
    // toast de confirmation, retour en lecture
    expect(await screen.findByText(D.saved)).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: D.catalog.label })).toBeNull(),
    );
  });

  it('« Annuler » quitte l’édition sans rien écrire ; « Rétablir » envoie le DELETE après confirmation', async () => {
    const calls = stubDashboard();
    const user = userEvent.setup();
    mount('/');
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: D.organize }));
    await screen.findByRole('complementary', { name: D.catalog.label });
    await user.click(screen.getByRole('button', { name: D.cancel }));
    expect(calls.writes).toEqual([]);
    expect(await screen.findByRole('button', { name: D.organize })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: D.organize }));
    await screen.findByRole('complementary', { name: D.catalog.label });
    await user.click(screen.getByRole('button', { name: D.reset }));
    const dialog = await screen.findByRole('alertdialog', { name: D.resetTitle });
    await user.click(within(dialog).getByRole('button', { name: D.resetConfirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'DELETE' && w.url.startsWith('/v1/me/dashboard')),
      ).toBe(true),
    );
    expect(await screen.findByText(D.resetDone)).toBeTruthy();
  });

  it('onglets : créer (POST consigné, `?tab=` posé), renommer (PATCH), supprimer (DELETE, confirmation)', async () => {
    const calls = stubDashboard();
    const user = userEvent.setup();
    mount('/');
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    // créer depuis le « + » de la barre d’onglets
    await user.click(screen.getByRole('button', { name: D.tabs.add }));
    const dialog = await screen.findByRole('dialog', { name: D.tabDialog.createTitle });
    await user.type(within(dialog).getByLabelText(D.tabDialog.name), 'Équipe bord');
    await user.click(within(dialog).getByRole('button', { name: D.tabDialog.create }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url.includes('/v1/me/dashboard/tabs')),
      ).toBe(true),
    );
    expect(calls.writes.find((w) => w.method === 'POST')!.body).toEqual({ title: 'Équipe bord' });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/?tab=equipe-bord'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // renommer l’onglet courant en édition
    await user.click(screen.getByRole('button', { name: D.organize }));
    await screen.findByRole('complementary', { name: D.catalog.label });
    await user.click(screen.getByRole('button', { name: D.tabs.rename }));
    const rename = await screen.findByRole('dialog', { name: D.tabDialog.renameTitle });
    const field = within(rename).getByLabelText(D.tabDialog.name);
    await user.clear(field);
    await user.type(field, 'Bord v2');
    await user.click(within(rename).getByRole('button', { name: D.tabDialog.renameDo }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            /\/tabs\/equipe-bord(\?|$)/.test(w.url) &&
            (w.body as { title: string }).title === 'Bord v2',
        ),
      ).toBe(true),
    );

    // supprimer l’onglet nommé (confirmation)
    await user.click(screen.getByRole('button', { name: D.tabs.remove }));
    const del = await screen.findByRole('alertdialog', {
      name: D.tabDialog.deleteTitle('Bord v2'),
    });
    await user.click(within(del).getByRole('button', { name: D.tabDialog.delete }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'DELETE' && /\/tabs\/equipe-bord(\?|$)/.test(w.url)),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/'));
  });

  it('ajouter une carte depuis une recherche enregistrée : carte nommée, source = la recherche', async () => {
    stubDashboard();
    const user = userEvent.setup();
    mount('/');
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: D.organize }));
    const catalog = await screen.findByRole('complementary', { name: D.catalog.label });
    await user.click(within(catalog).getByRole('button', { name: D.catalog.add('Mes ouverts') }));
    await waitFor(() => expect(cardsOf()).toHaveLength(3));
    const saved = cardsOf().find((c) => c.title === 'Mes ouverts')!;
    // la recherche enregistrée porte le périmètre ARI : sa source est la recherche du projet
    expect(saved.link).toBe('/p/ARI/recherche?atql=status%20%3D%20%22open%22');
  });

  it('axe : aucun défaut sur la page en lecture et en édition', async () => {
    stubDashboard();
    const user = userEvent.setup();
    const { container } = mount('/');
    await waitFor(() => expect(cardsOf()).toHaveLength(2));
    expect(
      (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
    ).toEqual([]);
    await user.click(screen.getByRole('button', { name: D.organize }));
    await screen.findByRole('complementary', { name: D.catalog.label });
    expect(
      (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
    ).toEqual([]);
  });
});

describe('gabarits proposés (L82)', () => {
  it('Mon travail : choisir un gabarit, voir l’aperçu des deux modes, l’ajouter ; l’onglet ajouté s’ouvre', async () => {
    const calls = stubDashboard();
    const user = userEvent.setup();
    mount('/');
    await user.click(await screen.findByRole('button', { name: P.action }));
    const dialog = await screen.findByRole('dialog', { name: P.title });
    expect(calls.urls).toContain('GET /v1/me/dashboard/templates');
    await user.click(
      await within(dialog).findByRole('radio', { name: P.option('Suivi qualité', 2, 3) }),
    );
    expect(within(dialog).getByText('Revues et non-conformités')).toBeTruthy();
    expect(within(dialog).getByRole('status').textContent).toBe(
      P.previewAdd('Suivi qualité', 2, 3),
    );
    await user.click(within(dialog).getByRole('radio', { name: P.modes.replace }));
    expect(within(dialog).getByRole('status').textContent).toContain('Suivi qualité');
    await user.click(within(dialog).getByRole('radio', { name: P.modes.add }));
    expect(calls.writes).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: P.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        {
          method: 'POST',
          url: '/v1/me/dashboard/templates/qa-suivi/apply',
          body: { mode: 'add' },
        },
      ]),
    );
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/?tab=qualite'));
    expect(await screen.findByText(P.applied('Suivi qualité'))).toBeTruthy();
  });
});
