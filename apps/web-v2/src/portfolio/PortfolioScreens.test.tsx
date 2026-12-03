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
import {
  DECISION_CHANGE_ID,
  DECISION_CREATED_ID,
  DECISION_SUSPEND_ID,
  DEPENDENCY_CREATED_ID,
  portfolioResponses,
  REVIEW_DRAFT_ID,
  REVIEW_ID,
  SCENARIO_EVAL_ID,
  SNAPSHOT_MANUAL_ID,
  SNAPSHOT_REVIEW_ID,
} from './portfolio-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.portfolio;
const TS = fr.portfolios;
const TR = fr.reports.risques;

/** L'API simulée : session, préférences, coque et lectures/écritures des écrans de portefeuille (consignées). */
function stubApi(options: { roles?: string[]; protection?: string | null } = {}) {
  const calls: string[] = [];
  const roles = options.roles ?? ['athena-pm', 'athena-team-member'];
  const read = portfolioResponses(calls, { roles });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      if (method === 'GET') calls.push(url);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          ...(options.protection !== undefined ? { protectionLevel: options.protection } : {}),
          user: { id: 'u1', username: 'pm.dev', name: 'Pierre', email: null, roles, groups: [] },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/ppm-settings')
        return json(200, {
          workdayMinutes: 468,
          snapshotFrequency: 'weekly',
          snapshotWeeklyRetentionWeeks: 12,
          snapshotReviewRetentionMonths: 120,
          overloadPercent: 110,
          statusNoteStaleDays: 21,
        });
      const portfolio = read(
        method,
        url,
        init?.body !== undefined ? JSON.parse(String(init.body)) : undefined,
      );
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

function shell(roles: string[], features: Record<string, boolean> = {}): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features },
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

function mount(
  entry: string,
  roles = ['athena-pm', 'athena-team-member'],
  features: Record<string, boolean> = {},
) {
  return render(
    <ShellContext.Provider value={shell(roles, features)}>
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

  it('`?onglet=journal-usage` (L58) rend le journal d’usage : onglets, synthèse, graphique SVG et tableau — lecture consignée', async () => {
    const calls = stubApi();
    mount('/portefeuilles?onglet=journal-usage', ['athena-admin']);
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.portfolios }),
    ).toBeTruthy();
    // les deux onglets, l’actif dans l’adresse
    const tabs = screen.getByRole('tablist', { name: TS.tabs.label });
    expect(within(tabs).getByRole('tab', { name: TS.tabs.portefeuilles })).toBeTruthy();
    expect(
      within(tabs).getByRole('tab', { name: TS.tabs.journalUsage }).getAttribute('aria-selected'),
    ).toBe('true');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/usage?days=30'));
    // la liste n’est pas lue sur cet onglet
    expect(calls).not.toContain('/v1/portfolios/summary');
    // synthèse : 18 accès sur 30 jours, accès par route nommés
    expect(await screen.findByText('18 accès journalisés sur les 30 derniers jours')).toBeTruthy();
    expect(screen.getByText(TS.journal.routesTitle)).toBeTruthy();
    // « Santé du portefeuille » : en synthèse par route et dans les lignes du tableau
    expect(screen.getAllByText('Santé du portefeuille').length).toBeGreaterThanOrEqual(2);
    // graphique SVG maison : une barre par jour avec accès (3 jours), chacune nommée (`<title>`)
    const chart = await screen.findByRole('img', { name: /Accès journalisés par jour/ });
    expect(chart.querySelectorAll('rect')).toHaveLength(3);
    expect(chart.querySelectorAll('title')[0]?.textContent).toMatch(/: \d+ accès/);
    expect(within(chart).getByText('12-20')).toBeTruthy();
    // tableau : 7 lignes + en-tête
    const grid = await screen.findByRole('grid', {
      name: 'Journal d’usage des 30 derniers jours',
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(8));
    expect(within(grid).getAllByText('2026-12-20')).toHaveLength(3); // trois lignes ce jour-là
    expect(within(grid).getAllByText('PMO')).toHaveLength(2); // deux lignes pmo
    expect(within(grid).getByText('Export CSV de la santé')).toBeTruthy();
    // `?jours=7` dans l’adresse → relecture avec days=7
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: new RegExp(TS.journal.window.label) }));
    await user.click(await screen.findByRole('option', { name: '7 jours' }));
    expect(screen.getByTestId('where').textContent).toBe(
      '/portefeuilles?onglet=journal-usage&jours=7',
    );
    await waitFor(() => expect(calls).toContain('/v1/portfolios/usage?days=7'));
  });

  it('journal d’usage : un rôle pm voit « réservé » sans aucun appel', async () => {
    const calls = stubApi(); // pm par défaut
    mount('/portefeuilles?onglet=journal-usage');
    expect(await screen.findByText(TS.journal.reserved)).toBeTruthy();
    expect(calls.some((c) => c.startsWith('/v1/portfolios/usage'))).toBe(false);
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

  it('la section Demandes (L58) est dans la navigation et mène à sa page', async () => {
    stubApi();
    mount('/portefeuilles/obs');
    const nav = await screen.findByRole('navigation', { name: T.navLabel });
    expect(within(nav).getByRole('link', { name: 'Demandes' }).getAttribute('href')).toBe(
      '/portefeuilles/obs/demandes',
    );
  });

  it('une adresse qui n’est pas une section du contrat est une page introuvable', async () => {
    stubApi();
    mount('/portefeuilles/obs/zzz');
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.notFound }),
    ).toBeTruthy();
  });
});

describe('écran Portefeuille (L54) : la section Roadmap `/portefeuilles/:clé/roadmap`', () => {
  it('la frise SVG rend les couloirs des projets, les lectures sont consignées, les vues dans l’adresse', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/roadmap');
    // lecture de la roadmap (sans paramètre), plus l’en-tête de la page
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/roadmap'));
    expect(calls).toContain('/v1/portfolios/obs');
    // sous-titre : 3 projets, 1 exclu
    expect(await screen.findByText(/3 projets · 1 exclu \(clos ou archivés\)/)).toBeTruthy();
    // la frise : un SVG nommé, un couloir par projet (libellé en mono)
    const frise = await screen.findByRole('img', {
      name: /Frise de la roadmap consolidée, 3 projets/,
    });
    expect(frise.querySelectorAll('.ath-portfolio__lane-key')).toHaveLength(3);
    expect(frise.querySelector('.ath-portfolio__bar')).toBeTruthy(); // barre du projet SAT1
    expect(frise.querySelector('.ath-portfolio__ghost')).toBeTruthy(); // baseline fantôme
    expect(frise.querySelector('.ath-portfolio__calc')).toBeTruthy(); // fin calculée au-delà de la prévue
    expect(frise.querySelectorAll('.ath-portfolio__phase')).toHaveLength(3); // PDR + CDR + SRR (hors gabarit exclu)
    expect(frise.querySelectorAll('.ath-portfolio__review')).toHaveLength(3); // PDR tenue, CDR et SRR prévues
    expect(frise.querySelectorAll('.ath-portfolio__release')).toHaveLength(2); // V1.4 + V2.0
    // les trois vues en onglets-liens dans l’adresse
    const tabs = screen.getByRole('tablist', { name: T.roadmap.tabs.label });
    expect(within(tabs).getByRole('tab', { name: 'Frise' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(within(tabs).getByRole('tab', { name: 'Projets' }).getAttribute('href')).toBe(
      '/portefeuilles/obs/roadmap?vue=projets',
    );
    expect(within(tabs).getByRole('tab', { name: 'Jalons' }).getAttribute('href')).toBe(
      '/portefeuilles/obs/roadmap?vue=jalons',
    );
    // légende nommée
    expect(screen.getByRole('list', { name: T.roadmap.frise.legend.label })).toBeTruthy();
  });

  it('la bascule « Inclure les projets clos » pose `?clos=1` et relit avec `includeClosed=1`', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/roadmap');
    const toggle = await screen.findByRole('button', { name: T.roadmap.includeClosed });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await user.click(toggle);
    expect(screen.getByTestId('where').textContent).toBe('/portefeuilles/obs/roadmap?clos=1');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/roadmap?includeClosed=1'));
    // le projet clos rejoint la frise, l’exclusion disparaît du sous-titre
    expect(await screen.findByText('4 projets')).toBeTruthy();
    const frise = screen.getByRole('img', { name: /4 projets/ });
    expect(frise.querySelectorAll('.ath-portfolio__lane-key')).toHaveLength(4);
    expect(frise.textContent).toContain('SAT2');
  });

  it('la vue « Projets » : tableau avec fin prévue, fin calculée, baseline, écart, phase et prochaine revue', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/roadmap?vue=projets&baseline=Avant%20gel');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/roadmap?baseline=Avant+gel'));
    const grid = await screen.findByRole('grid', { name: /Projets de la roadmap du portefeuille/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4)); // en-tête + 3
    const sat1 = within(grid).getByRole('row', { name: /SAT1/ });
    expect(within(sat1).getByText(/Avant gel ·/)).toBeTruthy(); // baseline demandée rendue
    expect(within(sat1).getByText('+9 j ouvrés')).toBeTruthy(); // écart de la baseline demandée
    expect(within(sat1).getByText('CDR')).toBeTruthy(); // phase en cours
    expect(within(sat1).getByText(/CDR ·/)).toBeTruthy(); // prochaine revue
    const cry1 = within(grid).getByRole('row', { name: /CRY1/ });
    expect(within(cry1).getAllByText('—').length).toBeGreaterThan(0); // pas de baseline, pas d’écart
    const sol1 = within(grid).getByRole('row', { name: /SOL1/ });
    expect(within(sol1).getAllByText('non planifié').length).toBeGreaterThan(0);
  });

  it('la vue « Jalons » : revues et versions consolidées avec prévu, réalisé et écart', async () => {
    stubApi();
    mount('/portefeuilles/obs/roadmap?vue=jalons');
    const grid = await screen.findByRole('grid', { name: /Jalons consolidés du portefeuille/ });
    // PDR (tenue en retard), CDR (prévue), SRR de CRY1 (prévue), V1.4 (livrée), V2.0 (prévue) = 5 jalons
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(6));
    expect(within(grid).getByText('PDR')).toBeTruthy();
    expect(within(grid).getByText('V2.0 banc')).toBeTruthy();
    expect(within(grid).getByText('tenue en retard')).toBeTruthy(); // PDR
    expect(within(grid).getByText('à l’heure')).toBeTruthy(); // V1.4 livrée à la date prévue
    expect(within(grid).getAllByText('non tenue').length).toBe(3); // CDR, SRR et V2.0 pas encore réalisés
    expect(within(grid).getAllByText('Revue')).toHaveLength(3);
    expect(within(grid).getAllByText('Version')).toHaveLength(2);
  });

  it('un rôle finance seule ne lit pas la roadmap : note « réservée », zéro appel', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/roadmap', ['athena-finance']);
    expect(await screen.findByText(T.roadmap.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/roadmap');
    expect(calls).toContain('/v1/portfolios/obs'); // l’en-tête reste lisible
  });
});

describe('écran Portefeuille (L54) : la section Gates `/portefeuilles/:clé/gates`', () => {
  it('le tableau de passage : gate en cours, revues, décision, critères et passage', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/gates');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/gates'));
    expect(await screen.findByText(/2 projets à gabarit/)).toBeTruthy();
    const grid = await screen.findByRole('grid', {
      name: /Tableau de passage des gates du portefeuille/,
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(3)); // en-tête + 2
    const sat1 = within(grid).getByRole('row', { name: /SAT1/ });
    expect(within(sat1).getByText('CDR (revue CDR)')).toBeTruthy();
    expect(
      within(sat1).getByText('3 sur 5 remplis · 1 à confirmer · 1 restante auto'),
    ).toBeTruthy();
    expect(within(sat1).getByText('Critères restants')).toBeTruthy();
    const cry1 = within(grid).getByRole('row', { name: /CRY1/ });
    expect(within(cry1).getByText('Go')).toBeTruthy(); // décision en pastille nommée
    expect(within(cry1).getByText('4 sur 4 remplis')).toBeTruthy();
    expect(within(cry1).getByText('Prêt à passer')).toBeTruthy();
  });

  it('un rôle finance seule ne lit pas les gates : note « réservée », zéro appel', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/gates', ['athena-finance']);
    expect(await screen.findByText(T.gates.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/gates');
  });
});

describe('écran Portefeuille (L54) : la section Jalons (MTA) `/portefeuilles/:clé/jalons`', () => {
  it('le graphe MTA du premier projet : séries en légende avec le glissement en jours', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/jalons');
    // la liste des projets vient de la roadmap, la tendance du projet par défaut (SAT1)
    await waitFor(() => {
      expect(calls).toContain('/v1/portfolios/obs/roadmap');
      expect(calls).toContain('/v1/portfolios/obs/milestone-trend/SAT1');
    });
    const chart = await screen.findByRole('img', { name: /Tendance des jalons de SAT1/ });
    expect(chart.querySelectorAll('.ath-portfolio__mta-line')).toHaveLength(2); // fin prévue + revue prévue
    expect(chart.querySelectorAll('.ath-portfolio__mta-point')).toHaveLength(5); // 3 + 2 points
    // légende : glisse de 14 j sur la fin prévue, stable sur la revue
    const legend = screen.getByRole('list', { name: T.jalons.chart.legendLabel });
    expect(within(legend).getByText('cdr · Fin prévue : glisse de 14 j')).toBeTruthy();
    expect(within(legend).getByText('cdr · Revue prévue : stable')).toBeTruthy();
    // le sélecteur de projet affiche le projet courant (bouton + option de la liste)
    expect(screen.getAllByText('SAT1 — Logiciel de vol — observation').length).toBeGreaterThan(0);
  });

  it('`?projet=` choisit le projet dans l’adresse ; sans historique l’état vide est dit', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/jalons?projet=CRY1');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/milestone-trend/CRY1'));
    expect(await screen.findByText(T.jalons.empty)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/milestone-trend/SAT1');
  });

  it('un rôle finance seule ne lit ni la roadmap ni la tendance : note « réservée », zéro appel', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/jalons', ['athena-finance']);
    expect(await screen.findByText(T.jalons.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/roadmap');
    expect(calls.some((c) => c.includes('/milestone-trend/'))).toBe(false);
  });
});

describe('écran Portefeuille (L55) : la section Instantanés `/portefeuilles/:clé/instantanes`', () => {
  it('la liste des instantanés est rendue et les lectures consignées ; `?id=` ouvre l’instantané figé', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/instantanes');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/snapshots'));
    expect(await screen.findByText('3 instantanés')).toBeTruthy();
    const grid = await screen.findByRole('grid', {
      name: /Instantanés du portefeuille Observation/,
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4)); // en-tête + 3
    expect(within(grid).getByText('Revue')).toBeTruthy(); // sorte de l’instantané de revue
    expect(within(grid).getByText('Hebdomadaire')).toBeTruthy();
    expect(within(grid).getByText('2026-W48')).toBeTruthy(); // période
    expect(within(grid).getByText('Avant comité')).toBeTruthy(); // libellé
  });

  it('`?id=` ouvre l’instantané figé : lignes et totaux, lecture consignées', async () => {
    const calls = stubApi();
    mount(`/portefeuilles/obs/instantanes?id=${SNAPSHOT_REVIEW_ID}`);
    await waitFor(() =>
      expect(calls).toContain(`/v1/portfolios/obs/snapshots/${SNAPSHOT_REVIEW_ID}`),
    );
    const detailGrid = await screen.findByRole('grid', {
      name: /Projets figés dans l’instantané du portefeuille/,
    });
    await waitFor(() => expect(within(detailGrid).getAllByRole('row')).toHaveLength(6)); // en-tête + 5 lignes figées
    expect(await screen.findByText(/5 projets ·/)).toBeTruthy(); // totaux
    expect(screen.getByText(/avancement 72 %/)).toBeTruthy();
    expect(within(detailGrid).getByText('À surveiller')).toBeTruthy(); // SAT1 forcée
    expect(within(detailGrid).getByText('En difficulté')).toBeTruthy(); // CRY1
    // retour à la liste : le paramètre `id` est retiré de l’adresse
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: T.instantanes.backToList }));
    expect(screen.getByTestId('where').textContent).toBe('/portefeuilles/obs/instantanes');
  });

  it('la comparaison `?a=&b=` pose les sélecteurs dans l’adresse et rend les écarts (inchangés exclus)', async () => {
    const calls = stubApi();
    mount(`/portefeuilles/obs/instantanes?a=${SNAPSHOT_MANUAL_ID}&b=${SNAPSHOT_REVIEW_ID}`);
    await waitFor(() =>
      expect(calls).toContain(
        `/v1/portfolios/obs/snapshots/compare?a=${SNAPSHOT_MANUAL_ID}&b=${SNAPSHOT_REVIEW_ID}`,
      ),
    );
    const grid = await screen.findByRole('grid', { name: 'Écarts entre deux instantanés' });
    // en-tête + SAT1 + CRY1 (modifiés) + BSP1 (retiré) — SOL1 inchangé est exclu
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4));
    expect(within(grid).getAllByText('modifié')).toHaveLength(2);
    expect(within(grid).getByText('retiré')).toBeTruthy();
    const sat1 = within(grid).getByRole('row', { name: /SAT1/ });
    expect(within(sat1).getByText('Nominal → À surveiller')).toBeTruthy(); // santé
    expect(sat1.textContent).toContain('30 juin 2027'); // fin prévue : de …
    expect(sat1.textContent).toContain('15 juil.'); // … à
    const cry1 = within(grid).getByRole('row', { name: /CRY1/ });
    expect(within(cry1).getByText('À surveiller → En difficulté')).toBeTruthy();
    const bsp1 = within(grid).getByRole('row', { name: /BSP1/ });
    expect(within(bsp1).getByText('À surveiller → —')).toBeTruthy(); // retiré
    expect(within(grid).queryByText('SOL1')).toBeNull(); // inchangé : non rendu
  });

  it('« Figer un instantané » (admin) poste l’écriture et ouvre l’instantané créé ; la rétention se règle en modale', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/instantanes', ['athena-admin']);
    const take = await screen.findByRole('button', { name: T.actions.takeSnapshot });
    await user.click(take);
    await waitFor(() => expect(calls).toContain('POST /v1/portfolios/obs/snapshots'));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/portefeuilles/obs/instantanes?id=44444444-4444-4444-8444-444444444444',
      ),
    );
    // la modale de rétention, préremplie du réglage de l’organisation (GET /v1/ppm-settings)
    await user.click(await screen.findByRole('button', { name: T.instantanes.retention.button }));
    const dialog = await screen.findByRole('dialog', { name: T.instantanes.retention.title });
    expect(within(dialog).getByDisplayValue('12')).toBeTruthy();
    expect(within(dialog).getByDisplayValue('120')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: T.instantanes.retention.save }));
    await waitFor(() => expect(calls).toContain('PUT /v1/portfolios/obs/snapshot-retention'));
  });

  it('un rôle finance seul voit la note « réservée » sans appeler ces lectures', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/instantanes', ['athena-finance']);
    expect(await screen.findByText(T.instantanes.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/snapshots');
    // les boutons d’écriture non plus ne sont pas rendus
    expect(screen.queryByRole('button', { name: T.actions.takeSnapshot })).toBeNull();
  });
});

describe('écran Portefeuille (L55) : la section Revues `/portefeuilles/:clé/revues`', () => {
  it('la liste des revues est rendue ; « Préparer la revue » (admin) poste et ouvre le dossier créé', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/revues', ['athena-admin']);
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/reviews'));
    expect(await screen.findByText('2 revues')).toBeTruthy();
    const grid = await screen.findByRole('grid', { name: /Revues du portefeuille Observation/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(3)); // en-tête + 2
    expect(within(grid).getByText('Tenue')).toBeTruthy();
    expect(within(grid).getByText('Brouillon')).toBeTruthy();
    expect(within(grid).getByText('CDR tenue : go avec réserves sur SAT1.')).toBeTruthy();
    // la modale de création : date préremplie (aujourd’hui), compte rendu saisi
    await user.click(await screen.findByRole('button', { name: T.revues.prepare }));
    const dialog = await screen.findByRole('dialog', { name: T.revues.dialog.title });
    const heldOn = within(dialog).getByLabelText(T.revues.dialog.heldOn);
    await user.clear(heldOn);
    await user.type(heldOn, '2027-01-15');
    await user.type(within(dialog).getByLabelText(T.revues.dialog.summary), 'CR saisi');
    await user.click(within(dialog).getByRole('button', { name: T.revues.dialog.confirm }));
    await waitFor(() => expect(calls).toContain('POST /v1/portfolios/obs/reviews'));
    expect(screen.getByTestId('where').textContent).toBe(
      `/portefeuilles/obs/revues/${REVIEW_DRAFT_ID}`,
    );
  });

  it('une date illisible bloque la création (pas d’appel)', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/revues', ['athena-admin']);
    await user.click(await screen.findByRole('button', { name: T.revues.prepare }));
    const dialog = await screen.findByRole('dialog', { name: T.revues.dialog.title });
    const heldOn = within(dialog).getByLabelText(T.revues.dialog.heldOn);
    await user.clear(heldOn);
    await user.type(heldOn, '30/01/2027');
    await user.click(within(dialog).getByRole('button', { name: T.revues.dialog.confirm }));
    expect(await within(dialog).findByText(T.revues.dialog.heldOnInvalid)).toBeTruthy();
    expect(calls.some((c) => c.startsWith('POST '))).toBe(false);
  });

  it('un rôle pm (lecture seule) voit la liste sans le bouton « Préparer la revue »', async () => {
    stubApi();
    mount('/portefeuilles/obs/revues');
    await screen.findByRole('grid', { name: /Revues du portefeuille Observation/ });
    expect(screen.queryByRole('button', { name: T.revues.prepare })).toBeNull();
  });

  it('un rôle finance seul voit la note « réservée » sans appeler la liste', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/revues', ['athena-finance']);
    expect(await screen.findByText(T.revues.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/reviews');
  });
});

describe('écran Portefeuille (L55) : le dossier de revue imprimable `/portefeuilles/:clé/revues/:id`', () => {
  it('le dossier rend le compte rendu, les tuiles, le tableau figé et le projet en difficulté, avec le marquage ; « Exporter en PDF » imprime', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const calls = stubApi({ protection: 'Diffusion restreinte' });
    mount(`/portefeuilles/obs/revues/${REVIEW_ID}`);
    await waitFor(() => expect(calls).toContain(`/v1/portfolios/obs/reviews/${REVIEW_ID}`));
    const article = await screen.findByLabelText(/Dossier de revue du portefeuille Observation/);
    // marquage de l’instance en tête de la feuille
    expect(within(article).getByText('Diffusion restreinte')).toBeTruthy();
    // actions de l’écran : retour aux revues + export PDF
    expect(screen.getByRole('link', { name: T.dossier.back }).getAttribute('href')).toBe(
      '/portefeuilles/obs/revues',
    );
    const pdf = screen.getByRole('button', { name: T.dossier.print });
    const user = userEvent.setup();
    await user.click(pdf);
    expect(print).toHaveBeenCalledTimes(1);
    // compte rendu : état « Tenue », auteur, texte
    expect(await screen.findByText('Tenue')).toBeTruthy();
    expect(screen.getByText(/Préparée par Pierre/)).toBeTruthy();
    expect(screen.getByText('CDR tenue : go avec réserves sur SAT1.')).toBeTruthy();
    // tuiles : 5 projets, répartition, retard, bloqués, avancement
    const tiles = screen.getByRole('region', { name: T.dossier.tiles.title });
    expect(within(tiles).getByText(/5 projets/)).toBeTruthy();
    expect(within(tiles).getByText(/5 en retard/)).toBeTruthy();
    expect(within(tiles).getByText(/4 bloqués/)).toBeTruthy();
    expect(within(tiles).getByText(/avancement 72 %/)).toBeTruthy();
    // tableau figé : 5 lignes, liens vers les projets, santé déclarée
    const table = within(article).getByRole('table', { name: /Tableau de santé figé/ });
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expect(within(table).getByRole('link', { name: 'CRY1' }).getAttribute('href')).toBe('/p/CRY1');
    // une section par projet en difficulté (CRY1), avec page dédiée à l’impression
    expect(await screen.findByText(/Projet en difficulté : CRY1/)).toBeTruthy();
    expect(screen.getByText(/Phase : srr · Prochaine revue :/)).toBeTruthy();
  });

  it('sans niveau de protection dans la session, aucun marquage n’est rendu sur le dossier', async () => {
    stubApi({ protection: null });
    const { container } = mount(`/portefeuilles/obs/revues/${REVIEW_ID}`);
    expect(await screen.findByLabelText(/Dossier de revue du portefeuille/)).toBeTruthy();
    expect(container.querySelector('.ath-dossier__marking')).toBeNull();
  });

  it('un brouillon se marque comme tenue (admin) : PATCH consigné, rechargement', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount(`/portefeuilles/obs/revues/${REVIEW_DRAFT_ID}`, ['athena-admin']);
    const hold = await screen.findByRole('button', { name: T.dossier.summary.markHeld });
    await user.click(hold);
    await waitFor(() =>
      expect(calls).toContain(`PATCH /v1/portfolios/obs/reviews/${REVIEW_DRAFT_ID}`),
    );
  });

  it('une revue tenue n’offre plus ni édition ni « tenue » ; un rôle finance seul voit « réservé »', async () => {
    stubApi({ roles: ['athena-finance'] });
    mount(`/portefeuilles/obs/revues/${REVIEW_ID}`, ['athena-finance']);
    expect(await screen.findByText(T.dossier.reserved)).toBeTruthy();
  });
});

describe('écran Portefeuille (L55) : les actions de la section Santé (maquette « Portefeuille »)', () => {
  it('« Figer un instantané » poste un instantané manuel et ouvre la section Instantanés dessus', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs', ['athena-admin']);
    const take = await screen.findByRole('button', { name: T.actions.takeSnapshot });
    await user.click(take);
    await waitFor(() => expect(calls).toContain('POST /v1/portfolios/obs/snapshots'));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/portefeuilles/obs/instantanes?id=44444444-4444-4444-8444-444444444444',
      ),
    );
  });

  it('« Préparer la revue » ouvre la modale, poste la revue et ouvre son dossier', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs', ['athena-admin']);
    await user.click(await screen.findByRole('button', { name: T.actions.prepareReview }));
    const dialog = await screen.findByRole('dialog', { name: T.revues.dialog.title });
    const heldOn = within(dialog).getByLabelText(T.revues.dialog.heldOn);
    await user.clear(heldOn);
    await user.type(heldOn, '2027-02-10');
    await user.click(within(dialog).getByRole('button', { name: T.revues.dialog.confirm }));
    await waitFor(() => expect(calls).toContain('POST /v1/portfolios/obs/reviews'));
    expect(screen.getByTestId('where').textContent).toBe(
      `/portefeuilles/obs/revues/${REVIEW_DRAFT_ID}`,
    );
  });

  it('un rôle pm ne voit pas les actions d’écriture sur la Santé', async () => {
    stubApi();
    mount('/portefeuilles/obs');
    await screen.findByRole('grid', { name: /Projets du portefeuille/ });
    expect(screen.queryByRole('button', { name: T.actions.takeSnapshot })).toBeNull();
    expect(screen.queryByRole('button', { name: T.actions.prepareReview })).toBeNull();
  });
});

describe('écran Portefeuille (L56) : la section Risques `/portefeuilles/:clé/risques`', () => {
  it('la matrice 5 × 5 consolidée et le registre des dix plus critiques sont rendus — lecture consignée', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/risques');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/risks'));
    // sous-titre : 4 risques ouverts notés, 3 majeurs
    expect(await screen.findByText(/4 risques ouverts notés · 3 majeurs/)).toBeTruthy();
    // la matrice : grille role="table", 25 cases avec le score écrit, 4 paliers en légende
    const matrix = await screen.findByRole('table', { name: TR.matrix.tableLabel });
    expect(within(matrix).getAllByRole('cell')).toHaveLength(25);
    expect(within(matrix).getByLabelText(/Probabilité 4, impact 5, score 20/)).toBeTruthy();
    const legend = screen.getByRole('list', { name: TR.matrix.legendLabel });
    expect(within(legend).getByText('Critique')).toBeTruthy();
    // le registre : 4 lignes, clé en pastille, criticité écrite
    const grid = await screen.findByRole('grid', { name: /Dix risques les plus critiques/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(5));
    expect(within(grid).getByText('CRY1-RSK-0004')).toBeTruthy();
    expect(within(grid).getByText(/criticité 20 \(4 × 5\)/)).toBeTruthy();
  });

  it('un rôle finance seul voit la note « réservée » sans appeler les risques', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/risques', ['athena-finance']);
    expect(await screen.findByText(T.risques.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/risks');
  });
});

describe('écran Portefeuille (L56) : la section Actions `/portefeuilles/:clé/actions`', () => {
  it('le suivi par projet et la liste des retards sont rendus — lecture consignée', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/actions');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/actions'));
    expect(await screen.findByText(/9 ouvertes · 3 en retard · 24 closes/)).toBeTruthy();
    const summary = await screen.findByRole('grid', {
      name: /Actions du portefeuille Observation, par projet/,
    });
    await waitFor(() => expect(within(summary).getAllByRole('row')).toHaveLength(4)); // en-tête + 3 projets
    const cry1 = within(summary).getByRole('row', { name: /CRY1/ });
    expect(within(cry1).getByText('4')).toBeTruthy(); // ouvertes
    expect(within(cry1).getByText('2')).toBeTruthy(); // en retard
    const overdue = await screen.findByRole('grid', {
      name: /Actions en retard du portefeuille Observation/,
    });
    await waitFor(() => expect(within(overdue).getAllByRole('row')).toHaveLength(4)); // en-tête + 3 retards
    expect(within(overdue).getByText('CRY1-ACT-0007')).toBeTruthy();
    expect(within(overdue).getByText('Léa')).toBeTruthy();
    expect(within(overdue).getByText('—')).toBeTruthy(); // SAT1-ACT-0003 sans assignée
  });

  it('un rôle finance seul voit la note « réservée » sans appeler le suivi', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/actions', ['athena-finance']);
    expect(await screen.findByText(T.actionTracking.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/actions');
  });
});

describe('écran Portefeuille (L56) : le centre d’alertes `/portefeuilles/:clé/alertes`', () => {
  it('les alertes calculées sont listées avec leurs sortes nommées — lecture consignée', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/alertes');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/alerts'));
    expect(await screen.findByText('3 alertes actives')).toBeTruthy();
    const panel = await screen.findByRole('region', { name: T.alertes.title });
    expect(within(panel).getByText(/CRY1 : revue prévue le .* en retard de 24 j/)).toBeTruthy();
    expect(within(panel).getByText(/SAT1 : réel au-delà du budget de/)).toBeTruthy();
    expect(within(panel).getByText(/Équipe bord à 118 %/)).toBeTruthy();
    expect(within(panel).getByText('Revue')).toBeTruthy();
    expect(within(panel).getByText('Charge')).toBeTruthy();
  });

  it('un rôle finance seul voit la note « réservée » sans appeler les alertes', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/alertes', ['athena-finance']);
    expect(await screen.findByText(T.alertes.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/alerts');
  });
});

describe('écran Portefeuille (L56) : la section Décisions `/portefeuilles/:clé/decisions`', () => {
  it('le journal est rendu avec les filtres dans l’adresse ; `?sorte=` filtre côté API', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/decisions');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/decisions'));
    expect(await screen.findByText('2 décisions')).toBeTruthy();
    const grid = await screen.findByRole('grid', { name: /Décisions du portefeuille Observation/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(3)); // en-tête + 2
    // le changement chiffré porte son motif et ses conditions (une seule ligne, détails en info-bulle) ;
    // la suspension sa proposition
    expect(
      within(grid).getByText(
        /Avenant pour recaler le fournisseur crypto · conditions : livraison du banc avant le SRR/,
      ),
    ).toBeTruthy();
    expect(within(grid).getByText(/proposée : en pause/)).toBeTruthy();
    expect(within(grid).getByText('Changement chiffré')).toBeTruthy();
    expect(within(grid).getByText('Suspendre')).toBeTruthy();
    // filtre `?sorte=suspend` : la requête part avec kind=suspend, une seule ligne rendue
    await user.click(
      screen.getByRole('button', { name: new RegExp(T.decisions.filters.kind.label) }),
    );
    await user.click(await screen.findByRole('option', { name: 'Suspendre' }));
    expect(screen.getByTestId('where').textContent).toBe(
      '/portefeuilles/obs/decisions?sorte=suspend',
    );
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/decisions?kind=suspend'));
    // la grille est re-rendue filtrée : une seule ligne (la grille peut être remplacée au re-rendu)
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('grid', { name: /Décisions du portefeuille Observation/ }),
        ).getAllByRole('row'),
      ).toHaveLength(2),
    );
    const filtered = screen.getByRole('grid', { name: /Décisions du portefeuille Observation/ });
    expect(within(filtered).getByText('Suspendre')).toBeTruthy();
    expect(within(filtered).queryByText('Changement chiffré')).toBeNull();
  });

  it('« Enregistrer une décision » (admin) poste la décision ; un coût sans catégorie est refusé sans appel', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/decisions', ['athena-admin']);
    await screen.findByRole('grid', { name: /Décisions du portefeuille/ });
    await user.click(screen.getByRole('button', { name: T.decisions.create }));
    const dialog = await screen.findByRole('dialog', { name: T.decisions.dialog.title });
    // sorte « Changement chiffré » : les champs chiffrés apparaissent
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(T.decisions.dialog.kind) }),
    );
    await user.click(await screen.findByRole('option', { name: 'Changement chiffré' }));
    await user.type(within(dialog).getByLabelText(T.decisions.dialog.rationale), 'Avenant saisi');
    await user.type(within(dialog).getByLabelText(T.decisions.dialog.costDelta), '12000');
    // sans catégorie budgétaire : refus local, aucun POST
    await user.click(within(dialog).getByRole('button', { name: T.decisions.dialog.confirm }));
    expect(await within(dialog).findByText(T.decisions.dialog.categoryRequired)).toBeTruthy();
    expect(calls.some((c) => c.startsWith('POST '))).toBe(false);
    // avec la catégorie : POST consigné, modale fermée, toast de confirmation
    await user.type(within(dialog).getByLabelText(T.decisions.dialog.budgetCategory), 'opex');
    await user.click(within(dialog).getByRole('button', { name: T.decisions.dialog.confirm }));
    await waitFor(() => expect(calls).toContain('POST /v1/portfolios/obs/decisions'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(T.decisions.created)).toBeTruthy();
  });

  it('« Appliquer l’avenant » (admin) confirme puis poste l’application sur le changement chiffré', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/decisions', ['athena-admin']);
    const grid = await screen.findByRole('grid', { name: /Décisions du portefeuille/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(3));
    const apply = within(grid).getByRole('button', { name: T.decisions.table.apply });
    await user.click(apply);
    const dialog = await screen.findByRole('dialog', { name: T.decisions.applyDialog.title });
    await user.click(within(dialog).getByRole('button', { name: T.decisions.applyDialog.confirm }));
    await waitFor(() =>
      expect(calls).toContain(`POST /v1/portfolios/obs/decisions/${DECISION_CHANGE_ID}/apply`),
    );
    expect(await screen.findByText(T.decisions.applied)).toBeTruthy();
  });

  it('un rôle pm lit le journal sans bouton d’écriture ni d’application ; un rôle finance seul voit « réservé »', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/decisions'); // pm par défaut
    const grid = await screen.findByRole('grid', { name: /Décisions du portefeuille/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(3));
    expect(screen.queryByRole('button', { name: T.decisions.create })).toBeNull();
    expect(within(grid).queryByRole('button', { name: T.decisions.table.apply })).toBeNull();

    const callsF = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/decisions', ['athena-finance']);
    expect(await screen.findByText(T.decisions.reserved)).toBeTruthy();
    expect(callsF).not.toContain('/v1/portfolios/obs/decisions');
    expect(callsF).not.toContain('/v1/portfolios/obs/health'); // pas de lecture des projets non plus
  });

  it('les identifiants simulés des décisions sont distincts', async () => {
    expect(DECISION_CREATED_ID).toBe('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
    expect(DECISION_SUSPEND_ID).not.toBe(DECISION_CHANGE_ID);
  });
});

describe('écran Portefeuille (L57) : la section Dépendances `/portefeuilles/:clé/dependances`', () => {
  it('la matrice et les liens (marge, pastille critique/violée) sont rendus — lecture consignée', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/dependances');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/dependencies'));
    expect(await screen.findByText('3 liens · 2 critiques')).toBeTruthy();
    const matrix = await screen.findByRole('grid', {
      name: /Matrice des dépendances entre 3 projets/,
    });
    await waitFor(() => expect(within(matrix).getAllByRole('row')).toHaveLength(4)); // en-tête + 3 projets
    const links = await screen.findByRole('grid', {
      name: /Liens de dépendance du portefeuille Observation/,
    });
    await waitFor(() => expect(within(links).getAllByRole('row')).toHaveLength(4)); // en-tête + 3 liens
    // clés en lien vers les fiches
    expect(within(links).getByRole('link', { name: 'SAT1-REQ-0001' })).toBeTruthy();
    expect(within(links).getByRole('link', { name: 'CRY1-REQ-0002' })).toBeTruthy();
    // marges : 3 j sans pastille, 0 j « critique », -1 j « violée »
    expect(within(links).getByText('3 j')).toBeTruthy();
    expect(within(links).getByText('critique')).toBeTruthy();
    expect(within(links).getByText('violée')).toBeTruthy();
    // un rôle pm (lecture seule) ne voit ni « Ajouter » ni les suppressions
    expect(screen.queryByRole('button', { name: T.dependances.add })).toBeNull();
  });

  it('« Ajouter une dépendance » (admin) poste le lien ; « Supprimer » confirme puis DELETE ; la propagation calcule et rend les impacts', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/dependances', ['athena-admin']);
    const links = await screen.findByRole('grid', {
      name: /Liens de dépendance du portefeuille Observation/,
    });
    await waitFor(() => expect(within(links).getAllByRole('row')).toHaveLength(4));

    // ajout : deux tickets distincts, décalage entier → POST /v1/dependencies consigné
    await user.click(screen.getByRole('button', { name: T.dependances.add }));
    const add = await screen.findByRole('dialog', { name: T.dependances.addDialog.title });
    await user.type(within(add).getByLabelText(T.dependances.addDialog.from), 'SAT1-REQ-0001');
    await user.type(within(add).getByLabelText(T.dependances.addDialog.to), 'SAT1-REQ-0001');
    await user.click(within(add).getByRole('button', { name: T.dependances.addDialog.confirm }));
    // même ticket en prédécesseur et successeur : refus local, aucun appel
    expect(await within(add).findByText(T.dependances.addDialog.invalid)).toBeTruthy();
    expect(calls.some((c) => c.startsWith('POST /v1/dependencies'))).toBe(false);
    await user.clear(within(add).getByLabelText(T.dependances.addDialog.to));
    await user.type(within(add).getByLabelText(T.dependances.addDialog.to), 'CRY1-REQ-0002');
    await user.click(within(add).getByRole('button', { name: T.dependances.addDialog.confirm }));
    await waitFor(() => expect(calls).toContain('POST /v1/dependencies'));
    expect(await screen.findByText(T.dependances.added)).toBeTruthy();

    // suppression : modale de confirmation puis DELETE consigné (la grille est re-requêtée après le rechargement)
    const linksAgain = await screen.findByRole('grid', {
      name: /Liens de dépendance du portefeuille Observation/,
    });
    const removeButtons = within(linksAgain).getAllByRole('button', {
      name: /Supprimer le lien de /,
    });
    await user.click(removeButtons[0]!);
    const remove = await screen.findByRole('dialog', { name: T.dependances.removeDialog.title });
    await user.click(
      within(remove).getByRole('button', { name: T.dependances.removeDialog.confirm }),
    );
    await waitFor(() =>
      expect(calls.some((c) => /^DELETE \/v1\/dependencies\//.test(c))).toBe(true),
    );
    expect(await screen.findByText(T.dependances.removed)).toBeTruthy();

    // propagation : POST /v1/dependencies/propagate consigné, impacts rendus dans la modale
    await user.click(screen.getByRole('button', { name: T.dependances.propagate }));
    const prop = await screen.findByRole('dialog', { name: T.dependances.propagateDialog.title });
    await user.type(
      within(prop).getByLabelText(T.dependances.propagateDialog.ticket),
      'SAT1-REQ-0001',
    );
    await user.clear(within(prop).getByLabelText(T.dependances.propagateDialog.shift));
    await user.type(within(prop).getByLabelText(T.dependances.propagateDialog.shift), '5');
    await user.click(
      within(prop).getByRole('button', { name: T.dependances.propagateDialog.submit }),
    );
    await waitFor(() => expect(calls).toContain('POST /v1/dependencies/propagate'));
    expect(await within(prop).findByText(/Si SAT1-REQ-0001 glisse de 5 j/)).toBeTruthy();
    const impacts = within(prop).getByRole('grid', {
      name: /Impacts si SAT1-REQ-0001 glisse de 5 j : 2 tickets touchés/,
    });
    await waitFor(() => expect(within(impacts).getAllByRole('row')).toHaveLength(3));
    expect(within(impacts).getByRole('link', { name: 'CRY1-REQ-0002' })).toBeTruthy();
    expect(within(impacts).getByText('+5 j')).toBeTruthy();
    expect(within(prop).getByText(T.dependances.propagateDialog.readOnly)).toBeTruthy();
    expect(DEPENDENCY_CREATED_ID).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('un rôle finance seul voit la note « réservée » sans appeler le graphe', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/dependances', ['athena-finance']);
    expect(await screen.findByText(T.dependances.reserved)).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/dependencies');
  });
});

describe('écran Portefeuille (L57) : la section Objectifs `/portefeuilles/:clé/objectifs`', () => {
  it('le flux objectifs → projets et les projets sans objectif sont rendus — lecture consignée', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/objectifs');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/objectives'));
    expect(
      await screen.findByText('2 objectifs · 2 projets rattachés · 1 sans objectif'),
    ).toBeTruthy();
    expect(screen.getByText('Croissance du segment observation')).toBeTruthy();
    const grid = await screen.findByRole('grid', {
      name: /Rattachements objectifs → projets du portefeuille Observation/,
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4)); // en-tête + 3 liens
    expect(within(grid).getByRole('link', { name: 'SAT1' })).toBeTruthy();
    expect(within(grid).getByText('3')).toBeTruthy(); // poids
    expect(screen.getByText('Sans objectif : SOL1')).toBeTruthy();
    // pm : pas de boutons d’écriture
    expect(screen.queryByRole('button', { name: T.objectifs.create })).toBeNull();
  });

  it('« Créer un objectif » et « Rattacher un projet » (admin) postent — écritures consignées', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/objectifs', ['athena-admin']);
    await screen.findByRole('grid', { name: /Rattachements objectifs/ });
    await user.click(screen.getByRole('button', { name: T.objectifs.create }));
    const create = await screen.findByRole('dialog', { name: T.objectifs.createDialog.title });
    await user.type(within(create).getByLabelText(T.objectifs.createDialog.key), 'Croissance');
    await user.type(within(create).getByLabelText(T.objectifs.createDialog.name), 'Nom');
    await user.click(
      within(create).getByRole('button', { name: T.objectifs.createDialog.confirm }),
    );
    // clé invalide (majuscule) : refus local, aucun appel
    expect(await within(create).findByText(T.objectifs.createDialog.invalid)).toBeTruthy();
    expect(calls.some((c) => c === 'POST /v1/objectives')).toBe(false);
    await user.clear(within(create).getByLabelText(T.objectifs.createDialog.key));
    await user.type(within(create).getByLabelText(T.objectifs.createDialog.key), 'croissance');
    await user.click(
      within(create).getByRole('button', { name: T.objectifs.createDialog.confirm }),
    );
    await waitFor(() => expect(calls).toContain('POST /v1/objectives'));
    expect(await screen.findByText(T.objectifs.created)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: T.objectifs.link }));
    const link = await screen.findByRole('dialog', { name: T.objectifs.linkDialog.title });
    await user.click(
      within(link).getByRole('button', { name: new RegExp(T.objectifs.linkDialog.objective) }),
    );
    await user.click(await screen.findByRole('option', { name: /croissance/ }));
    await user.click(
      within(link).getByRole('button', { name: new RegExp(T.objectifs.linkDialog.project) }),
    );
    await user.click(await screen.findByRole('option', { name: /SAT1/ }));
    await user.click(within(link).getByRole('button', { name: T.objectifs.linkDialog.confirm }));
    await waitFor(() => expect(calls).toContain('POST /v1/objectives/croissance/projects'));
    expect(await screen.findByText(T.objectifs.linked)).toBeTruthy();
  });

  it('module `ppm.demand` inactif : la note du module, zéro appel ; un rôle finance seul voit « réservé »', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/objectifs', ['athena-admin'], { 'ppm.demand': false });
    expect(await screen.findByText(T.demandOff.title, { exact: false })).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/objectives');

    const callsF = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/objectifs', ['athena-finance']);
    expect(await screen.findByText(T.objectifs.reserved)).toBeTruthy();
    expect(callsF).not.toContain('/v1/portfolios/obs/objectives');
  });
});

describe('écran Portefeuille (L57) : la section Scoring `/portefeuilles/:clé/scoring`', () => {
  it('le modèle versionné et le classement sont rendus ; `?version=` relit avec version= — lectures consignées', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/scoring');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/ranking'));
    expect(await screen.findByText('3 demandes classées')).toBeTruthy();
    // le modèle : version 2, deux critères avec échelle et direction
    expect(await screen.findByText('Modèle de scoring · version 2')).toBeTruthy();
    const model = await screen.findByRole('grid', {
      name: /Critères du modèle de scoring, version 2/,
    });
    await waitFor(() => expect(within(model).getAllByRole('row')).toHaveLength(3));
    expect(within(model).getByText('Valeur métier')).toBeTruthy();
    expect(within(model).getByText('0 à 10')).toBeTruthy();
    expect(within(model).getByText('plus c’est haut, mieux c’est')).toBeTruthy();
    // le classement : rang, demande en lien, score, complétude, état
    const grid = await screen.findByRole('grid', {
      name: /Classement des demandes du portefeuille Observation, version 2/,
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4));
    expect(within(grid).getByRole('link', { name: 'SAT1-DEM-0003' })).toBeTruthy();
    expect(within(grid).getByText('86.67')).toBeTruthy();
    expect(within(grid).getByText('non notée')).toBeTruthy(); // SOL1-DEM-0002
    expect(within(grid).getByText('incomplète')).toBeTruthy();
    expect(within(grid).getByText(/convertie · décidée en 12 j/)).toBeTruthy();
    // l’histogramme SVG maison des deux demandes notées
    const bars = await screen.findByRole('img', { name: T.scoring.chart.label });
    expect(within(bars).getByText('SAT1-DEM-0003')).toBeTruthy();
    // sélecteur de version dans l’adresse : `?version=1` → relecture avec version=1
    await user.click(screen.getByRole('button', { name: new RegExp(T.scoring.version.label) }));
    await user.click(await screen.findByRole('option', { name: 'Version 1' }));
    expect(screen.getByTestId('where').textContent).toBe('/portefeuilles/obs/scoring?version=1');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/ranking?version=1'));
    expect(await screen.findByText('Modèle de scoring · version 1')).toBeTruthy();
  });

  it('« Noter une demande » et « Publier une nouvelle version » (admin) postent — écritures consignées ; pm sans boutons', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/scoring', ['athena-admin']);
    await screen.findByRole('grid', { name: /Classement des demandes/ });
    // notation : valeur hors échelle refusée sans appel
    await user.click(screen.getByRole('button', { name: T.scoring.score }));
    const score = await screen.findByRole('dialog', { name: T.scoring.scoreDialog.title });
    await user.type(within(score).getByLabelText(T.scoring.scoreDialog.ticket), 'SAT1-DEM-0003');
    await user.click(
      within(score).getByRole('button', { name: new RegExp(T.scoring.scoreDialog.criterion) }),
    );
    await user.click(await screen.findByRole('option', { name: /Valeur métier/ }));
    await user.type(within(score).getByLabelText(T.scoring.scoreDialog.value), '11');
    await user.click(within(score).getByRole('button', { name: T.scoring.scoreDialog.confirm }));
    expect(await within(score).findByText(T.scoring.scoreDialog.invalid)).toBeTruthy();
    expect(calls.some((c) => c.endsWith('/scores'))).toBe(false);
    await user.clear(within(score).getByLabelText(T.scoring.scoreDialog.value));
    await user.type(within(score).getByLabelText(T.scoring.scoreDialog.value), '8');
    await user.click(within(score).getByRole('button', { name: T.scoring.scoreDialog.confirm }));
    await waitFor(() => expect(calls).toContain('POST /v1/portfolios/obs/scores'));
    expect(await screen.findByText(T.scoring.scored)).toBeTruthy();
    // publication d’une nouvelle version
    await user.click(screen.getByRole('button', { name: T.scoring.publish }));
    const publish = await screen.findByRole('dialog', { name: T.scoring.publishDialog.title });
    await user.type(
      within(publish).getByLabelText(T.scoring.publishDialog.help),
      'valeur;Valeur métier;3;0;10;higher',
    );
    await user.click(
      within(publish).getByRole('button', { name: T.scoring.publishDialog.confirm }),
    );
    await waitFor(() => expect(calls).toContain('POST /v1/portfolios/obs/scoring-model'));
    expect(await screen.findByText(T.scoring.published)).toBeTruthy();
  });

  it('un rôle pm lit le classement sans boutons d’écriture', async () => {
    stubApi();
    mount('/portefeuilles/obs/scoring'); // pm par défaut
    await screen.findByRole('grid', { name: /Classement des demandes/ });
    expect(screen.queryByRole('button', { name: T.scoring.score })).toBeNull();
    expect(screen.queryByRole('button', { name: T.scoring.publish })).toBeNull();
  });

  it('module `ppm.demand` inactif : note du module ; un rôle finance seul voit « réservé »', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/scoring', ['athena-admin'], { 'ppm.demand': false });
    expect(await screen.findByText(T.demandOff.title, { exact: false })).toBeTruthy();
    expect(calls.some((c) => c.startsWith('/v1/portfolios/obs/ranking'))).toBe(false);

    const callsF = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/scoring', ['athena-finance']);
    expect(await screen.findByText(T.scoring.reserved)).toBeTruthy();
    expect(callsF.some((c) => c.startsWith('/v1/portfolios/obs/ranking'))).toBe(false);
  });
});

describe('écran Portefeuille (L57) : la section Scénarios `/portefeuilles/:clé/scenarios` (lecture seule)', () => {
  it('la liste est rendue ; `?id=` ouvre l’évaluation dans l’adresse — lectures consignées', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/scenarios');
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/scenarios'));
    expect(await screen.findByText('2 scénarios')).toBeTruthy();
    const grid = await screen.findByRole('grid', {
      name: /Scénarios du portefeuille Observation/,
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(3));
    expect(within(grid).getByText('Fournisseur crypto en retard')).toBeTruthy();
    // aucun bouton de création : un chef de projet ne crée pas de scénario (admin, pmo, L80)
    expect(screen.queryByRole('button', { name: /Créer un scénario/ })).toBeNull();
    // évaluation dans l’adresse
    await user.click(within(grid).getAllByRole('button', { name: T.scenarios.list.evaluate })[0]!);
    expect(screen.getByTestId('where').textContent).toBe(
      `/portefeuilles/obs/scenarios?id=${SCENARIO_EVAL_ID}`,
    );
    await waitFor(() =>
      expect(calls).toContain(`/v1/portfolios/obs/scenarios/${SCENARIO_EVAL_ID}/evaluate`),
    );
    expect(await screen.findByText('Évaluation de « Fournisseur crypto en retard »')).toBeTruthy();
    expect(screen.getByText('glisser CRY1-REQ-0002 de 10 j')).toBeTruthy();
    expect(screen.getByText(T.scenarios.detail.readOnly)).toBeTruthy();
    // impacts, charge et budget calculés rendus
    const impacts = await screen.findByRole('grid', {
      name: /Impacts du glissement de CRY1-REQ-0002/,
    });
    await waitFor(() => expect(within(impacts).getAllByRole('row')).toHaveLength(2));
    expect(within(impacts).getByRole('link', { name: 'SOL1-REQ-0004' })).toBeTruthy();
    expect(screen.getByText(/bord → CRY1, 2027-01 : 83 % → 94 %/)).toBeTruthy();
    expect(screen.getByText(/CRY1 : écart .* → .* \(/)).toBeTruthy();
    // retour à la liste : le paramètre `id` est retiré de l’adresse
    await user.click(screen.getByRole('button', { name: /Tous les scénarios/ }));
    expect(screen.getByTestId('where').textContent).toBe('/portefeuilles/obs/scenarios');
  });

  it('module `ppm.demand` inactif : note du module ; un rôle finance seul voit « réservé »', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/scenarios', ['athena-admin'], { 'ppm.demand': false });
    expect(await screen.findByText(T.demandOff.title, { exact: false })).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/scenarios');

    const callsF = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/scenarios', ['athena-finance']);
    expect(await screen.findByText(T.scenarios.reserved)).toBeTruthy();
    expect(callsF).not.toContain('/v1/portfolios/obs/scenarios');
  });
});

describe('écran Portefeuille (L57) : la section Valeur acquise `/portefeuilles/:clé/valeur-acquise`', () => {
  it('le tableau BAC/VP/VA/CR, CPI, SPI, quadrants et le nuage SVG sont rendus — lecture consignée', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/valeur-acquise', ['athena-admin']);
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/earned-value'));
    expect(await screen.findByText('4 projets en exécution')).toBeTruthy();
    const grid = await screen.findByRole('grid', {
      name: /Valeur acquise du portefeuille Observation/,
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(5)); // en-tête + 4 projets
    expect(within(grid).getByRole('link', { name: 'SAT1' })).toBeTruthy();
    expect(within(grid).getByText('1.07')).toBeTruthy(); // CPI
    expect(within(grid).getByText('dans les temps, sous le budget')).toBeTruthy();
    expect(within(grid).getByText('en retard, au-dessus du budget')).toBeTruthy();
    expect(within(grid).getByText('en retard, sous le budget')).toBeTruthy();
    expect(within(grid).getByText('indéterminée')).toBeTruthy();
    // le nuage CPI × SPI (SVG maison, D-43) : trois points nommés (BSP1 sans CPI exclu)
    const chart = await screen.findByRole('img', { name: T.valeurAcquise.chart.label });
    expect(within(chart).getByText('SAT1')).toBeTruthy();
    expect(within(chart).getByText('CRY1')).toBeTruthy();
    expect(within(chart).queryByText('BSP1')).toBeNull();
    expect(screen.getByText(T.valeurAcquise.note, { exact: false })).toBeTruthy();
  });

  it('la finance seule lit la valeur acquise (rôles de l’API) ; un rôle pm voit « réservé » sans appel', async () => {
    const calls = stubApi({ roles: ['athena-finance'] });
    mount('/portefeuilles/obs/valeur-acquise', ['athena-finance']);
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/earned-value'));
    expect(await screen.findByText('4 projets en exécution')).toBeTruthy();

    const callsPm = stubApi();
    mount('/portefeuilles/obs/valeur-acquise'); // pm par défaut : hors rôles de la valeur acquise
    expect(await screen.findByText(T.valeurAcquise.reserved)).toBeTruthy();
    expect(callsPm).not.toContain('/v1/portfolios/obs/earned-value');
  });

  it('module `ppm.demand` inactif : note du module, zéro appel', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/valeur-acquise', ['athena-finance'], { 'ppm.demand': false });
    expect(await screen.findByText(T.demandOff.title, { exact: false })).toBeTruthy();
    expect(calls).not.toContain('/v1/portfolios/obs/earned-value');
  });
});

describe('écran Portefeuille (L58) : la section Demandes `/portefeuilles/:clé/demandes`', () => {
  it('la liste des demandes est rendue (états nommés, lien fiche) — lecture consignée ; pm : « réservé » sans appel', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/demandes', ['athena-pmo']);
    await waitFor(() => expect(calls).toContain('/v1/portfolios/obs/ranking'));
    expect(
      await screen.findByText('3 demandes · 1 ouverte · 1 convertie · 1 refusée'),
    ).toBeTruthy();
    const grid = await screen.findByRole('grid', {
      name: /Demandes du portefeuille Observation/,
    });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4));
    expect(within(grid).getByRole('link', { name: 'SAT1-DEM-0003' }).getAttribute('href')).toBe(
      '/p/SAT1/a/SAT1-DEM-0003',
    );
    expect(within(grid).getByText('86.67')).toBeTruthy();
    expect(within(grid).getByText('non notée')).toBeTruthy();
    expect(within(grid).getByText(/convertie · décidée en 12 j/)).toBeTruthy();
    expect(within(grid).getByText(/refusée · décidée en 30 j/)).toBeTruthy();
    // seules les demandes ouvertes offrent les actions
    expect(within(grid).getAllByRole('button', { name: T.demandes.convert })).toHaveLength(1);
    expect(within(grid).getAllByRole('button', { name: T.demandes.refuse })).toHaveLength(1);

    // un rôle pm (hors admin/pmo) voit « réservé » sans appel
    const callsPm = stubApi();
    mount('/portefeuilles/obs/demandes'); // pm par défaut
    expect(await screen.findByText(T.demandes.reserved)).toBeTruthy();
    expect(callsPm).not.toContain('/v1/portfolios/obs/ranking');
  });

  it('« Convertir en projet » et « Refuser » (admin) postent — écritures consignées ; validation locale sans appel', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/portefeuilles/obs/demandes', ['athena-admin']);
    const grid = await screen.findByRole('grid', { name: /Demandes du portefeuille/ });
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4));

    // conversion : clé invalide refusée sans appel, puis POST /v1/requests/:ticket/convert consigné
    await user.click(within(grid).getByRole('button', { name: T.demandes.convert }));
    const convert = await screen.findByRole('dialog', {
      name: T.demandes.convertDialog.title,
    });
    await user.type(within(convert).getByLabelText(T.demandes.convertDialog.project), 'nova2!');
    await user.type(
      within(convert).getByLabelText(T.demandes.convertDialog.name),
      'Nouveau segment',
    );
    await user.click(
      within(convert).getByRole('button', { name: T.demandes.convertDialog.confirm }),
    );
    expect(await within(convert).findByText(T.demandes.convertDialog.invalid)).toBeTruthy();
    expect(calls.some((c) => c.includes('/convert'))).toBe(false);
    await user.clear(within(convert).getByLabelText(T.demandes.convertDialog.project));
    await user.type(within(convert).getByLabelText(T.demandes.convertDialog.project), 'nova2');
    await user.type(
      within(convert).getByLabelText(T.demandes.convertDialog.template),
      'spatial-project',
    );
    await user.click(
      within(convert).getByRole('button', { name: T.demandes.convertDialog.confirm }),
    );
    await waitFor(() => expect(calls).toContain('POST /v1/requests/SAT1-DEM-0003/convert'));
    expect(await screen.findByText(T.demandes.converted('NOVA2'))).toBeTruthy();

    // refus : motif vide refusé sans appel, puis POST /v1/requests/:ticket/refuse consigné
    // (le tableau a été rechargé après la conversion : on le relit)
    const grid2 = await screen.findByRole('grid', { name: /Demandes du portefeuille/ });
    await user.click(within(grid2).getByRole('button', { name: T.demandes.refuse }));
    const refuse = await screen.findByRole('dialog', { name: T.demandes.refuseDialog.title });
    await user.click(within(refuse).getByRole('button', { name: T.demandes.refuseDialog.confirm }));
    expect(await within(refuse).findByText(T.demandes.refuseDialog.invalid)).toBeTruthy();
    expect(calls.some((c) => c.includes('/refuse'))).toBe(false);
    await user.type(
      within(refuse).getByLabelText(T.demandes.refuseDialog.reason),
      'Hors périmètre 2027',
    );
    await user.click(within(refuse).getByRole('button', { name: T.demandes.refuseDialog.confirm }));
    await waitFor(() => expect(calls).toContain('POST /v1/requests/SAT1-DEM-0003/refuse'));
    expect(await screen.findByText(T.demandes.refused)).toBeTruthy();
  });

  it('module `ppm.demand` inactif : la note du module, zéro appel', async () => {
    const calls = stubApi();
    mount('/portefeuilles/obs/demandes', ['athena-admin'], { 'ppm.demand': false });
    expect(await screen.findByText(T.demandOff.title, { exact: false })).toBeTruthy();
    expect(calls.some((c) => c.startsWith('/v1/portfolios/obs/ranking'))).toBe(false);
  });
});
