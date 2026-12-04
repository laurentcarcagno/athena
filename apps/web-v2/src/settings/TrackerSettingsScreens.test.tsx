// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { TrackerSettingsScreen } from './TrackerSettingsScreen';
import {
  FIELD_IMPACT_RESPONSE,
  FIELD_TYPES_RESPONSE,
  SHARED_FIELDS_RESPONSE,
  TRACKER_ADMINS_RESPONSE,
  TRACKER_DEF_RESPONSE,
  TRACKER_TYPES_RESPONSE,
  TRACKERS_RESPONSE,
  USERS_RESPONSE,
} from './settings-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const noContent = () => new Response(null, { status: 204 });

const S = fr.settings;
const T = S.tracker;
const C = T.champs;

/** `GET /v1/tracker-templates` simulé (L74) : un gabarit avec type, deux champs, deux statuts, une transition. */
const TRACKER_TEMPLATES_RESPONSE = [
  {
    key: 'anomalies',
    name: 'Anomalies',
    description: 'Défauts constatés',
    builtin: true,
    modified: false,
    tracker: {
      key: 'BUG',
      name: 'Anomalies',
      typeKey: 'bug',
      description: 'Défauts constatés',
      fields: [
        { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
        { key: 'severity', label: 'Sévérité', type: 'select', config: { options: ['majeure'] } },
      ],
      statuses: [
        { key: 'new', name: 'Nouveau', category: 'todo' },
        { key: 'closed', name: 'Clos', category: 'done' },
      ],
      transitions: [{ name: 'Clore', from: 'new', to: 'closed' }],
    },
  },
];

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/**
 * Simule l'API de l'écran Paramètres du tracker (L63) et de la section Champs partagés : définition du tracker,
 * liste des trackers, administrateurs délégués, types de champ, champs partagés (écritures appliquées), champs du
 * tracker (POST/PATCH/DELETE appliqués, aperçu d'impact de l'API).
 */
function stubTrackerSettingsApi(sessionRoles: string[] = ['athena-admin']): Calls {
  const calls: Calls = { urls: [], writes: [] };
  let def: { fields: Array<Record<string, unknown>> } & Record<string, unknown> =
    structuredClone(TRACKER_DEF_RESPONSE);
  let shared: Array<Record<string, unknown>> = structuredClone(SHARED_FIELDS_RESPONSE);
  let admins: Array<Record<string, unknown>> = structuredClone(TRACKER_ADMINS_RESPONSE);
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
            roles: sessionRoles,
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/field-types') return json(200, FIELD_TYPES_RESPONSE);
      if (url === '/v1/tracker-types') return json(200, TRACKER_TYPES_RESPONSE);
      if (url === '/v1/users') return json(200, USERS_RESPONSE);
      if (url === '/v1/projects/ARI/trackers' && method === 'GET')
        return json(200, TRACKERS_RESPONSE);
      if (url === '/v1/projects/ARI/trackers/SRS') return json(200, def);
      if (url === '/v1/projects/ARI/trackers/SRS/admins') return json(200, admins);
      if (url === '/v1/projects/ARI/trackers/SRS/approval-flow')
        return json(200, { enabled: false, configured: false, steps: [] });
      // — écritures L64 : statuts, transitions, disposition, type, mode d'historique, administrateurs délégués —
      const adminWrite = /^\/v1\/projects\/ARI\/trackers\/SRS\/admins\/([^/]+)$/.exec(url);
      if (adminWrite) {
        const subject = decodeURIComponent(adminWrite[1]!);
        calls.writes.push({ method, url, body });
        if (method === 'PUT') {
          const user = (USERS_RESPONSE as Array<{ subject: string; displayName: string }>).find(
            (u) => u.subject === subject,
          );
          admins = [
            ...admins.filter((a) => a.subject !== subject),
            {
              subject,
              name: user?.displayName ?? null,
              grantedAt: '2026-12-01T09:00:00.000Z',
            },
          ];
          return noContent();
        }
        if (method === 'DELETE') {
          admins = admins.filter((a) => a.subject !== subject);
          return noContent();
        }
      }
      if (url === '/v1/projects/ARI/trackers/SRS/statuses' && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as { key: string; name: string; category: string; color: string | null };
        def = {
          ...def,
          statuses: [
            ...(def.statuses as Array<Record<string, unknown>>),
            {
              id: `s${(def.statuses as unknown[]).length + 1}`,
              key: b.key,
              name: b.name,
              category: b.category,
              color: b.color ?? null,
              position: (def.statuses as unknown[]).length,
            },
          ],
        };
        return json(200, { added: b.key });
      }
      const statusWrite = /^\/v1\/projects\/ARI\/trackers\/SRS\/statuses\/([^/]+)$/.exec(url);
      if (statusWrite) {
        const key = decodeURIComponent(statusWrite[1]!);
        calls.writes.push({ method, url, body });
        if (method === 'PATCH') {
          const b = body as { name?: string; category?: string; color?: string | null };
          def = {
            ...def,
            statuses: (def.statuses as Array<Record<string, unknown>>).map((s) =>
              s.key === key
                ? {
                    ...s,
                    name: b.name ?? s.name,
                    category: b.category ?? s.category,
                    color: b.color === undefined ? s.color : b.color,
                  }
                : s,
            ),
          };
          return noContent();
        }
      }
      if (url === '/v1/projects/ARI/trackers/SRS/transitions' && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as { name: string; from: string | null; to: string };
        const statuses = def.statuses as Array<{ id: string; key: string }>;
        const idOf = (key: string | null) =>
          key === null ? null : (statuses.find((s) => s.key === key)?.id ?? null);
        def = {
          ...def,
          transitions: [
            ...(def.transitions as Array<Record<string, unknown>>),
            {
              id: `t${(def.transitions as unknown[]).length + 1}`,
              name: b.name,
              fromStatusId: idOf(b.from),
              toStatusId: idOf(b.to),
            },
          ],
        };
        return json(200, { added: b.name });
      }
      if (url === '/v1/projects/ARI/trackers/SRS/layout' && method === 'PATCH') {
        calls.writes.push({ method, url, body });
        def = { ...def, layout: (body as { layout: unknown }).layout };
        return noContent();
      }
      if (url === '/v1/projects/ARI/trackers/SRS/type' && method === 'PATCH') {
        calls.writes.push({ method, url, body });
        def = { ...def, typeKey: (body as { typeKey: string | null }).typeKey };
        return noContent();
      }
      if (url === '/v1/projects/ARI/trackers/SRS/history-mode' && method === 'PATCH') {
        calls.writes.push({ method, url, body });
        def = { ...def, historyMode: (body as { mode: string }).mode };
        return noContent();
      }
      if (url === '/v1/projects/ARI/shared-fields') return json(200, shared);
      const sharedWrite = /^\/v1\/projects\/ARI\/shared-fields\/([^/]+)$/.exec(url);
      if (sharedWrite) {
        calls.writes.push({ method, url, body });
        const key = decodeURIComponent(sharedWrite[1]!);
        if (method === 'PUT') {
          const b = body as { label: string; type: string; config: Record<string, unknown> };
          shared = [
            ...shared.filter((f) => !(f.scope === 'project' && f.key === key)),
            { key, label: b.label, type: b.type, config: b.config ?? {}, scope: 'project' },
          ];
          return noContent();
        }
        if (method === 'DELETE') {
          shared = shared.filter((f) => !(f.scope === 'project' && f.key === key));
          return noContent();
        }
      }
      if (url === '/v1/projects/ARI/trackers/SRS/fields' && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as {
          key: string;
          label?: string;
          type?: string;
          config?: Record<string, unknown>;
        };
        def = {
          ...def,
          fields: [
            ...def.fields,
            {
              id: String(def.fields.length + 1),
              key: b.key,
              label: b.label ?? b.key,
              type: b.type ?? 'text',
              config: b.config ?? {},
              required: (b as { required?: boolean }).required ?? false,
              isContent: (b as { isContent?: boolean }).isContent ?? true,
              semanticRole: null,
              readRoles: (b as { readRoles?: string[] }).readRoles ?? null,
              writeRoles: (b as { writeRoles?: string[] }).writeRoles ?? null,
            },
          ],
        };
        return json(200, { added: b.key });
      }
      if (/^\/v1\/projects\/ARI\/trackers\/SRS\/fields\/[^/]+\/impact$/.test(url))
        return json(200, FIELD_IMPACT_RESPONSE);
      const fieldWrite = /^\/v1\/projects\/ARI\/trackers\/SRS\/fields\/([^/]+)(\?.*)?$/.exec(url);
      if (fieldWrite) {
        const key = decodeURIComponent(fieldWrite[1]!);
        calls.writes.push({ method, url, body });
        if (method === 'PATCH') {
          const b = body as {
            label?: string;
            required?: boolean;
            isContent?: boolean;
            readRoles?: string[] | null;
            writeRoles?: string[] | null;
          };
          def = {
            ...def,
            fields: def.fields.map((f) =>
              f.key === key
                ? {
                    ...f,
                    label: b.label ?? f.label,
                    required: b.required ?? f.required,
                    isContent: b.isContent ?? f.isContent,
                    readRoles: b.readRoles === undefined ? f.readRoles : b.readRoles,
                    writeRoles: b.writeRoles === undefined ? f.writeRoles : b.writeRoles,
                  }
                : f,
            ),
          };
          return noContent();
        }
        if (method === 'DELETE') {
          def = { ...def, fields: def.fields.filter((f) => f.key !== key) };
          return noContent();
        }
      }
      // — L74 : gabarits de tracker et création —
      if (url === '/v1/tracker-templates') return json(200, TRACKER_TEMPLATES_RESPONSE);
      if (url === '/v1/projects/ARI/trackers' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(201, { id: 't9', key: (body as { key: string }).key });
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
        trackers: [{ key: 'SRS', name: 'Exigences logicielles', category: null }],
      },
    },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function mount(entry: string, roles: string[]) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/p/:p/parametres/:s" element={<ProjectSettingsScreen />} />
            <Route path="/p/:p/parametres/:s/:tracker" element={<TrackerSettingsScreen />} />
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

describe('Paramètres du tracker, section Champs (L63, phase J)', () => {
  it('liste les champs du tracker (clé, libellé, type, droits) avec la navigation des 7 sections', async () => {
    stubTrackerSettingsApi();
    mount('/p/ARI/parametres/trackers/SRS', ['athena-admin']);
    const nav = await screen.findByRole('navigation', { name: T.navLabel });
    expect(within(nav).getByRole('link', { name: 'Champs' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Statuts' })).toBeTruthy();
    const table = await screen.findByRole('grid', { name: C.table.tableLabel('SRS') });
    expect(within(table).getAllByText('title').length).toBeGreaterThan(0);
    expect(within(table).getByText('Sévérité')).toBeTruthy();
    expect(within(table).getByText('select')).toBeTruthy();
    expect(within(table).getByText(/athena-qa/)).toBeTruthy();
    expect(within(table).getByText(C.rolesAll)).toBeTruthy();
    // le champ titre n’a pas d’action « Supprimer »
    const titleRow = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('title'))!;
    await userEvent.click(within(titleRow).getByRole('button', { name: C.actions.menu('title') }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: C.actions.remove })).toBeNull();
  });

  it('ajout d’un champ depuis un champ partagé : aperçu d’impact avant validation, POST consigné', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=champs', ['athena-admin']);
    await user.click(await screen.findByRole('button', { name: C.add }));
    const dialog = await screen.findByRole('dialog', { name: C.dialogs.add.title });
    expect(within(dialog).getByText(C.impact.title)).toBeTruthy();
    // depuis le champ partagé « severity » : libellé et type repris
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(C.dialogs.add.fromShared) }),
    );
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Sévérité commune (severity)' }));
    expect(within(dialog).getByDisplayValue('Sévérité commune')).toBeTruthy();
    // la clé est saisie à la main
    await user.type(within(dialog).getByLabelText(C.dialogs.add.key), 'sev2');
    expect(within(dialog).getByText(/est ajouté au tracker SRS \(2 tickets\)/)).toBeTruthy();
    expect(within(dialog).getByText(/Copié du champ partagé « severity »/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: C.dialogs.add.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/trackers/SRS/fields' &&
            (w.body as { key: string; fromShared: string }).key === 'sev2' &&
            (w.body as { fromShared: string }).fromShared === 'severity',
        ),
      ).toBe(true),
    );
    // la définition est relue : le nouveau champ apparaît
    const table = screen.getByRole('grid', { name: C.table.tableLabel('SRS') });
    await waitFor(() => expect(within(table).getByText('sev2')).toBeTruthy());
  });

  it('modification d’un champ : aperçu d’impact de l’API (GET …/impact) avant validation, PATCH consigné', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=champs', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: C.table.tableLabel('SRS') });
    const row = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('Sévérité'))!;
    await user.click(within(row).getByRole('button', { name: C.actions.menu('severity') }));
    await user.click(await screen.findByRole('menuitem', { name: C.actions.edit }));
    const dialog = await screen.findByRole('dialog', { name: C.dialogs.edit.title('severity') });
    expect(within(dialog).getByText(C.impact.title)).toBeTruthy();
    // l'aperçu de l'API est lu à l'ouverture de la fenêtre
    await waitFor(() =>
      expect(calls.urls).toContain('GET /v1/projects/ARI/trackers/SRS/fields/severity/impact'),
    );
    await waitFor(() => expect(within(dialog).getByText(C.impact.apiArtifacts(2))).toBeTruthy());
    expect(within(dialog).getByText(C.impact.apiWithValue(1))).toBeTruthy();
    // on rend le champ obligatoire : l'aperçu dit que le serveur refuserait (1 ticket sans valeur)
    await user.click(within(dialog).getByRole('checkbox', { name: C.dialogs.edit.required }));
    expect(within(dialog).getByText(C.impact.cannotBecomeRequired(1))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: C.dialogs.edit.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            w.url === '/v1/projects/ARI/trackers/SRS/fields/severity' &&
            (w.body as { required: boolean }).required === true,
        ),
      ).toBe(true),
    );
  });

  it('suppression d’un champ avec valeurs : aperçu d’impact, purge cochée, DELETE …?purge=true consigné', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=champs', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: C.table.tableLabel('SRS') });
    const row = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('Sévérité'))!;
    await user.click(within(row).getByRole('button', { name: C.actions.menu('severity') }));
    await user.click(await screen.findByRole('menuitem', { name: C.actions.remove }));
    const dialog = await screen.findByRole('alertdialog', {
      name: C.dialogs.remove.title('severity'),
    });
    expect(within(dialog).getByText(C.impact.title)).toBeTruthy();
    await waitFor(() => expect(within(dialog).getByText(C.impact.purgeNeeded(1))).toBeTruthy());
    // sans purge, la validation est bloquée
    const confirm = within(dialog).getByRole('button', { name: C.dialogs.remove.confirm });
    expect(confirm).toHaveProperty('disabled', true);
    await user.click(within(dialog).getByRole('checkbox', { name: C.dialogs.remove.purge }));
    await user.click(within(dialog).getByRole('button', { name: C.dialogs.remove.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'DELETE' &&
            w.url === '/v1/projects/ARI/trackers/SRS/fields/severity?purge=true',
        ),
      ).toBe(true),
    );
  });

  it('un rôle sans droit d’écriture (team-member) lit les champs sans bouton d’écriture ni aperçu d’API', async () => {
    const calls = stubTrackerSettingsApi(['athena-team-member']);
    mount('/p/ARI/parametres/trackers/SRS?onglet=champs', ['athena-team-member']);
    const table = await screen.findByRole('grid', { name: C.table.tableLabel('SRS') });
    expect(within(table).getByText('Sévérité')).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
    expect(calls.urls.some((u) => u.includes('/impact'))).toBe(false);
    expect(
      calls.urls.some(
        (u) => u.includes('/fields') && !u.includes('GET /v1/projects/ARI/trackers/SRS'),
      ),
    ).toBe(false);
  });

  it('la section Approbation (livrée en L77) lit le circuit du tracker', async () => {
    stubTrackerSettingsApi();
    mount('/p/ARI/parametres/trackers/SRS?onglet=approbation', ['athena-admin']);
    expect(await screen.findByText(T.approbation.none)).toBeTruthy();
    expect(screen.queryByText(T.notDelivered)).toBeNull();
    const nav = screen.getByRole('navigation', { name: T.navLabel });
    expect(
      within(nav).getByRole('link', { name: 'Approbation' }).getAttribute('aria-current'),
    ).toBe('page');
  });
});

describe('Paramètres du projet, sections Trackers et Champs partagés (L63)', () => {
  it('section Trackers : liste des trackers et lien « Configurer » vers les paramètres du tracker', async () => {
    stubTrackerSettingsApi();
    mount('/p/ARI/parametres/trackers', ['athena-admin']);
    const table = await screen.findByRole('grid', {
      name: S.trackersSection.table.tableLabel('ARI'),
    });
    expect(within(table).getByText('SRS')).toBeTruthy();
    const link = within(table).getByRole('link', { name: S.trackersSection.configure });
    expect(link.getAttribute('href')).toBe('/p/ARI/parametres/trackers/SRS?onglet=champs');
    expect(screen.getByRole('button', { name: S.trackersSection.create.button })).toBeTruthy();
  });

  it('Créer un tracker (L74) : départ vierge, aperçu avant validation, POST consigné, ouverture de ses paramètres', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers', ['athena-admin']);
    const D = S.trackersSection.create;
    await user.click(await screen.findByRole('button', { name: D.button }));
    const dialog = await screen.findByRole('dialog', { name: D.title });
    expect(within(dialog).getByText(S.trackersSection.impact.pending)).toBeTruthy();
    // clé déjà prise par un tracker du projet
    await user.type(within(dialog).getByRole('textbox', { name: D.key }), 'srs');
    expect(within(dialog).getByText(D.keyTaken('SRS'))).toBeTruthy();
    await user.clear(within(dialog).getByRole('textbox', { name: D.key }));
    await user.type(within(dialog).getByRole('textbox', { name: D.key }), 'risk');
    await user.type(within(dialog).getByRole('textbox', { name: D.name }), 'Risques');
    expect(
      within(dialog).getByText(S.trackersSection.impact.create('Risques', 'RISK')),
    ).toBeTruthy();
    expect(within(dialog).getByText(S.trackersSection.impact.statuses(3))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: D.confirm }));
    await waitFor(() => expect(calls.writes.some((w) => w.method === 'POST')).toBe(true));
    expect(calls.writes.find((w) => w.method === 'POST')).toEqual({
      method: 'POST',
      url: '/v1/projects/ARI/trackers',
      body: {
        key: 'RISK',
        name: 'Risques',
        fields: [
          { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
        ],
        statuses: [
          { key: 'open', name: 'À faire', category: 'todo' },
          { key: 'in_progress', name: 'En cours', category: 'in_progress' },
          { key: 'done', name: 'Terminé', category: 'done' },
        ],
        transitions: [
          { name: 'Démarrer', from: 'open', to: 'in_progress' },
          { name: 'Terminer', from: 'in_progress', to: 'done' },
          { name: 'Rouvrir', from: null, to: 'open' },
        ],
      },
    });
    expect(
      await screen.findByText(S.trackersSection.notifications.created('Risques', 'RISK')),
    ).toBeTruthy();
    // les paramètres du tracker créé s'ouvrent (section Général)
    expect(await screen.findByRole('navigation', { name: T.navLabel })).toBeTruthy();
  });

  it('Créer un tracker (L74) : ?creer=1 ouvre la fenêtre ; un gabarit apporte type, champs, statuts et transitions', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers?creer=1', ['athena-admin']);
    const D = S.trackersSection.create;
    const dialog = await screen.findByRole('dialog', { name: D.title });
    await user.click(await within(dialog).findByRole('button', { name: new RegExp(D.origin) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: D.templateOption('Anomalies'),
      }),
    );
    // la description du gabarit est proposée
    expect(
      (within(dialog).getByRole('textbox', { name: D.description }) as HTMLTextAreaElement).value,
    ).toBe('Défauts constatés');
    await user.type(within(dialog).getByRole('textbox', { name: D.key }), 'BUG');
    await user.type(within(dialog).getByRole('textbox', { name: D.name }), 'Anomalies');
    expect(within(dialog).getByText(S.trackersSection.impact.type('bug'))).toBeTruthy();
    expect(
      within(dialog).getByText(S.trackersSection.impact.fields(2, 'Titre, Sévérité')),
    ).toBeTruthy();
    expect(within(dialog).getByText(S.trackersSection.impact.transitions(1))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: D.confirm }));
    await waitFor(() => expect(calls.writes.some((w) => w.method === 'POST')).toBe(true));
    const body = calls.writes.find((w) => w.method === 'POST')?.body as Record<string, unknown>;
    expect(body['typeKey']).toBe('bug');
    expect(body['description']).toBe('Défauts constatés');
    expect(body['statuses']).toEqual([
      { key: 'new', name: 'Nouveau', category: 'todo' },
      { key: 'closed', name: 'Clos', category: 'done' },
    ]);
    expect(body['transitions']).toEqual([{ name: 'Clore', from: 'new', to: 'closed' }]);
  });

  it('section Champs partagés : liste (projet + organisation), ajout avec aperçu d’impact, PUT consigné', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/champs-partages', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: S.champsPartages.table.tableLabel });
    expect(within(table).getByText('severity')).toBeTruthy();
    expect(within(table).getByText('Sévérité commune')).toBeTruthy();
    expect(within(table).getByText(S.champsPartages.scope.organization)).toBeTruthy();
    // le champ de l'organisation n'a pas d'actions d'écriture
    const siteRow = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('site'))!;
    expect(within(siteRow).queryByRole('button')).toBeNull();

    await user.click(await screen.findByRole('button', { name: S.champsPartages.add }));
    const dialog = await screen.findByRole('dialog', { name: S.champsPartages.dialogs.add.title });
    expect(within(dialog).getByText(S.champsPartages.impact.title)).toBeTruthy();
    await user.type(within(dialog).getByLabelText(S.champsPartages.dialogs.add.key), 'priority');
    await user.type(within(dialog).getByLabelText(S.champsPartages.dialogs.add.label), 'Priorité');
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(S.champsPartages.dialogs.add.type) }),
    );
    await user.click(
      (await screen.findByRole('listbox')) &&
        within(await screen.findByRole('listbox')).getByRole('option', { name: 'select' }),
    );
    await user.type(within(dialog).getByLabelText(S.champsPartages.dialogs.add.options), 'P1, P2');
    expect(within(dialog).getByText(/est ajouté à la bibliothèque du projet ARI/)).toBeTruthy();
    expect(within(dialog).getByText(S.champsPartages.impact.copiesNote)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: S.champsPartages.dialogs.add.confirm }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PUT' &&
            w.url === '/v1/projects/ARI/shared-fields/priority' &&
            (w.body as { label: string; config: { options: string[] } }).config.options.join(
              ',',
            ) === 'P1,P2',
        ),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole('grid', { name: S.champsPartages.table.tableLabel })).getByText(
          'priority',
        ),
      ).toBeTruthy(),
    );
  });

  it('section Champs partagés : suppression d’un champ du projet, confirmation avec aperçu, DELETE consigné', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/champs-partages', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: S.champsPartages.table.tableLabel });
    const row = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('severity'))!;
    await user.click(
      within(row).getByRole('button', { name: S.champsPartages.actions.menu('severity') }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: S.champsPartages.actions.remove }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: S.champsPartages.dialogs.remove.title('severity'),
    });
    expect(within(dialog).getByText(S.champsPartages.impact.title)).toBeTruthy();
    expect(within(dialog).getByText(/est supprimé de la bibliothèque du projet ARI/)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: S.champsPartages.dialogs.remove.confirm }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'DELETE' && w.url === '/v1/projects/ARI/shared-fields/severity',
        ),
      ).toBe(true),
    );
  });
});

// ————————————————————————————————————————————————————————————————————————————
// L64 : sections Statuts, Workflow, Disposition, Général, Administrateurs

const ST = T.statuts;
const WF = T.workflow;
const DP = T.disposition;
const GE = T.general;
const AD = T.administrateurs;

describe('Paramètres du tracker, section Statuts (L64, phase J)', () => {
  it('liste les statuts (clé, nom, catégorie, teinte, transitions) ; ajout avec aperçu d’impact avant validation (POST …/statuses consigné)', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=statuts', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: ST.table.tableLabel('SRS') });
    expect(within(table).getByText('open')).toBeTruthy();
    expect(within(table).getByText('Ouvert')).toBeTruthy();
    expect(within(table).getByText(ST.table.transitionsCell(0, 1))).toBeTruthy();
    expect(within(table).getAllByText(ST.colorDefault).length).toBeGreaterThan(0);

    await user.click(await screen.findByRole('button', { name: ST.add }));
    const dialog = await screen.findByRole('dialog', { name: ST.dialogs.add.title });
    expect(within(dialog).getByText(ST.impact.title)).toBeTruthy();
    await user.type(within(dialog).getByLabelText(ST.dialogs.add.key), 'closed');
    await user.type(within(dialog).getByLabelText(ST.dialogs.add.name), 'Fermé');
    // catégorie « Terminé » et teinte « Rouge »
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(ST.dialogs.add.category) }),
    );
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: T.statutCategories['done']!,
      }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(ST.dialogs.add.color) }),
    );
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: T.hues['red']! }),
    );
    expect(
      within(dialog).getByText(/« closed » \(Fermé, catégorie Terminé, teinte Rouge\) est ajouté/),
    ).toBeTruthy();
    expect(within(dialog).getByText(ST.impact.clientNote)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: ST.dialogs.add.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/trackers/SRS/statuses' &&
            (w.body as { key: string; color: string | null }).key === 'closed' &&
            (w.body as { color: string | null }).color === 'red',
        ),
      ).toBe(true),
    );
    await waitFor(
      () =>
        expect(
          within(screen.getByRole('grid', { name: ST.table.tableLabel('SRS') })).getByText(
            'closed',
          ),
        ).toBeTruthy(),
      { timeout: 4000 },
    );
  });

  it('modification d’un statut : aperçu de→vers avant validation (PATCH …/statuses/:key consigné, clé immuable)', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=statuts', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: ST.table.tableLabel('SRS') });
    const row = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('open'))!;
    await user.click(within(row).getByRole('button', { name: ST.actions.menu('open') }));
    await user.click(await screen.findByRole('menuitem', { name: ST.actions.edit }));
    const dialog = await screen.findByRole('dialog', { name: ST.dialogs.edit.title('open') });
    expect(within(dialog).getByText(ST.dialogs.edit.immutable)).toBeTruthy();
    expect(within(dialog).getByText(ST.impact.title)).toBeTruthy();
    await user.clear(within(dialog).getByLabelText(ST.dialogs.edit.name));
    await user.type(within(dialog).getByLabelText(ST.dialogs.edit.name), 'À traiter');
    expect(within(dialog).getByText(ST.impact.changeName('Ouvert', 'À traiter'))).toBeTruthy();
    expect(within(dialog).getByText(ST.impact.usage(0, 1))).toBeTruthy();
    expect(within(dialog).getByText(ST.impact.noRemove)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: ST.dialogs.edit.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            w.url === '/v1/projects/ARI/trackers/SRS/statuses/open' &&
            (w.body as { name: string }).name === 'À traiter',
        ),
      ).toBe(true),
    );
  });

  it('un rôle sans droit d’écriture (team-member) lit les statuts sans bouton d’écriture', async () => {
    stubTrackerSettingsApi(['athena-team-member']);
    mount('/p/ARI/parametres/trackers/SRS?onglet=statuts', ['athena-team-member']);
    const table = await screen.findByRole('grid', { name: ST.table.tableLabel('SRS') });
    expect(within(table).getByText('Ouvert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: ST.add })).toBeNull();
  });
});

describe('Paramètres du tracker, section Workflow (L64, édition au clavier)', () => {
  it('graphe SVG : Entrée choisit départ puis arrivée, flèches déplacent le focus, Échap annule ; aperçu avant POST …/transitions', async () => {
    const calls = stubTrackerSettingsApi();
    mount('/p/ARI/parametres/trackers/SRS?onglet=workflow', ['athena-admin']);
    const graph = await screen.findByRole('group', { name: WF.graphLabel('SRS') });
    const section = screen.getByRole('region', { name: WF.title });
    const statusText = () =>
      within(section)
        .getAllByRole('status')
        .map((e) => e.textContent ?? '')
        .join(' | ');
    // nœuds : « Tout état », Ouvert, En revue — tous des boutons au clavier
    const open = within(graph).getByRole('button', { name: WF.nodeAria('Ouvert', false) });
    const review = within(graph).getByRole('button', { name: WF.nodeAria('En revue', false) });
    expect(within(graph).getByRole('button', { name: WF.anyState })).toBeTruthy();
    expect(within(graph).getByText('Mettre en revue')).toBeTruthy(); // libellé de l'arête

    // Entrée sur « Ouvert » : départ choisi
    open.focus();
    fireEvent.keyDown(open, { key: 'Enter' });
    expect(statusText()).toContain(WF.pickSource('Ouvert'));
    expect(within(graph).getByRole('button', { name: WF.nodeAria('Ouvert', true) })).toBeTruthy();

    // Flèche droite : le focus passe au nœud suivant (En revue)
    fireEvent.keyDown(open, { key: 'ArrowRight' });
    expect((document.activeElement as HTMLElement).dataset['nodeId']).toBe(
      within(graph).getByRole('button', { name: WF.nodeAria('En revue', false) }).dataset['nodeId'],
    );

    // Échap annule, puis on rejoue : départ Ouvert, arrivée En revue
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(statusText()).toContain(WF.pickNone);
    fireEvent.keyDown(open, { key: 'Enter' });
    fireEvent.keyDown(review, { key: 'Enter' });

    // la fenêtre de nommage s'ouvre, nom proposé, aperçu d'impact avant Valider
    const dialog = await screen.findByRole('dialog', {
      name: WF.dialogs.add.title('Ouvert', 'En revue'),
    });
    expect(within(dialog).getByDisplayValue('Ouvert → En revue')).toBeTruthy();
    expect(within(dialog).getByText(WF.impact.title)).toBeTruthy();
    expect(
      within(dialog).getByText(
        /La transition « Ouvert → En revue » de « Ouvert » vers « En revue » est ajoutée/,
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText(WF.impact.noEdit)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: WF.dialogs.add.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/trackers/SRS/transitions' &&
            (w.body as { from: string; to: string }).from === 'open' &&
            (w.body as { from: string; to: string }).to === 'review',
        ),
      ).toBe(true),
    );
    // la transition apparaît dans le tableau
    const table = screen.getByRole('grid', { name: WF.table.tableLabel('SRS') });
    await waitFor(() =>
      expect(within(table).getAllByText('Ouvert → En revue').length).toBeGreaterThan(0),
    );
  });

  it('un rôle sans droit d’écriture voit le graphe en lecture seule (nœuds non interactifs)', async () => {
    stubTrackerSettingsApi(['athena-team-member']);
    mount('/p/ARI/parametres/trackers/SRS?onglet=workflow', ['athena-team-member']);
    const graph = await screen.findByRole('group', { name: WF.graphLabel('SRS') });
    const section = screen.getByRole('region', { name: WF.title });
    const statusText = () =>
      within(section)
        .queryAllByRole('status')
        .map((e) => e.textContent ?? '')
        .join(' | ');
    expect(within(graph).queryAllByRole('button')).toHaveLength(0);
    expect(within(graph).getAllByRole('img').length).toBeGreaterThan(0);
    expect(statusText()).not.toContain(WF.pickNone);
    const table = await screen.findByRole('grid', { name: WF.table.tableLabel('SRS') });
    expect(within(table).getByText('Mettre en revue')).toBeTruthy();
  });
});

describe('Paramètres du tracker, section Disposition de la fiche (L64)', () => {
  it('disposition automatique affichée, « Personnaliser », déplacement + largeur, aperçu du diff avant PATCH …/layout, retour à l’automatique', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=disposition', ['athena-admin']);
    expect(await screen.findByText(DP.autoNote)).toBeTruthy();

    // personnaliser : l'éditeur part de la disposition automatique
    await user.click(await screen.findByRole('button', { name: DP.customize }));
    expect(screen.getByText(DP.customNote)).toBeTruthy();
    expect(screen.getByText('Sévérité')).toBeTruthy();

    // avancer « Sévérité » et passer sa largeur à 2/3
    await user.click(screen.getByRole('button', { name: DP.fields.later('Sévérité') }));
    await user.click(
      screen.getByRole('button', {
        name: `${DP.fields.width('Sévérité')} : ${DP.fields.columns(2)}`,
      }),
    );

    // enregistrer : fenêtre avec l'aperçu d'impact du diff avant « Valider »
    await user.click(screen.getByRole('button', { name: DP.save }));
    const dialog = await screen.findByRole('dialog', { name: DP.save });
    expect(within(dialog).getByText(DP.impact.title)).toBeTruthy();
    expect(within(dialog).getByText(DP.impact.sectionsAdded(1))).toBeTruthy();
    expect(within(dialog).getByText(DP.impact.clientNote)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: DP.save }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            w.url === '/v1/projects/ARI/trackers/SRS/layout' &&
            (
              w.body as {
                layout: { sections: { fields: { key: string; span: number }[] }[] };
              }
            ).layout.sections.some((s) =>
              s.fields.some((f) => f.key === 'severity' && f.span === 2),
            ),
        ),
      ).toBe(true),
    );
    // après relecture, la disposition est personnalisée
    await waitFor(() => expect(screen.getByText(DP.customNote)).toBeTruthy());

    // retour à la disposition automatique : fenêtre d'aperçu puis PATCH layout null
    await user.click(screen.getByRole('button', { name: DP.backToAuto }));
    const alert = await screen.findByRole('alertdialog', { name: DP.backToAuto });
    expect(within(alert).getByText(DP.impact.title)).toBeTruthy();
    expect(within(alert).getByText(DP.impact.toAuto)).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: DP.backToAuto }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            w.url === '/v1/projects/ARI/trackers/SRS/layout' &&
            (w.body as { layout: unknown }).layout === null,
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.getByText(DP.autoNote)).toBeTruthy());
  });
});

describe('Paramètres du tracker, section Général (L64)', () => {
  it('type et mode d’historique : aperçu de→vers avant Valider (PATCH …/type et …/history-mode consignés)', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=general', ['athena-admin']);
    expect(await screen.findByText(GE.impact.title)).toBeTruthy();
    await screen.findByText(GE.type.current('Bug'));

    // changer le type : « Exigence » (type de l'organisation, version modifiée)
    await user.click(screen.getByRole('button', { name: new RegExp(GE.type.label) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: /Exigence \(type de l’organisation, version modifiée\)/,
      }),
    );
    expect(screen.getByText(GE.impact.type('Bug', 'Exigence'))).toBeTruthy();

    // passer le mode d'historique en merge request
    await user.click(screen.getByRole('radio', { name: GE.historyMode['merge_request']! }));
    expect(screen.getByText(GE.impact.historyMode('Direct', 'Merge request'))).toBeTruthy();
    expect(screen.getByText(GE.impact.artifacts(2))).toBeTruthy();

    await user.click(screen.getByRole('button', { name: GE.save }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            w.url === '/v1/projects/ARI/trackers/SRS/type' &&
            (w.body as { typeKey: string }).typeKey === 'exigence',
        ),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            w.url === '/v1/projects/ARI/trackers/SRS/history-mode' &&
            (w.body as { mode: string }).mode === 'merge_request',
        ),
      ).toBe(true),
    );
  });
});

describe('Paramètres du tracker, section Administrateurs (L64)', () => {
  it('liste des administrateurs délégués, ajout (PUT …/admins/:subject) et retrait (DELETE) avec aperçu avant validation', async () => {
    const calls = stubTrackerSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/trackers/SRS?onglet=administrateurs', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: AD.table.tableLabel('SRS') });
    expect(within(table).getByText('Autre Personne')).toBeTruthy();
    // la personne déléguée est nommée, son identifiant de compte n'est pas affiché
    expect(within(table).queryByText('u9')).toBeNull();

    // ajout : choisir un compte de l'organisation, aperçu avant Valider
    await user.click(await screen.findByRole('button', { name: AD.add }));
    const dialog = await screen.findByRole('dialog', { name: AD.dialogs.add.title });
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(AD.dialogs.add.person) }),
    );
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: 'Chef Projet (pm.dev)',
      }),
    );
    expect(within(dialog).getByText(AD.impact.grant('Chef Projet (pm.dev)', 'SRS'))).toBeTruthy();
    expect(within(dialog).getByText(AD.impact.clientNote)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: AD.dialogs.add.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'PUT' && w.url === '/v1/projects/ARI/trackers/SRS/admins/u3',
        ),
      ).toBe(true),
    );
    await waitFor(
      () =>
        expect(
          within(screen.getByRole('grid', { name: AD.table.tableLabel('SRS') })).getByText(
            'Chef Projet',
          ),
        ).toBeTruthy(),
      { timeout: 4000 },
    );

    // retrait : fenêtre de confirmation avec aperçu, DELETE consigné
    const grid = screen.getByRole('grid', { name: AD.table.tableLabel('SRS') });
    const row = within(grid)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('Autre Personne'))!;
    await user.click(within(row).getByRole('button', { name: AD.actions.menu('Autre Personne') }));
    await user.click(await screen.findByRole('menuitem', { name: AD.actions.revoke }));
    const alert = await screen.findByRole('alertdialog', {
      name: AD.dialogs.revoke.title('Autre Personne'),
    });
    expect(within(alert).getByText(AD.impact.title)).toBeTruthy();
    expect(within(alert).getByText(AD.impact.revoke('Autre Personne', 'SRS'))).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: AD.dialogs.revoke.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'DELETE' && w.url === '/v1/projects/ARI/trackers/SRS/admins/u9',
        ),
      ).toBe(true),
    );
  });

  it('un non-responsable (team-member) voit la section en lecture seule avec la note « réservé »', async () => {
    stubTrackerSettingsApi(['athena-team-member']);
    mount('/p/ARI/parametres/trackers/SRS?onglet=administrateurs', ['athena-team-member']);
    const table = await screen.findByRole('grid', { name: AD.table.tableLabel('SRS') });
    expect(within(table).getByText('Autre Personne')).toBeTruthy();
    expect(screen.getByText(AD.reserved)).toBeTruthy();
    expect(screen.queryByRole('button', { name: AD.add })).toBeNull();
  });
});
