// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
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
import { ShortcutsProvider } from '../shell/keys/registry';
import { reloadSettings } from '../shell/keys/settings';
import { TrackerScreen } from './TrackerScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.tracker;

const DEF = {
  key: 'SRS',
  name: 'Exigences logicielles',
  typeKey: 'bug',
  fields: [
    {
      id: '1',
      key: 'title',
      label: 'Titre',
      type: 'text',
      config: {},
      required: true,
      semanticRole: 'title',
    },
    {
      id: '2',
      key: 'severity',
      label: 'Sévérité',
      type: 'select',
      config: { options: ['mineure', 'majeure'] },
      required: false,
      semanticRole: null,
    },
    {
      id: '3',
      key: 'assignee',
      label: 'Responsable',
      type: 'user',
      config: {},
      required: false,
      semanticRole: 'assignee',
    },
  ],
  statuses: [
    { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
    { id: 's2', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
  ],
  transitions: [
    { id: 't1', name: 'Mettre en revue', fromStatusId: 's1', toStatusId: 's2' },
    { id: 't2', name: 'Reprendre', fromStatusId: 's2', toStatusId: 's1' },
  ],
};

const HITS = [
  {
    key: 'SAT1-REQ-0042',
    project: 'SAT1',
    tracker: 'SRS',
    title: 'Délai de reprise après reset watchdog',
    status: 'review',
    statusName: 'En revue',
    statusColor: 'yellow',
    category: 'doing',
    values: { title: 'Délai de reprise après reset watchdog', severity: 'majeure' },
    version: 4,
    updatedAt: '2026-11-24T10:00:00.000Z',
  },
  {
    key: 'SAT1-REQ-0040',
    project: 'SAT1',
    tracker: 'SRS',
    title: 'Passage en mode survie',
    status: 'open',
    statusName: 'Ouvert',
    statusColor: 'blue',
    category: 'todo',
    values: { title: 'Passage en mode survie', severity: 'mineure' },
    version: 1,
    updatedAt: '2026-11-23T10:00:00.000Z',
  },
];

const FILTERS = [
  {
    id: 'f1',
    name: 'Mes exigences en revue',
    query: 'status = "review" ORDER BY key desc',
    owner: 'u1',
    shared: true,
    trackerKey: 'SRS',
    view: 'tableau',
    columns: null,
    isDefault: false,
  },
  {
    id: 'f2',
    name: 'Toutes',
    query: '',
    owner: 'u1',
    shared: false,
    trackerKey: 'SRS',
    view: 'tableau',
    columns: null,
    isDefault: false,
  },
];

type SavedFilterRow = (typeof FILTERS)[number];

interface Calls {
  search: string[];
  posts: { url: string; body: unknown }[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API de la vue du tracker ; `searchResult` peut être changé entre les appels. */
function stubApi(
  options: {
    searchStatus?: number;
    searchBody?: unknown;
    roles?: string[];
    filters?: readonly SavedFilterRow[];
  } = {},
) {
  const calls: Calls = { search: [], posts: [], writes: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: options.roles ?? ['athena-team-member'],
            groups: [],
          },
        });
      if (/^\/v1\/projects\/SAT1\/trackers\/SRS$/.test(url)) return json(200, DEF);
      // le board virtuel du tracker SRS (clé ~SRS), pour la vue board (L31)
      if (url === '/v1/projects/SAT1/boards/~SRS')
        return json(200, {
          key: '~SRS',
          name: 'Exigences logicielles',
          unmapped: 0,
          trackers: ['SRS'],
          columns: [
            {
              name: 'Ouvert',
              statuses: ['open'],
              color: 'blue',
              wipLimit: null,
              count: 1,
              overLimit: false,
              creatable: true,
              cards: [
                {
                  key: 'SAT1-REQ-0040',
                  tracker: 'SRS',
                  trackerName: 'Exigences logicielles',
                  title: 'Passage en mode survie',
                  status: 'open',
                  statusName: 'Ouvert',
                  statusColor: 'blue',
                  assignee: 'u1',
                  assigneeName: 'Ada',
                  version: 1,
                  estimate: '3',
                  estimateLabel: 'Points',
                  blocked: false,
                  blockedBy: null,
                  suspect: true,
                  mr: { ref: '412', state: 'opened', pipeline: 'success' },
                  branch: null,
                },
              ],
            },
            {
              name: 'En revue',
              statuses: ['review'],
              color: 'yellow',
              wipLimit: 2,
              count: 1,
              overLimit: false,
              creatable: false,
              cards: [
                {
                  key: 'SAT1-REQ-0042',
                  tracker: 'SRS',
                  trackerName: 'Exigences logicielles',
                  title: 'Délai de reprise après reset watchdog',
                  status: 'review',
                  statusName: 'En revue',
                  statusColor: 'yellow',
                  assignee: null,
                  assigneeName: null,
                  version: 4,
                  blocked: true,
                  blockedBy: 'SAT1-REQ-0040',
                  suspect: false,
                  mr: null,
                  branch: { ref: 'feature/x', pipeline: 'failed' },
                },
              ],
            },
          ],
        });
      if (/^\/v1\/projects\/SAT1\/overview$/.test(url))
        return json(200, {
          trackers: [
            {
              key: 'SRS',
              name: 'Exigences logicielles',
              typeKey: 'bug',
              category: 'development',
              artifacts: 2,
              mine: 1,
              lastActivity: null,
              statuses: [
                { key: 'open', name: 'Ouvert', category: 'todo', color: 'blue', count: 1 },
                { key: 'review', name: 'En revue', category: 'doing', color: 'yellow', count: 1 },
              ],
            },
          ],
        });
      if (url === '/v1/tracker-types')
        return json(200, [
          {
            key: 'bug',
            name: 'Anomalie',
            description: '',
            category: 'development',
            defaultViews: ['tableau', 'board'],
            baseFields: [],
            builtin: true,
            modified: false,
          },
        ]);
      if (/^\/v1\/projects\/SAT1\/filters/.test(url)) {
        if (method === 'POST') {
          calls.posts.push({ url, body: JSON.parse(String(init?.body)) });
          return json(200, { ...FILTERS[0]!, id: 'f2', name: JSON.parse(String(init?.body)).name });
        }
        if (method === 'PATCH') {
          calls.writes.push({ method, url, body: JSON.parse(String(init?.body)) });
          return new Response(null, { status: 204 });
        }
        return json(200, options.filters ?? FILTERS);
      }
      // noms des comptes (B-26) : u1 et u2 sont des comptes de l'organisation
      if (url.startsWith('/v1/users/names?'))
        return json(
          200,
          [
            { subject: 'u1', name: 'Ada' },
            { subject: 'u2', name: 'Bob' },
          ].filter((p) => decodeURIComponent(url).split('=')[1]!.split(',').includes(p.subject)),
        );
      if (/^\/v1\/projects\/SAT1\/members$/.test(url))
        return json(200, [
          { subject: 'u1', displayName: 'Ada', username: 'ada' },
          { subject: 'u2', displayName: 'Bob', username: 'bob' },
        ]);
      if (/^\/v1\/projects\/SAT1\/link-types$/.test(url))
        return json(200, [
          { key: 'blocks', outwardLabel: 'bloque', inwardLabel: 'est bloqué par' },
        ]);
      if (/^\/v1\/projects\/SAT1\/sprints$/.test(url))
        return json(200, [
          { id: 'sp1', name: 'Sprint 14', state: 'active' },
          { id: 'sp2', name: 'Sprint 15', state: 'planned' },
        ]);
      if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+\/sprint$/.test(url))
        return json(200, { sprint: null });
      const artifact = /^\/v1\/projects\/SAT1\/artifacts\/([^/]+)$/.exec(url);
      if (artifact) {
        const key = decodeURIComponent(artifact[1]!);
        const hit = HITS.find((h) => h.key === key);
        if (method === 'GET')
          return json(200, {
            id: `id-${key}`,
            key,
            trackerKey: 'SRS',
            status: hit?.status ?? 'open',
            version: hit?.version ?? 1,
            values: hit?.values ?? {},
          });
        if (method === 'PATCH') {
          const body = JSON.parse(String(init?.body));
          calls.writes.push({ method, url, body });
          return json(200, {
            id: `id-${key}`,
            key,
            trackerKey: 'SRS',
            status: hit?.status ?? 'open',
            version: (hit?.version ?? 1) + 1,
            values: { ...(hit?.values ?? {}), ...body.values },
          });
        }
      }
      if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+\/transitions$/.test(url) && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        calls.writes.push({ method, url, body });
        return json(200, {
          id: 'x',
          key: 'SAT1-REQ-0040',
          trackerKey: 'SRS',
          status: 'review',
          version: 2,
          values: {},
        });
      }
      if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+\/links$/.test(url) && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        calls.writes.push({ method, url, body });
        return json(200, { id: `link-${calls.writes.length}` });
      }
      if (/^\/v1\/projects\/SAT1\/links\/[^/]+$/.test(url) && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      if (/^\/v1\/projects\/SAT1\/sprints\/[^/]+\/items$/.test(url) && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        calls.writes.push({ method, url, body });
        return new Response(null, { status: 204 });
      }
      if (/^\/v1\/projects\/SAT1\/sprints\/[^/]+\/items\/[^/]+$/.test(url) && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      if (/^\/v1\/projects\/SAT1\/search\?/.test(url)) {
        calls.search.push(url);
        if (options.searchStatus === 422)
          return json(422, {
            statusCode: 422,
            message: 'requête invalide',
            details: ['champ inconnu : xyz'],
          });
        return json(
          200,
          options.searchBody ?? { total: HITS.length, totalCapped: false, hits: HITS },
        );
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

// Le tableau virtualisé lit les hauteurs réelles : jsdom ne les calcule pas, on les fixe comme dans `Table.test.tsx`.
const ROW = 34;
const GROUP = 30;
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
        : probe === 'group'
          ? GROUP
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

/** La région de toasts de la coque, pour lire ce que `notify` annonce. */
const toasts = (
  <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
);

function mount(path: string) {
  return render(
    <SessionProvider>
      <TicketSequenceProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/p/:p/t/:tracker/:vue" element={<TrackerScreen />} />
          </Routes>
          <Where />
          {toasts}
        </MemoryRouter>
      </TicketSequenceProvider>
    </SessionProvider>,
  );
}

/** Flux SSE simulé pour le test d'annonce au resync. */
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

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  // la file de toasts est partagée : on la vide entre les tests
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
  FakeSource.all.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('vue du tracker (L29)', () => {
  it('charge la définition, le bandeau de workflow avec les compteurs et la liste dense', async () => {
    const calls = stubApi();
    mount('/p/SAT1/t/SRS/tableau');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Exigences logicielles' }),
    ).toBeTruthy();
    // bandeau de workflow : deux statuts avec leurs compteurs
    const workflow = screen.getByRole('group', { name: T.workflow.label });
    expect(within(workflow).getByText('Ouvert')).toBeTruthy();
    expect(within(workflow).getByText('En revue')).toBeTruthy();
    // la requête envoyée impose la clause du tracker
    await waitFor(() => expect(calls.search.length).toBe(1));
    expect(decodeURIComponent(calls.search[0]!)).toContain('q=tracker = SRS');
    // lignes du tableau
    expect(await screen.findByText('SAT1-REQ-0042')).toBeTruthy();
    expect(screen.getByText('Passage en mode survie')).toBeTruthy();
    expect(screen.getByText('majeure')).toBeTruthy();
    // pied : résumé
    expect(screen.getByText(T.table.summary(2, 2, false))).toBeTruthy();
  });

  it('les puces se lisent dans ?atql= et leur croix réécrit l’adresse', async () => {
    const calls = stubApi();
    mount(
      '/p/SAT1/t/SRS/tableau?atql=status%20%3D%20%22review%22%20AND%20assignee%20%3D%20%22ada%22',
    );
    const chipStatus = await screen.findByRole('button', {
      name: T.filters.remove(T.filters.chipStatus('En revue')),
    });
    expect(screen.getByRole('button', { name: T.filters.remove(T.filters.chipMine) })).toBeTruthy();
    // la requête envoyée contient le fragment entre parenthèses
    await waitFor(() => expect(calls.search.length).toBe(1));
    expect(decodeURIComponent(calls.search[0]!)).toContain(
      '(status = "review" AND assignee = "ada")',
    );
    await userEvent.setup().click(chipStatus);
    await waitFor(() => {
      const search = new URLSearchParams(
        screen.getByTestId('where').textContent!.split('?')[1] ?? '',
      );
      expect(search.get('atql')).toBe('assignee = "ada"');
    });
  });

  it('le bandeau de workflow pose la puce d’état dans l’adresse', async () => {
    stubApi();
    mount('/p/SAT1/t/SRS/tableau');
    const workflow = await screen.findByRole('group', { name: T.workflow.label });
    await userEvent
      .setup()
      .click(within(workflow).getByRole('button', { name: T.workflow.pick('En revue') }));
    await waitFor(() => {
      const [path, query] = screen.getByTestId('where').textContent!.split('?');
      expect(path).toBe('/p/SAT1/t/SRS/tableau');
      expect(new URLSearchParams(query).get('atql')).toBe('status = review');
    });
  });

  it('?filtre=<id> applique la requête enregistrée (puces et tri), ?v= est accepté puis remplacé par filtre', async () => {
    const calls = stubApi();
    mount('/p/SAT1/t/SRS/tableau?filtre=f1');
    // la requête enregistrée s’applique : puce d’état et tri dans la requête envoyée
    expect(
      await screen.findByRole('button', {
        name: T.filters.remove(T.filters.chipStatus('En revue')),
      }),
    ).toBeTruthy();
    await waitFor(() => expect(calls.search.length).toBeGreaterThan(0));
    expect(calls.search.some((u) => decodeURIComponent(u).includes('ORDER BY key desc'))).toBe(
      true,
    );
    // alias v1 : remplacé par la forme canonique
    mount('/p/SAT1/t/SRS/tableau?v=f1');
    await waitFor(() => {
      const text = screen
        .getAllByTestId('where')
        .map((w) => w.textContent)
        .join(' ');
      expect(text).toContain('filtre=f1');
      expect(text).not.toContain('v=f1');
    });
  });

  it('la colonne « Responsable » et son regroupement nomment la personne, jamais son identifiant de compte', async () => {
    const withAssignee = (hit: (typeof HITS)[number], assignee: string) => ({
      ...hit,
      values: { ...hit.values, assignee },
    });
    stubApi({
      searchBody: {
        total: 2,
        totalCapped: false,
        hits: [
          withAssignee(HITS[0]!, 'u2'),
          withAssignee(HITS[1]!, 'd668eeb1-805d-453a-ad95-e0bb408aa7df'),
        ],
      },
    });
    const view = mount('/p/SAT1/t/SRS/tableau');
    const grid = await screen.findByRole('grid', { name: 'Exigences logicielles' });
    // u2 est un compte de l'organisation ; l'autre identifiant ne l'est pas
    expect(await within(grid).findByText('Bob')).toBeTruthy();
    expect(within(grid).getByText('Compte inconnu')).toBeTruthy();
    expect(within(grid).queryByText(/d668eeb1/)).toBeNull();
    expect(within(grid).queryByText('u2')).toBeNull();
    view.unmount();

    mount('/p/SAT1/t/SRS/tableau?groupe=assignee');
    const grouped = await screen.findByRole('treegrid', { name: 'Exigences logicielles' });
    expect(await within(grouped).findByRole('row', { name: /Bob, 1 lignes/ })).toBeTruthy();
    expect(within(grouped).queryByRole('row', { name: /d668eeb1/ })).toBeNull();
  });

  it('le regroupement ?groupe=status replie les lignes sous leur état', async () => {
    stubApi();
    mount('/p/SAT1/t/SRS/tableau?groupe=status');
    const grid = await screen.findByRole('treegrid', { name: 'Exigences logicielles' });
    expect(within(grid).getByRole('row', { name: /En revue, 1 lignes/ })).toBeTruthy();
    expect(within(grid).getByRole('row', { name: /Ouvert, 1 lignes/ })).toBeTruthy();
  });

  it('une ligne s’ouvre dans le tiroir (?ticket=) et le tri ?tri= part dans la requête', async () => {
    const calls = stubApi();
    mount('/p/SAT1/t/SRS/tableau?tri=-key');
    await waitFor(() => expect(calls.search.length).toBeGreaterThan(0));
    expect(calls.search.some((u) => decodeURIComponent(u).includes('ORDER BY key desc'))).toBe(
      true,
    );
    const row = await screen.findByText('SAT1-REQ-0042');
    await userEvent.setup().click(row);
    await waitFor(() => {
      const [path, query] = screen.getByTestId('where').textContent!.split('?');
      expect(path).toBe('/p/SAT1/t/SRS/tableau');
      const params = new URLSearchParams(query);
      expect(params.get('tri')).toBe('-key');
      expect(params.get('ticket')).toBe('SAT1-REQ-0042');
    });
  });

  it('une requête ATQL refusée (422) s’affiche en alerte avec le message du serveur', async () => {
    stubApi({ searchStatus: 422 });
    mount('/p/SAT1/t/SRS/tableau?atql=xyz%20%3D%201');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(T.table.invalid('').split(' : ')[0]!);
    expect(alert.textContent).toContain('champ inconnu');
  });

  it('« Enregistrer la vue » POST le filtre enregistré puis pose ?filtre=', async () => {
    const calls = stubApi();
    mount('/p/SAT1/t/SRS/tableau?atql=status%20%3D%20%22review%22');
    const save = await screen.findByRole('button', { name: T.filters.save });
    const user = userEvent.setup();
    await user.click(save);
    const dialog = await screen.findByRole('dialog', { name: T.filters.dialog.title });
    await user.type(within(dialog).getByLabelText(T.filters.dialog.name), 'Ma revue');
    await user.click(within(dialog).getByRole('button', { name: T.filters.dialog.save }));
    await waitFor(() => expect(calls.posts.length).toBe(1));
    expect(calls.posts[0]!.url).toBe('/v1/projects/SAT1/filters');
    expect(calls.posts[0]!.body).toMatchObject({
      name: 'Ma revue',
      query: 'status = "review"',
      trackerKey: 'SRS',
      view: 'tableau',
    });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('filtre=f2'));
  });

  it('une vue que le type du tracker n’a pas retombe sur tableau ; la vue board rend le board virtuel du tracker (L31)', async () => {
    stubApi();
    // le type bug n’a pas la vue arbre : repli sur tableau, requête conservée
    mount('/p/SAT1/t/SRS/arbre');
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/p/SAT1/t/SRS/tableau'),
    );
    const second = mount('/p/SAT1/t/SRS/board?atql=status%20%3D%20%22review%22');
    // la vue board rend le board virtuel : colonnes et cartes enrichies
    const grid = await screen.findByRole('group', { name: fr.board.gridLabel });
    const board = within(grid);
    expect(board.getByRole('region', { name: 'Ouvert' })).toBeTruthy();
    expect(board.getByRole('region', { name: 'En revue' })).toBeTruthy();
    expect(board.getByText('SAT1-REQ-0040')).toBeTruthy();
    expect(board.getByText('Passage en mode survie')).toBeTruthy();
    // enrichissements : lien suspect, MR avec pipeline, bloquée par, branche en échec
    expect(board.getByText('lien suspect')).toBeTruthy();
    expect(board.getByText(/MR !412/)).toBeTruthy();
    expect(board.getByText(/Bloquée par SAT1-REQ-0040/)).toBeTruthy();
    expect(board.getByText(/feature\/x/)).toBeTruthy();
    // limite WIP affichée
    expect(board.getByText('limite 2')).toBeTruthy();
    // l’adresse garde la vue et la requête
    expect(
      screen.getAllByTestId('where').some((w) => {
        const [path, query] = (w.textContent ?? '').split('?');
        return (
          path === '/p/SAT1/t/SRS/board' &&
          new URLSearchParams(query).get('atql') === 'status = "review"'
        );
      }),
    ).toBe(true);
    second.unmount();
  });

  it('axe : aucun défaut d’accessibilité sur la vue liste chargée', async () => {
    stubApi();
    const { container } = mount('/p/SAT1/t/SRS/tableau?groupe=status');
    await screen.findByText('SAT1-REQ-0042');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations, JSON.stringify(results.violations.map((v) => v.id))).toEqual([]);
  });

  it('un tracker inconnu dit « introuvable » avec une sortie vers l’index', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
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
        if (/^\/v1\/projects\/SAT1\/trackers\/XXX$/.test(url))
          return json(404, { error: 'absent' });
        return json(404, { error: 'inconnu' });
      }),
    );
    mount('/p/SAT1/t/XXX/tableau');
    expect(await screen.findByText(T.notFound.title)).toBeTruthy();
    expect(screen.getByRole('link', { name: T.notFound.back }).getAttribute('href')).toBe(
      '/p/SAT1/trackers',
    );
  });
});

/** Monte la vue avec le registre de raccourcis (pour A/T/L). */
function mountWithKeys(path: string) {
  return render(
    <SessionProvider>
      <TicketSequenceProvider>
        <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/p/:p/t/:tracker/:vue" element={<TrackerScreen />} />
            </Routes>
            <Where />
            {toasts}
          </MemoryRouter>
        </ShortcutsProvider>
      </TicketSequenceProvider>
    </SessionProvider>,
  );
}

const M = T.mass;

describe('actions de masse (L30)', () => {
  it('la barre apparaît à la sélection ; A/T/L ouvrent l’aperçu ; la croix efface la sélection', async () => {
    stubApi();
    const user = userEvent.setup();
    mountWithKeys('/p/SAT1/t/SRS/tableau');
    const box = await screen.findByRole('checkbox', {
      name: T.table.messages.selectRow('SAT1-REQ-0040'),
    });
    await user.click(box);
    const bar = await screen.findByRole('toolbar', { name: M.bar });
    expect(bar.textContent).toContain(M.count(1));
    // le compteur « n sélectionnées » est annoncé (région polie role="status" dans la barre, revue L30)
    expect(within(bar).getByRole('status').textContent).toContain(M.count(1));
    // T ouvre l'aperçu de transition : une modale dialog, pas alertdialog (revue L30)
    await user.keyboard('t');
    expect(await screen.findByRole('dialog', { name: M.dialog.transition(1) })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // A ouvre l'aperçu d'assignation
    await user.keyboard('a');
    expect(await screen.findByRole('dialog', { name: M.dialog.assign(1) })).toBeTruthy();
    await user.keyboard('{Escape}');
    // la croix efface la sélection et la barre part
    await user.click(screen.getByRole('button', { name: M.clear }));
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: M.bar })).toBeNull());
  });

  it('transition de masse : aperçu, POST par ticket, toast « Annuler » qui rejoue la transition inverse', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/t/SRS/tableau');
    await user.click(
      await screen.findByRole('checkbox', { name: T.table.messages.selectRow('SAT1-REQ-0040') }),
    );
    await user.click(await screen.findByRole('button', { name: new RegExp(M.transition) }));
    const dialog = await screen.findByRole('dialog', { name: M.dialog.transition(1) });
    // l'aperçu liste le ticket concerné et dit ce qui va se passer
    expect(within(dialog).getByText('SAT1-REQ-0040')).toBeTruthy();
    expect(dialog.textContent).toContain('Mettre en revue');
    await user.click(within(dialog).getByRole('button', { name: M.execute }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            /\/artifacts\/SAT1-REQ-0040\/transitions$/.test(w.url) &&
            (w.body as { name: string }).name === 'Mettre en revue' &&
            (w.body as { version: number }).version === 1,
        ),
      ).toBe(true),
    );
    // toast avec l'action « Annuler »
    const toast = await screen.findByText(M.doneTransition('Mettre en revue', 1));
    const undo = screen.getByRole('button', { name: M.undo });
    expect(toast).toBeTruthy();
    const before = calls.search.length;
    await user.click(undo);
    // l'annulation rejoue la transition inverse « Reprendre » (relecture de la version d'abord)
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            /\/transitions$/.test(w.url) &&
            (w.body as { name: string }).name === 'Reprendre',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(M.undone(1))).toBeTruthy();
    // la liste a été rechargée après l'action
    expect(calls.search.length).toBeGreaterThan(before);
  });

  it('assigner : PATCH du champ responsable, annulation qui remet l’ancienne valeur', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/t/SRS/tableau');
    await user.click(
      await screen.findByRole('checkbox', { name: T.table.messages.selectRow('SAT1-REQ-0042') }),
    );
    await user.click(await screen.findByRole('button', { name: new RegExp(M.assign) }));
    const dialog = await screen.findByRole('dialog', { name: M.dialog.assign(1) });
    const select = within(dialog).getByRole('button', { name: /Nouveau responsable/ });
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: 'Bob' }));
    await user.click(within(dialog).getByRole('button', { name: M.execute }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            /\/artifacts\/SAT1-REQ-0042$/.test(w.url) &&
            (w.body as { values: Record<string, unknown> }).values['assignee'] === 'u2' &&
            (w.body as { version: number }).version === 4,
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(M.doneAssign('Bob', 1))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: M.undo }));
    // annulation : l'ancienne valeur (null) est remise
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            (w.body as { values: Record<string, unknown> }).values['assignee'] === null,
        ),
      ).toBe(true),
    );
  });

  it('lier : POST d’un lien par ticket, annulation qui supprime les liens créés', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/t/SRS/tableau');
    await user.click(
      await screen.findByRole('checkbox', { name: T.table.messages.selectRow('SAT1-REQ-0040') }),
    );
    await user.click(await screen.findByRole('button', { name: new RegExp(M.link) }));
    const dialog = await screen.findByRole('dialog', { name: M.dialog.link(1) });
    // la cible se tape en clé entière
    await user.type(within(dialog).getByLabelText(M.linkTarget), 'SAT1-REQ-0042');
    await user.click(within(dialog).getByRole('button', { name: M.execute }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            /\/artifacts\/SAT1-REQ-0040\/links$/.test(w.url) &&
            (w.body as { to: string; type: string }).to === 'SAT1-REQ-0042' &&
            (w.body as { to: string; type: string }).type === 'blocks',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(M.doneLink('SAT1-REQ-0042', 1))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: M.undo }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'DELETE' && /\/links\/link-/.test(w.url))).toBe(
        true,
      ),
    );
  });

  it('déplacer : POST vers le sprint cible, annulation qui retire du sprint', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/t/SRS/tableau');
    await user.click(
      await screen.findByRole('checkbox', { name: T.table.messages.selectRow('SAT1-REQ-0040') }),
    );
    await user.click(await screen.findByRole('button', { name: new RegExp(M.move) }));
    const dialog = await screen.findByRole('dialog', { name: M.dialog.move(1) });
    const select = within(dialog).getByRole('button', { name: /Sprint cible/ });
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: 'Sprint 15' }));
    await user.click(within(dialog).getByRole('button', { name: M.execute }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            /\/sprints\/sp2\/items$/.test(w.url) &&
            (w.body as { artifact: string }).artifact === 'SAT1-REQ-0040',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(M.doneMove('Sprint 15', 1))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: M.undo }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'DELETE' && /\/sprints\/sp2\/items\/SAT1-REQ-0040$/.test(w.url),
        ),
      ).toBe(true),
    );
  });

  it('un refus 423 (verrou d’autrui) est nommé dans le toast, sans annulation proposée pour ce ticket', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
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
        if (/^\/v1\/projects\/SAT1\/trackers\/SRS$/.test(url)) return json(200, DEF);
        if (/^\/v1\/projects\/SAT1\/overview$/.test(url)) return json(200, { trackers: [] });
        if (url === '/v1/tracker-types') return json(200, []);
        if (/^\/v1\/projects\/SAT1\/filters/.test(url)) return json(200, FILTERS);
        if (/^\/v1\/projects\/SAT1\/members$/.test(url)) return json(200, []);
        if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+\/transitions$/.test(url) && method === 'POST')
          return json(423, {
            error: 'locked',
            message: 'Ticket verrouillé.',
            lock: {
              key: 'SAT1-REQ-0040',
              holder: 'u9',
              holderName: 'Zoé',
              since: '',
              expiresAt: '',
            },
          });
        if (/^\/v1\/projects\/SAT1\/search\?/.test(url))
          return json(200, { total: HITS.length, totalCapped: false, hits: HITS });
        return json(404, { error: 'inconnu' });
      }),
    );
    const user = userEvent.setup();
    mount('/p/SAT1/t/SRS/tableau');
    await user.click(
      await screen.findByRole('checkbox', { name: T.table.messages.selectRow('SAT1-REQ-0040') }),
    );
    await user.click(await screen.findByRole('button', { name: new RegExp(M.transition) }));
    const dialog = await screen.findByRole('dialog', { name: M.dialog.transition(1) });
    await user.click(within(dialog).getByRole('button', { name: M.execute }));
    // le refus est nommé dans le toast, sans action « Annuler »
    const locked = M.lockedBy('Zoé').replace(/[()]/g, (c) => '\\' + c);
    expect(await screen.findByText(new RegExp(locked))).toBeTruthy();
    expect(screen.queryByRole('button', { name: M.undo })).toBeNull();
  });
});

describe('puces L30 de la revue L29', () => {
  it('l’alias ?v= est purgé même quand ?filtre= est déjà présent (l’alias perd)', async () => {
    stubApi();
    mount('/p/SAT1/t/SRS/tableau?v=f1&filtre=f2');
    await waitFor(() => {
      const text = screen.getByTestId('where').textContent ?? '';
      expect(text).toContain('filtre=f2');
      expect(text).not.toMatch(/[?&]v=/);
    });
  });

  it('un resync du flux SSE qui change la liste est annoncé dans une région role="status"', async () => {
    let body: unknown = { total: HITS.length, totalCapped: false, hits: HITS };
    vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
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
        if (/^\/v1\/projects\/SAT1\/trackers\/SRS$/.test(url)) return json(200, DEF);
        if (/^\/v1\/projects\/SAT1\/overview$/.test(url)) return json(200, { trackers: [] });
        if (url === '/v1/tracker-types') return json(200, []);
        if (/^\/v1\/projects\/SAT1\/filters/.test(url)) return json(200, FILTERS);
        if (/^\/v1\/projects\/SAT1\/search\?/.test(url)) return json(200, body);
        return json(404, { error: 'inconnu' });
      }),
    );
    mount('/p/SAT1/t/SRS/tableau');
    await screen.findByText('SAT1-REQ-0042');
    const status = document.querySelector('.ath-tracker > span[role="status"]') as HTMLElement;
    expect(status.textContent).toBe('');
    // la liste change, puis le flux resynchronise : la requête est rejouée et l'annonce est faite
    body = {
      total: HITS.length,
      totalCapped: false,
      hits: HITS.map((h) => ({ ...h, version: h.version + 1 })),
    };
    const source = FakeSource.all[FakeSource.all.length - 1]!;
    // une coupure (error sans données) puis le premier message réel : le flux remet `resync` et la liste est rejouée
    act(() => {
      source.emit('error', undefined);
      source.emit('heartbeat', '{}');
    });
    await waitFor(() => expect(status.textContent).toBe(T.liveUpdated));
  });
});

describe('vue par défaut du tracker (L85)', () => {
  const PM = ['athena-pm', 'athena-team-member'];
  const WITH_DEFAULT: SavedFilterRow[] = [
    FILTERS[0]!,
    { ...FILTERS[0]!, id: 'f3', name: 'Ouvertes', query: 'status = "open"', isDefault: true },
    FILTERS[1]!,
  ];

  it('chef de projet : une vue partagée devient la vue par défaut, l’aperçu nomme celle qu’elle remplace ; PATCH { isDefault: true }', async () => {
    const calls = stubApi({ roles: PM, filters: WITH_DEFAULT });
    mount('/p/SAT1/t/SRS/tableau?filtre=f1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: T.filters.makeDefault }));
    const dialog = await screen.findByRole('dialog', {
      name: T.filters.defaultDialog.setTitle('Mes exigences en revue'),
    });
    expect(within(dialog).getByRole('status').textContent).toBe(
      T.filters.defaultDialog.setPreview('Mes exigences en revue', 'SRS', 'Ouvertes'),
    );
    await user.click(within(dialog).getByRole('button', { name: T.filters.defaultDialog.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        { method: 'PATCH', url: '/v1/projects/SAT1/filters/f1', body: { isDefault: true } },
      ]),
    );
    expect(
      await screen.findByText(T.filters.defaultSetToast('Mes exigences en revue')),
    ).toBeTruthy();
  });

  it('la vue par défaut ouverte se retire : l’aperçu dit que la liste s’ouvrira sans filtre ; PATCH { isDefault: false }', async () => {
    const calls = stubApi({ roles: PM, filters: WITH_DEFAULT });
    mount('/p/SAT1/t/SRS/tableau?filtre=f3');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: T.filters.unsetDefault }));
    const dialog = await screen.findByRole('dialog', {
      name: T.filters.defaultDialog.unsetTitle('Ouvertes'),
    });
    expect(within(dialog).getByRole('status').textContent).toBe(
      T.filters.defaultDialog.unsetPreview('SRS'),
    );
    await user.click(within(dialog).getByRole('button', { name: T.filters.defaultDialog.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        { method: 'PATCH', url: '/v1/projects/SAT1/filters/f3', body: { isDefault: false } },
      ]),
    );
  });

  it('rien à définir sur une vue privée (l’API veut une vue partagée), ni pour un membre d’équipe', async () => {
    stubApi({ roles: PM, filters: WITH_DEFAULT });
    const pm = mount('/p/SAT1/t/SRS/tableau?filtre=f2');
    expect(await screen.findByRole('button', { name: T.filters.delete })).toBeTruthy();
    // la session (rôles) est lue : le bouton n’apparaîtra pas plus tard
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: T.filters.makeDefault })).toBeNull();
    pm.unmount();
    stubApi({ filters: WITH_DEFAULT });
    mount('/p/SAT1/t/SRS/tableau?filtre=f1');
    expect(await screen.findByRole('button', { name: T.filters.delete })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: T.filters.makeDefault })).toBeNull();
  });
});
