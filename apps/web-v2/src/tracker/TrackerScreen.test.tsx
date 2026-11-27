// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { TicketSequenceProvider } from '../shell/drawer/sequence';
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
  ],
  statuses: [
    { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
    { id: 's2', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
  ],
  transitions: [],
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
];

interface Calls {
  search: string[];
  posts: { url: string; body: unknown }[];
}

/** Simule l'API de la vue du tracker ; `searchResult` peut être changé entre les appels. */
function stubApi(options: { searchStatus?: number; searchBody?: unknown } = {}) {
  const calls: Calls = { search: [], posts: [] };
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
        return json(200, FILTERS);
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

function mount(path: string) {
  return render(
    <SessionProvider>
      <TicketSequenceProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/p/:p/t/:tracker/:vue" element={<TrackerScreen />} />
          </Routes>
          <Where />
        </MemoryRouter>
      </TicketSequenceProvider>
    </SessionProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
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

  it('une vue que le type du tracker n’a pas retombe sur tableau ; une vue connue dit qu’elle arrive', async () => {
    stubApi();
    mount('/p/SAT1/t/SRS/arbre');
    // le type bug n’a pas la vue arbre : repli sur tableau, requête conservée
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/p/SAT1/t/SRS/tableau'),
    );
    const second = mount('/p/SAT1/t/SRS/board?atql=status%20%3D%20%22review%22');
    expect(await screen.findByText(T.views.later(T.views.board))).toBeTruthy();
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
