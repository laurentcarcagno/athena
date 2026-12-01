// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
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
  TRACKERS_RESPONSE,
} from './settings-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const noContent = () => new Response(null, { status: 204 });

const S = fr.settings;
const T = S.tracker;
const C = T.champs;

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
      if (url === '/v1/projects/ARI/trackers') return json(200, TRACKERS_RESPONSE);
      if (url === '/v1/projects/ARI/trackers/SRS') return json(200, def);
      if (url === '/v1/projects/ARI/trackers/SRS/admins') return json(200, TRACKER_ADMINS_RESPONSE);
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

  it('une section non livrée (Approbation) affiche la note de non-livraison', async () => {
    stubTrackerSettingsApi();
    mount('/p/ARI/parametres/trackers/SRS?onglet=approbation', ['athena-admin']);
    expect(await screen.findByText(T.notDelivered)).toBeTruthy();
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
    expect(screen.getByText(S.trackersSection.createNotDelivered)).toBeTruthy();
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
