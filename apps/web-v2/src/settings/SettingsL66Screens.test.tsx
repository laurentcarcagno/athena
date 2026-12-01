// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { ProjectSettingsScreen } from './SettingsScreen';
import {
  CODE_REPOS_RESPONSE,
  GITLAB_HOOK_RESPONSE,
  HISTORY_HOOK_RESPONSE,
  MIGRATE_KEYS_RESPONSE,
  REBUILD_RESPONSE,
} from './settings-test-stub';
import { absoluteHookUrl } from './l66-model';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const I = fr.settings.integrations;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/**
 * Simule l'API de la section Intégrations de `/p/:p/parametres/integrations` (lot L66) : dépôts
 * (`GET/POST /v1/projects/ARI/code-repos`), branchements (`POST …/integrations/gitlab|history`), reconstruction
 * (`POST …/rebuild`) et migration des clés (`POST …/history/migrate-keys`). Les écritures sont appliquées à l'état
 * simulé et consignées.
 */
function stubL66Api(options: { repos503?: boolean; rebuild503?: boolean } = {}): Calls {
  const calls: Calls = { urls: [], writes: [] };
  let repos: Array<Record<string, unknown>> = structuredClone(CODE_REPOS_RESPONSE);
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
            username: 'admin.dev',
            name: 'Admin Dev',
            email: null,
            roles: ['athena-admin'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/projects/ARI/code-repos') {
        if (options.repos503)
          return json(503, { error: 'unavailable', message: 'GitLab non configuré.', details: [] });
        if (method === 'GET') return json(200, repos);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          const b = body as { path: string; defaultBranch: string };
          repos = [...repos, { path: b.path, defaultBranch: b.defaultBranch }];
          return json(200, { path: b.path, defaultBranch: b.defaultBranch });
        }
      }
      if (url === '/v1/projects/ARI/integrations/gitlab' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, GITLAB_HOOK_RESPONSE);
      }
      if (url === '/v1/projects/ARI/integrations/history' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, HISTORY_HOOK_RESPONSE);
      }
      if (url === '/v1/projects/ARI/rebuild' && method === 'POST') {
        calls.writes.push({ method, url, body });
        if (options.rebuild503)
          return json(503, {
            error: 'unavailable',
            message: 'Historique GitLab non configuré.',
            details: [],
          });
        return json(200, REBUILD_RESPONSE);
      }
      if (url === '/v1/projects/ARI/history/migrate-keys' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, MIGRATE_KEYS_RESPONSE);
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

// Le tableau virtualisé lit les hauteurs réelles : jsdom ne les calcule pas.
const ROW = 34;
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
      return this.classList.contains('ath-table') ? 800 : 0;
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
      right: 800,
      bottom: height,
      width: 800,
      height,
    } as DOMRect;
  } as typeof HTMLElement.prototype.getBoundingClientRect;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function shell(roles: string[]): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
    readableFeatures: true,
    project: {
      status: 'ready',
      value: {
        project: 'ARI',
        modules: new Set(['overview', 'trackers', 'planning', 'activity', 'members']),
        trackers: [{ key: 'BUG', name: 'Bugs', category: null }],
      },
    },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function mount(entry: string, roles: string[] = ['athena-admin']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/p/:p/parametres/:s" element={<ProjectSettingsScreen />} />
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

describe('Paramètres du projet, section Intégrations (L66)', () => {
  it('liste les dépôts et ajoute un dépôt : aperçu d’impact avant validation, POST consigné, liste relue', async () => {
    const calls = stubL66Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    const table = await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') });
    expect(within(table).getByText('groupe/ariane')).toBeTruthy();
    expect(within(table).getByText('groupe/ariane-docs')).toBeTruthy();
    expect(within(table).getByText('release')).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/projects/ARI/code-repos');

    // ajout : aperçu d'impact avant validation, POST consigné, liste relue
    await user.click(await screen.findByRole('button', { name: I.repos.add }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(I.impact.title)).toBeTruthy();
    expect(within(dialog).getByText(I.impact.pending)).toBeTruthy();
    await user.type(within(dialog).getByLabelText(I.repos.dialog.path), 'groupe/ariane-tools');
    await user.type(within(dialog).getByLabelText(I.repos.dialog.branch), 'develop');
    await expect(
      within(dialog).getByText(
        /Le dépôt GitLab « groupe\/ariane-tools » \(branche par défaut « develop »\)/,
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: I.repos.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/code-repos'),
      ).toBe(true),
    );
    const post = calls.writes.find((w) => w.url === '/v1/projects/ARI/code-repos');
    expect(post?.body).toEqual({ path: 'groupe/ariane-tools', defaultBranch: 'develop' });
    await expect(
      within(await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') })).findByText(
        'groupe/ariane-tools',
      ),
    ).resolves.toBeTruthy();
  });

  it('dépôts indisponibles (503 « GitLab non configuré ») : état d’erreur dit tel quel, comme en live', async () => {
    stubL66Api({ repos503: true });
    mount('/p/ARI/parametres/integrations');
    expect(await screen.findByText(I.repos.loadError.title)).toBeTruthy();
    expect(await screen.findByText(/GitLab non configuré/)).toBeTruthy();
    expect(await screen.findByText(I.repos.unavailable)).toBeTruthy();
  });

  it('relie GitLab : aperçu avant validation, POST consigné, adresse et secret affichés une seule fois', async () => {
    const calls = stubL66Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') });

    await user.click(await screen.findByRole('button', { name: I.gitlab.action }));
    const dialog = await screen.findByRole('alertdialog', {
      name: I.hooks.dialog.title(I.gitlab.kind),
    });
    expect(within(dialog).getByText(I.impact.title)).toBeTruthy();
    await expect(
      within(dialog).getByText(/Un nouveau secret de webhook GitLab sera créé/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: I.hooks.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/integrations/gitlab',
        ),
      ).toBe(true),
    );
    // adresse absolue et secret affichés une seule fois
    await expect(
      within(dialog).getByText(absoluteHookUrl(GITLAB_HOOK_RESPONSE.path, window.location.origin)),
    ).toBeTruthy();
    await expect(within(dialog).getByText(GITLAB_HOOK_RESPONSE.secret)).toBeTruthy();
    await expect(within(dialog).getByText(I.hooks.dialog.onceNote)).toBeTruthy();
  });

  it('définit la source d’historique : aperçu, POST consigné, adresse du webhook d’historique affichée', async () => {
    const calls = stubL66Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') });

    await user.click(await screen.findByRole('button', { name: I.history.action }));
    const dialog = await screen.findByRole('alertdialog', {
      name: I.hooks.dialog.title(I.history.kind),
    });
    await expect(
      within(dialog).getByText(
        /Un nouveau secret de webhook sera créé pour la source d’historique/,
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: I.hooks.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/integrations/history',
        ),
      ).toBe(true),
    );
    await expect(
      within(dialog).getByText(absoluteHookUrl(HISTORY_HOOK_RESPONSE.path, window.location.origin)),
    ).toBeTruthy();
    await expect(within(dialog).getByText(HISTORY_HOOK_RESPONSE.secret)).toBeTruthy();
  });

  it('reconstruit depuis Git : aperçu avant validation, POST consigné, résultat affiché ; 503 dit tel quel sinon', async () => {
    const calls = stubL66Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') });

    await user.click(await screen.findByRole('button', { name: I.rebuild.action }));
    const dialog = await screen.findByRole('alertdialog', { name: I.rebuild.dialog.title });
    expect(within(dialog).getByText(I.impact.title)).toBeTruthy();
    await expect(
      within(dialog).getByText(/Le projet ARI sera reconstruit depuis le dépôt d’historique Git/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: I.rebuild.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/rebuild'),
      ).toBe(true),
    );
    await expect(
      within(dialog).getByText(/Reconstruit depuis Git : 2 trackers, 5 tickets/),
    ).toBeTruthy();
  });

  it('reconstruction indisponible (503 « Historique GitLab non configuré ») : refus affiché dans la fenêtre', async () => {
    stubL66Api({ rebuild503: true });
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') });

    await user.click(await screen.findByRole('button', { name: I.rebuild.action }));
    const dialog = await screen.findByRole('alertdialog', { name: I.rebuild.dialog.title });
    await user.click(within(dialog).getByRole('button', { name: I.rebuild.dialog.confirm }));
    await expect(
      within(dialog).getByText(/La reconstruction a été refusée : Historique GitLab non configuré/),
    ).toBeTruthy();
  });

  it('migre les clés : aperçu avant validation, POST consigné, résultat avec commit tronqué affiché', async () => {
    const calls = stubL66Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') });

    await user.click(await screen.findByRole('button', { name: I.migrate.action }));
    const dialog = await screen.findByRole('alertdialog', { name: I.migrate.dialog.title });
    expect(within(dialog).getByText(I.impact.title)).toBeTruthy();
    await expect(
      within(dialog).getByText(
        /Les fichiers d’historique à l’ancien format de clé seront renommés/,
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: I.migrate.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/history/migrate-keys',
        ),
      ).toBe(true),
    );
    await expect(
      within(dialog).getByText(
        /Migration des clés : 3 fichiers renommés, 1 supprimé, commit abc1234d/,
      ),
    ).toBeTruthy();
  });

  it('sans le rôle admin, la section se lit sans les boutons d’écriture', async () => {
    stubL66Api();
    mount('/p/ARI/parametres/integrations', ['athena-team-member']);
    const table = await screen.findByRole('grid', { name: I.repos.table.tableLabel('ARI') });
    expect(within(table).getByText('groupe/ariane')).toBeTruthy();
    expect(screen.queryByRole('button', { name: I.repos.add })).toBeNull();
    expect(screen.queryByRole('button', { name: I.gitlab.action })).toBeNull();
    expect(screen.queryByRole('button', { name: I.history.action })).toBeNull();
    expect(screen.queryByRole('button', { name: I.rebuild.action })).toBeNull();
    expect(screen.queryByRole('button', { name: I.migrate.action })).toBeNull();
    await expect(screen.findByText(I.readOnly)).toBeTruthy();
  });
});
