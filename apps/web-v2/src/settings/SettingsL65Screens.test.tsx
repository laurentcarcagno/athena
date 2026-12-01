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
import {
  APPROVALS_RESPONSE,
  BASELINE_DIFF_RESPONSE,
  BASELINE_EXPORT_RESPONSE,
  BASELINES_RESPONSE,
  BOARDS_RESPONSE,
  RULES_RESPONSE,
  RULE_RUNS_RESPONSE,
  TRACKERS_RESPONSE,
} from './settings-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const noContent = () => new Response(null, { status: 204 });

const S = fr.settings;
const B = S.boards;
const A = S.automatisations;
const BL = S.baselines;
const AP = S.approbations;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/**
 * Simule l'API des quatre sections L65 de `/p/:p/parametres/:s` : boards (`GET/POST …/boards`), automatisations
 * (`GET/POST …/automations`, `POST /v1/automations/:id/:state`, `GET /v1/automations/:id/runs`), baselines
 * (`GET/POST …/baselines`, `GET …/baselines-diff[/export]`) et approbations (`GET …/approvals`,
 * `PUT …/required`, `POST …/decision`). Les écritures sont appliquées à l'état simulé et consignées.
 */
function stubL65Api(options: { baselines503?: boolean } = {}): Calls {
  const calls: Calls = { urls: [], writes: [] };
  let boards: Array<Record<string, unknown>> = structuredClone(BOARDS_RESPONSE);
  let rules: Array<Record<string, unknown>> = structuredClone(RULES_RESPONSE);
  let baselines: Array<Record<string, unknown>> = structuredClone(BASELINES_RESPONSE);
  let approvals: Array<Record<string, unknown>> = structuredClone(APPROVALS_RESPONSE);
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
            roles: ['athena-admin', 'athena-qa'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/projects/ARI/trackers') return json(200, TRACKERS_RESPONSE);
      if (url === '/v1/projects/ARI/boards') {
        if (method === 'GET') return json(200, boards);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          const b = body as { key: string; name: string; trackerKeys: string[] };
          boards = [...boards, { key: b.key, name: b.name, trackerKeys: b.trackerKeys }];
          return json(200, { key: b.key });
        }
      }
      if (url === '/v1/projects/ARI/automations') {
        if (method === 'GET') return json(200, rules);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          const b = body as { name: string };
          const id = `r${rules.length + 1}`;
          rules = [
            ...rules,
            {
              id,
              name: b.name,
              enabled: true,
              trigger: (body as { trigger: string }).trigger,
              condition: (body as { condition: string }).condition,
              actions: (body as { actions: unknown[] }).actions,
            },
          ];
          return json(200, { id });
        }
      }
      const toggle = /^\/v1\/automations\/([^/]+)\/(enable|disable)$/.exec(url);
      if (toggle && method === 'POST') {
        calls.writes.push({ method, url, body });
        rules = rules.map((r) =>
          r.id === toggle[1] ? { ...r, enabled: toggle[2] === 'enable' } : r,
        );
        return noContent();
      }
      const runs = /^\/v1\/automations\/([^/]+)\/runs$/.exec(url);
      if (runs && method === 'GET') return json(200, RULE_RUNS_RESPONSE);
      if (url === '/v1/projects/ARI/baselines') {
        if (options.baselines503)
          return json(503, {
            error: 'unavailable',
            message: 'Historique GitLab non configuré.',
            details: [],
          });
        if (method === 'GET') return json(200, baselines);
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          const b = body as { name: string };
          baselines = [
            {
              name: b.name,
              gitTag: `refs/tags/${b.name}`,
              gitSha: 'feedfacefeedface',
              docShas: {},
              createdBy: 'u1',
              createdAt: '2026-11-22T10:00:00.000Z',
            },
            ...baselines,
          ];
          return json(200, baselines[0]);
        }
      }
      if (url.startsWith('/v1/projects/ARI/baselines-diff/export'))
        return json(200, BASELINE_EXPORT_RESPONSE);
      if (url.startsWith('/v1/projects/ARI/baselines-diff'))
        return json(200, BASELINE_DIFF_RESPONSE);
      if (url === '/v1/projects/ARI/approvals') {
        if (method === 'GET') return json(200, approvals);
      }
      const required = /^\/v1\/projects\/ARI\/approvals\/([^/]+)\/([^/]+)\/required$/.exec(url);
      if (required && method === 'PUT') {
        calls.writes.push({ method, url, body });
        approvals = approvals.map((o) =>
          o.type === required[1] && o.ref === decodeURIComponent(required[2]!)
            ? {
                ...o,
                requiresApproval: (body as { required: boolean }).required,
                state: (body as { required: boolean }).required ? 'pending' : 'not_required',
              }
            : o,
        );
        return json(200, body);
      }
      const decision = /^\/v1\/projects\/ARI\/approvals\/([^/]+)\/([^/]+)\/decision$/.exec(url);
      if (decision && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as { decision: string; comment: string };
        approvals = approvals.map((o) =>
          o.type === decision[1] && o.ref === decodeURIComponent(decision[2]!)
            ? {
                ...o,
                state: b.decision === 'approved' ? 'approved' : 'rejected',
                decisions: [
                  {
                    approver: 'u1',
                    approverName: 'Admin Dev',
                    decision: b.decision as 'approved' | 'rejected',
                    comment: b.comment,
                    decidedAt: '2026-11-22T10:00:00.000Z',
                  },
                ],
              }
            : o,
        );
        return json(
          200,
          approvals.find(
            (o) => o.type === decision[1] && o.ref === decodeURIComponent(decision[2]!),
          ),
        );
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
        trackers: [{ key: 'BUG', name: 'Bugs', category: null }],
      },
    },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function mount(entry: string, roles: string[] = ['athena-admin']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/p/:p/parametres/:s" element={<ProjectSettingsScreen />} />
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

describe('Paramètres du projet, section Boards (L65)', () => {
  it('liste les boards et crée un board : aperçu d’impact avant validation, POST consigné', async () => {
    const calls = stubL65Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/boards');
    const table = await screen.findByRole('grid', { name: B.table.tableLabel('ARI') });
    expect(within(table).getByText('kanban')).toBeTruthy();
    expect(within(table).getByText('Kanban')).toBeTruthy();
    expect(within(table).getByRole('link', { name: B.open })).toBeTruthy();

    await user.click(await screen.findByRole('button', { name: B.add }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(B.impact.title)).toBeTruthy();
    expect(within(dialog).getByText(B.impact.pending)).toBeTruthy();
    await user.type(within(dialog).getByLabelText(B.dialogs.add.key), 'suivi');
    await user.type(within(dialog).getByLabelText(B.dialogs.add.name), 'Suivi hebdo');
    await user.click(within(dialog).getByRole('checkbox', { name: /Exigences logicielles/ }));
    await user.type(
      within(dialog).getByLabelText(B.dialogs.add.columns),
      'À faire=open{enter}En cours=in_progress|3{enter}Fait=done',
    );
    await expect(
      within(dialog).getByText(/Le board « Suivi hebdo » \(suivi\) sera créé/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: B.dialogs.add.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/boards'),
      ).toBe(true),
    );
    const post = calls.writes.find((w) => w.url === '/v1/projects/ARI/boards');
    expect(post?.body).toMatchObject({
      key: 'suivi',
      name: 'Suivi hebdo',
      trackerKeys: ['SRS'],
      columns: [
        { name: 'À faire', statuses: ['open'] },
        { name: 'En cours', statuses: ['in_progress'], wipLimit: 3 },
        { name: 'Fait', statuses: ['done'] },
      ],
    });
    // la liste relue montre le nouveau board
    await expect(
      within(await screen.findByRole('grid', { name: B.table.tableLabel('ARI') })).findByText(
        'suivi',
      ),
    ).resolves.toBeTruthy();
  });
});

describe('Paramètres du projet, section Automatisations (L65)', () => {
  it('liste les règles, crée depuis un modèle avec aperçu d’impact (POST consigné), désactive une règle (POST consigné) et lit ses exécutions', async () => {
    const calls = stubL65Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/automatisations');
    const table = await screen.findByRole('grid', { name: A.table.tableLabel('ARI') });
    expect(within(table).getByText('Bug bloquant signalé')).toBeTruthy();
    expect(within(table).getByText(A.state.enabled)).toBeTruthy();
    expect(within(table).getByText(A.state.disabled)).toBeTruthy();
    expect(within(table).getByText('severity = bloquante')).toBeTruthy();

    // création depuis le 2e modèle : la fenêtre préremplit et affiche l'aperçu avant validation
    await user.click(
      await screen.findByRole('button', { name: A.templates.useFor(A.templates.items[1]!.name) }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(A.impact.title)).toBeTruthy();
    expect(within(dialog).getByText(/sera créée active/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: A.form.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/automations'),
      ).toBe(true),
    );
    const post = calls.writes.find((w) => w.url === '/v1/projects/ARI/automations');
    expect(post?.body).toMatchObject({
      name: A.templates.items[1]!.name,
      trigger: 'artifact.transitioned',
      condition: 'status = approved',
      actions: [{ type: 'comment', body: A.templates.items[1]!.body }],
    });

    // désactivation de la règle active : fenêtre avec aperçu, POST /v1/automations/r1/disable consigné
    const row = within(table).getByRole('row', { name: /Bug bloquant signalé/ });
    await user.click(within(row).getByRole('button', { name: /Actions/ }));
    await user.click(await screen.findByRole('menuitem', { name: A.disable }));
    const alert = await screen.findByRole('alertdialog', { name: 'Bug bloquant signalé' });
    expect(within(alert).getByText(A.impact.toggleDisable('Bug bloquant signalé'))).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: A.form.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.url === '/v1/automations/r1/disable')).toBe(true),
    );

    // historique des exécutions
    const row2 = within(
      await screen.findByRole('grid', { name: A.table.tableLabel('ARI') }),
    ).getByRole('row', { name: /Bug bloquant signalé/ });
    await user.click(within(row2).getByRole('button', { name: /Actions/ }));
    await user.click(await screen.findByRole('menuitem', { name: A.runs }));
    const runsDialog = await screen.findByRole('dialog', {
      name: A.runsDialog.title('Bug bloquant signalé'),
    });
    expect(within(runsDialog).getByText('ARI-BUG-0001')).toBeTruthy();
    expect(calls.urls.some((u) => u === 'GET /v1/automations/r1/runs')).toBe(true);
  });
});

describe('Paramètres du projet, section Baselines (L65)', () => {
  it('liste les baselines, compare deux baselines (GET consigné) et crée une baseline avec aperçu d’impact (POST consigné)', async () => {
    const calls = stubL65Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/baselines');
    const table = await screen.findByRole('grid', { name: BL.table.tableLabel('ARI') });
    expect(within(table).getByText('v2.0')).toBeTruthy();
    expect(within(table).getByText('v1.0')).toBeTruthy();
    expect(within(table).getByText('abcdef12')).toBeTruthy();

    // comparaison par défaut (v1.0 → v2.0)
    await user.click(await screen.findByRole('button', { name: BL.compare.compare }));
    await expect(screen.findByText(BL.compare.summary('v1.0', 'v2.0', 6))).resolves.toBeTruthy();
    expect(
      calls.urls.some((u) => u === 'GET /v1/projects/ARI/baselines-diff?from=v1.0&to=v2.0'),
    ).toBe(true);
    expect(await screen.findByText('ARI-BUG-0007')).toBeTruthy();
    expect(await screen.findByText('URD-12')).toBeTruthy();

    // export CSV (GET consigné)
    await user.click(await screen.findByRole('button', { name: BL.compare.exportCsv }));
    await waitFor(() =>
      expect(
        calls.urls.some((u) =>
          u.startsWith('GET /v1/projects/ARI/baselines-diff/export?from=v1.0&to=v2.0'),
        ),
      ).toBe(true),
    );

    // création avec aperçu d'impact avant validation
    await user.click(await screen.findByRole('button', { name: BL.create }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(BL.impact.title)).toBeTruthy();
    await user.type(within(dialog).getByLabelText(BL.dialogs.create.name), 'v3.0');
    expect(within(dialog).getByText(BL.impact.create('v3.0'))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: BL.dialogs.create.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/baselines'),
      ).toBe(true),
    );
  });

  it('dit l’indisponibilité quand l’historique GitLab n’est pas configuré (503 dit tel quel)', async () => {
    stubL65Api({ baselines503: true });
    mount('/p/ARI/parametres/baselines');
    expect(await screen.findByText(BL.loadError.title)).toBeTruthy();
    expect(await screen.findByText(/Historique GitLab non configuré/)).toBeTruthy();
    expect(await screen.findByText(BL.unavailable)).toBeTruthy();
  });
});

describe('Paramètres du projet, section Approbations (L65)', () => {
  it('liste les objets et leurs états, exige une approbation avec aperçu d’impact (PUT consigné) et décide (POST consigné)', async () => {
    const calls = stubL65Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/approbations', ['athena-admin', 'athena-qa']);
    const table = await screen.findByRole('grid', { name: AP.table.tableLabel('ARI') });
    expect(within(table).getByText('V2.0')).toBeTruthy();
    expect(within(table).getByText(AP.states['pending']!)).toBeTruthy();
    expect(within(table).getByText(AP.states['not_required']!)).toBeTruthy();
    expect(within(table).getByText(/Approuvée par Qa Dev/)).toBeTruthy();

    // lever l'exigence sur le jalon V2.0 : aperçu avant validation, PUT consigné
    await user.click(await screen.findByRole('button', { name: `${AP.drop} V2.0` }));
    const alert = await screen.findByRole('alertdialog', {
      name: AP.dialogs.require.dropTitle('V2.0'),
    });
    expect(within(alert).getByText(AP.impact.drop('Jalon', 'V2.0'))).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: AP.dialogs.require.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'PUT' && w.url === '/v1/projects/ARI/approvals/release/V2.0/required',
        ),
      ).toBe(true),
    );

    // décision d'approbation (rôle qa) : aperçu avant validation, POST consigné
    await user.click(await screen.findByRole('button', { name: `${AP.approve} v1.0` }));
    const dialog = await screen.findByRole('alertdialog', {
      name: AP.dialogs.decide.approveTitle('v1.0'),
    });
    expect(within(dialog).getByText(AP.impact.approve('Baseline', 'v1.0'))).toBeTruthy();
    await user.type(within(dialog).getByLabelText(AP.dialogs.decide.comment), 'revu');
    await user.click(
      within(dialog).getByRole('button', { name: AP.dialogs.decide.confirmApprove }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' && w.url === '/v1/projects/ARI/approvals/baseline/v1.0/decision',
        ),
      ).toBe(true),
    );
    const post = calls.writes.find((w) => w.url.endsWith('/decision'));
    expect(post?.body).toEqual({ decision: 'approved', comment: 'revu' });
  });

  it('en lecture seule (team-member), la section liste sans boutons d’écriture', async () => {
    stubL65Api();
    mount('/p/ARI/parametres/approbations', ['athena-team-member']);
    const table = await screen.findByRole('grid', { name: AP.table.tableLabel('ARI') });
    expect(within(table).getByText('V2.0')).toBeTruthy();
    expect(screen.queryByRole('button', { name: `${AP.require} V2.0` })).toBeNull();
    expect(screen.queryByRole('button', { name: `${AP.approve} v1.0` })).toBeNull();
    expect(screen.getByText(AP.qaOnly)).toBeTruthy();
  });
});
