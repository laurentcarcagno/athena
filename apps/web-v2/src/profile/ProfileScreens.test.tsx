// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { AriaRouter } from '../App';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { en } from '../i18n/en';
import { SessionProvider } from '../session/session';
import { PreferencesProvider } from '../preferences/provider';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { ProfileScreen } from './ProfileScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** 204 sans corps : un `Response` de statut « null body » ne peut pas avoir de corps. */
const noContent = () => new Response(null, { status: 204 });

const P = fr.profile;

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

const FAV_A = '11111111-1111-4111-8111-111111111111';
const FAV_B = '22222222-2222-4222-8222-222222222222';
const FAV_C = '33333333-3333-4333-8333-333333333333';

/** Le jeton créé par le stub `POST /v1/me/tokens` (première ligne de la table rechargée). */
const NEW_PAT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const PINS = {
  favorites: [
    { id: FAV_A, kind: 'project', project: 'ARI', ref: 'ARI', label: 'Projet ARI', favorite: true },
    {
      id: FAV_B,
      kind: 'tracker',
      project: 'ARI',
      ref: 'BUG',
      label: 'Tracker BUG',
      favorite: true,
    },
    {
      id: FAV_C,
      kind: 'item',
      project: 'ARI',
      ref: 'ARI-12',
      label: 'Ticket ARI-12',
      favorite: true,
    },
  ],
  recents: [],
};

interface StubToken {
  id: string;
  name: string;
  scope: string;
  prefix: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const TOKENS: StubToken[] = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    name: 'CI nocturne',
    scope: 'write',
    prefix: 'athp_abc12345',
    expiresAt: '2027-06-01T00:00:00.000Z',
    lastUsedAt: '2026-11-20T10:00:00.000Z',
    revokedAt: null,
    createdAt: '2026-05-01T00:00:00.000Z',
  },
  {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    name: 'Ancien script',
    scope: 'read',
    prefix: 'athp_def12345',
    expiresAt: '2026-06-01T00:00:00.000Z',
    lastUsedAt: null,
    revokedAt: '2026-07-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

/** L'API simulée : session, compte (préférences, apparence) et lectures/écritures de l'écran Profil (consignées). */
function stubApi(
  options: { roles?: string[]; preferencesStatus?: number; digestAvailable?: boolean } = {},
) {
  const calls: Call[] = [];
  const roles = options.roles ?? ['athena-pm', 'athena-team-member'];
  let preferences: Record<string, unknown> = {
    home: 'work',
    locale: 'fr',
    theme: 'system',
    density: 'normal',
    family: 'encre',
  };
  let prefs: Record<string, boolean> = {
    transition: true,
    mention: false,
    suspect: true,
    comment: true,
    approval: true,
    weather: true,
    decision: true,
  };
  let digest = {
    enabled: true,
    hour: 8,
    timezone: 'UTC',
    locale: 'fr',
    available: options.digestAvailable ?? true,
  };
  let tokens = TOKENS.map((t) => ({ ...t }));
  let pins = structuredClone(PINS);

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ method, url, body });
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: { id: 'u1', username: 'pm.dev', name: 'Pm Dev', email: null, roles, groups: [] },
        });
      if (url === '/v1/me/preferences') {
        if (method === 'GET')
          return options.preferencesStatus === 403
            ? json(403, { error: 'forbidden' })
            : json(200, preferences);
        preferences = { ...preferences, ...(body as Record<string, unknown>) };
        return json(200, preferences);
      }
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins' && method === 'GET') return json(200, pins);
      if (url === '/v1/me/pins/order' && method === 'PUT') {
        const ids = (body as { ids: string[] }).ids;
        pins = {
          ...pins,
          favorites: [...pins.favorites].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
        };
        return noContent();
      }
      if (url === '/v1/me/notification-prefs' && method === 'GET') return json(200, prefs);
      const prefEvent = /^\/v1\/me\/notification-prefs\/([a-z]+)$/.exec(url);
      if (prefEvent && method === 'PUT') {
        prefs = { ...prefs, [prefEvent[1]!]: (body as { enabled: boolean }).enabled };
        return json(200, { event: prefEvent[1], enabled: (body as { enabled: boolean }).enabled });
      }
      if (url === '/v1/me/notification-digest') {
        if (method === 'GET') return json(200, digest);
        digest = { ...digest, ...(body as object) };
        return json(200, digest);
      }
      if (url === '/v1/me/tokens') {
        if (method === 'GET') return json(200, tokens);
        if (method === 'POST') {
          const view = {
            id: NEW_PAT_ID,
            name: (body as { name: string }).name,
            scope: (body as { scope: string }).scope,
            prefix: 'athp_new12345',
            expiresAt: '2027-01-01T00:00:00.000Z',
            lastUsedAt: null,
            revokedAt: null,
            createdAt: '2026-12-01T00:00:00.000Z',
          };
          tokens = [view, ...tokens];
          return json(201, { token: 'athp_secretsecretsecret', view });
        }
      }
      const revoke = /^\/v1\/me\/tokens\/([^/]+)$/.exec(url);
      if (revoke && method === 'DELETE') {
        tokens = tokens.map((t) =>
          t.id === revoke[1] ? { ...t, revokedAt: '2026-12-02T00:00:00.000Z' } : t,
        );
        return noContent();
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function shell(roles: string[]): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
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

function mount(entry: string, roles: string[] = ['athena-pm', 'athena-team-member']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <PreferencesProvider>
          <MemoryRouter initialEntries={[entry]}>
            <AriaRouter>
              <Routes>
                <Route path="/profil" element={<ProfileScreen />} />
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

const writes = (calls: Call[]) => calls.filter((c) => c.method !== 'GET');

/** Échappe un libellé pour `new RegExp` (les libellés contiennent des parenthèses). */
const re = (label: string) => new RegExp(label.replace(/[^\w\s]/g, '\\$&'));

/** Sans jest-dom : les assertions d'attribut passent par le DOM. */
const attr = (el: Element, name: string) => el.getAttribute(name);
const isDisabled = (el: Element) =>
  (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('écran Profil (L70)', () => {
  it('l’onglet par défaut est Préférences ; la navigation pose ?onglet= dans l’adresse', async () => {
    const user = userEvent.setup();
    stubApi();
    mount('/profil');
    await screen.findByRole('heading', { level: 1, name: 'Profil' });
    expect(screen.getByTestId('where').textContent).toBe('/profil');
    await user.click(screen.getByRole('tab', { name: P.tabs.notifications }));
    expect(screen.getByTestId('where').textContent).toBe('/profil?onglet=notifications');
    await screen.findByRole('heading', { name: P.notifications.events.title });
    await user.click(screen.getByRole('tab', { name: P.tabs.jetons }));
    expect(screen.getByTestId('where').textContent).toBe('/profil?onglet=jetons');
    await user.click(screen.getByRole('tab', { name: P.tabs.donnees }));
    expect(screen.getByTestId('where').textContent).toBe('/profil?onglet=donnees');
    // l’onglet par défaut n’est pas écrit
    await user.click(screen.getByRole('tab', { name: P.tabs.preferences }));
    expect(screen.getByTestId('where').textContent).toBe('/profil');
  });

  it('préférences : chaque changement enregistre sur le compte (PUT /v1/me/preferences) et applique', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/profil');
    await screen.findByRole('heading', { level: 1, name: 'Profil' });
    // mode
    await user.click(
      await screen.findByRole('button', { name: re(P.preferences.appearance.mode) }),
    );
    await user.click(await screen.findByRole('option', { name: fr.appearance.modes.dark }));
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/preferences',
        body: { theme: 'dark' },
      }),
    );
    expect((await screen.findAllByText(P.saved)).length).toBeGreaterThan(0);
    await waitFor(() => expect(document.documentElement.getAttribute('data-mode')).toBe('dark'));
    // densité
    await user.click(
      await screen.findByRole('button', { name: re(P.preferences.appearance.density) }),
    );
    await user.click(await screen.findByRole('option', { name: fr.appearance.densities.compact }));
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/preferences',
        body: { density: 'compact' },
      }),
    );
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-density')).toBe('compact'),
    );
    // accueil
    await user.click(await screen.findByRole('button', { name: re(P.preferences.home.label) }));
    await user.click(
      await screen.findByRole('option', { name: P.preferences.home.choices.projects }),
    );
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/preferences',
        body: { home: 'projects' },
      }),
    );
    // famille de thème
    await user.click(
      await screen.findByRole('button', { name: re(P.preferences.appearance.theme) }),
    );
    await user.click(
      await screen.findByRole('option', { name: fr.appearance.themes['encre-contraste'] }),
    );
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/preferences',
        body: { family: 'encre-contraste' },
      }),
    );
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-theme')).toBe('encre-contraste'),
    );
    // langue (libellé dans sa langue, WCAG 3.1.2)
    await user.click(await screen.findByRole('button', { name: re(P.preferences.language.label) }));
    await user.click(await screen.findByRole('option', { name: 'English' }));
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/preferences',
        body: { locale: 'en' },
      }),
    );
  });

  it('favoris : monter/descendre enregistre le nouvel ordre (PUT /v1/me/pins/order)', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/profil');
    await screen.findByRole('heading', { name: P.preferences.favorites.title });
    expect(await screen.findByText('Projet ARI')).toBeTruthy();
    const down = screen.getAllByRole('button', { name: P.preferences.favorites.down });
    await user.click(down[0]!); // ARI descend sous BUG
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/pins/order',
        body: { ids: [FAV_B, FAV_A, FAV_C] },
      }),
    );
    const favLabels = () =>
      [...document.querySelectorAll('.ath-profile__fav .ath-profile__fav-link')].map(
        (e) => e.textContent,
      );
    expect(favLabels()).toEqual(['Tracker BUG', 'Projet ARI', 'Ticket ARI-12']);
    // en bout de liste, le bouton est inactif
    expect(
      isDisabled(screen.getAllByRole('button', { name: P.preferences.favorites.down }).at(-1)!),
    ).toBe(true);
  });

  it('notifications : bascule par événement (PUT …/{event}) et résumé par courriel (PUT digest)', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/profil?onglet=notifications');
    // « Mention » est à false en lecture : la bascule est décochée
    const mention = await screen.findByRole('switch', { name: /Mention/ });
    expect((mention as HTMLInputElement).checked).toBe(false);
    await user.click(mention);
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/notification-prefs/mention',
        body: { enabled: true },
      }),
    );
    // résumé : changer l’heure puis enregistrer
    await user.click(await screen.findByRole('button', { name: re(P.notifications.digest.hour) }));
    await user.click(
      await screen.findByRole('option', { name: P.notifications.digest.hourLabel(18) }),
    );
    await user.click(screen.getByRole('button', { name: P.notifications.digest.save }));
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'PUT',
        url: '/v1/me/notification-digest',
        body: { enabled: true, hour: 18, timezone: 'UTC', locale: 'fr' },
      }),
    );
  });

  it('jetons : liste, création (jeton affiché une seule fois) et révocation avec confirmation', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount('/profil?onglet=jetons');
    const table = await screen.findByRole('table', { name: P.jetons.table.caption });
    expect(within(table).getByText('CI nocturne')).toBeTruthy();
    expect(within(table).getByText('athp_abc12345')).toBeTruthy();
    expect(within(table).getByText(P.jetons.table.states.revoked)).toBeTruthy();
    // création
    await user.click(screen.getByRole('button', { name: P.jetons.create }));
    const dialog = await screen.findByRole('dialog', { name: P.jetons.createDialog.title });
    await user.type(
      within(dialog).getByRole('textbox', { name: P.jetons.createDialog.name }),
      'CI de test',
    );
    await user.click(
      within(dialog).getByRole('radio', { name: P.jetons.createDialog.scopes.write }),
    );
    await user.click(within(dialog).getByRole('button', { name: P.jetons.createDialog.confirm }));
    expect(writes(calls)).toContainEqual({
      method: 'POST',
      url: '/v1/me/tokens',
      body: { name: 'CI de test', scope: 'write', expiresInDays: 90 },
    });
    // le jeton en clair est affiché une seule fois
    const created = await screen.findByRole('dialog', { name: P.jetons.createdDialog.title });
    expect(within(created).getByText('athp_secretsecretsecret')).toBeTruthy();
    await user.click(
      within(created).getAllByRole('button', { name: P.jetons.createdDialog.close })[0]!,
    );
    // révocation avec confirmation (table rechargée après la création)
    const table2 = await screen.findByRole('table', { name: P.jetons.table.caption });
    const revokeButtons = within(table2).getAllByRole('button', { name: P.jetons.table.revoke });
    await user.click(revokeButtons[0]!);
    const confirm = await screen.findByRole('dialog', { name: P.jetons.revokeDialog.title });
    await user.click(within(confirm).getByRole('button', { name: P.jetons.revokeDialog.confirm }));
    await waitFor(() =>
      expect(writes(calls)).toContainEqual({
        method: 'DELETE',
        // après la création, la table rechargée place le nouveau jeton en première ligne
        url: `/v1/me/tokens/${NEW_PAT_ID}`,
        body: undefined,
      }),
    );
  });

  it('mes données : lien de téléchargement brut vers l’API (jamais un lien de routeur)', async () => {
    stubApi();
    mount('/profil?onglet=donnees');
    const link = await screen.findByRole('link', { name: P.donnees.export });
    expect(attr(link, 'href')).toBe('/v1/me/data-export');
    expect(attr(link, 'download')).toBe('athena-mes-donnees.json');
  });

  it('compte finance seul (B-04) : sections personnelles indisponibles, aucun appel', async () => {
    const calls = stubApi({ roles: ['athena-finance'], preferencesStatus: 403 });
    mount('/profil', ['athena-finance']);
    // préférences refusées (403) : la langue retombe sur celle du navigateur (anglais en jsdom)
    await screen.findByRole('heading', { level: 1, name: 'Profile' });
    expect(await screen.findByText(en.profile.unavailable)).toBeTruthy();
    expect(
      calls.filter((c) => c.url === '/v1/me/notification-prefs' || c.url === '/v1/me/pins'),
    ).toHaveLength(0);
    // jetons et données restent ouverts à tous
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: en.profile.tabs.jetons }));
    expect(
      await screen.findByRole('table', { name: en.profile.jetons.table.caption }),
    ).toBeTruthy();
  });

  it('directeur (B-05) : réglages affichés en lecture seule, aucune écriture', async () => {
    const user = userEvent.setup();
    const calls = stubApi({ roles: ['athena-director'] });
    mount('/profil', ['athena-director']);
    await screen.findByRole('heading', { level: 1, name: 'Profil' });
    expect(await screen.findByText(P.readOnly)).toBeTruthy();
    const mode = await screen.findByRole('button', { name: re(P.preferences.appearance.mode) });
    expect(isDisabled(mode)).toBe(true);
    await user.click(screen.getByRole('tab', { name: P.tabs.notifications }));
    const mention = await screen.findByRole('switch', { name: /Mention/ });
    expect(isDisabled(mention)).toBe(true);
    await user.click(screen.getByRole('tab', { name: P.tabs.preferences }));
    const up = await screen.findAllByRole('button', { name: P.preferences.favorites.up });
    expect(isDisabled(up[0]!)).toBe(true);
    expect(writes(calls)).toHaveLength(0);
  });
});
