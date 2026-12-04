// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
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
import { BacklogScreen } from './BacklogScreen';
import { backlogResponse } from './backlog-test-stub';

const json = (status: number, body: unknown) =>
  new Response(body === null || body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const B = fr.backlog;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** L'API simulée : session, préférences, coque et backlog/sprints (L42). */
function stubApi(options: { failBacklog?: boolean; roles?: string[] } = {}) {
  const calls: Calls = { urls: [], writes: [] };
  const roles = options.roles ?? ['athena-admin'];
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
          user: { id: 'u1', username: 'admin.dev', name: 'Admin', email: null, roles, groups: [] },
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
      // noms des responsables (B-26) : alice est un compte de l'organisation, bob ne l'est pas
      if (url.startsWith('/v1/users/names?'))
        return json(
          200,
          decodeURIComponent(url).includes('alice')
            ? [{ subject: 'alice', name: 'Alice Martin' }]
            : [],
        );
      if (url === '/v1/projects/ARI/backlog' && options.failBacklog)
        return json(500, { error: 'panne', message: 'panne serveur' });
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
  emit(type: string, data?: unknown) {
    for (const listener of this.listeners.get(type) ?? [])
      listener({ data: data === undefined ? undefined : JSON.stringify(data) });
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

function mount(path = '/p/ARI/backlog') {
  return render(
    <ShellContext.Provider value={shell()}>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <main id="content">
            <Routes>
              <Route path="/p/:p/backlog" element={<BacklogScreen />} />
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

describe('Backlog (L42, motifs M-Colonnes et M-Liste)', () => {
  it('rend les deux colonnes (sprint actif, backlog ordonné), le volet des sprints et le lien vers la recherche ; axe', async () => {
    const calls = stubApi();
    mount();
    // en-tête
    expect(await screen.findByRole('heading', { level: 1, name: 'Backlog' })).toBeTruthy();
    expect(screen.getByRole('link', { name: B.searchLink }).getAttribute('href')).toBe(
      '/p/ARI/recherche?atql=type%20%3D%20%22task%22%20AND%20category%20!%3D%20done',
    );
    // colonne du sprint actif avec ses tickets (attendue : la vue du sprint arrive après la liste)
    const sprintCol = screen.getByRole('region', { name: B.columns.activeSprint('Sprint 14') });
    expect(await within(sprintCol).findByText('ARI-TASK-0010')).toBeTruthy();
    expect(within(sprintCol).getByText('Fini')).toBeTruthy();
    expect(within(sprintCol).getByText(B.columns.count(2))).toBeTruthy();
    // colonne du backlog, dans l'ordre rendu
    const backlogCol = screen.getByRole('region', { name: B.columns.backlog });
    const cards = within(backlogCol).getAllByRole('article');
    expect(cards.map((c) => c.getAttribute('data-backlog-card'))).toEqual([
      'ARI-TASK-0003',
      'ARI-TASK-0001',
      'ARI-TASK-0002',
    ]);
    expect(within(backlogCol).getByText('5 pts')).toBeTruthy();
    // le responsable d'une carte est nommé : avatar d'Alice (membre) ; bob, que l'annuaire lisible ne connaît pas, n'a pas
    // d'initiales tirées d'un libellé de repli
    expect(await within(backlogCol).findByRole('img', { name: 'Alice Martin' })).toBeTruthy();
    expect(within(backlogCol).getByText(fr.people.unknownAccount)).toBeTruthy();
    expect(within(backlogCol).queryByRole('img', { name: 'bob' })).toBeNull();
    // volet des sprints : trois sprints avec leur état
    const panel = screen.getByRole('complementary', { name: B.sprints.title });
    expect(
      within(panel)
        .getByRole('link', { name: B.sprints.open('Sprint 14') })
        .getAttribute('href'),
    ).toBe('/p/ARI/sprints/s-active');
    expect(within(panel).getByText(B.sprints.states.active)).toBeTruthy();
    expect(within(panel).getByText(B.sprints.states.planned)).toBeTruthy();
    expect(within(panel).getByText(B.sprints.states.closed)).toBeTruthy();
    // lectures attendues
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/backlog')).toBe(true);
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/sprints')).toBe(true);
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/sprints/s-active')).toBe(true);
    const results = await axe.run(document.body, { resultTypes: ['violations'] });
    expect(results.violations).toEqual([]);
  });

  it('réordonne au clavier depuis le menu (Monter) : POST rank consigné { key, after }', async () => {
    const calls = stubApi();
    mount();
    await screen.findByRole('heading', { level: 1, name: 'Backlog' });
    const user = userEvent.setup();
    const third = (await screen.findByText('ARI-TASK-0002')).closest(
      '[data-backlog-card]',
    ) as HTMLElement;
    await user.click(within(third).getByRole('button', { name: B.card.menu('ARI-TASK-0002') }));
    const menu = await screen.findByRole('menu', { name: B.card.menu('ARI-TASK-0002') });
    await user.click(within(menu).getByRole('menuitem', { name: B.card.up }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/backlog/rank' &&
            (w.body as { key: string; after: string | null }).key === 'ARI-TASK-0002' &&
            (w.body as { key: string; after: string | null }).after === 'ARI-TASK-0003',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(B.rank.done('ARI-TASK-0002', 'ARI-TASK-0003'))).toBeTruthy();
  });

  it('ajoute un ticket au sprint actif depuis le menu : POST items consigné', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const first = (await screen.findByText('ARI-TASK-0003')).closest(
      '[data-backlog-card]',
    ) as HTMLElement;
    await user.click(within(first).getByRole('button', { name: B.card.menu('ARI-TASK-0003') }));
    const menu = await screen.findByRole('menu', { name: B.card.menu('ARI-TASK-0003') });
    await user.click(within(menu).getByRole('menuitem', { name: B.card.addToSprint('Sprint 14') }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/sprints/s-active/items' &&
            (w.body as { artifact: string }).artifact === 'ARI-TASK-0003',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(B.add.done('ARI-TASK-0003', 'Sprint 14'))).toBeTruthy();
  });

  it('retire un ticket du sprint actif depuis sa carte : DELETE consigné', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 1, name: 'Backlog' });
    const card = (await screen.findByText('ARI-TASK-0011')).closest(
      '[data-backlog-card]',
    ) as HTMLElement;
    await user.click(within(card).getByRole('button', { name: B.card.menu('ARI-TASK-0011') }));
    await user.click(await screen.findByRole('menuitem', { name: B.card.removeFromSprint }));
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

  it('crée un sprint depuis la modale : POST sprints consigné ; sans dates, rien n’est envoyé', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 1, name: 'Backlog' });
    await user.click(screen.getByRole('button', { name: B.createSprint }));
    const dialog = await screen.findByRole('dialog', { name: B.createDialog.title });
    // soumission sans nom ni dates : erreurs affichées, aucun appel
    await user.click(within(dialog).getByRole('button', { name: B.createDialog.submit }));
    expect(await within(dialog).findByText(B.createDialog.errorName)).toBeTruthy();
    expect(calls.writes.filter((w) => w.url === '/v1/projects/ARI/sprints')).toHaveLength(0);
    // remplissage : nom au clavier, dates par segments (jour, mois, année en fr)
    await user.type(within(dialog).getByLabelText(B.createDialog.name), 'Sprint 16');
    const startGroup = within(dialog).getByRole('group', { name: B.createDialog.startsOn });
    const [startDay] = within(startGroup).getAllByRole('spinbutton');
    await user.click(startDay!);
    await user.keyboard('01122026');
    const endGroup = within(dialog).getByRole('group', { name: B.createDialog.endsOn });
    const [endDay] = within(endGroup).getAllByRole('spinbutton');
    await user.click(endDay!);
    await user.keyboard('19122026');
    await user.click(within(dialog).getByRole('button', { name: B.createDialog.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/sprints' &&
            (w.body as { name: string }).name === 'Sprint 16' &&
            (w.body as { startsOn: string }).startsOn === '2026-12-01' &&
            (w.body as { endsOn: string }).endsOn === '2026-12-19',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(B.createDialog.created('Sprint 16'))).toBeTruthy();
  });

  it('démarre un sprint planifié et clôturer l’actif avec report vers le sprint planifié : POST consignés', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const panel = await screen.findByRole('complementary', { name: B.sprints.title });
    // démarrer « Sprint 15 » (planifié)
    const row15 = within(panel)
      .getByRole('link', { name: B.sprints.open('Sprint 15') })
      .closest('li')!;
    await user.click(within(row15 as HTMLElement).getByRole('button', { name: B.sprints.start }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/sprints/s-next/start',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(B.sprints.startDone('Sprint 15'))).toBeTruthy();
    // clôturer « Sprint 14 » (actif) avec report vers « Sprint 15 » (volet relu entre les deux)
    const panel2 = screen.getByRole('complementary', { name: B.sprints.title });
    const row14 = within(panel2)
      .getByRole('link', { name: B.sprints.open('Sprint 14') })
      .closest('li')!;
    await user.click(within(row14 as HTMLElement).getByRole('button', { name: B.sprints.close }));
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

  it('un membre d’équipe (non responsable) ne voit ni « Créer un sprint » ni Monter/Descendre actifs', async () => {
    stubApi({ roles: ['athena-team-member'] });
    mount();
    await screen.findByRole('heading', { level: 1, name: 'Backlog' });
    expect(screen.queryByRole('button', { name: B.createSprint })).toBeNull();
    const first = (await screen.findByText('ARI-TASK-0003')).closest(
      '[data-backlog-card]',
    ) as HTMLElement;
    const user = userEvent.setup();
    await user.click(within(first).getByRole('button', { name: B.card.menu('ARI-TASK-0003') }));
    expect(
      (await screen.findByRole('menuitem', { name: B.card.up })).getAttribute('aria-disabled'),
    ).toBe('true');
    // mais peut ajouter au sprint (POST items ouvert à team-member)
    expect(screen.getByRole('menuitem', { name: B.card.addToSprint('Sprint 14') })).toBeTruthy();
  });

  it('panne de lecture : état d’erreur avec « Réessayer » qui relit', async () => {
    const calls = stubApi({ failBacklog: true });
    mount();
    const user = userEvent.setup();
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(B.loadError.title)).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: B.loadError.retry }));
    await waitFor(() =>
      expect(
        calls.urls.filter((u) => u === 'GET /v1/projects/ARI/backlog').length,
      ).toBeGreaterThanOrEqual(2),
    );
  });

  it('un événement SSE ticket du projet rejoue la lecture du backlog', async () => {
    const calls = stubApi();
    mount();
    await screen.findByRole('heading', { level: 1, name: 'Backlog' });
    const before = calls.urls.filter((u) => u === 'GET /v1/projects/ARI/backlog').length;
    const source = FakeSource.all[FakeSource.all.length - 1]!;
    act(() => {
      source.emit('ticket', { project: 'ARI', key: 'ARI-TASK-0001', version: 8 });
    });
    await waitFor(() =>
      expect(calls.urls.filter((u) => u === 'GET /v1/projects/ARI/backlog').length).toBeGreaterThan(
        before,
      ),
    );
  });
});
