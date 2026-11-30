// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { LivraisonView } from './LivraisonView';
import { livraisonResponse } from './reports-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.reports.livraison;

const session = () =>
  json(200, {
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

type Fail = 'code-repos' | 'pipelines' | 'dora' | 'search' | 'backports';

/** L'API simulée : session, trackers et lectures du rapport Livraison (L51) ; `fail` force une 500, `unavailable` une 503 sur code-repos. */
function stubApi(options: { fail?: Fail; unavailable?: boolean } = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url === '/auth/session') return session();
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/projects/ARI/trackers')
        return json(200, [
          { key: 'REQ', name: 'Exigences' },
          { key: 'INC', name: 'Incidents' },
        ]);
      const liv = livraisonResponse(String(init?.method ?? 'GET'), url, options);
      if (liv) return liv;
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

function mount(entry = '/p/ARI/rapports/livraison') {
  return render(
    <SessionProvider>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/p/:p/rapports/livraison" element={<LivraisonView project="ARI" />} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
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

describe('rapport Livraison (L51)', () => {
  it('dépôts, pipelines, DORA et rétroportages rendus depuis les lectures simulées', async () => {
    const calls = stubApi();
    mount();

    // dépôts : les deux dépôts rendus, branche par défaut en mono
    const repos = await screen.findByRole('table', { name: T.repos.tableCaption('ARI') });
    expect(within(repos).getByText('ariane/ariane')).toBeTruthy();
    expect(within(repos).getByText('master')).toBeTruthy();
    expect(screen.getByText(T.repos.summary(2))).toBeTruthy();

    // pipelines : taux global, tableau des exécutions avec pastilles nommées et liens
    const pipelines = screen.getByRole('table', { name: /Dernières exécutions · ariane\/ariane/ });
    await waitFor(() => expect(pipelines).toBeTruthy());
    expect(screen.getByText(/Taux de succès : 50 %/)).toBeTruthy();
    const rows = within(pipelines).getAllByRole('row');
    expect(rows).toHaveLength(4); // en-tête + 3 exécutions
    expect(within(pipelines).getByText('Succès')).toBeTruthy();
    expect(within(pipelines).getByText('Échec')).toBeTruthy();
    expect(within(pipelines).getByText('En cours')).toBeTruthy();
    const link = within(pipelines).getByRole('link', { name: 'Exécution #11 sur main' });
    expect(link.getAttribute('href')).toBe('https://gitlab.example/ariane/ariane/-/pipelines/11');

    // DORA : fenêtre de 30 jours, cinq indicateurs en tableau avec valeurs écrites
    const dora = screen.getByRole('table', { name: T.dora.tableCaption('ARI') });
    await waitFor(() => expect(dora).toBeTruthy());
    expect(screen.getByText(T.dora.window(30))).toBeTruthy();
    expect(within(dora).getByText('6')).toBeTruthy(); // déploiements
    expect(within(dora).getByText('0.2 / jour')).toBeTruthy(); // fréquence
    expect(within(dora).getByText('26.5 h')).toBeTruthy(); // délai médian
    expect(within(dora).getByText('17 %')).toBeTruthy(); // taux d'échec
    // sans tracker d'incidents choisi : MTTR non mesuré, avec l'invite
    expect(within(dora).getByText(T.dora.notMeasured)).toBeTruthy();
    expect(within(dora).getByText(T.dora.rows.mttr.detailNone)).toBeTruthy();

    // rétroportages : 3 lignes, en attente d'abord, ticket en lien vers la fiche
    const backports = screen.getByRole('table', { name: T.backports.tableCaption('ARI') });
    await waitFor(() => expect(backports).toBeTruthy());
    expect(screen.getByText(T.backports.summary(3, 2))).toBeTruthy();
    const bpRows = within(backports).getAllByRole('row');
    expect(bpRows).toHaveLength(4); // en-tête + 3
    expect(within(backports).getByRole('link', { name: 'ARI-BUG-0007' }).getAttribute('href')).toBe(
      '/p/ARI/a/ARI-BUG-0007',
    );
    expect(within(backports).getAllByText('En attente')).toHaveLength(2);
    expect(within(backports).getByText('Fait')).toBeTruthy();
    expect(within(backports).getByText('!42')).toBeTruthy();

    // lectures attendues
    expect(calls).toContain('/v1/projects/ARI/code-repos');
    expect(calls).toContain('/v1/projects/ARI/pipelines');
    expect(calls).toContain('/v1/projects/ARI/dora?days=30');
    expect(calls).toContain('/v1/projects/ARI/trackers');
    expect(calls).toContain(
      `/v1/projects/ARI/search?q=${encodeURIComponent('ORDER BY updated DESC')}&limit=50&offset=0`,
    );
    expect(calls).toContain('/v1/projects/ARI/artifacts/ARI-REQ-0002/backports');
    expect(calls).toContain('/v1/projects/ARI/artifacts/ARI-BUG-0007/backports');
  });

  it('DORA : la période et le tracker d’incidents se posent dans l’adresse et relancent la lecture', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    const { container } = mount();
    await screen.findByRole('table', { name: T.dora.tableCaption('ARI') });

    // période 90 jours (premier sélecteur de la section DORA)
    const selects = container.querySelectorAll('.ath-reports__select .ath-select__button');
    await user.click(selects[0]!);
    await user.click(await screen.findByRole('option', { name: '90 jours' }));
    await waitFor(() => expect(calls).toContain('/v1/projects/ARI/dora?days=90'));
    expect(await screen.findByText(T.dora.window(90))).toBeTruthy();

    // tracker d'incidents INC (second sélecteur) : MTTR mesuré
    await user.click(container.querySelectorAll('.ath-reports__select .ath-select__button')[1]!);
    await user.click(await screen.findByRole('option', { name: 'Incidents (INC)' }));
    await waitFor(() => expect(calls).toContain('/v1/projects/ARI/dora?days=90&incident=INC'));
    const dora = screen.getByRole('table', { name: T.dora.tableCaption('ARI') });
    await waitFor(() => expect(within(dora).getByText('4.5 h')).toBeTruthy());
    expect(within(dora).getByText(T.dora.rows.mttr.detail('INC'))).toBeTruthy();
  });

  it('état « indisponible » quand code-repos répond 503 (GitLab non configuré), pas d’erreur', async () => {
    stubApi({ unavailable: true });
    mount();
    expect(await screen.findByText(/GitLab n’est pas configuré pour cette instance/)).toBeTruthy();
    expect(screen.getByText(/Les dépôts reliés au projet apparaîtront ici/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: T.loadError.retry })).toBeNull();
  });

  it('états vides dits : aucun dépôt, pipelines non configurés, zéro déploiement, aucun rétroportage', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(url);
        if (url === '/auth/session') return session();
        if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
        if (url === '/v1/projects/ARI/trackers') return json(200, []);
        if (url === '/v1/projects/ARI/code-repos') return json(200, []);
        if (url === '/v1/projects/ARI/pipelines')
          return json(200, { configured: false, successRate: null, running: false, repos: [] });
        if (url.startsWith('/v1/projects/ARI/dora'))
          return json(200, {
            windowDays: 30,
            deployments: 0,
            deploymentFrequency: 0,
            leadTimeHours: null,
            changeFailureRate: null,
            mttrHours: null,
          });
        if (url.startsWith('/v1/projects/ARI/search')) return json(200, { total: 0, hits: [] });
        return json(404, { error: 'inconnu' });
      }),
    );
    mount();
    expect(await screen.findByText(new RegExp(T.repos.empty))).toBeTruthy();
    expect(screen.getByText(new RegExp(T.pipelines.notConfigured))).toBeTruthy();
    expect(screen.getByText(new RegExp(T.dora.empty))).toBeTruthy();
    expect(screen.getByText(new RegExp(T.backports.empty))).toBeTruthy();
  });

  it('une lecture en panne affiche l’état d’erreur avec « Réessayer » dans la section visée', async () => {
    stubApi({ fail: 'dora' });
    mount();
    // la section DORA tombe en erreur, les autres sections restent lisibles
    expect(await screen.findAllByText(T.loadError.title)).not.toHaveLength(0);
    expect(screen.getAllByRole('button', { name: T.loadError.retry }).length).toBeGreaterThan(0);
    expect(await screen.findByRole('table', { name: T.repos.tableCaption('ARI') })).toBeTruthy();
  });
});
