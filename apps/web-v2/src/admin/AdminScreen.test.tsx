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
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { AdminScreen } from './AdminScreen';
import type { Template, TemplateDefault } from './admin-model';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.admin.templates;
const E = T.editor;

const BASE_TEMPLATES: Template[] = [
  {
    key: 'home-essentiel',
    type: 'home',
    name: 'Essentiel',
    description: 'Point de départ',
    roles: ['athena-team-member'],
    natures: [],
    projectRoles: [],
    tabs: [
      {
        name: 'Mon travail',
        widgets: [
          {
            kind: 'search',
            title: 'Mes tickets',
            query: 'assignee = currentUser() ORDER BY dueDate',
          },
          { kind: 'approvals' },
        ],
      },
    ],
    builtin: true,
    hidden: false,
    derivedFrom: null,
  },
  {
    key: 'home-pmo',
    type: 'home',
    name: 'PMO',
    description: '',
    roles: ['athena-pmo'],
    natures: [],
    projectRoles: [],
    tabs: [{ name: 'Portefeuilles', widgets: [{ kind: 'portfolio-tiles', repeat: 'portfolio' }] }],
    builtin: true,
    hidden: true,
    derivedFrom: null,
  },
  {
    key: 'project-chef',
    type: 'project',
    name: 'Chef du projet',
    description: 'Piloter',
    roles: ['athena-admin', 'athena-pm'],
    natures: [],
    projectRoles: ['manager'],
    tabs: [{ name: 'Synthèse', widgets: [{ kind: 'health' }] }],
    builtin: true,
    hidden: false,
    derivedFrom: null,
  },
  {
    key: 'mon-gabarit',
    type: 'home',
    name: 'Mon gabarit',
    description: '',
    roles: ['athena-pm'],
    natures: [],
    projectRoles: [],
    tabs: [{ name: 'Principal', widgets: [] }],
    builtin: false,
    hidden: false,
    derivedFrom: 'home-essentiel',
  },
];

const PREVIEWS: Record<string, unknown> = {
  'home-essentiel': {
    scope: '',
    truncated: 0,
    tabs: [
      {
        name: 'Mon travail',
        widgets: [
          {
            id: 'c1-1',
            kind: 'search',
            title: 'Mes tickets',
            query: 'assignee = currentUser()',
            x: 0,
            y: 0,
            w: 6,
            h: 3,
          },
          { id: 'c1-2', kind: 'approvals', x: 6, y: 0, w: 6, h: 3 },
        ],
      },
    ],
  },
  'project-chef': {
    scope: 'ARI',
    truncated: 1,
    tabs: [
      {
        name: 'Synthèse',
        widgets: [
          { id: 'c1-1', kind: 'health', x: 0, y: 0, w: 6, h: 3, project: 'ARI', projects: ['ARI'] },
        ],
      },
    ],
  },
};

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API de l'administration des gabarits (migration 094) : liste, défauts, écritures, aperçu, projets. */
function stubApi(options: { failList?: boolean } = {}) {
  const calls: Calls = { urls: [], writes: [] };
  let templates = BASE_TEMPLATES.map((t) => ({ ...t, tabs: t.tabs.map((x) => ({ ...x })) }));
  let defaults: TemplateDefault[] = [
    { type: 'home', role: 'athena-team-member', templateKey: 'home-essentiel' },
  ];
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
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/me/dashboard/portfolios')
        return json(200, { portfolios: [{ key: 'spatial', name: 'Spatial', projects: ['ARI'] }] });
      if (url.startsWith('/v1/search/facets'))
        return json(200, { field: 'status', total: 0, buckets: [], others: 0 });
      if (url.startsWith('/v1/search')) return json(200, { total: 0, hits: [] });
      if (url.startsWith('/v1/me/approvals')) return json(200, { items: [] });
      if (url.startsWith('/v1/me/notifications')) return json(200, { unread: 0, items: [] });
      if (url.startsWith('/v1/me/pins')) return json(200, { favorites: [], recents: [] });

      if (url === '/v1/dashboard-templates') {
        if (method === 'GET') {
          if (options.failList) return json(500, { error: 'panne', message: 'panne serveur' });
          return json(200, { templates, defaults });
        }
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          const b = body as { name: string; type: Template['type'] };
          const made: Template = {
            key: `t-${templates.length + 1}`,
            type: b.type,
            name: b.name,
            description: (body as { description?: string }).description ?? '',
            roles: (body as { roles: string[] }).roles,
            natures: (body as { natures: string[] }).natures,
            projectRoles: (body as { projectRoles: string[] }).projectRoles,
            tabs: (body as { tabs: Template['tabs'] }).tabs,
            builtin: false,
            hidden: false,
            derivedFrom: null,
          };
          templates = [...templates, made];
          return json(201, made);
        }
      }
      let m = /^\/v1\/dashboard-templates\/([^/]+)\/duplicate$/.exec(url);
      if (m && method === 'POST') {
        calls.writes.push({ method, url, body });
        const source = templates.find((t) => t.key === m![1])!;
        const made: Template = {
          ...source,
          key: `${source.key}-copie`,
          name: ((body as { name?: string })?.name ?? `${source.name} (copie)`).slice(0, 100),
          builtin: false,
          hidden: false,
          derivedFrom: source.key,
          tabs: source.tabs.map((x) => ({ ...x, widgets: x.widgets.map((w) => ({ ...w })) })),
        };
        templates = [...templates, made];
        return json(201, made);
      }
      m = /^\/v1\/dashboard-templates\/([^/]+)\/hidden$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        templates = templates.map((t) =>
          t.key === m![1] ? { ...t, hidden: (body as { hidden: boolean }).hidden } : t,
        );
        return json(
          200,
          templates.find((t) => t.key === m![1]),
        );
      }
      m = /^\/v1\/dashboard-templates\/([^/]+)\/preview$/.exec(url);
      if (m && method === 'POST') {
        calls.writes.push({ method, url, body });
        const key = m[1]!;
        if (!(key in PREVIEWS)) return json(404, { error: 'notFound', message: `Gabarit ${key}` });
        return json(200, PREVIEWS[key]);
      }
      m = /^\/v1\/dashboard-templates\/defaults\/([^/]+)\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        const [, type, role] = m;
        const key = (body as { template: string }).template;
        const tpl = templates.find((t) => t.key === key);
        if (!tpl || tpl.type !== type)
          return json(422, {
            error: 'validation',
            message: 'type',
            details: ['Le type ne convient pas'],
          });
        if (tpl.hidden || !tpl.roles.includes(role!))
          return json(422, {
            error: 'validation',
            message: 'refus',
            details: ['Le gabarit ne cible pas ce rôle'],
          });
        defaults = [
          ...defaults.filter((d) => !(d.type === type && d.role === role)),
          { type: type as TemplateDefault['type'], role: role!, templateKey: key },
        ];
        return json(200, { defaults });
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        defaults = defaults.filter((d) => !(d.type === m![1] && d.role === m![2]));
        return new Response(null, { status: 204 });
      }
      // L82 : le catalogue des cartes posables pour les rôles choisis (le rôle QA ne voit pas la vélocité)
      if (url.startsWith('/v1/dashboard-templates/catalog?')) {
        const roles = new URLSearchParams(url.split('?')[1]).get('roles') ?? '';
        return json(200, {
          kinds: [
            { kind: 'mentions', size: 'S' },
            ...(roles.includes('athena-qa') ? [] : [{ kind: 'velocity', size: 'M' }]),
            { kind: 'activity', size: 'M' },
          ],
        });
      }
      m = /^\/v1\/dashboard-templates\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        templates = templates.map((t) => (t.key === m![1] ? { ...t, ...(body as object) } : t));
        return json(
          200,
          templates.find((t) => t.key === m![1]),
        );
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        templates = templates.filter((t) => t.key !== m![1]);
        defaults = defaults.filter((d) => d.templateKey !== m![1]);
        return new Response(null, { status: 204 });
      }
      if (m && method === 'GET') return json(200, templates.find((t) => t.key === m![1]) ?? null);
      return json(404, { error: 'inconnu', message: url });
    }),
  );
  return calls;
}

/** Le flux SSE simulé. */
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

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

const toasts = (
  <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
);

const shell: ShellState = {
  roles: rolesOf(['athena-admin']),
  features: { status: 'ready', features: {} },
  readableFeatures: true,
  project: null,
  reloadProject: () => undefined,
  reloadFeatures: () => undefined,
  navigate: () => undefined,
};

function mount(path: string) {
  return render(
    <ShellContext.Provider value={shell}>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/admin" element={<AdminScreen />} />
            <Route path="/admin/:s" element={<AdminScreen />} />
          </Routes>
          <Where />
          {toasts}
        </MemoryRouter>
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

const SECTION = '/admin/gabarits-de-tableau-de-bord';

describe('écran Administration, section Gabarits de tableau de bord (L40)', () => {
  it('liste dense (M-Liste) : navigation de section, tableau des gabarits, filtres dans l’adresse', async () => {
    const calls = stubApi();
    mount(SECTION);
    expect(await screen.findByRole('heading', { level: 1, name: 'Administration' })).toBeTruthy();
    // la navigation de section liste les 16 sections du contrat, la courante marquée
    const nav = screen.getByRole('navigation', { name: fr.admin.navLabel });
    expect(within(nav).getAllByRole('link')).toHaveLength(16);
    expect(
      within(nav).getByRole('link', { name: 'Gabarits de tableau de bord', current: 'page' }),
    ).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 2, name: T.title })).toBeTruthy();
    const table = await screen.findByRole('grid', { name: T.table.label });
    // les 4 gabarits simulés : livrés, masqué, d’organisation (copie de…)
    for (const name of ['Essentiel', 'PMO', 'Chef du projet', 'Mon gabarit'])
      expect(within(table).getAllByText(name).length).toBeGreaterThan(0);
    expect(within(table).getByText('Masqué')).toBeTruthy();
    expect(within(table).getAllByText('Livré').length).toBeGreaterThan(0);
    expect(within(table).getByText('Organisation')).toBeTruthy();
    expect(within(table).getByText(T.row.derived('home-essentiel'))).toBeTruthy();
    expect(screen.getByText(T.table.summary(4, 4))).toBeTruthy();
    // lecture de la liste
    expect(calls.urls).toContain('GET /v1/dashboard-templates');
  });

  it('filtres `?type=`, `?q=`, `?masque=1` : puces et lignes filtrées', async () => {
    stubApi();
    const first = mount(`${SECTION}?type=home&q=pmo`);
    expect(await screen.findByRole('grid', { name: T.table.label })).toBeTruthy();
    expect(screen.getByText(T.filters.chipType('Mon travail'))).toBeTruthy();
    expect(screen.getByText(T.filters.chipQuery('pmo'))).toBeTruthy();
    const table = screen.getByRole('grid', { name: T.table.label });
    expect(within(table).getAllByText('PMO').length).toBeGreaterThan(0);
    expect(within(table).queryAllByText('Essentiel')).toHaveLength(0);
    expect(screen.getByText(T.table.summary(1, 4))).toBeTruthy();
    first.unmount();
    // `?masque=1` ne montre que le masqué
    mount(`${SECTION}?masque=1`);
    const table2 = await screen.findByRole('grid', { name: T.table.label });
    expect(within(table2).getAllByText('PMO').length).toBeGreaterThan(0);
    expect(within(table2).queryAllByText('Essentiel')).toHaveLength(0);
    expect(screen.getByText(T.table.summary(1, 4))).toBeTruthy();
  });

  it('une ligne s’ouvre en aperçu (`?apercu=`) ; aperçu M-Bento résolu par POST …/preview, cartes rendues', async () => {
    const calls = stubApi();
    mount(SECTION);
    const table = await screen.findByRole('grid', { name: T.table.label });
    await userEvent.click(within(table).getByText('Essentiel'));
    expect(where()).toContain('?apercu=home-essentiel');
    // l'aperçu est résolu (POST consigné) et les cartes du gabarit sont rendues, nommées, avec leur lien source
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/dashboard-templates/home-essentiel/preview',
        ),
      ).toBe(true),
    );
    expect(await screen.findByRole('heading', { name: T.preview.title('Essentiel') })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Mes tickets' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: fr.dashboard.kinds['approvals']! })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Mes tickets' })).toBeTruthy();
    // fermeture de l'aperçu : retour à la liste
    await userEvent.click(screen.getByRole('button', { name: T.preview.closeLabel('Essentiel') }));
    expect(where()).not.toContain('apercu');
    expect(await screen.findByRole('grid', { name: T.table.label })).toBeTruthy();
  });

  it('aperçu d’un gabarit de projet sans cible : invite à choisir un projet, aucun POST', async () => {
    const calls = stubApi();
    mount(`${SECTION}?apercu=project-chef`);
    expect(
      await screen.findByRole('heading', { name: T.preview.title('Chef du projet') }),
    ).toBeTruthy();
    expect(screen.getByText(T.preview.needProject)).toBeTruthy();
    // le sélecteur de projet est posé (bouton du Select, nommé par son placeholder)
    expect(screen.getByRole('button', { name: /Choisissez un projet/ })).toBeTruthy();
    expect(screen.getByText(T.preview.projectLabel)).toBeTruthy();
    expect(calls.writes.some((w) => w.url.includes('/preview'))).toBe(false);
  });

  const rowOf = (table: HTMLElement, name: string) =>
    within(table).getAllByText(name)[0]!.closest('[role="row"]') as HTMLElement;

  it('menu d’une ligne : Dupliquer (POST consigné)', async () => {
    const calls = stubApi();
    mount(SECTION);
    const table = await screen.findByRole('grid', { name: T.table.label });
    await userEvent.click(
      within(rowOf(table, 'Essentiel')).getByRole('button', { name: T.actions.menu('Essentiel') }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: T.actions.duplicate('Essentiel') }),
    );
    const dialog = await screen.findByRole('dialog', { name: T.duplicate.title });
    await userEvent.clear(within(dialog).getByLabelText(T.duplicate.name));
    await userEvent.type(within(dialog).getByLabelText(T.duplicate.name), 'Copie Essentiel');
    await userEvent.click(within(dialog).getByRole('button', { name: T.duplicate.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/dashboard-templates/home-essentiel/duplicate' &&
            (w.body as { name: string }).name === 'Copie Essentiel',
        ),
      ).toBe(true),
    );
  });

  it('menu d’une ligne : Réafficher un gabarit livré masqué (PUT …/hidden consigné)', async () => {
    const calls = stubApi();
    mount(SECTION);
    const table = await screen.findByRole('grid', { name: T.table.label });
    // PMO est masqué au départ : le menu propose « Réafficher »
    await userEvent.click(
      within(rowOf(table, 'PMO')).getByRole('button', { name: T.actions.menu('PMO') }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: T.actions.show('PMO') }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PUT' &&
            w.url === '/v1/dashboard-templates/home-pmo/hidden' &&
            (w.body as { hidden: boolean }).hidden === false,
        ),
      ).toBe(true),
    );
  });

  it('menu d’une ligne : Supprimer un gabarit d’organisation (DELETE, confirmation)', async () => {
    const calls = stubApi();
    mount(SECTION);
    const table = await screen.findByRole('grid', { name: T.table.label });
    await userEvent.click(
      within(rowOf(table, 'Mon gabarit')).getByRole('button', {
        name: T.actions.menu('Mon gabarit'),
      }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: T.actions.remove('Mon gabarit') }),
    );
    const confirm = await screen.findByRole('alertdialog', { name: T.remove.title('Mon gabarit') });
    await userEvent.click(within(confirm).getByRole('button', { name: T.remove.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'DELETE' && w.url === '/v1/dashboard-templates/mon-gabarit',
        ),
      ).toBe(true),
    );
  });

  it('L82 : « Modifier » un gabarit d’organisation — relu, renommé, carte du catalogue ajoutée, onglet ajouté, aperçu, PUT', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount(SECTION);
    const table = await screen.findByRole('grid', { name: T.table.label });
    // un gabarit livré ne se modifie pas : pas d’entrée « Modifier »
    await user.click(
      within(rowOf(table, 'Essentiel')).getByRole('button', { name: T.actions.menu('Essentiel') }),
    );
    expect(
      await screen.findByRole('menuitem', { name: T.actions.preview('Essentiel') }),
    ).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: T.actions.edit('Essentiel') })).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(
      within(rowOf(table, 'Mon gabarit')).getByRole('button', {
        name: T.actions.menu('Mon gabarit'),
      }),
    );
    await user.click(await screen.findByRole('menuitem', { name: T.actions.edit('Mon gabarit') }));
    const dialog = await screen.findByRole('dialog', { name: E.title('Mon gabarit') });
    expect(calls.urls).toContain('GET /v1/dashboard-templates/mon-gabarit');
    expect(within(dialog).getByText(E.unchanged)).toBeTruthy();
    const name = within(dialog).getByRole('textbox', { name: E.name });
    await user.clear(name);
    await user.type(name, 'Pilotage');

    // une carte du catalogue dans l’onglet « Principal »
    const tab = within(dialog).getByRole('group', { name: E.tabLegend(1, 'Principal') });
    await waitFor(() =>
      expect(
        within(tab)
          .getByRole('button', { name: new RegExp(E.addCardLabel('Principal')) })
          .hasAttribute('disabled'),
      ).toBe(false),
    );
    await user.click(
      within(tab).getByRole('button', { name: new RegExp(E.addCardLabel('Principal')) }),
    );
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: fr.dashboard.kinds['velocity']!,
      }),
    );
    await user.click(within(tab).getByRole('button', { name: E.addCard }));
    expect(within(tab).getByRole('list', { name: E.cardsLabel('Principal') })).toBeTruthy();

    // le rôle QA rend la vélocité non permise : signalée, « Valider » inactif
    await user.click(within(dialog).getByRole('checkbox', { name: T.roles['athena-qa']! }));
    expect(await within(tab).findByText(E.problems.cardForbidden)).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: E.confirm }).hasAttribute('disabled')).toBe(
      true,
    );
    await user.click(within(dialog).getByRole('checkbox', { name: T.roles['athena-qa']! }));
    await waitFor(() => expect(within(tab).queryByText(E.problems.cardForbidden)).toBeNull());

    await user.click(within(dialog).getByRole('button', { name: E.addTab }));
    const preview = within(dialog).getByRole('status');
    expect(preview.textContent).toContain(E.preview(3));
    expect(preview.textContent).toContain(E.changes.name('Mon gabarit', 'Pilotage'));
    expect(preview.textContent).toContain(E.changes.cardsAdded('Principal', 1));
    expect(preview.textContent).toContain(E.changes.tabAdded(E.newTab(2), 0));
    await user.click(within(dialog).getByRole('button', { name: E.confirm }));
    await waitFor(() =>
      expect(calls.writes.find((w) => w.method === 'PUT')).toEqual({
        method: 'PUT',
        url: '/v1/dashboard-templates/mon-gabarit',
        body: {
          type: 'home',
          name: 'Pilotage',
          description: '',
          roles: ['athena-pm'],
          natures: [],
          projectRoles: [],
          tabs: [
            { name: 'Principal', widgets: [{ kind: 'velocity', size: 'M' }] },
            { name: E.newTab(2), widgets: [] },
          ],
        },
      }),
    );
    expect(await screen.findByText(E.saved('Pilotage'))).toBeTruthy();
  });

  it('« Nouveau gabarit » : fenêtre de création, POST consigné (un onglet vide, natures vidées hors project)', async () => {
    const calls = stubApi();
    mount(SECTION);
    await screen.findByRole('grid', { name: T.table.label });
    await userEvent.click(screen.getByRole('button', { name: T.actions.create }));
    const dialog = await screen.findByRole('dialog', { name: T.create.title });
    await userEvent.type(within(dialog).getByLabelText(T.create.name), 'Gabarit équipe');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: T.roles['athena-pm']! }));
    await userEvent.click(within(dialog).getByRole('button', { name: T.create.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/dashboard-templates'),
      ).toBe(true),
    );
    const post = calls.writes.find(
      (w) => w.method === 'POST' && w.url === '/v1/dashboard-templates',
    )!;
    expect(post.body).toEqual({
      type: 'home',
      name: 'Gabarit équipe',
      description: '',
      roles: ['athena-pm'],
      natures: [],
      projectRoles: [],
      tabs: [{ name: 'Principal', widgets: [] }],
    });
  });

  it('onglet « Par défaut » (`?onglet=defauts`) : matrice type × rôle, PUT …/defaults/:type/:role et DELETE consignés', async () => {
    const calls = stubApi();
    mount(`${SECTION}?onglet=defauts`);
    // groupé par type : le tableau est un treegrid
    const table = await screen.findByRole('treegrid', { name: T.defaults.label });
    // 4 types × 8 rôles = 32 lignes (virtualisées : on vérifie les groupes et le défaut posé)
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(10);
    expect(within(table).getAllByText('Mon travail').length).toBeGreaterThan(0);
    // le défaut posé au départ
    expect(within(table).getByText('Essentiel')).toBeTruthy();
    // choisir un défaut pour home × chef de projet : la ligne du rôle dans le groupe « Mon travail »
    const rows = within(table).getAllByRole('row');
    const groupAt = rows.findIndex((r) => r.textContent?.includes('Mon travail') ?? false);
    expect(groupAt).toBeGreaterThanOrEqual(0);
    const homeRows = rows.slice(groupAt + 1, groupAt + 9);
    const rowPm = homeRows.find((r) => r.textContent?.includes('Chef de projet'))!;
    await userEvent.click(within(rowPm).getByRole('button', { name: /Choisir un gabarit/ }));
    const listbox = await screen.findByRole('listbox');
    await userEvent.click(
      within(listbox).getByRole('option', { name: 'Mon gabarit (mon-gabarit)' }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PUT' &&
            w.url === '/v1/dashboard-templates/defaults/home/athena-pm' &&
            (w.body as { template: string }).template === 'mon-gabarit',
        ),
      ).toBe(true),
    );
    // retirer le défaut posé au départ (home × membre d’équipe)
    await userEvent.click(
      screen.getByRole('button', {
        name: T.defaults.clearLabel('Mon travail', T.roles['athena-team-member']!),
      }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'DELETE' &&
            w.url === '/v1/dashboard-templates/defaults/home/athena-team-member',
        ),
      ).toBe(true),
    );
  });

  it('état d’erreur de la liste : message nommé et « Réessayer » relance la lecture', async () => {
    const calls = stubApi({ failList: true });
    mount(SECTION);
    expect(await screen.findByText(T.loadError.title)).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.urls.push(`${init?.method ?? 'GET'} ${url}`);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: {
              id: 'u1',
              username: 'a',
              name: 'A',
              email: null,
              roles: ['athena-admin'],
              groups: [],
            },
          });
        if (url === '/v1/dashboard-templates')
          return json(200, { templates: BASE_TEMPLATES, defaults: [] });
        return json(404, { error: 'inconnu', message: url });
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: T.loadError.retry }));
    expect(await screen.findByRole('grid', { name: T.table.label })).toBeTruthy();
  });

  it('aucun défaut d’accessibilité sur la liste', async () => {
    stubApi();
    const { container } = mount(SECTION);
    await screen.findByRole('grid', { name: T.table.label });
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
  });
});
