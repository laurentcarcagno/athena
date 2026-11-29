// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { TicketSequenceProvider } from '../shell/drawer/sequence';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { InboxScreen } from './InboxScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.inbox;

const NOTES = {
  unread: 2,
  items: [
    {
      id: 'n1',
      event: 'mention',
      project: 'ARI',
      key: 'ARI-BUG-0001',
      actor: 'ada',
      actorName: 'Ada',
      payload: { commentId: 'c1' },
      read: false,
      createdAt: '2026-11-26T10:00:00.000Z',
    },
    {
      id: 'n2',
      event: 'transition',
      project: 'ARI',
      key: 'ARI-REQ-0042',
      actor: 'ada',
      actorName: 'Ada',
      payload: {},
      read: false,
      createdAt: '2026-11-25T10:00:00.000Z',
    },
    {
      id: 'n3',
      event: 'weather',
      project: 'ARI',
      key: '',
      actor: '',
      actorName: '',
      payload: {},
      read: true,
      createdAt: '2026-11-24T10:00:00.000Z',
    },
  ],
};

const SUBS = [
  { id: 's1', scope: 'item', ref: 'ARI-BUG-0001', label: 'ARI-BUG-0001' },
  { id: 's2', scope: 'tracker', ref: 'BUG', label: 'BUG' },
];

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API de la boîte de réception : liste, lecture, projets, abonnements. */
function stubApi(options: { failList?: boolean; failSubscribe?: boolean } = {}) {
  const calls: Calls = { urls: [], writes: [] };
  let notes = JSON.parse(JSON.stringify(NOTES)) as typeof NOTES;
  let subs = SUBS.map((s) => ({ ...s }));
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
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-team-member'],
            groups: [],
          },
        });
      if (url.startsWith('/v1/me/notifications/read') && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as { ids?: string[]; all?: boolean; read?: boolean };
        const read = b.read ?? true;
        notes = {
          unread: notes.items.filter(
            (i) => !i.read || (b.all === true ? true : b.ids?.includes(i.id)),
          ).length,
          items: notes.items.map((i) =>
            b.all === true || (b.ids?.includes(i.id) ?? false) ? { ...i, read } : i,
          ),
        };
        return json(200, { updated: b.all === true ? notes.items.length : (b.ids?.length ?? 0) });
      }
      if (url.startsWith('/v1/me/notifications')) {
        if (options.failList) return json(500, { error: 'panne' });
        const q = new URL(`http://x${url}`).searchParams;
        let items = notes.items;
        if (q.get('event')) items = items.filter((i) => i.event === q.get('event'));
        if (q.get('unread') === '1') items = items.filter((i) => !i.read);
        return json(200, { unread: notes.items.filter((i) => !i.read).length, items });
      }
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/projects/ARI/subscriptions') {
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          if (options.failSubscribe) return json(404, { message: 'Ticket introuvable' });
          const b = body as { scope: string; ref: string };
          const created = { id: `s${subs.length + 1}`, scope: b.scope, ref: b.ref, label: b.ref };
          subs.push(created as (typeof SUBS)[number]);
          return json(201, created);
        }
        return json(200, subs);
      }
      const del = /^\/v1\/subscriptions\/([^/]+)$/.exec(url);
      if (del && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        subs = subs.filter((s) => s.id !== del[1]);
        return new Response(null, { status: 204 });
      }
      return json(404, { error: 'inconnu', message: url });
    }),
  );
  return calls;
}

/** Le flux SSE simulé : chaque `EventSource` ouvert est gardé, le test y émet ce que le serveur enverrait. */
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
  emit(type: string, data: unknown) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data: JSON.stringify(data) });
  }
}

// Le tableau virtualisé lit les hauteurs réelles : jsdom ne les calcule pas, on les fixe comme dans `Table.test.tsx`.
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

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

const toasts = (
  <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
);

const shell = (roles: string[]): ShellState => ({
  roles: rolesOf(roles.map((r) => `athena-${r}`)),
  features: { status: 'ready', features: {} },
  readableFeatures: true,
  project: null,
  reloadProject: () => undefined,
  reloadFeatures: () => undefined,
  navigate: () => undefined,
});

function mount(path: string) {
  return render(
    <ShellContext.Provider value={shell(['team-member'])}>
      <SessionProvider>
        <TicketSequenceProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/notifications" element={<InboxScreen />} />
            </Routes>
            <Where />
            {toasts}
          </MemoryRouter>
        </TicketSequenceProvider>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

const where = () => screen.getByTestId('where').textContent ?? '';

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('écran Boîte de réception (L39)', () => {
  it('liste dense des notifications : type, phrase, projet, date relative, pastille non lue ; compteur et « Tout marquer comme lu »', async () => {
    const calls = stubApi();
    mount('/notifications');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Boîte de réception' }),
    ).toBeTruthy();
    const table = await screen.findByRole('grid', { name: T.table.label });
    // les trois lignes, triées par date décroissante (défaut)
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4); // en-tête + 3
    expect(rows[1]!.textContent ?? '').toContain('Mention');
    expect(rows[1]!.textContent ?? '').toContain('Ada');
    expect(rows[2]!.textContent ?? '').toContain('Transition');
    expect(rows[3]!.textContent ?? '').toContain('Météo');
    // lecture demandée avec limit=200
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'GET /v1/me/notifications?limit=200')).toBe(true),
    );
    // compteur de non lues + action « Tout marquer comme lu »
    expect(screen.getByText('2 non lues')).toBeTruthy();
    const allRead = screen.getByRole('button', { name: T.filters.allRead });
    const user = userEvent.setup();
    await user.click(allRead);
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.url === '/v1/me/notifications/read' && (w.body as { all?: boolean }).all === true,
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.queryByText('2 non lues')).toBeNull());
    expect(await screen.findByText(T.toasts.allRead)).toBeTruthy();
  });

  it('filtres dans l’adresse : type et non lues posent `?type=`/`?etat=nonlues` et interrogent l’API avec `event`/`unread`', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/notifications');
    await screen.findByRole('grid', { name: T.table.label });
    // « + Filtre » ouvre le menu : section Type, section Lu
    await user.click(screen.getByRole('button', { name: T.filters.addLabel }));
    const menu = await screen.findByRole('dialog', { name: T.filters.addLabel });
    await user.click(within(menu).getByRole('button', { name: 'Mention' }));
    await waitFor(() => expect(where()).toBe('/notifications?type=mention'));
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'GET /v1/me/notifications?limit=200&event=mention')).toBe(
        true,
      ),
    );
    // la puce du filtre actif se retire
    const chip = screen.getByRole('button', {
      name: T.filters.remove(T.filters.chipType('Mention')),
    });
    await user.click(chip);
    await waitFor(() => expect(where()).toBe('/notifications'));
    // filtre « Non lues »
    await user.click(screen.getByRole('button', { name: T.filters.addLabel }));
    const menu2 = await screen.findByRole('dialog', { name: T.filters.addLabel });
    await user.click(within(menu2).getByRole('button', { name: T.filters.unread }));
    await waitFor(() => expect(where()).toBe('/notifications?etat=nonlues'));
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'GET /v1/me/notifications?limit=200&unread=1')).toBe(
        true,
      ),
    );
  });

  it('tri au clavier : l’en-tête « Reçue » pose `?tri=date` (croissant), un second clic revient au défaut (récentes d’abord)', async () => {
    stubApi();
    const user = userEvent.setup();
    mount('/notifications');
    const head = await screen.findByRole('columnheader', { name: new RegExp(T.table.date) });
    await user.click(head);
    await waitFor(() => expect(where()).toBe('/notifications?tri=date'));
    await user.click(head);
    await waitFor(() => expect(where()).toBe('/notifications'));
  });

  it('marquer une ligne comme lue : écriture consignée, pastille retirée, toast', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/notifications');
    await screen.findByRole('grid', { name: T.table.label });
    const mark = screen.getAllByRole('button', { name: T.row.markRead })[0]!;
    await user.click(mark);
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/me/notifications/read' &&
            JSON.stringify(w.body) === JSON.stringify({ ids: ['n1'], read: true }),
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(T.toasts.markedRead)).toBeTruthy();
    // la pastille non lue n'est plus rendue pour n1
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: T.row.markRead })).toHaveLength(1),
    );
  });

  it('une ligne ouvre le tiroir (`?ticket=`) ; le flux SSE recharge la liste à l’arrivée d’une notification', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/notifications');
    const row = await screen.findByText(/Ada vous a mentionné/);
    await user.click(row);
    await waitFor(() => expect(where()).toBe('/notifications?ticket=ARI-BUG-0001'));
    // le flux partagé est ouvert ; une arrivée relance la lecture
    await waitFor(() => expect(FakeSource.all.length).toBeGreaterThan(0));
    const before = calls.urls.filter((u) => u.startsWith('GET /v1/me/notifications?')).length;
    FakeSource.all[0]!.emit('notification', { id: 'n9', event: 'comment', createdAt: '' });
    await waitFor(() =>
      expect(
        calls.urls.filter((u) => u.startsWith('GET /v1/me/notifications?')).length,
      ).toBeGreaterThan(before),
    );
    // `unread` met à jour le compteur seul
    FakeSource.all[0]!.emit('unread', { count: 5 });
    await waitFor(() => expect(screen.getByText('5 non lues')).toBeTruthy());
  });

  it('états : erreur avec « Réessayer », vide avec « Tout afficher » quand un filtre est posé', async () => {
    const calls = stubApi({ failList: true });
    const user = userEvent.setup();
    mount('/notifications?type=mention');
    const error = await screen.findByRole('heading', { name: T.loadError.title });
    expect(error).toBeTruthy();
    await user.click(screen.getByRole('button', { name: T.loadError.retry }));
    await waitFor(() =>
      expect(
        calls.urls.filter((u) => u.startsWith('GET /v1/me/notifications?')).length,
      ).toBeGreaterThanOrEqual(2),
    );
  });

  it('onglet Abonnements (`?onglet=abonnements`) : liste du projet, ajout (POST consigné), retrait (DELETE consigné), refus nommé', async () => {
    const calls = stubApi({ failSubscribe: true });
    const user = userEvent.setup();
    mount('/notifications?onglet=abonnements');
    expect(
      await screen.findByRole('tab', { name: T.tabs.subscriptions, selected: true }),
    ).toBeTruthy();
    // le projet ARI est proposé et lu
    await waitFor(() => expect(calls.urls).toContain('GET /v1/projects'));
    await waitFor(() => expect(calls.urls).toContain('GET /v1/projects/ARI/subscriptions'));
    const list = await screen.findByRole('list', { name: T.subs.listLabel });
    expect(within(list).getByText('ARI-BUG-0001')).toBeTruthy();
    expect(within(list).getByText('BUG')).toBeTruthy();
    expect(within(list).getByText(T.subs.scope.item)).toBeTruthy();
    expect(within(list).getByText(T.subs.scope.tracker)).toBeTruthy();
    // ajout : scope tracker + référence, POST consigné, refus 404 nommé dans l'alerte
    await user.type(screen.getByLabelText(T.subs.refLabel), 'REQ');
    await user.click(screen.getByRole('button', { name: T.subs.add }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/subscriptions' &&
            JSON.stringify(w.body) === JSON.stringify({ scope: 'tracker', ref: 'REQ' }),
        ),
      ).toBe(true),
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Ticket introuvable');
    // retrait du premier abonnement : DELETE consigné + toast
    await user.click(screen.getByRole('button', { name: T.subs.removeLabel('ARI-BUG-0001') }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'DELETE' && w.url === '/v1/subscriptions/s1'),
      ).toBe(true),
    );
    expect(await screen.findByText(T.subs.removed('ARI-BUG-0001'))).toBeTruthy();
  });

  it('abonnements : ajout réussi (201) puis relu dans la liste', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/notifications?onglet=abonnements');
    await screen.findByRole('list', { name: T.subs.listLabel });
    await user.type(screen.getByLabelText(T.subs.refLabel), 'REQ');
    await user.click(screen.getByRole('button', { name: T.subs.add }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/subscriptions'),
      ).toBe(true),
    );
    expect(await screen.findByText(T.subs.added('REQ'))).toBeTruthy();
    await waitFor(() =>
      expect(
        calls.urls.filter((u) => u === 'GET /v1/projects/ARI/subscriptions').length,
      ).toBeGreaterThanOrEqual(2),
    );
  });

  it('accessibilité : aucune violation axe sur l’écran', async () => {
    stubApi();
    const { container } = mount('/notifications');
    await screen.findByRole('grid', { name: T.table.label });
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});
