// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { AdminScreen } from './AdminScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const L = fr.admin.l67;

const TRACKER_TYPES = [
  {
    key: 'bug',
    name: 'Anomalie',
    description: 'Défaut constaté.',
    category: 'development',
    defaultViews: ['tableau', 'board'],
    baseFields: [{ key: 'title', label: 'Titre', type: 'text', required: true }],
    builtin: true,
    modified: false,
  },
  {
    key: 'mon-type',
    name: 'Mon type',
    description: '',
    category: 'engineering',
    defaultViews: ['tableau'],
    baseFields: [],
    builtin: false,
    modified: false,
  },
];

const LINK_TYPES = [
  {
    key: 'blocks',
    outwardLabel: 'bloque',
    inwardLabel: 'est bloqué par',
    hierarchical: false,
    propagatesSuspect: true,
    ordered: false,
    pairs: [{ from: 'bug', to: 'task' }],
    builtin: true,
    modified: false,
  },
];

const COVERAGE_RULES = [
  {
    key: 'req-couverte',
    scope: 'organization',
    name: 'Exigences couvertes',
    fromTracker: 'REQ',
    linkType: 'verified_by',
    direction: 'out',
    minCount: 1,
    statuses: ['open'],
    threshold: { target: 90, warning: 50 },
  },
];

const SHARED_FIELDS = [
  {
    key: 'priorite',
    label: 'Priorité',
    type: 'select',
    config: { options: ['haute', 'basse'] },
    scope: 'organization',
  },
];

const TRACKER_TEMPLATES = [
  {
    key: 'bug',
    name: 'Bugs',
    description: '',
    builtin: true,
    modified: false,
    tracker: {
      key: 'BUG',
      name: 'Bugs',
      fields: [{ key: 'title', label: 'Titre', type: 'text' }],
      statuses: [{ key: 'open', name: 'Ouvert', category: 'todo' }],
      transitions: [],
    },
  },
  {
    key: 'tache',
    name: 'Tâches',
    description: '',
    builtin: true,
    modified: false,
    tracker: { key: 'TASK', name: 'Tâches', fields: [], statuses: [], transitions: [] },
  },
];

const PROJECT_TEMPLATES = [
  {
    key: 'qualite',
    name: 'Qualité',
    description: 'Exigences et bugs.',
    builtin: true,
    modified: false,
    trackers: [{ key: 'REQ', name: 'Exigences', fields: [], statuses: [], transitions: [] }],
    parent: null,
    version: '2.0',
    status: 'published',
    versions: ['1.0', '2.0'],
  },
  {
    key: 'mon-gabarit',
    name: 'Mon gabarit',
    description: '',
    builtin: false,
    modified: false,
    trackers: [{ key: 'BUG', name: 'Bugs', fields: [], statuses: [], transitions: [] }],
    parent: null,
    version: null,
    status: 'draft',
    versions: [],
  },
];

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API des six sections d'organisation de L67. */
function stubL67() {
  const calls: Calls = { urls: [], writes: [] };
  let coverage = COVERAGE_RULES.map((r) => ({ ...r }));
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
      if (url === '/v1/projects/ARI/trackers')
        return json(200, [{ key: 'BUG', name: 'Anomalies' }]);
      if (url === '/v1/projects/ARI/trackers/BUG')
        return json(200, {
          key: 'BUG',
          name: 'Anomalies',
          fields: [{ key: 'title', label: 'Titre', type: 'text' }],
          statuses: [],
          transitions: [],
        });
      if (url === '/v1/projects/ARI/template')
        return json(200, {
          templateKey: 'qualite',
          version: '1.0',
          latest: '2.0',
          upgradable: true,
          versions: ['1.0', '2.0'],
          criticality: null,
          phase: null,
          phases: [],
          phaseHistory: [],
          drift: { trackersAdded: [], trackers: [], total: 0 },
        });
      if (url === '/v1/projects/ARI/template/upgrade-preview' && method === 'POST')
        return json(200, {
          project: 'ARI',
          template: 'qualite',
          from: '1.0',
          to: '2.0',
          trackers: [
            {
              key: 'REQ',
              name: 'Exigences',
              action: 'update',
              items: 3,
              fieldsAdded: [
                { key: 'priority', label: 'Priorité', type: 'select', required: false },
              ],
              fieldsRelabeled: [],
              fieldsKept: [],
              statusesAdded: [{ key: 'reviewed', name: 'Revu' }],
              statusesRenamed: [],
              statusesRemoved: [],
              transitionsAdded: ['Valider'],
            },
          ],
          rules: { added: ['req-couverte'], updated: [], keptLocal: [], retired: [] },
          phases: { added: [], removed: [], current: null, nextCurrent: null },
          blockers: [],
          warnings: [],
          itemsConcerned: 3,
        });
      if (url === '/v1/projects/ARI/template/upgrade' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, {
          project: 'ARI',
          template: 'qualite',
          from: '1.0',
          to: '2.0',
          trackers: [],
          rules: { added: [], updated: [], keptLocal: [], retired: [] },
          phases: { added: [], removed: [], current: null, nextCurrent: null },
          blockers: [],
          warnings: [],
          itemsConcerned: 0,
        });
      }
      if (url === '/v1/field-types')
        return json(200, [
          'text',
          'richtext',
          'number',
          'date',
          'select',
          'multiselect',
          'checkbox',
          'user',
        ]);
      if (url === '/v1/tracker-types') {
        if (method === 'GET') return json(200, TRACKER_TYPES);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          return json(200, { key: (body as { key: string }).key });
        }
      }
      let m = /^\/v1\/tracker-types\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        return json(200, { key: m[1] });
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      if (url === '/v1/tracker-templates') {
        if (method === 'GET') return json(200, TRACKER_TEMPLATES);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          return json(200, { key: (body as { key: string }).key, tracker: 'BUG' });
        }
      }
      m = /^\/v1\/tracker-templates\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        return json(200, { key: m[1], tracker: 'BUG' });
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      if (url === '/v1/project-templates') {
        if (method === 'GET') return json(200, PROJECT_TEMPLATES);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          return json(200, { key: (body as { key: string }).key, trackers: [] });
        }
      }
      if (url === '/v1/project-templates/import' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, { key: 'importe', created: true });
      }
      m = /^\/v1\/project-templates\/([^/]+)\/publish$/.exec(url);
      if (m && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, { key: m[1], version: (body as { version?: string })?.version ?? '1.0' });
      }
      m = /^\/v1\/project-templates\/([^/]+)\/versions$/.exec(url);
      if (m && method === 'GET')
        return json(200, [
          { version: '1.0', publishedBy: 'admin.dev', publishedAt: '2026-11-06T00:00:00.000Z' },
          { version: '2.0', publishedBy: 'admin.dev', publishedAt: '2026-11-07T00:00:00.000Z' },
        ]);
      m = /^\/v1\/project-templates\/([^/]+)\/resolved$/.exec(url);
      if (m && method === 'GET')
        return json(200, {
          trackers: [{ key: 'REQ', name: 'Exigences', fields: [], statuses: [], transitions: [] }],
          parent: null,
        });
      m = /^\/v1\/project-templates\/([^/]+)\/export$/.exec(url);
      if (m && method === 'GET')
        return json(200, { key: m[1], yaml: `key: ${m[1]}\nname: Test\n` });
      m = /^\/v1\/project-templates\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        return json(200, { key: m[1], trackers: [] });
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      if (url === '/v1/link-types') {
        if (method === 'GET') return json(200, LINK_TYPES);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          return json(200, { key: (body as { key: string }).key });
        }
      }
      m = /^\/v1\/link-types\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        return json(200, { key: m[1] });
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      if (url === '/v1/coverage-rules') {
        if (method === 'GET') return json(200, coverage);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          coverage = [
            ...coverage,
            {
              ...(body as object),
              key: (body as { key: string }).key,
              scope: 'organization',
            } as never,
          ];
          return json(200, { key: (body as { key: string }).key });
        }
      }
      m = /^\/v1\/coverage-rules\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        return json(200, { key: m[1] });
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        coverage = coverage.filter((r) => r.key !== m![1]);
        return new Response(null, { status: 204 });
      }
      if (url === '/v1/shared-fields') {
        if (method === 'GET') return json(200, SHARED_FIELDS);
      }
      m = /^\/v1\/shared-fields\/([^/]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        return new Response(null, { status: 204 });
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      if (url.startsWith('/v1/search')) return json(200, { total: 0, hits: [] });
      if (url.startsWith('/v1/me/')) return json(200, {});
      return json(404, { error: 'inconnu', message: url });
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
          {toasts}
        </MemoryRouter>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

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

describe('Administration L67 — types de tracker (/admin/types-de-tracker)', () => {
  it('liste les types, crée avec aperçu d’impact avant Valider (POST consigné)', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/types-de-tracker');
    const table = await screen.findByRole('grid', { name: L.typesDeTracker.table.tableLabel });
    expect(within(table).getByText('bug')).toBeTruthy();
    expect(within(table).getByText('Anomalie')).toBeTruthy();
    expect(within(table).getByText('Livré')).toBeTruthy();
    expect(within(table).getByText('Organisation')).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/tracker-types');

    await user.click(screen.getByRole('button', { name: L.typesDeTracker.add }));
    const dialog = await screen.findByRole('dialog', { name: L.typesDeTracker.dialog.createTitle });
    // aperçu présent avant validation, bouton désactivé tant que le formulaire est invalide
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(within(dialog).getByText(L.common.impactPending)).toBeTruthy();
    const confirm = within(dialog).getByRole('button', { name: L.common.confirm });
    expect(confirm).toHaveProperty('disabled', true);
    await user.type(within(dialog).getByLabelText(L.typesDeTracker.dialog.key), 'mon-type-2');
    await user.type(within(dialog).getByLabelText(L.typesDeTracker.dialog.name), 'Mon type 2');
    expect(within(dialog).getByText(/Le type mon-type-2 « Mon type 2 » est créé/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/tracker-types')).toBe(
        true,
      ),
    );
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/tracker-types');
    expect(post?.body).toMatchObject({
      key: 'mon-type-2',
      name: 'Mon type 2',
      category: 'engineering',
    });
  });

  it('suppression d’un type d’organisation : fenêtre alertdialog avec aperçu, DELETE consigné', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/types-de-tracker');
    const table = await screen.findByRole('grid', { name: L.typesDeTracker.table.tableLabel });
    const row = within(table).getByRole('row', { name: /mon-type/ });
    await user.click(within(row).getByRole('button', { name: /mon-type/ }));
    await user.click(
      await screen.findByRole('menuitem', { name: L.common.removeLabel('mon-type') }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: L.typesDeTracker.removeDialog.title('mon-type', false),
    });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(
      within(dialog).getByText(/Le type mon-type de l’organisation est supprimé/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.removeConfirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'DELETE' && w.url === '/v1/tracker-types/mon-type'),
      ).toBe(true),
    );
  });
});

describe('Administration L67 — types de lien (/admin/types-de-lien)', () => {
  it('liste les types de lien avec paires en mono, crée avec aperçu', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/types-de-lien');
    const table = await screen.findByRole('grid', { name: L.typesDeLien.table.tableLabel });
    expect(within(table).getByText('blocks')).toBeTruthy();
    expect(within(table).getByText('bloque')).toBeTruthy();
    expect(within(table).getByText('bug → task')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: L.typesDeLien.add }));
    const dialog = await screen.findByRole('dialog', { name: L.typesDeLien.dialog.createTitle });
    await user.type(within(dialog).getByLabelText(L.typesDeLien.dialog.key), 'relates');
    await user.type(within(dialog).getByLabelText(L.typesDeLien.dialog.outward), 'relie');
    await user.type(within(dialog).getByLabelText(L.typesDeLien.dialog.inward), 'est relié à');
    expect(
      within(dialog).getByText(/Le type relates « relie \/ est relié à » est créé/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/link-types')).toBe(
        true,
      ),
    );
  });
});

describe('Administration L67 — règles de couverture (/admin/regles-de-couverture)', () => {
  it('liste les règles, crée avec aperçu (seuils), POST consigné', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/regles-de-couverture');
    const table = await screen.findByRole('grid', { name: L.reglesDeCouverture.table.tableLabel });
    expect(within(table).getByText('req-couverte')).toBeTruthy();
    expect(within(table).getByText('REQ')).toBeTruthy();
    expect(within(table).getByText('90 % / 50 %')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: L.reglesDeCouverture.add }));
    const dialog = await screen.findByRole('dialog', {
      name: L.reglesDeCouverture.dialog.createTitle,
    });
    await user.type(within(dialog).getByLabelText(L.reglesDeCouverture.dialog.key), 'bug-lier');
    await user.type(within(dialog).getByLabelText(L.reglesDeCouverture.dialog.name), 'Bugs liés');
    await user.type(within(dialog).getByLabelText(L.reglesDeCouverture.dialog.fromTracker), 'BUG');
    // type de lien via le sélecteur
    await user.click(within(dialog).getByLabelText(L.reglesDeCouverture.dialog.linkType));
    await user.click(await screen.findByRole('option', { name: /bloque/ }));
    expect(
      within(dialog).getByText(/La règle bug-lier exigera 1 lien de type blocks sur BUG/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/coverage-rules')).toBe(
        true,
      ),
    );
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/coverage-rules');
    expect(post?.body).toMatchObject({
      key: 'bug-lier',
      fromTracker: 'BUG',
      linkType: 'blocks',
      threshold: { target: 100 },
    });
  });
});

describe('Administration L67 — champs partagés de l’organisation (/admin/champs-partages)', () => {
  it('liste la bibliothèque, crée avec aperçu, PUT consigné', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/champs-partages');
    const table = await screen.findByRole('grid', { name: L.champsPartages.table.tableLabel });
    expect(within(table).getByText('priorite')).toBeTruthy();
    expect(within(table).getByText('haute, basse')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: L.champsPartages.add }));
    const dialog = await screen.findByRole('dialog', { name: L.champsPartages.dialog.createTitle });
    await user.type(within(dialog).getByLabelText(L.champsPartages.dialog.key), 'site');
    await user.type(within(dialog).getByLabelText(L.champsPartages.dialog.label), 'Site');
    expect(
      within(dialog).getByText(/Le champ partagé site « Site » \(text\) est créé/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/shared-fields/site'),
      ).toBe(true),
    );
  });
});

describe('Administration L67 — gabarits de tracker (/admin/gabarits-de-tracker)', () => {
  it('liste les gabarits, crée depuis un tracker de projet avec aperçu, POST consigné', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/gabarits-de-tracker');
    const table = await screen.findByRole('grid', { name: L.gabaritsDeTracker.table.tableLabel });
    expect(within(table).getByText('bug')).toBeTruthy();
    expect(within(table).getByText('BUG')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: L.gabaritsDeTracker.add }));
    const dialog = await screen.findByRole('dialog', {
      name: L.gabaritsDeTracker.dialog.createTitle,
    });
    await user.type(within(dialog).getByLabelText(L.gabaritsDeTracker.dialog.key), 'mon-gab');
    await user.type(within(dialog).getByLabelText(L.gabaritsDeTracker.dialog.name), 'Mon gabarit');
    await user.click(within(dialog).getByLabelText(L.gabaritsDeTracker.dialog.project));
    await user.click(await screen.findByRole('option', { name: /Ariane/ }));
    await user.click(within(dialog).getByLabelText(L.gabaritsDeTracker.dialog.tracker));
    await user.click(await screen.findByRole('option', { name: /Anomalies/ }));
    expect(within(dialog).getByText(/Le gabarit mon-gab reprend le tracker BUG/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/tracker-templates'),
      ).toBe(true),
    );
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/tracker-templates');
    expect(post?.body).toMatchObject({
      key: 'mon-gab',
      fromTracker: { project: 'ARI', tracker: 'BUG' },
    });
  });
});

describe('Administration L67 — gabarits de projet versionnés (/admin/gabarits-de-projet)', () => {
  it('liste avec version et statut, publie une version avec aperçu (POST consigné)', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/gabarits-de-projet');
    const table = await screen.findByRole('grid', { name: L.gabaritsDeProjet.table.tableLabel });
    expect(within(table).getByText('qualite')).toBeTruthy();
    expect(within(table).getByText('2.0')).toBeTruthy();
    expect(within(table).getByText(L.common.tags.published)).toBeTruthy();
    expect(within(table).getByText(L.common.tags.draft)).toBeTruthy();

    const row = within(table).getByRole('row', { name: /mon-gabarit/ });
    await user.click(within(row).getByRole('button', { name: /mon-gabarit/ }));
    await user.click(
      await screen.findByRole('menuitem', { name: L.gabaritsDeProjet.menu.publish }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: L.gabaritsDeProjet.publish.title('mon-gabarit'),
    });
    // aperçu : sans numéro, la version 1.0 sera publiée
    expect(within(dialog).getByText(/La version 1\.0 de mon-gabarit est figée/)).toBeTruthy();
    expect(within(dialog).getByText(L.gabaritsDeProjet.publish.next('1.0'))).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: L.gabaritsDeProjet.publish.confirm }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/project-templates/mon-gabarit/publish',
        ),
      ).toBe(true),
    );
  });

  it('versions publiées, aperçu résolu et import YAML', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/gabarits-de-projet');
    const table = await screen.findByRole('grid', { name: L.gabaritsDeProjet.table.tableLabel });

    // versions publiées de « qualite »
    const row = within(table).getByRole('row', { name: /qualite/ });
    await user.click(within(row).getByRole('button', { name: /qualite/ }));
    await user.click(
      await screen.findByRole('menuitem', { name: L.gabaritsDeProjet.menu.versions }),
    );
    const vDialog = await screen.findByRole('dialog', {
      name: L.gabaritsDeProjet.versions.title('qualite'),
    });
    expect(await within(vDialog).findByText('1.0')).toBeTruthy();
    expect(within(vDialog).getByText('2.0')).toBeTruthy();
    await user.keyboard('{Escape}');

    // aperçu résolu
    await user.click(within(row).getByRole('button', { name: /qualite/ }));
    await user.click(
      await screen.findByRole('menuitem', { name: L.gabaritsDeProjet.menu.resolved }),
    );
    const rDialog = await screen.findByRole('dialog', {
      name: L.gabaritsDeProjet.resolved.title('qualite'),
    });
    expect(await within(rDialog).findByText('REQ')).toBeTruthy();
    await user.keyboard('{Escape}');

    // import YAML avec aperçu avant Valider
    await user.click(screen.getByRole('button', { name: L.gabaritsDeProjet.importButton }));
    const iDialog = await screen.findByRole('dialog', { name: L.gabaritsDeProjet.import.title });
    await user.type(
      within(iDialog).getByLabelText(L.gabaritsDeProjet.import.yaml),
      'key: importe\nname: Importé\n',
    );
    expect(within(iDialog).getByText(/caractères à importer/)).toBeTruthy();
    await user.click(
      within(iDialog).getByRole('button', { name: L.gabaritsDeProjet.import.confirm }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/project-templates/import'),
      ).toBe(true),
    );
  });

  it('montée de version d’un projet (?projet=ARI) : aperçu d’impact de l’API avant « Appliquer »', async () => {
    const calls = stubL67();
    const user = userEvent.setup();
    mount('/admin/gabarits-de-projet?projet=ARI');
    await screen.findByRole('grid', { name: L.gabaritsDeProjet.table.tableLabel });
    // le panneau de montée de version lit le statut du projet
    expect(
      await screen.findByText(L.gabaritsDeProjet.upgrade.current('qualite', '1.0')),
    ).toBeTruthy();
    expect(screen.getByText(L.gabaritsDeProjet.upgrade.latest('2.0'))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: L.gabaritsDeProjet.upgrade.preview }));
    const dialog = await screen.findByRole('dialog', {
      name: L.gabaritsDeProjet.upgrade.reportTitle('1.0', '2.0'),
    });
    expect(await within(dialog).findByText(/1 tracker modifié, 3 tickets concernés/)).toBeTruthy();
    expect(within(dialog).getByText('REQ')).toBeTruthy();
    expect(within(dialog).getByText(/Règles ajoutées : req-couverte/)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: L.gabaritsDeProjet.upgrade.apply }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/template/upgrade',
        ),
      ).toBe(true),
    );
    expect(calls.urls).toContain('POST /v1/projects/ARI/template/upgrade-preview');
  });
});
