// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { ChargeView } from './ChargeView';
import { chargeResponse } from './reports-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.reports.charge;

function stubApi(
  options: {
    fail?: 'allocations' | 'planned' | 'finance' | 'timeCost';
    moduleOff?: boolean;
    forbidden?: boolean;
  } = {},
) {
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
            username: 'admin.dev',
            name: 'Admin',
            email: null,
            roles: ['athena-admin'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      const charge = chargeResponse(String(init?.method ?? 'GET'), url, options);
      if (charge) return charge;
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

function shell(roles: readonly Role[], features: Record<string, boolean> = {}): ShellState {
  return {
    roles: rolesOf(roles.map((r) => `athena-${r}`)),
    features: { status: 'ready', features },
    readableFeatures: true,
    project: {
      status: 'ready',
      value: {
        project: 'ARI',
        modules: new Set(['overview', 'trackers']),
        trackers: [],
      },
    },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function mount(roles: readonly Role[] = ['admin'], features: Record<string, boolean> = {}) {
  return render(
    <ShellContext.Provider value={shell(roles, features)}>
      <SessionProvider>
        <MemoryRouter>
          <ChargeView project="ARI" />
        </MemoryRouter>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('rapport Charge (L52) : allocations, planifié/consommé, finances', () => {
  it('les trois sections sont lues et rendues (rôle admin : finances visibles)', async () => {
    const calls = stubApi();
    const { container } = mount(['admin']);
    // les lectures du rapport
    for (const fragment of [
      '/v1/projects/ARI/allocations',
      '/v1/projects/ARI/planned-vs-consumed?',
    ]) {
      expect(
        calls.some((u) => u.startsWith(fragment)),
        fragment,
      ).toBe(true);
    }
    expect(calls.some((u) => u === '/v1/finance/projects/ARI')).toBe(true);
    expect(calls.some((u) => u === '/v1/finance/projects/ARI/time-cost')).toBe(true);

    // allocations : deux lignes, total ETP
    const allocations = await screen.findByRole('heading', { level: 2, name: T.allocations.title });
    expect(allocations).toBeTruthy();
    expect(screen.getByText(T.allocations.summary(2, '2,5'))).toBeTruthy();
    const allocTable = screen.getByRole('table', { name: T.allocations.tableCaption('ARI') });
    // la personne est nommée (membres du projet), jamais par son identifiant de compte
    expect(await within(allocTable).findByText('Ada Lovelace')).toBeTruthy();
    expect(within(allocTable).queryByText('ada.dev')).toBeNull();
    expect(
      within(allocTable).getByText(T.allocations.teamRole('plateforme', 'Développeur')),
    ).toBeTruthy();
    expect(within(allocTable).getByText(T.allocations.fteValue('0,5'))).toBeTruthy();
    expect(within(allocTable).getByText(T.allocations.fteValue('2'))).toBeTruthy();

    // planifié/consommé : graphique SVG décrit, légende, tableau par personne
    expect(await screen.findByRole('heading', { level: 2, name: T.planned.title })).toBeTruthy();
    const chart = screen.getByRole('img', { name: T.planned.chartSummary('748:48', '272:00') });
    expect(chart.tagName.toLowerCase()).toBe('svg');
    const titles = [...container.querySelectorAll('.ath-reports__svg title')].map(
      (t) => t.textContent,
    );
    expect(titles.some((t) => t?.includes('planifié,') && t.includes('consommé'))).toBe(true);
    const byPerson = screen.getByRole('table', { name: T.planned.byPersonCaption('ARI') });
    expect(within(byPerson).getByText('Ada')).toBeTruthy();
    expect(within(byPerson).getByText('272:00')).toBeTruthy();

    // finances : alerte nommée, tableau par catégorie avec totaux, coût du temps passé
    expect(await screen.findByRole('heading', { level: 2, name: T.finances.title })).toBeTruthy();
    expect(screen.getByText(T.finances.alertKinds.exceeded)).toBeTruthy();
    const finTable = screen.getByRole('table', { name: T.finances.tableCaption('ARI') });
    expect(within(finTable).getByText('dev')).toBeTruthy();
    expect(within(finTable).getByText('licences')).toBeTruthy();
    expect(within(finTable).getByText(T.finances.totals)).toBeTruthy();
    // 110 000 € au total (fr-FR : espaces insécables)
    expect(within(finTable).getByText(/110\D{0,2}000/)).toBeTruthy();
    expect(screen.getByText(/Coût du temps passé/)).toBeTruthy();
  });

  it('un rôle sans les finances (team-member) ne voit pas la section et n’appelle pas /v1/finance', async () => {
    const calls = stubApi();
    mount(['team-member']);
    expect(
      await screen.findByRole('heading', { level: 2, name: T.allocations.title }),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2, name: T.finances.title })).toBeNull();
    expect(calls.some((u) => u.startsWith('/v1/finance/'))).toBe(false);
  });

  it('module ppm.finance inactif : la section finances dit « module inactif » sans erreur rouge', async () => {
    stubApi();
    mount(['admin'], { 'ppm.finance': false });
    expect(await screen.findByRole('heading', { level: 2, name: T.finances.title })).toBeTruthy();
    expect(screen.getByText(T.finances.moduleOff, { exact: false })).toBeTruthy();
    expect(screen.queryByText(T.loadError.title)).toBeNull();
  });

  it('une 404 de l’API sur les finances (module inactif vu du serveur) dit « module inactif »', async () => {
    stubApi({ moduleOff: true });
    mount(['admin']);
    expect(await screen.findByText(T.finances.moduleOff, { exact: false })).toBeTruthy();
  });

  it('une 403 de l’API sur les finances dit « réservé »', async () => {
    stubApi({ forbidden: true });
    mount(['pm']);
    expect(await screen.findByText(T.finances.forbidden)).toBeTruthy();
  });

  it('une lecture en panne affiche l’état d’erreur avec « Réessayer » dans la section visée', async () => {
    stubApi({ fail: 'planned' });
    mount(['admin']);
    expect(await screen.findByText(T.loadError.title)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: T.loadError.retry }).length).toBeGreaterThan(0);
    // les autres sections restent lisibles
    expect(screen.getByRole('heading', { level: 2, name: T.allocations.title })).toBeTruthy();
  });
});
