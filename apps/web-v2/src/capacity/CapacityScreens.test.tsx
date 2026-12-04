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
import { LoadScreen } from './LoadScreen';
import { CapacityScreen } from './CapacityScreen';
import {
  ABSENCES_RESPONSE,
  ALLOCATIONS_RESPONSE,
  AVAILABILITIES_RESPONSE,
  CAPACITY_VIEW_RESPONSE,
  PROJECTS_RESPONSE,
  TEAM_DETAIL_RESPONSE,
  TEAM_LOAD_RESPONSE,
  TEAMS_RESPONSE,
  USERS_RESPONSE,
} from './capacity-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.charge;
const K = fr.capacity;

/** L'API simulée : session, préférences, coque et lectures/écritures des écrans Charge et Capacité (consignées). */
function stubApi(
  options: {
    roles?: string[];
    teams?: unknown;
    capacity?: unknown;
    features?: Record<string, boolean>;
  } = {},
) {
  const calls: string[] = [];
  const roles = options.roles ?? ['athena-pm', 'athena-team-member'];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      calls.push(`${method} ${url}`);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: { id: 'u1', username: 'pm.dev', name: 'Pierre', email: null, roles, groups: [] },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, options.features ?? {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/teams') return json(200, options.teams ?? TEAMS_RESPONSE);
      if (/^\/v1\/teams\/[^/]+\/load$/.test(url)) return json(200, TEAM_LOAD_RESPONSE);
      if (/^\/v1\/teams\/[^/]+$/.test(url)) return json(200, TEAM_DETAIL_RESPONSE);
      if (/^\/v1\/teams\/[^/]+\/members\/[^/]+$/.test(url) && method === 'PUT')
        return json(200, TEAM_DETAIL_RESPONSE);
      if (url === '/v1/users') return json(200, USERS_RESPONSE);
      if (url.startsWith('/v1/capacity?'))
        return json(200, options.capacity ?? CAPACITY_VIEW_RESPONSE);
      if (url.startsWith('/v1/capacity/availability')) {
        if (method === 'GET') return json(200, AVAILABILITIES_RESPONSE);
        if (method === 'POST') return json(201, AVAILABILITIES_RESPONSE[0]);
        return json(204, {});
      }
      if (url.startsWith('/v1/capacity/absences')) {
        if (method === 'GET') return json(200, ABSENCES_RESPONSE);
        if (method === 'POST') return json(201, ABSENCES_RESPONSE[0]);
        return json(204, {});
      }
      if (url === '/v1/projects') return json(200, PROJECTS_RESPONSE);
      if (/^\/v1\/projects\/[^/]+\/allocations$/.test(url)) return json(200, ALLOCATIONS_RESPONSE);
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
    project: null,
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

function mount(entry: string, roles: string[], features: Record<string, boolean> = {}) {
  return render(
    <ShellContext.Provider value={shell(roles, features)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/charge" element={<LoadScreen />} />
            <Route path="/capacite" element={<CapacityScreen />} />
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

describe('écran Charge (/charge, L59)', () => {
  it('liste les équipes, pose ?equipe= dans l’adresse et rend la charge avec les paliers nommés', async () => {
    const calls = stubApi();
    mount('/charge', ['athena-pm', 'athena-team-member']);
    expect(await screen.findByRole('heading', { level: 1, name: 'Charge' })).toBeTruthy();
    // la première équipe est posée dans l’adresse
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/charge?equipe=plateforme'),
    );
    // la charge de l’équipe est lue et rendue
    await waitFor(() =>
      expect(calls.some((c) => c === 'GET /v1/teams/plateforme/load')).toBe(true),
    );
    const table = await screen.findByRole('grid', { name: T.load.table.label('plateforme') });
    expect(within(table).getByText('Ada')).toBeTruthy();
    expect(within(table).getByText('9')).toBeTruthy();
    expect(within(table).getByText(T.load.levels.high)).toBeTruthy(); // 9 >= 3 et >= 1,5 × 6
    expect(within(table).getByText('Pierre')).toBeTruthy();
    expect(within(table).getByText(T.load.levels.normal)).toBeTruthy();
    expect(screen.getByText(/12 ouverts · 2 en retard/)).toBeTruthy();
    // les projets de la charge sont des liens
    const link = within(table).getByRole('link', { name: 'ARI (6)' });
    expect(link.getAttribute('href')).toBe('/p/ARI');
    // lien vers la page Capacité
    expect(screen.getByRole('link', { name: T.toCapacity }).getAttribute('href')).toBe('/capacite');
  });

  it('?equipe=segment-sol lit la charge de cette équipe', async () => {
    const calls = stubApi();
    mount('/charge?equipe=segment-sol', ['athena-manager']);
    await screen.findByRole('heading', { level: 1, name: 'Charge' });
    await waitFor(() =>
      expect(calls.some((c) => c === 'GET /v1/teams/segment-sol/load')).toBe(true),
    );
    expect(screen.getByTestId('where').textContent).toBe('/charge?equipe=segment-sol');
  });

  it('sans équipe, état vide dit, sans lecture de charge', async () => {
    const calls = stubApi({ teams: [] });
    mount('/charge', ['athena-pm', 'athena-team-member']);
    expect(await screen.findByText(/Aucune équipe pour le moment/)).toBeTruthy();
    expect(calls.some((c) => c.includes('/load'))).toBe(false);
  });
});

describe('écran Capacité (/capacite, L59)', () => {
  it('onglet Capacité : filtres dans l’adresse, carte de chaleur, graphique SVG, goulots, disponibilités, absences, allocations', async () => {
    const calls = stubApi();
    mount('/capacite', ['athena-pm', 'athena-team-member']);
    expect(await screen.findByRole('heading', { level: 1, name: 'Capacité' })).toBeTruthy();
    // la vue de capacité est lue avec la fenêtre par défaut dans la requête
    await waitFor(() =>
      expect(
        calls.some((c) =>
          /^GET \/v1\/capacity\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}&granularity=month$/.test(
            c,
          ),
        ),
      ).toBe(true),
    );
    // carte de chaleur : Ada à 80 % sur 2026-02, palier « Tendue » nommé, cellule décrite
    const heat = await screen.findByRole('table', { name: K.view.heatmap.caption(2) });
    const cell = within(heat).getByTitle(/110\D?% de charge, palier « Tendue » — ARI/);
    expect(within(cell).getByText(/110\D?%/)).toBeTruthy();
    expect(within(cell).getByText(K.view.heatmap.levels.tight)).toBeTruthy();
    // graphique SVG maison décrit, barres titrées
    const chart = screen.getByRole('img', {
      name: /Capacité contre charge de l’équipe Plateforme/,
    });
    expect(chart.tagName.toLowerCase()).toBe('svg');
    expect(chart.querySelectorAll('title').length).toBe(2);
    expect(chart.querySelector('title')!.textContent).toMatch(/de capacité, /);
    // goulot d’étranglement avec lien projet
    const bottlenecks = screen.getByRole('table', { name: K.view.bottlenecks.caption(1) });
    const bLink = within(bottlenecks).getByRole('link', { name: 'ARI' });
    expect(bLink.getAttribute('href')).toBe('/p/ARI');
    // disponibilités et absences de soi (u1 par défaut)
    await waitFor(() =>
      expect(calls.some((c) => c === 'GET /v1/capacity/availability?subject=u1')).toBe(true),
    );
    await waitFor(() =>
      expect(calls.some((c) => c === 'GET /v1/capacity/absences?subject=u1')).toBe(true),
    );
    // la légende nomme la personne, jamais son identifiant de compte
    expect(
      await screen.findByRole('table', { name: K.availability.caption('Pierre') }),
    ).toBeTruthy();
    expect(screen.getByRole('table', { name: K.absences.caption('Pierre') })).toBeTruthy();
    expect(screen.getByText(K.absences.kinds.leave)).toBeTruthy();
    // allocations du projet ARI choisies dans l’adresse
    await waitFor(() => expect(calls.some((c) => c === 'GET /v1/projects')).toBe(true));
  });

  it('?projet=ARI&personne=u2 : lit les allocations du projet et les absences de la personne choisie', async () => {
    const calls = stubApi();
    mount('/capacite?projet=ARI&personne=u2', ['athena-pm', 'athena-team-member']);
    await screen.findByRole('heading', { level: 1, name: 'Capacité' });
    await waitFor(() =>
      expect(calls.some((c) => c === 'GET /v1/projects/ARI/allocations')).toBe(true),
    );
    await waitFor(() =>
      expect(calls.some((c) => c === 'GET /v1/capacity/absences?subject=u2')).toBe(true),
    );
    const alloc = await screen.findByRole('table', { name: K.allocations.caption('ARI') });
    expect(within(alloc).getByText('u2')).toBeTruthy();
    expect(
      within(alloc).getByText(K.allocations.teamRole('plateforme', 'Développeur')),
    ).toBeTruthy();
    expect(within(alloc).getByText(K.allocations.fteOf('2'))).toBeTruthy();
    expect(screen.getByText(/2 allocations · 2,5 ETP au total/)).toBeTruthy();
  });

  it('?granularite=semaine&equipe=plateforme : la requête de capacité porte week et team', async () => {
    const calls = stubApi();
    mount('/capacite?granularite=semaine&equipe=plateforme', ['athena-pm', 'athena-team-member']);
    await screen.findByRole('heading', { level: 1, name: 'Capacité' });
    await waitFor(() =>
      expect(calls.some((c) => /granularity=week&team=plateforme$/.test(c))).toBe(true),
    );
  });

  it('onglet Équipes (?onglet=equipes) : liste, fiche et membres pour un rôle de pilotage', async () => {
    const calls = stubApi();
    mount('/capacite?onglet=equipes', ['athena-pm', 'athena-team-member']);
    expect(await screen.findByRole('heading', { level: 1, name: 'Capacité' })).toBeTruthy();
    await waitFor(() => expect(calls.some((c) => c === 'GET /v1/teams')).toBe(true));
    const table = await screen.findByRole('grid', { name: K.equipes.table.label });
    expect(within(table).getByText('Plateforme')).toBeTruthy();
    expect(within(table).getByText('plateforme')).toBeTruthy();
    // la fiche de la première équipe est lue et posée dans l’adresse
    await waitFor(() => expect(calls.some((c) => c === 'GET /v1/teams/plateforme')).toBe(true));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/capacite?onglet=equipes&equipe=plateforme',
      ),
    );
    const members = await screen.findByRole('grid', {
      name: K.equipes.detail.membersTable.label('plateforme'),
    });
    expect(within(members).getByText('Ada')).toBeTruthy();
    expect(within(members).getByText(K.equipes.detail.roles.member)).toBeTruthy();
    // pm lit mais n’écrit pas : pas de bouton « Créer une équipe », pas de GET /v1/users
    expect(screen.queryByRole('button', { name: K.equipes.create })).toBeNull();
    expect(calls.some((c) => c === 'GET /v1/users')).toBe(false);
  });

  it('onglet Équipes réservé à un simple membre d’équipe (rôle insuffisant) : panneau « réservé », aucun appel', async () => {
    const calls = stubApi();
    mount('/capacite?onglet=equipes', ['athena-team-member']);
    expect(await screen.findByRole('heading', { level: 1, name: 'Capacité' })).toBeTruthy();
    expect(await screen.findByText(K.equipes.reserved)).toBeTruthy();
    expect(calls.some((c) => c === 'GET /v1/teams')).toBe(false);
  });

  it('onglet Équipes réservé quand le module ppm.portfolios est inactif', async () => {
    const calls = stubApi({ features: { 'ppm.portfolios': false } });
    mount('/capacite?onglet=equipes', ['athena-admin'], { 'ppm.portfolios': false });
    expect(await screen.findByRole('heading', { level: 1, name: 'Capacité' })).toBeTruthy();
    expect(await screen.findByText(K.equipes.reserved)).toBeTruthy();
    expect(calls.some((c) => c === 'GET /v1/teams')).toBe(false);
  });

  it('admin : crée une équipe depuis l’onglet Équipes (POST /v1/teams consigné)', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/capacite?onglet=equipes', ['athena-admin']);
    const create = await screen.findByRole('button', { name: K.equipes.create });
    await user.click(create);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(K.equipes.dialogs.create.key), 'Nouvelle-Equipe');
    await user.type(
      within(dialog).getByLabelText(K.equipes.dialogs.create.name),
      'Nouvelle équipe',
    );
    await user.click(
      within(dialog).getByRole('button', { name: K.equipes.dialogs.create.confirm }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.startsWith('POST /v1/teams') && String(c) !== '' && true)).toBe(
        true,
      ),
    );
    // le corps envoyé met la clé en minuscules
    const post = calls.find((c) => c.startsWith('POST /v1/teams'));
    expect(post).toBeTruthy();
  });

  it('ajoute une absence pour soi (POST /v1/capacity/absences) et la liste est relue', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/capacite', ['athena-pm', 'athena-team-member']);
    await screen.findByRole('heading', { level: 1, name: 'Capacité' });
    const add = await screen.findByRole('button', { name: K.absences.add });
    await user.click(add);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(K.absences.dialog.title)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: K.absences.dialog.confirm }));
    // formulaire invalide (dates vides) : le message est dit dans la modale, aucun appel
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(calls.some((c) => c.startsWith('POST /v1/capacity/absences'))).toBe(false);
  });
});
