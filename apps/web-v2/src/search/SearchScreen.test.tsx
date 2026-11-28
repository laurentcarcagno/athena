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
import { SearchScreen } from './SearchScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.search;

const HITS = [
  {
    key: 'ARI-BUG-0001',
    project: 'ARI',
    tracker: 'BUG',
    title: 'Crash au démarrage',
    status: 'open',
    statusName: 'Ouvert',
    statusColor: 'blue',
    category: 'todo',
    values: { title: 'Crash au démarrage' },
    version: 3,
    updatedAt: '2026-11-24T10:00:00.000Z',
  },
  {
    key: 'NOVA-TSK-0007',
    project: 'NOVA',
    tracker: 'TSK',
    title: 'Reprise après watchdog',
    status: 'review',
    statusName: 'En revue',
    statusColor: 'yellow',
    category: 'doing',
    values: { title: 'Reprise après watchdog' },
    version: 1,
    updatedAt: '2026-11-23T10:00:00.000Z',
  },
];

const SAVED = [
  {
    id: 's1',
    name: 'Mes ouverts',
    query: 'status = "open" ORDER BY updated desc',
    projects: ['ARI'],
  },
];

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API de l'écran Recherche : recherche globale ou du projet, facettes, recherches enregistrées, périmètre. */
function stubApi(options: { invalidQuery?: string } = {}) {
  const calls: Calls = { urls: [], writes: [] };
  const saved = SAVED.map((s) => ({ ...s, projects: [...s.projects] }));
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
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/projects/ARI/trackers')
        return json(200, [{ key: 'BUG', name: 'Bugs', typeKey: 'bug', category: 'development' }]);
      if (url === '/v1/projects/ARI/trackers/BUG')
        return json(200, {
          key: 'BUG',
          name: 'Bugs',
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
          statuses: [{ id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' }],
          transitions: [],
        });
      if (url.startsWith('/v1/search/facets'))
        return json(200, {
          field: 'status',
          total: 12,
          buckets: [
            { value: 'open', label: 'Ouvert', count: 7 },
            { value: 'review', label: 'En revue', count: 5 },
          ],
          others: 0,
        });
      if (url === '/v1/searches' || url.startsWith('/v1/searches?')) {
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          const created = { id: `s${saved.length + 1}`, ...(body as object) };
          saved.push(created as (typeof SAVED)[number]);
          return json(201, created);
        }
        return json(200, saved);
      }
      const del = /^\/v1\/searches\/([^/]+)$/.exec(url);
      if (del && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        const at = saved.findIndex((s) => s.id === del[1]);
        if (at >= 0) saved.splice(at, 1);
        return new Response(null, { status: 204 });
      }
      if (url.startsWith('/v1/search?') || url.startsWith('/v1/projects/ARI/search?')) {
        const q = new URL(`http://x${url}`).searchParams.get('q') ?? '';
        if (options.invalidQuery && q.includes(options.invalidQuery))
          return json(422, {
            statusCode: 422,
            message: 'Opérateur attendu (position 5)',
            details: [],
          });
        return json(200, { total: HITS.length, totalCapped: false, hits: HITS });
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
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

function mount(path: string) {
  return render(
    <SessionProvider>
      <TicketSequenceProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/recherche" element={<SearchScreen />} />
            <Route path="/p/:p/recherche" element={<SearchScreen />} />
          </Routes>
          <Where />
          {toasts}
        </MemoryRouter>
      </TicketSequenceProvider>
    </SessionProvider>,
  );
}

const where = () => screen.getByTestId('where').textContent ?? '';

/** L'adresse affichée avec les paramètres décodés (`+` et `%xx` défaits), pour comparer lisiblement. */
const plainWhere = (): string => {
  const raw = where();
  const [path = '', query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  const parts: string[] = [];
  for (const [key, value] of params) parts.push(`${key}=${value}`);
  return parts.length > 0 ? `${path}?${parts.join('&')}` : path;
};

beforeEach(() => {
  localStorage.clear();
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('écran Recherche (L34)', () => {
  it('recherche globale : titre, liste dense avec projet/tracker/état, résumé et p95 en pied', async () => {
    const calls = stubApi();
    mount('/recherche');
    expect(await screen.findByRole('heading', { level: 1, name: 'Recherche' })).toBeTruthy();
    expect(screen.getByText(T.scope.all)).toBeTruthy();
    // la recherche part sur /v1/search, vide au départ
    await waitFor(() => expect(calls.urls.some((u) => u.startsWith('GET /v1/search?'))).toBe(true));
    // lignes du tableau
    const table = await screen.findByRole('grid', { name: T.table.label });
    expect(within(table).getByText('ARI-BUG-0001')).toBeTruthy();
    expect(within(table).getByText('NOVA-TSK-0007')).toBeTruthy();
    expect(within(table).getByText('Crash au démarrage')).toBeTruthy();
    expect(within(table).getByText('En revue')).toBeTruthy();
    // pied : résumé et mesure p95
    expect(screen.getByText(T.table.summary(2, 2, false))).toBeTruthy();
    expect(screen.getByText(/p95 \d+ ms/)).toBeTruthy();
    // facettes lues
    await waitFor(() =>
      expect(calls.urls.some((u) => u.startsWith('GET /v1/search/facets?'))).toBe(true),
    );
    expect(await screen.findByRole('button', { name: T.facets.add('Ouvert', 7) })).toBeTruthy();
  });

  it('texte libre : la saisie part en `?q=` et la requête ATQL composée cherche clé, titre et plein texte', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/recherche');
    const input = await screen.findByLabelText(T.input.textLabel);
    await user.type(input, 'watchdog');
    await user.click(screen.getByRole('button', { name: T.input.run }));
    await waitFor(() => expect(where()).toBe('/recherche?q=watchdog'));
    await waitFor(() =>
      expect(
        calls.urls.some((u) =>
          decodeURIComponent(u).includes(
            'key ~ "watchdog" OR title ~ "watchdog" OR text ~ "watchdog"',
          ),
        ),
      ).toBe(true),
    );
  });

  it('ATQL : auto-complétion (liste + Entrée insère), soumission en `?atql=`, erreur 422 précise avec position', async () => {
    const calls = stubApi({ invalidQuery: 'zzz' });
    const user = userEvent.setup();
    mount('/recherche?atql=');
    const input = (await screen.findByLabelText(T.input.atqlLabel)) as HTMLInputElement;
    // auto-complétion : « sta » propose le champ État, Entrée l'insère
    await user.click(input);
    await user.type(input, 'sta');
    const listbox = await screen.findByRole('listbox');
    expect(
      within(listbox).getByRole('option', { name: T.input.applySuggestion('État') }),
    ).toBeTruthy();
    await user.keyboard('{Enter}');
    expect(input.value).toBe('status');
    // soumission en ?atql=
    await user.click(screen.getByRole('button', { name: T.input.run }));
    await waitFor(() => expect(where()).toBe('/recherche?atql=status'));
    await waitFor(() =>
      expect(calls.urls.some((u) => decodeURIComponent(u).includes('q=status'))).toBe(true),
    );
    // erreur 422 : alerte avec le message du serveur et la position
    await user.clear(input);
    await user.type(input, 'zzz =');
    await user.click(screen.getByRole('button', { name: T.input.run }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Opérateur attendu (position 5)');
    expect(alert.textContent).toContain(T.input.invalidAt(5));
  });

  it('facette : un clic pose la clause dans `?atql=` et relance la recherche', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/recherche');
    const bucket = await screen.findByRole('button', { name: T.facets.add('Ouvert', 7) });
    await user.click(bucket);
    await waitFor(() => expect(plainWhere()).toBe('/recherche?atql=status = open'));
    await waitFor(() =>
      expect(calls.urls.some((u) => decodeURIComponent(u).includes('q=status = open'))).toBe(true),
    );
    // la facette active est marquée
    expect(await screen.findByRole('button', { name: T.facets.remove('Ouvert') })).toBeTruthy();
  });

  it('recherches enregistrées : `?filtre=` applique la requête (atql + tri + périmètre), enregistrer écrit, supprimer confirme', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/recherche?filtre=s1');
    // la recherche enregistrée s'éclate en forme canonique
    await waitFor(() =>
      expect(plainWhere()).toBe('/recherche?filtre=s1&atql=status = "open"&tri=-updated'),
    );
    // la requête envoyée porte le ORDER BY et le périmètre du projet ARI
    await waitFor(() =>
      expect(
        calls.urls.some(
          (u) =>
            decodeURIComponent(u).includes('q=status = "open" ORDER BY updated desc') &&
            u.includes('project=ARI'),
        ),
      ).toBe(true),
    );
    // enregistrer : POST /v1/searches avec la requête courante
    await user.click(screen.getByRole('button', { name: T.saved.save }));
    const dialog = await screen.findByRole('dialog', { name: T.saved.dialog.title });
    const nameField = within(dialog).getByLabelText(T.saved.dialog.name);
    await user.clear(nameField);
    await user.type(nameField, 'Ma recherche');
    await user.click(within(dialog).getByRole('button', { name: T.saved.dialog.save }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/searches')).toBe(true),
    );
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/searches');
    expect(post?.body).toMatchObject({
      name: 'Ma recherche',
      query: 'status = "open" ORDER BY updated desc',
      projects: ['ARI'],
    });
    await waitFor(() => expect(where()).toContain('filtre=s2'));
    // supprimer : modale de confirmation puis DELETE (la recherche enregistr�e courante est � Ma recherche �)
    await user.click(screen.getByRole('button', { name: T.saved.delete }));
    const confirm = await screen.findByRole('alertdialog', {
      name: T.saved.deleteTitle('Ma recherche'),
    });
    await user.click(within(confirm).getByRole('button', { name: T.saved.delete }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'DELETE' && w.url === '/v1/searches/s2')).toBe(
        true,
      ),
    );
    await waitFor(() => expect(where()).not.toContain('filtre='));
  });

  it('recherche du projet : préfiltrée par le projet (Core_search), périmètre de l’auto-complétion lu', async () => {
    const calls = stubApi();
    mount('/p/ARI/recherche');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Recherche du projet' }),
    ).toBeTruthy();
    expect(screen.getByText(T.scope.project('ARI'))).toBeTruthy();
    await waitFor(() =>
      expect(calls.urls.some((u) => u.startsWith('GET /v1/projects/ARI/search?'))).toBe(true),
    );
    // facettes bornées au projet
    await waitFor(() =>
      expect(
        calls.urls.some((u) => u.startsWith('GET /v1/search/facets?') && u.includes('project=ARI')),
      ).toBe(true),
    );
    // périmètre : trackers du projet puis définitions (champs proposés)
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/trackers')).toBe(true),
    );
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/trackers/BUG')).toBe(true),
    );
    expect(await screen.findByText('ARI-BUG-0001')).toBeTruthy();
  });

  it('une ligne s’ouvre dans le tiroir (`?ticket=`)', async () => {
    stubApi();
    const user = userEvent.setup();
    mount('/recherche');
    const row = await screen.findByText('ARI-BUG-0001');
    await user.click(row);
    await waitFor(() => expect(where()).toBe('/recherche?ticket=ARI-BUG-0001'));
  });

  it('état vide quand aucun ticket ne correspond', async () => {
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
        if (url === '/v1/projects') return json(200, []);
        if (url.startsWith('/v1/search/facets'))
          return json(200, { field: 'status', total: 0, buckets: [], others: 0 });
        if (url === '/v1/searches') return json(200, []);
        if (url.startsWith('/v1/search?'))
          return json(200, { total: 0, totalCapped: false, hits: [] });
        return json(404, { error: 'inconnu' });
      }),
    );
    mount('/recherche?q=rien');
    expect(await screen.findByText(T.table.emptyFiltered)).toBeTruthy();
    expect(screen.getByRole('button', { name: T.table.reset })).toBeTruthy();
  });

  it('axe : aucune violation sur l’écran prêt', async () => {
    stubApi();
    const { container } = mount('/recherche');
    await screen.findByText('ARI-BUG-0001');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
