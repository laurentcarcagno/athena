// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { ReportsScreen } from './ReportsScreen';
import {
  activiteResponse,
  chargeResponse,
  conformiteResponse,
  livraisonResponse,
  reportsResponse,
  risquesResponse,
  tracabiliteResponse,
} from './reports-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.reports;

/** L'API simulée : session, préférences, coque et lectures du rapport Avancement (L47). */
function stubApi(options: { fail?: 'kpis' | 'velocity' | 'flow' | 'dashboard' | 'quality' } = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'pm.dev',
            name: 'Pierre',
            email: null,
            roles: ['athena-pm', 'athena-team-member'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/projects/ARI/modules')
        return json(200, { modules: ['overview', 'trackers', 'planning', 'activity', 'members'] });
      // risques avant traçabilité : la recherche du registre (`type = risk`) ne doit pas être interceptée par le stub L48
      const risks = risquesResponse(String(init?.method ?? 'GET'), url, {});
      if (risks) return risks;
      const act = activiteResponse(String(init?.method ?? 'GET'), url, {});
      if (act) return act;
      const traca = tracabiliteResponse(String(init?.method ?? 'GET'), url, undefined, {});
      if (traca) return traca;
      const conf = conformiteResponse(String(init?.method ?? 'GET'), url, undefined, {});
      if (conf) return conf;
      const liv = livraisonResponse(String(init?.method ?? 'GET'), url, {});
      if (liv) return liv;
      const charge = chargeResponse(String(init?.method ?? 'GET'), url, {});
      if (charge) return charge;
      if (url === '/v1/projects/ARI/trackers') return json(200, []);
      const report = reportsResponse(url, options.fail);
      if (report) return report;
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

function shell(): ShellState {
  return {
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
}

function mount(entry: string) {
  return render(
    <ShellContext.Provider value={shell()}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/p/:p/rapports/:r" element={<ReportsScreen />} />
          </Routes>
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

describe('écran Rapports (L47) : navigation et rapport Avancement', () => {
  it('h1 « Rapports », navigation des huit rapports du contrat, Avancement marqué courant', async () => {
    stubApi();
    mount('/p/ARI/rapports/avancement');
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.reports }),
    ).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'Avancement',
      'Traçabilité',
      'Conformité',
      'Risques',
      'Livraison',
      'Activité',
      'Charge',
      'Finances',
    ]);
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/p/ARI/rapports/avancement',
      '/p/ARI/rapports/tracabilite',
      '/p/ARI/rapports/conformite',
      '/p/ARI/rapports/risques',
      '/p/ARI/rapports/livraison',
      '/p/ARI/rapports/activite',
      '/p/ARI/rapports/charge',
      '/p/ARI/rapports/finances',
    ]);
    expect(within(nav).getByRole('link', { name: 'Avancement' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('rapport Avancement : indicateurs, vélocité, flux cumulé et qualité sont lus et rendus', async () => {
    const calls = stubApi();
    const { container } = mount('/p/ARI/rapports/avancement');
    // les cinq lectures du rapport
    for (const endpoint of ['kpis', 'dashboard', 'velocity?last=10', 'flow?days=30', 'quality']) {
      expect(
        calls.some((u) => u === `/v1/projects/ARI/${endpoint}`),
        endpoint,
      ).toBe(true);
    }
    // indicateurs : tuiles de la répartition courante et KPI du projet
    expect(
      await screen.findByRole('heading', { level: 2, name: T.avancement.sections.indicateurs }),
    ).toBeTruthy();
    expect(screen.getAllByText('692').length).toBeGreaterThan(0); // ouverts (tuile et KPI)
    expect(screen.getByText('37 %')).toBeTruthy(); // avancement
    expect(
      screen.getByText(`Santé : ${T.avancement.indicateurs.kpis.states.attention}`),
    ).toBeTruthy();
    // vélocité : le graphique SVG est une image décrite, avec ses barres et sa légende nommée
    const velocite = screen.getByRole('heading', {
      level: 2,
      name: T.avancement.sections.velocite,
    });
    expect(velocite).toBeTruthy();
    const chart = screen.getByRole('img', {
      name: T.avancement.velocite.summary(42),
    });
    expect(chart.tagName.toLowerCase()).toBe('svg');
    const barTitles = [...container.querySelectorAll('.ath-reports__svg title')].map(
      (t) => t.textContent,
    );
    expect(barTitles.filter((t) => /^Sprint 1[234] :/.test(t ?? ''))).toHaveLength(3);
    // légende nommée et tableau des valeurs (les libellés apparaissent aussi dans le tableau)
    expect(screen.getAllByText(T.avancement.velocite.committed).length).toBeGreaterThan(0);
    expect(screen.getAllByText(T.avancement.velocite.completed).length).toBeGreaterThan(0);
    expect(screen.getByText(T.avancement.velocite.average(42))).toBeTruthy();
    expect(screen.getByText(T.avancement.velocite.forecast(44))).toBeTruthy();
    // flux cumulé : aires empilées, axe des dates, légende
    const flux = screen.getByRole('heading', { level: 2, name: T.avancement.sections.flux });
    expect(flux).toBeTruthy();
    const flowImg = screen.getByRole('img', { name: T.avancement.flux.summary(392, 300, 412) });
    expect(flowImg.tagName.toLowerCase()).toBe('svg');
    expect(screen.getAllByText(T.avancement.flux.todo).length).toBeGreaterThan(0);
    expect(screen.getAllByText(T.avancement.flux.inProgress).length).toBeGreaterThan(0);
    expect(screen.getAllByText(T.avancement.flux.done).length).toBeGreaterThan(0);
    // qualité : jauge de couverture, gate, faits
    expect(
      screen.getByRole('heading', { level: 2, name: T.avancement.sections.qualite }),
    ).toBeTruthy();
    expect(screen.getByText('82.5 %')).toBeTruthy();
    expect(screen.getByText(T.avancement.qualite.gate.passed)).toBeTruthy();
    expect(screen.getByText(T.avancement.qualite.bugs)).toBeTruthy();
    expect(screen.getByText('41')).toBeTruthy();
    expect(screen.getByText(T.avancement.qualite.debtValue('16:00'))).toBeTruthy();
  });

  it('la période du flux cumulé se règle dans l’adresse (`?jours=`) et relit `…/flow?days=…`', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    const { container } = mount('/p/ARI/rapports/avancement');
    expect(
      await screen.findByRole('img', { name: T.avancement.flux.summary(392, 300, 412) }),
    ).toBeTruthy();
    expect(calls.some((u) => u === '/v1/projects/ARI/flow?days=30')).toBe(true);
    // sélecteur de période : « 90 jours » pose `?jours=90` et relit le flux
    await user.click(container.querySelector('.ath-reports__select .ath-select__button')!);
    await user.click(await screen.findByRole('option', { name: T.avancement.flux.periodDays(90) }));
    // `?jours=90` est posé dans l’adresse (MemoryRouter) et le flux est relu sur 90 jours
    await waitFor(() =>
      expect(calls.some((u) => u === '/v1/projects/ARI/flow?days=90')).toBe(true),
    );
  });

  it('une lecture en panne affiche l’état d’erreur avec « Réessayer » dans la section visée', async () => {
    stubApi({ fail: 'velocity' });
    mount('/p/ARI/rapports/avancement');
    expect(await screen.findByText(T.avancement.loadError.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: T.avancement.loadError.retry })).toBeTruthy();
    // les autres sections restent lisibles
    expect(
      screen.getByRole('heading', { level: 2, name: T.avancement.sections.flux }),
    ).toBeTruthy();
  });

  it('un rapport du contrat pas encore livré (finances) montre la note de non-livraison', async () => {
    stubApi();
    mount('/p/ARI/rapports/finances');
    expect(await screen.findByRole('heading', { level: 2, name: 'Finances' })).toBeTruthy();
    expect(screen.getByText(T.notDelivered)).toBeTruthy();
    expect(screen.getByRole('link', { name: fr.shell.skeleton.openCurrent })).toBeTruthy();
    // aucune lecture de rapport n’est faite
    expect(
      screen.queryByRole('heading', { level: 2, name: T.avancement.sections.velocite }),
    ).toBeNull();
  });

  it('rapport Charge (L52) : « Charge » marqué courant, sections allocations, planifié/consommé et finances rendues', async () => {
    const calls = stubApi();
    mount('/p/ARI/rapports/charge');
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    expect(within(nav).getByRole('link', { name: 'Charge' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      await screen.findByRole('heading', { level: 2, name: T.charge.allocations.title }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: T.charge.planned.title })).toBeTruthy();
    // la session du harnais est pm : la section finances est rendue (pm lit les finances de son projet)
    expect(screen.getByRole('heading', { level: 2, name: T.charge.finances.title })).toBeTruthy();
    // les lectures du rapport Charge
    for (const fragment of [
      '/v1/projects/ARI/allocations',
      '/v1/projects/ARI/planned-vs-consumed?',
      '/v1/finance/projects/ARI',
    ])
      expect(
        calls.some((u) => u.startsWith(fragment)),
        fragment,
      ).toBe(true);
    // la note de non-livraison n’est pas affichée
    expect(screen.queryByText(T.notDelivered)).toBeNull();
  });

  it('rapport Livraison (L51) : « Livraison » marqué courant, sections rendues depuis leurs lectures', async () => {
    stubApi();
    mount('/p/ARI/rapports/livraison');
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    expect(within(nav).getByRole('link', { name: 'Livraison' }).getAttribute('aria-current')).toBe(
      'page',
    );
    // les quatre sections du rapport
    expect(
      await screen.findByRole('heading', { level: 2, name: T.livraison.repos.title }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: T.livraison.pipelines.title }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: T.livraison.dora.title })).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: T.livraison.backports.title }),
    ).toBeTruthy();
    // la note de non-livraison n’est pas affichée
    expect(screen.queryByText(T.notDelivered)).toBeNull();
  });

  it('rapport Traçabilité (L48) : rendu depuis ses lectures, « Traçabilité » marqué courant dans la navigation', async () => {
    stubApi();
    mount('/p/ARI/rapports/tracabilite');
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    expect(
      within(nav).getByRole('link', { name: 'Traçabilité' }).getAttribute('aria-current'),
    ).toBe('page');
    // les sections du rapport
    expect(
      await screen.findByRole('heading', { level: 2, name: T.tracabilite.score.title }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: T.tracabilite.suspects.title }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: T.tracabilite.export })).toBeTruthy();
  });

  it('rapport Conformité (L49) : rendu depuis ses lectures, « Conformité » marqué courant dans la navigation', async () => {
    stubApi();
    mount('/p/ARI/rapports/conformite');
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    expect(within(nav).getByRole('link', { name: 'Conformité' }).getAttribute('aria-current')).toBe(
      'page',
    );
    // les sections du rapport
    expect(
      await screen.findByRole('heading', { level: 2, name: T.conformite.conformity.title }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: T.conformite.tailoring.title }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: T.conformite.phases.title })).toBeTruthy();
    expect(screen.getByRole('button', { name: T.conformite.actions.export })).toBeTruthy();
  });

  it('rapport Risques (L50) : matrice et registre rendus, « Risques » marqué courant dans la navigation', async () => {
    const calls = stubApi();
    mount('/p/ARI/rapports/risques');
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    expect(within(nav).getByRole('link', { name: 'Risques' }).getAttribute('aria-current')).toBe(
      'page',
    );
    // les deux lectures du rapport
    await waitFor(() => {
      expect(calls.some((u) => u === '/v1/projects/ARI/risk-matrix')).toBe(true);
      expect(calls.some((u) => u.startsWith('/v1/projects/ARI/search?q=type%20%3D%20risk'))).toBe(
        true,
      );
    });
    // matrice 5 × 5 : 25 cases avec leur score écrit, les 4 paliers nommés en légende
    expect(
      await screen.findByRole('heading', { level: 2, name: T.risques.matrix.title }),
    ).toBeTruthy();
    const table = screen.getByRole('table', { name: T.risques.matrix.tableLabel });
    expect(within(table).getAllByRole('cell')).toHaveLength(25);
    for (const score of ['25', '20', '9', '1'])
      expect(within(table).getAllByText(score).length).toBeGreaterThan(0);
    for (const band of ['Faible', 'Modéré', 'Élevé', 'Critique'])
      expect(screen.getAllByText(band).length).toBeGreaterThan(0);
    // registre : les risques du plus critique au moins, clé en lien vers la fiche
    expect(
      await screen.findByRole('heading', { level: 2, name: T.risques.list.title }),
    ).toBeTruthy();
    expect((await screen.findByRole('link', { name: 'ARI-RSK-0001' })).getAttribute('href')).toBe(
      '/p/ARI/a/ARI-RSK-0001',
    );
    expect(await screen.findByText('Panne du bus 1553')).toBeTruthy();
    expect(screen.getByText('Technique')).toBeTruthy();
  });

  it('rapport Activité (L50) : flux rendu avec ses filtres, « Activité » marqué courant dans la navigation', async () => {
    const calls = stubApi();
    mount('/p/ARI/rapports/activite');
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    expect(within(nav).getByRole('link', { name: 'Activité' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(await screen.findByRole('heading', { level: 2, name: T.activite.title })).toBeTruthy();
    await waitFor(() => expect(calls.some((u) => u === '/v1/projects/ARI/activity')).toBe(true));
    // les événements du flux, du plus récent au plus ancien, ticket en lien
    expect(screen.getByText('a créé le ticket')).toBeTruthy();
    expect(screen.getByText('a commenté')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ticket ARI-RSK-0001 du tracker RSK' })).toBeTruthy();
    // les trois filtres
    expect(screen.getByRole('search', { name: T.activite.filters.label })).toBeTruthy();
  });
});
