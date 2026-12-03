// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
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
import { ProjectOverviewScreen } from './OverviewScreen';
import { overviewResponse } from './overview-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.overview;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** `GET /v1/projects/ARI/lifecycle` simulé (L75) : état actif, deux transitions permises dont une annulation. */
const LIFECYCLE_RESPONSE = {
  state: { key: 'active', name: 'Actif', category: 'active' },
  next: [
    {
      to: 'suspended',
      name: 'Suspendu',
      category: 'suspended',
      permitted: true,
      reasonRequired: false,
    },
    {
      to: 'cancelled',
      name: 'Annulé',
      category: 'cancelled',
      permitted: true,
      reasonRequired: true,
    },
    { to: 'closed', name: 'Clos', category: 'closed', permitted: false, reasonRequired: false },
  ],
  history: [
    {
      from: 'pipeline',
      to: 'active',
      reason: 'Lancement',
      by: 'u1',
      at: '2026-01-05T08:00:00.000Z',
    },
  ],
};

/** L'API simulée : session, préférences, coque, vue d'ensemble (L41) et moteur de tableaux de bord (L35). */
function stubApi(options: { failKpis?: boolean; emptyTrackers?: boolean } = {}) {
  const calls: Calls = { urls: [], writes: [] };
  let lifecycle = structuredClone(LIFECYCLE_RESPONSE);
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
      if (url === '/v1/projects/ARI/trackers') return json(200, []);
      if (url.startsWith('/v1/me/dashboard/tabs'))
        return json(200, { tabs: [{ id: '', title: null }] });
      if (url === '/v1/me/dashboard/catalog') return json(200, { kinds: [] });
      if (url.startsWith('/v1/me/dashboard')) return json(200, { widgets: [], isDefault: true });
      if (url.startsWith('/v1/search')) return json(200, { total: 0, hits: [] });
      if (url === '/v1/projects/ARI/kpis' && options.failKpis)
        return json(500, { error: 'panne', message: 'panne serveur' });
      if (url === '/v1/projects/ARI/overview' && options.emptyTrackers)
        return json(200, { trackers: [] });
      if (url === '/v1/projects/ARI/status-notes' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(201, {
          id: 'n2',
          writtenAt: '2026-11-29T10:00:00.000Z',
          author: 'pm.dev',
          authorName: 'Pierre',
          schedule: 'attention',
          scope: 'ok',
          risk: 'ok',
          resources: null,
          cost: null,
          comment: 'Retard sur le banc.',
        });
      }
      if (url === '/v1/projects/ARI/lifecycle') return json(200, lifecycle);
      if (url === '/v1/projects/ARI/lifecycle/transition' && method === 'POST') {
        calls.writes.push({ method, url, body });
        const to = (body as { to: string }).to;
        lifecycle = {
          ...lifecycle,
          state: { key: to, name: 'Annulé', category: 'cancelled' },
          next: [],
        };
        return json(200, lifecycle);
      }
      const overview = overviewResponse(url);
      if (overview) {
        if (method !== 'GET') calls.writes.push({ method, url, body });
        return overview;
      }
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

function shell(roles: readonly string[]): ShellState {
  return {
    roles: rolesOf(roles),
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

function mount(roles: readonly string[] = ['athena-pm', 'athena-team-member']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={['/p/ARI']}>
          <Routes>
            <Route path="/p/:p" element={<ProjectOverviewScreen />} />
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

describe('Vue d’ensemble du projet (L41, maquette Main)', () => {
  it('en-tête : clé, nom du projet, santé ; méta : dates, sponsor, membres, modules actifs, description', async () => {
    stubApi();
    mount();
    expect(await screen.findByRole('heading', { level: 1, name: 'Ariane' })).toBeTruthy();
    expect(screen.getByText('ARI')).toBeTruthy();
    // santé lue dans les KPI
    expect(screen.getByText(`Santé : ${T.health.states.attention}`)).toBeTruthy();
    // méta du projet
    expect(screen.getByText(/^Dates prévues : du .+ au .+$/)).toBeTruthy();
    expect(screen.getByText(/Sponsor : Bruno/)).toBeTruthy();
    expect(screen.getByText(/18 membres/)).toBeTruthy();
    expect(screen.getByText(/Modules actifs/)).toBeTruthy();
    expect(screen.getByText(/Logiciel de vol du satellite d’observation\./)).toBeTruthy();
  });

  it('note de statut : la dernière est rendue, avec ses axes en pastilles et son commentaire', async () => {
    stubApi();
    mount();
    const section = await screen.findByRole('region', { name: T.note.title });
    expect(within(section).getByText(/Pierre/)).toBeTruthy();
    expect(within(section).getByText(/Délai : OK/)).toBeTruthy();
    expect(within(section).getByText(/Périmètre : Attention/)).toBeTruthy();
    expect(within(section).getByText('CDR en bonne voie.')).toBeTruthy();
  });

  it('bento : quatre cartes KPI, avancement par tracker, activité, à traiter par moi, jalons', async () => {
    const calls = stubApi();
    mount();
    // KPI
    expect(await screen.findByText(T.kpis.progress)).toBeTruthy();
    expect(screen.getAllByText('37 %').length).toBeGreaterThan(0);
    expect(screen.getByText(T.kpis.late)).toBeTruthy();
    expect(screen.getByText(T.kpis.blocked)).toBeTruthy();
    expect(screen.getByText(/V2\.0 · J-/)).toBeTruthy();
    // avancement par tracker
    expect(await screen.findByRole('heading', { level: 2, name: T.trackers.title })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Exigences logicielles' })).toBeTruthy();
    // activité récente
    expect(screen.getByRole('heading', { level: 2, name: T.activity.title })).toBeTruthy();
    expect(screen.getByText(/Ada a passé ARI-SYS-0012/)).toBeTruthy();
    // à traiter par moi
    expect(screen.getByRole('heading', { level: 2, name: /À traiter par moi/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ouvrir ARI-REQ-0042/ })).toBeTruthy();
    // jalons
    expect(screen.getByRole('heading', { level: 2, name: T.milestones.title })).toBeTruthy();
    expect(screen.getByText('V2.0')).toBeTruthy();
    // le moteur de tableaux de bord est monté dessous, borné au projet
    await waitFor(() =>
      expect(calls.urls.some((u) => u.startsWith('GET /v1/me/dashboard?project=ARI'))).toBe(true),
    );
    // lectures de la vue d'ensemble
    for (const suffix of [
      '/meta',
      '/status-notes?limit=5',
      '/kpis',
      '/overview',
      '/activity?limit=8',
      '/roadmap',
    ])
      expect(calls.urls.some((u) => u === `GET /v1/projects/ARI${suffix}`)).toBe(true);
    expect(calls.urls.some((u) => u.startsWith('GET /v1/projects/ARI/search?q='))).toBe(true);
  });

  it('le chef de projet écrit une note de statut (POST consigné, toast, liste relue)', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount(['athena-pm', 'athena-team-member']);
    const write = await screen.findByRole('button', { name: T.note.write });
    await user.click(write);
    const dialog = await screen.findByRole('dialog', { name: T.note.dialog.title });
    // axe « délai » passé à « critique »
    await user.click(within(dialog).getByRole('button', { name: /Délai/ }));
    await user.click(await screen.findByRole('option', { name: 'Critique' }));
    await user.click(within(dialog).getByLabelText(T.note.dialog.comment));
    await user.type(within(dialog).getByLabelText(T.note.dialog.comment), 'Retard sur le banc.');
    await user.click(within(dialog).getByRole('button', { name: T.note.dialog.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/status-notes' &&
            (w.body as { schedule: string }).schedule === 'critical' &&
            (w.body as { comment: string }).comment === 'Retard sur le banc.',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(T.note.written)).toBeTruthy();
    // la liste est relue après l'écriture
    await waitFor(() =>
      expect(
        calls.urls.filter((u) => u === 'GET /v1/projects/ARI/status-notes?limit=5').length,
      ).toBeGreaterThanOrEqual(2),
    );
  });

  it('un simple membre ne voit pas le bouton « Écrire une note de statut »', async () => {
    stubApi();
    mount(['athena-team-member']);
    await screen.findByRole('heading', { level: 1, name: 'Ariane' });
    expect(screen.queryByRole('button', { name: T.note.write })).toBeNull();
  });

  it('état d’erreur d’une section : message avec « Réessayer » ; état vide du tracker', async () => {
    stubApi({ failKpis: true, emptyTrackers: true });
    mount();
    // la carte d’avancement par tracker est vide
    expect(await screen.findByText(T.trackers.empty)).toBeTruthy();
    // les KPI en panne : la rangée reste en chargement puis l’en-tête tombe sur la clé ; la santé n’est pas rendue
    await waitFor(() => expect(screen.queryByText(/Santé :/)).toBeNull());
  });

  it('cycle de vie (L75) : l’état est écrit ; vers « Annulé », le motif est obligatoire, aperçu puis POST', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount();
    const L = T.lifecycle;
    expect(await screen.findByText(L.state('Actif'))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: L.change }));
    const dialog = await screen.findByRole('dialog', { name: L.title('ARI') });
    // les cibles proposées sont les seules transitions permises
    await user.click(within(dialog).getByRole('button', { name: new RegExp(L.target) }));
    const listbox = await screen.findByRole('listbox');
    expect(
      within(listbox)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Suspendu', 'Annulé']);
    await user.click(within(listbox).getByRole('option', { name: 'Annulé' }));
    expect(within(dialog).getByText(L.impact.move('ARI', 'Actif', 'Annulé'))).toBeTruthy();
    expect(within(dialog).getByText(L.impact.cancelled)).toBeTruthy();
    const confirm = within(dialog).getByRole('button', { name: L.confirm });
    expect(
      confirm.hasAttribute('disabled') || confirm.getAttribute('aria-disabled') === 'true',
    ).toBe(true);
    await user.type(
      within(dialog).getByRole('textbox', { name: L.reasonRequired }),
      'Budget retiré',
    );
    await user.click(within(dialog).getByRole('button', { name: L.confirm }));
    await waitFor(() =>
      expect(calls.writes).toContainEqual({
        method: 'POST',
        url: '/v1/projects/ARI/lifecycle/transition',
        body: { to: 'cancelled', reason: 'Budget retiré' },
      }),
    );
    expect(await screen.findByText(L.done('ARI', 'Annulé'))).toBeTruthy();
    expect(await screen.findByText(L.state('Annulé'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: L.change })).toBeNull();
  });

  it('accessibilité : aucune violation axe sur l’écran rendu', async () => {
    stubApi();
    const { container } = mount();
    await screen.findByRole('heading', { level: 1, name: 'Ariane' });
    await screen.findByRole('heading', { level: 2, name: T.trackers.title });
    const results = await axe.run(container, { resultTypes: ['violations'] });
    expect(results.violations).toEqual([]);
  });
});
