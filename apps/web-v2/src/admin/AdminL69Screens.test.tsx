// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream, setFeatures } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { AdminScreen } from './AdminScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const L = fr.admin.l69;

const FEATURES = {
  'ppm.portfolios': true,
  'ppm.roadmap': true,
  'ppm.finance': true,
  'ppm.demand': true,
  'ui.v2': true,
};

const PLUGINS = [
  {
    id: 'com.exemple.couleurs',
    version: '1.2.0',
    enabled: true,
    permissions: ['storage'],
    name: 'Couleurs',
  },
];

const FIELD_TYPES = [
  'text',
  'richtext',
  'number',
  'date',
  'select',
  'multiselect',
  'checkbox',
  'user',
  'hex-color',
];

const WEBHOOKS = [
  {
    id: 'w1',
    url: 'https://hooks.example/athena',
    eventTypes: ['artifact.*'],
    active: true,
    description: 'Prod',
  },
];

const DELIVERIES = [
  {
    id: 'd1',
    eventType: 'artifact.created',
    status: 'failed',
    attempts: 6,
    lastStatus: 500,
    lastError: 'timeout',
  },
  {
    id: 'd2',
    eventType: 'artifact.updated',
    status: 'delivered',
    attempts: 1,
    lastStatus: 200,
    lastError: null,
  },
];

const STATUS = {
  history: { pending: 2, oldestMinutes: 12, reconcileErrors: 0 },
  webhooks: { failed: 1, late: 3 },
  plugins: { installed: 1, disabled: 0 },
  tokens: { expiring: 2 },
};

const USERS = [
  {
    subject: 'sub-1',
    username: 'jean.dupont',
    displayName: 'Jean Dupont',
    email: 'jean@exemple.fr',
  },
  { subject: 'sub-2', username: 'admin.dev', displayName: 'Admin Dev', email: null },
];

const MANIFEST = {
  id: 'com.exemple.couleurs',
  name: 'Couleurs',
  version: '1.3.0',
  athena: '1.0',
  publisher: 'exemple',
  permissions: ['storage', 'artifacts:read'],
  contributes: {
    fieldTypes: ['hex-color'],
    hooks: ['artifact.created'],
    actions: [],
    widgets: [],
    connectors: [],
  },
};
const PACKAGE = JSON.stringify({
  package: {
    manifest: MANIFEST,
    code: 'athena.registerFieldType("hex-color", v)',
    signature: 'c2ln',
  },
});

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API des quatre sections de l'Administration livrées en L69. */
function stubL69() {
  const calls: Calls = { urls: [], writes: [] };
  let plugins = PLUGINS.map((p) => ({ ...p }));
  let webhooks = WEBHOOKS.map((w) => ({ ...w, eventTypes: [...w.eventTypes] }));
  let deliveries = DELIVERIES.map((d) => ({ ...d }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
      const body = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : null;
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
      if (url === '/v1/features') return json(200, FEATURES);
      if (url === '/v1/field-types') return json(200, FIELD_TYPES);
      if (url === '/v1/users') return json(200, USERS);
      if (url === '/v1/admin/platform-status') return json(200, STATUS);

      if (url === '/v1/plugins' && method === 'GET') return json(200, plugins);
      if (url === '/v1/plugins' && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as { package: { manifest: { id: string; version: string } } };
        plugins = [
          ...plugins.filter((p) => p.id !== b.package.manifest.id),
          {
            id: b.package.manifest.id,
            version: b.package.manifest.version,
            enabled: true,
            permissions: ['storage'],
            name: 'Couleurs',
          },
        ];
        return json(200, { id: b.package.manifest.id, version: b.package.manifest.version });
      }
      const toggle = /^\/v1\/plugins\/([^/]+)\/(enable|disable)$/.exec(url);
      if (toggle && method === 'POST') {
        calls.writes.push({ method, url, body });
        const id = decodeURIComponent(toggle[1]!);
        plugins = plugins.map((p) => (p.id === id ? { ...p, enabled: toggle[2] === 'enable' } : p));
        return new Response(null, { status: 204 });
      }
      const del = /^\/v1\/plugins\/([^/?]+)(\?.*)?$/.exec(url);
      if (del && method === 'DELETE') {
        calls.writes.push({ method, url, body });
        plugins = plugins.filter((p) => p.id !== decodeURIComponent(del[1]!));
        return new Response(null, { status: 204 });
      }

      if (url === '/v1/webhooks' && method === 'GET') return json(200, webhooks);
      if (url === '/v1/webhooks' && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as { url: string; eventTypes: string[]; description?: string };
        const endpoint = {
          id: 'w2',
          url: b.url,
          eventTypes: b.eventTypes,
          active: true,
          description: b.description ?? '',
        };
        webhooks = [...webhooks, endpoint];
        return json(200, { endpoint, secret: 'whsec_test' });
      }
      const dl = /^\/v1\/webhooks\/([^/]+)\/deliveries$/.exec(url);
      if (dl && method === 'GET') return json(200, deliveries);
      const rp = /^\/v1\/webhooks\/deliveries\/([^/]+)\/replay$/.exec(url);
      if (rp && method === 'POST') {
        calls.writes.push({ method, url, body });
        const id = decodeURIComponent(rp[1]!);
        deliveries = deliveries.map((d) =>
          d.id === id ? { ...d, status: 'pending', attempts: 0, lastError: null } : d,
        );
        return new Response(null, { status: 204 });
      }

      const er = /^\/v1\/admin\/users\/([^/]+)\/erase$/.exec(url);
      if (er && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, {
          pseudonym: 'effacé-abc123',
          deleted: { user_pin: 2, notification: 5 },
          tokensRevoked: 1,
        });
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
  features: { status: 'ready', features: { ...FEATURES } },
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
  setFeatures({ ...FEATURES });
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
  setFeatures(null);
});

// ————————————————————————————————————————————————————————————————————————————

describe('Administration L69 — plugins (/admin/plugins)', () => {
  it('liste les plugins et les types de champ (natif vs · plugin)', async () => {
    const calls = stubL69();
    mount('/admin/plugins');
    const table = await screen.findByRole('grid', { name: L.plugins.table.label });
    expect(within(table).getByText('Couleurs')).toBeTruthy();
    expect(within(table).getByText('com.exemple.couleurs')).toBeTruthy();
    expect(within(table).getByText('1.2.0')).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/plugins');
    expect(calls.urls).toContain('GET /v1/field-types');
    expect(screen.getByText('hex-color')).toBeTruthy();
    expect(screen.getByText(L.plugins.fieldTypes.plugin)).toBeTruthy();
    expect(screen.getAllByText(L.plugins.fieldTypes.native).length).toBe(8);
  });

  it('installe un plugin : aperçu d’impact avant Valider, POST consigné', async () => {
    const calls = stubL69();
    const user = userEvent.setup();
    mount('/admin/plugins');
    await screen.findByRole('grid', { name: L.plugins.table.label });
    await user.click(screen.getByRole('button', { name: L.plugins.install }));
    const dialog = await screen.findByRole('dialog', { name: L.plugins.dialog.title });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    const packageField = within(dialog).getByLabelText(L.plugins.dialog.packageLabel);
    await user.click(packageField);
    await user.paste(PACKAGE);
    await user.click(within(dialog).getByRole('checkbox', { name: /stockage/ }));
    expect(
      within(dialog).getByText(/Couleurs \(com\.exemple\.couleurs\) — 1\.3\.0, exemple/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.plugins.dialog.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/plugins')).toBe(true),
    );
    const post = calls.writes.find((w) => w.url === '/v1/plugins');
    expect((post?.body as { granted: string[] }).granted).toEqual(['storage']);
    await waitFor(() =>
      expect(
        screen.getByText(L.plugins.dialog.installed('com.exemple.couleurs', '1.3.0')),
      ).toBeTruthy(),
    );
  });

  it('désactive un plugin : aperçu avant Valider, POST …/:id/disable consigné', async () => {
    const calls = stubL69();
    const user = userEvent.setup();
    mount('/admin/plugins');
    const table = await screen.findByRole('grid', { name: L.plugins.table.label });
    const row = within(table).getByRole('row', { name: /com\.exemple\.couleurs/ });
    await user.click(
      within(row).getByRole('switch', { name: L.plugins.switchLabel('Couleurs', true) }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: L.plugins.toggleDialog.titleOff('Couleurs'),
    });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(within(dialog).getByText(L.plugins.toggleDialog.disable)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: L.plugins.toggleDialog.confirmOff }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/plugins/com.exemple.couleurs/disable',
        ),
      ).toBe(true),
    );
  });

  it('désinstalle un plugin : fenêtre de confirmation avec aperçu, DELETE consigné', async () => {
    const calls = stubL69();
    const user = userEvent.setup();
    mount('/admin/plugins');
    const table = await screen.findByRole('grid', { name: L.plugins.table.label });
    const row = within(table).getByRole('row', { name: /com\.exemple\.couleurs/ });
    await user.click(within(row).getByRole('button', { name: L.common.removeConfirm }));
    const dialog = await screen.findByRole('alertdialog', {
      name: L.plugins.removeDialog.title('Couleurs'),
    });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('checkbox', { name: L.plugins.removeDialog.keepData }),
    );
    await user.click(within(dialog).getByRole('button', { name: L.plugins.removeDialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'DELETE' && w.url === '/v1/plugins/com.exemple.couleurs?keepData=true',
        ),
      ).toBe(true),
    );
  });
});

describe('Administration L69 — webhooks (/admin/webhooks)', () => {
  it('liste les abonnements, crée avec aperçu + secret affiché une seule fois (POST consigné)', async () => {
    const calls = stubL69();
    const user = userEvent.setup();
    mount('/admin/webhooks');
    const table = await screen.findByRole('grid', { name: L.webhooks.table.label });
    expect(within(table).getByText('https://hooks.example/athena')).toBeTruthy();
    expect(within(table).getByText('artifact.*')).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/webhooks');

    await user.click(screen.getByRole('button', { name: L.webhooks.create }));
    const dialog = await screen.findByRole('dialog', { name: L.webhooks.dialog.title });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    await user.type(
      within(dialog).getByLabelText(L.webhooks.dialog.url),
      'https://hooks2.example/athena',
    );
    await user.type(
      within(dialog).getByLabelText(L.webhooks.dialog.events),
      'artifact.created, comment.created',
    );
    await user.click(within(dialog).getByRole('button', { name: L.webhooks.dialog.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/webhooks')).toBe(true),
    );
    const post = calls.writes.find((w) => w.url === '/v1/webhooks');
    expect(post?.body).toEqual({
      url: 'https://hooks2.example/athena',
      eventTypes: ['artifact.created', 'comment.created'],
    });
    const secretDialog = await screen.findByRole('dialog', { name: L.webhooks.created.title });
    expect(within(secretDialog).getByText('whsec_test')).toBeTruthy();
    expect(within(secretDialog).getByText(L.webhooks.created.onceNote)).toBeTruthy();
  });

  it('refuse une adresse non HTTPS côté client (pas d’écriture)', async () => {
    const calls = stubL69();
    const user = userEvent.setup();
    mount('/admin/webhooks');
    await screen.findByRole('grid', { name: L.webhooks.table.label });
    await user.click(screen.getByRole('button', { name: L.webhooks.create }));
    const dialog = await screen.findByRole('dialog', { name: L.webhooks.dialog.title });
    await user.type(
      within(dialog).getByLabelText(L.webhooks.dialog.url),
      'http://insecure.example/h',
    );
    await user.type(within(dialog).getByLabelText(L.webhooks.dialog.events), 'artifact.*');
    expect(within(dialog).getByText(L.webhooks.dialog.problems['https'] ?? 'https')).toBeTruthy();
    expect(
      within(dialog)
        .getByRole('button', { name: L.webhooks.dialog.confirm })
        .getAttribute('disabled'),
    ).not.toBeNull();
    expect(calls.writes.some((w) => w.url === '/v1/webhooks')).toBe(false);
  });

  it('livraisons d’un webhook et rejeu avec aperçu (GET + POST consignés)', async () => {
    const calls = stubL69();
    const user = userEvent.setup();
    mount('/admin/webhooks');
    const table = await screen.findByRole('grid', { name: L.webhooks.table.label });
    await user.click(
      within(table).getByRole('button', {
        name: L.webhooks.deliveries('https://hooks.example/athena'),
      }),
    );
    const deliveriesTable = await screen.findByRole('grid', {
      name: L.webhooks.deliveriesTable.label,
    });
    expect(within(deliveriesTable).getByText('artifact.created')).toBeTruthy();
    expect(within(deliveriesTable).getByText(L.webhooks.status['failed'] ?? 'failed')).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/webhooks/w1/deliveries');

    const row = within(deliveriesTable).getByRole('row', { name: /artifact\.created/ });
    await user.click(within(row).getByRole('button', { name: L.webhooks.replay }));
    const dialog = await screen.findByRole('alertdialog', { name: L.webhooks.replayDialog.title });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(
      within(dialog).getByText(L.webhooks.replayDialog.body('artifact.created', 6)),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.webhooks.replayDialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/webhooks/deliveries/d1/replay',
        ),
      ).toBe(true),
    );
  });
});

describe('Administration L69 — état de la plateforme (/admin/etat-de-la-plateforme)', () => {
  it('affiche les compteurs et la santé globale (lecture seule)', async () => {
    const calls = stubL69();
    mount('/admin/etat-de-la-plateforme');
    expect(await screen.findByText(L.etat.cards['history'] ?? 'history')).toBeTruthy();
    expect(screen.getByText(L.etat.health['alert'] ?? 'alert')).toBeTruthy();
    expect(screen.getByText(L.etat.history.pending(2))).toBeTruthy();
    expect(screen.getByText(L.etat.history.oldest(12))).toBeTruthy();
    expect(screen.getByText(L.etat.webhooks.failed(1))).toBeTruthy();
    expect(screen.getByText(L.etat.webhooks.late(3))).toBeTruthy();
    expect(screen.getByText(L.etat.plugins.installed(1))).toBeTruthy();
    expect(screen.getByText(L.etat.tokens.expiring(2))).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/admin/platform-status');
    expect(calls.writes).toEqual([]);
  });
});

describe('Administration L69 — RGPD (/admin/rgpd)', () => {
  it('exporte (lien de téléchargement) et efface un compte : confirmation « effacer » + aperçu, POST consigné', async () => {
    const calls = stubL69();
    const user = userEvent.setup();
    mount('/admin/rgpd');
    const select = await screen.findByLabelText(L.rgpd.user.label);
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: 'Jean Dupont (jean.dupont)' }));
    const exportLink = screen.getByRole('link', { name: L.rgpd.export });
    expect(exportLink.getAttribute('href')).toBe('/v1/admin/users/sub-1/data-export');
    expect(calls.urls).toContain('GET /v1/users');

    await user.click(screen.getByRole('button', { name: L.rgpd.erase }));
    const dialog = await screen.findByRole('alertdialog', {
      name: L.rgpd.eraseDialog.title('Jean Dupont'),
    });
    // le bouton Valider est inactif tant que la confirmation ne correspond pas
    expect(
      within(dialog)
        .getByRole('button', { name: L.rgpd.eraseDialog.confirm })
        .getAttribute('disabled'),
    ).not.toBeNull();
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(within(dialog).getByText(L.rgpd.impact.pseudonymise('Jean Dupont'))).toBeTruthy();
    await user.type(within(dialog).getByLabelText(L.rgpd.eraseDialog.confirmField), 'effacer');
    expect(within(dialog).getByText('effacer')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.rgpd.eraseDialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/admin/users/sub-1/erase'),
      ).toBe(true),
    );
    const post = calls.writes.find((w) => w.url === '/v1/admin/users/sub-1/erase');
    expect(post?.body).toEqual({ confirm: 'effacer' });
    const result = await screen.findByRole('dialog', { name: L.rgpd.result.title });
    expect(within(result).getByText(L.rgpd.result.pseudonym('effacé-abc123'))).toBeTruthy();
    expect(within(result).getByText(L.rgpd.result.tokens(1))).toBeTruthy();
  });
});
