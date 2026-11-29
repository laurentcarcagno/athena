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
import { SprintPage } from './SprintPage';
import { backlogResponse } from './backlog-test-stub';

const json = (status: number, body: unknown) =>
  new Response(body === null || body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const B = fr.backlog;
const S = fr.backlog.sprintPage;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

function stubApi(options: { notFound?: boolean } = {}) {
  const calls: Calls = { urls: [], writes: [] };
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
            name: 'Admin',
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
      if (url === '/v1/projects/ARI/modules')
        return json(200, { modules: ['overview', 'trackers', 'planning', 'activity', 'members'] });
      if (url === '/v1/projects/ARI/trackers') return json(200, []);
      if (url === '/v1/projects/ARI/members') return json(200, []);
      if (url === '/v1/projects/ARI/sprints/s-inconnu' && options.notFound)
        return json(404, { error: 'Sprint', message: 'Sprint introuvable' });
      const backlog = backlogResponse(url, method, body, calls.writes);
      if (backlog) return json(backlog.status, backlog.body);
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
    roles: rolesOf(['athena-admin']),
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

function mount(path = '/p/ARI/sprints/s-active') {
  return render(
    <ShellContext.Provider value={shell()}>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <main id="content">
            <Routes>
              <Route path="/p/:p/sprints/:id" element={<SprintPage />} />
            </Routes>
          </main>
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

describe('Page du sprint (L42)', () => {
  it('rend l’en-tête (nom, état, objectif, dates, points), la liste des tickets et le burndown ; axe', async () => {
    const calls = stubApi();
    mount();
    expect(await screen.findByRole('heading', { level: 1, name: 'Sprint 14' })).toBeTruthy();
    expect(screen.getByText(S.state.active)).toBeTruthy();
    expect(screen.getByText('Stabiliser le noyau')).toBeTruthy();
    expect(screen.getByText(S.points(2, 10))).toBeTruthy();
    expect(screen.getByRole('link', { name: S.back }).getAttribute('href')).toBe('/p/ARI/backlog');
    // tickets du sprint, dans l'ordre
    const tickets = screen.getByRole('region', { name: S.tickets });
    const list = within(tickets).getByRole('list');
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('ARI-TASK-0010'), expect.stringContaining('ARI-TASK-0011')]);
    // burndown lu
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/sprints/s-active/burndown')).toBe(
      true,
    );
    expect(screen.getByRole('heading', { name: S.burndown })).toBeTruthy();
    const results = await axe.run(document.body, { resultTypes: ['violations'] });
    expect(results.violations).toEqual([]);
  });

  it('retire un ticket du sprint depuis la ligne : DELETE consigné', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const row = (await screen.findByText('ARI-TASK-0011')).closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: B.card.menu('ARI-TASK-0011') }));
    await user.click(await screen.findByRole('menuitem', { name: S.remove('ARI-TASK-0011') }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'DELETE' &&
            w.url === '/v1/projects/ARI/sprints/s-active/items/ARI-TASK-0011',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(B.remove.done('ARI-TASK-0011'))).toBeTruthy();
  });

  it('clôture le sprint actif avec report : POST close { moveTo } consigné', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: S.close }));
    const dialog = await screen.findByRole('dialog', { name: B.closeDialog.title('Sprint 14') });
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(B.closeDialog.moveTo) }),
    );
    await user.click(await screen.findByRole('option', { name: /Sprint 15/ }));
    await user.click(within(dialog).getByRole('button', { name: B.closeDialog.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/sprints/s-active/close' &&
            (w.body as { moveTo?: string }).moveTo === 's-next',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(B.sprints.closeDone('Sprint 14', 1))).toBeTruthy();
  });

  it('sprint inconnu (404) : écran nommé avec retour au backlog', async () => {
    stubApi({ notFound: true });
    mount('/p/ARI/sprints/s-inconnu');
    expect(await screen.findByRole('heading', { name: S.notFound.title, level: 2 })).toBeTruthy();
    expect(screen.getByRole('link', { name: S.notFound.back }).getAttribute('href')).toBe(
      '/p/ARI/backlog',
    );
  });
});
