// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { PortfoliosScreen } from './PortfoliosScreen';
import { PortfolioScreen } from './PortfolioScreen';
import { portfolioResponses } from './portfolio-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.portfolio;
const TS = fr.portfolios;

/** L'API simulée : session, préférences, coque et lectures des écrans de portefeuille (consignées). */
function stubApi(options: { roles?: string[] } = {}) {
  const calls: string[] = [];
  const roles = options.roles ?? ['athena-pm', 'athena-team-member'];
  const read = portfolioResponses(calls, { roles });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: { id: 'u1', username: 'pm.dev', name: 'Pierre', email: null, roles, groups: [] },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      const portfolio = read(url);
      if (portfolio) return portfolio;
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

class FakeSource {
  static all: FakeSource[] = [];
  readyState = 1;
  private listeners = new Map<string, ((event: { data?: unknown }) => void)[]>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.readyState = 2;
  }
}

function shell(roles: string[]): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
    readableFeatures: true,
    project: { status: 'loading' },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

function mount(entry: string, roles = ['athena-pm', 'athena-team-member']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/portefeuilles" element={<PortfoliosScreen />} />
            <Route path="/portefeuilles/:cle" element={<PortfolioScreen />} />
            <Route path="/portefeuilles/:cle/roadmap" element={<PortfolioScreen />} />
            <Route path="/portefeuilles/:cle/revues/:id" element={<PortfolioScreen />} />
            <Route path="/portefeuilles/:cle/:s" element={<PortfolioScreen />} />
            <Route path="/p/:p" element={<p>projet</p>} />
          </Routes>
          <Where />
          <ToastRegion
            queue={toastQueue}
            label={fr.shell.toasts}
            closeLabel={fr.shell.closeToast}
          />
        </MemoryRouter>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

// Le tableau virtualisé lit les hauteurs réelles : jsdom ne les calcule pas, on les fixe comme dans `Table.test.tsx`.
const ROW = 48;
const HEAD = 32;
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? 600 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? 1000 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? 600 : 0;
    },
  });
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const probe = this.dataset['probe'];
    const height =
      probe === 'row'
        ? ROW
        : probe === 'head'
          ? HEAD
          : this.classList.contains('ath-table')
            ? 600
            : 0;
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 1000,
      bottom: height,
      width: 1000,
      height,
    } as DOMRect;
  } as typeof HTMLElement.prototype.getBoundingClientRect;
});

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('écran Portefeuilles (L53) : la liste `/portefeuilles`', () => {
  it('h1, tableau des deux portefeuilles avec santé et avancement, liens vers les pages', async () => {
    const calls = stubApi();
    mount('/portefeuilles');
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.portfolios }),
    ).toBeTruthy();
    const table = await screen.findByRole('table', { name: TS.table.caption });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3); // en-tête + 2 portefeuilles
    const obs = within(rows[1]!).getByRole('link', { name: 'Observation' });
    expect(obs.getAttribute('href')).toBe('/portefeuilles/obs');
    expect(within(rows[1]!).getByText('obs')).toBeTruthy();
    expect(within(rows[1]!).getByText('5')).toBeTruthy(); // projets
    expect(within(rows[2]!).getByRole('link', { name: 'Spatial' }).getAttribute('href')).toBe(
      '/portefeuilles/spatial',
    );
    expect(calls).toContain('/v1/portfolios/summary');
  });

  it('l’état vide est dit quand il n’y a aucun portefeuille', async () => {
    stubApi();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: {
              id: 'u1',
              username: 'pm.dev',
              name: 'Pierre',
              email: null,
              roles: ['athena-pm'],
              groups: [],
            },
          });
        if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
        if (url === '/v1/appearance')
          return json(200, { defaultTheme: 'encre', allowedThemes: [] });
        if (url === '/v1/features') return json(200, {});
        if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
        if (url === '/v1/portfolios/summary') return json(200, []);
        return json(404, { error: 'inconnu' });
      }),
    );
    mount('/portefeuilles');
    expect(await screen.findByText(TS.empty, { exact: false })).toBeTruthy();
  });

  it('`?onglet=journal-usage` montre la note de non-livraison (L58)', async () => {
    stubApi();
    mount('/portefeuilles?onglet=journal-usage');
    expect(await screen.findByText(TS.journalUsage)).toBeTruthy();
    expect(screen.getByText(TS.notDelivered)).toBeTruthy();
  });
});

describe('écran Portefeuille (L53) : la section Santé `/portefeuilles/:clé`', () => {
  it('en-tête du portefeuille, navigation des 16 sections, lectures consignées', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs');
    // h1 = nom du portefeuille, sa clé en pastille dans l’introduction
    const h1 = await screen.findByRole('heading', { level: 1, name: /Observation/ });
    expect(h1.textContent).toBe('Observation');
    expect(screen.getByText('obs')).toBeTruthy();
    // fil : 16 sections du contrat, Santé courante
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(16);
    expect(links[0]!.textContent).toBe('Santé');
    expect(links[0]!.getAttribute('href')).toBe('/portefeuilles/obs');
    expect(links[0]!.getAttribute('aria-current')).toBe('page');
    expect(links[1]!.textContent).toBe('Feuille de route');
    // lectures
    await waitFor(() => {
      expect(calls).toContain('/v1/portfolios/obs');
      expect(calls).toContain('/v1/portfolios/obs/health');
      expect(calls).toContain('/v1/portfolios/obs/trend');
      expect(calls).toContain('/v1/portfolios/obs/alerts');
      expect(calls).toContain('/v1/portfolios/obs/risks');
    });
  });

  it('tableau de santé : santé forcée avec note, tendance, prochaine revue, risques majeurs', async () => {
    stubApi();
    mount('/portefeuilles/obs');
    const grid = await screen.findByRole('grid', { name: /Projets du portefeuille Observation/ });
    // sous-titre : 5 projets, comparé à l’instantané de la revue
    expect(
      await screen.findByText(/5 projets · comparé à l’instantané de la revue du/),
    ).toBeTruthy();
    // cinq lignes rendues
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(6)); // en-tête + 5
    // SAT1 : forcée, note, tendance en baisse (était Nominal)
    const sat1 = within(grid).getByRole('row', { name: /SAT1/ });
    expect(within(sat1).getByText('À surveiller')).toBeTruthy();
    expect(within(sat1).getByText(/forcée · calculée : Nominal/)).toBeTruthy();
    expect(
      within(sat1).getByText('Forcée « à surveiller » par le PMO après la revue CDR'),
    ).toBeTruthy();
    expect(within(sat1).getByText('était Nominal')).toBeTruthy();
    // CRY1 : critique, en baisse aussi (était À surveiller), 1 majeur
    const cry1 = within(grid).getByRole('row', { name: /CRY1/ });
    expect(within(cry1).getByText('En difficulté')).toBeTruthy();
    expect(within(cry1).getByText('était À surveiller')).toBeTruthy();
    expect(within(cry1).getByText('1 majeur')).toBeTruthy();
    // SOL1 : stable
    const sol1 = within(grid).getByRole('row', { name: /SOL1/ });
    expect(within(sol1).getByText('= stable')).toBeTruthy();
    expect(within(sol1).getByText('aucun')).toBeTruthy();
    // BSP1 : en hausse (était À surveiller)
    const bsp1 = within(grid).getByRole('row', { name: /BSP1/ });
    expect(within(bsp1).getByText('était À surveiller')).toBeTruthy();
    // prochaine revue : phase en capitales + date
    expect(within(sat1).getByText(/CDR ·/)).toBeTruthy();
  });

  it('filtres « Tous les projets » / « À risque » dans l’adresse, lignes filtrées', async () => {
    const user = userEvent.setup();
    stubApi();
    mount('/portefeuilles/obs');
    const grid = await screen.findByRole('grid', { name: /Projets du portefeuille/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(6));
    const group = screen.getByRole('group', { name: T.sante.filters.label });
    const atRisk = within(group).getByRole('button', { name: T.sante.filters.atRisk });
    expect(atRisk.getAttribute('aria-pressed')).toBe('false');
    await user.click(atRisk);
    expect(atRisk.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('where').textContent).toBe('/portefeuilles/obs?sante=risque');
    // seules les lignes à risque restent (SAT1, CRY1), avec le compte dans le sous-titre
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(3));
    expect(screen.getByText(/2 à risque sur 5/)).toBeTruthy();
    expect(within(grid).queryByRole('row', { name: /SOL1/ })).toBeNull();
    // retour à « tous »
    await user.click(within(group).getByRole('button', { name: T.sante.filters.all }));
    expect(screen.getByTestId('where').textContent).toBe('/portefeuilles/obs');
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(6));
  });

  it('une valeur `?sante=` illisible retombe sur « tous les projets »', async () => {
    stubApi();
    mount('/portefeuilles/obs?sante=bogus');
    const grid = await screen.findByRole('grid', { name: /Projets du portefeuille/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(6));
    const group = screen.getByRole('group', { name: T.sante.filters.label });
    expect(
      within(group).getByRole('button', { name: T.sante.filters.all }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('panneau Alertes (trois alertes nommées) et Risques majeurs (liens vers les fiches, paliers)', async () => {
    stubApi();
    mount('/portefeuilles/obs');
    const alerts = await screen.findByRole('region', { name: T.sante.alerts.title });
    expect(within(alerts).getByText('Revue')).toBeTruthy();
    expect(within(alerts).getByText(/CRY1 : revue prévue le .* en retard de 24 j/)).toBeTruthy();
    expect(
      within(alerts).getByText(
        /SAT1 : réel au-delà du budget de 2 000 €|SAT1 : réel au-delà du budget de 2000/,
      ),
    ).toBeTruthy();
    expect(within(alerts).getByText(/Équipe bord à 118 %/)).toBeTruthy();
    const risks = screen.getByRole('region', { name: T.sante.risks.title });
    const link = within(risks).getByRole('link', { name: 'CRY1-RSK-0004' });
    expect(link.getAttribute('href')).toBe('/p/CRY1/a/CRY1-RSK-0004');
    expect(within(risks).getByText('critique')).toBeTruthy();
    expect(within(risks).getAllByText('élevé')).toHaveLength(2);
    expect(within(risks).getByText(/criticité 20 \(4 × 5\)/)).toBeTruthy();
    // le risque modéré (9) n’est pas un majeur
    expect(within(risks).queryByText('SAT1-RSK-0009')).toBeNull();
    expect(
      within(risks).getByRole('link', { name: T.sante.risks.register }).getAttribute('href'),
    ).toBe('/portefeuilles/obs/risques');
  });

  it('un rôle finance seule ne lit ni alertes ni risques : panneaux « réservés », zéro appel', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs', ['athena-finance']);
    expect(await screen.findByRole('grid', { name: /Projets du portefeuille/ })).toBeTruthy();
    expect(await screen.findAllByText(T.sante.alerts.reserved)).toHaveLength(2); // alertes + risques
    expect(calls).toContain('/v1/portfolios/obs/health');
    expect(calls).not.toContain('/v1/portfolios/obs/alerts');
    expect(calls).not.toContain('/v1/portfolios/obs/risks');
  });

  it('une section connue mais pas encore livrée (roadmap) affiche la note de non-livraison', async () => {
    stubApi();
    mount('/portefeuilles/obs/roadmap');
    expect(await screen.findByRole('heading', { level: 2, name: 'Feuille de route' })).toBeTruthy();
    expect(screen.getByText(T.notDelivered)).toBeTruthy();
  });

  it('une adresse qui n’est pas une section du contrat est une page introuvable', async () => {
    stubApi();
    mount('/portefeuilles/obs/zzz');
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.notFound }),
    ).toBeTruthy();
  });
});
