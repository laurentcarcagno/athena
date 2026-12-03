// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { ProjectSettingsScreen } from './SettingsScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const L = fr.settings.typesDeLien;
const R = fr.settings.reglesDeCouverture;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

const LINK_TYPES = [
  {
    key: 'parent',
    outwardLabel: 'est parent de',
    inwardLabel: 'est enfant de',
    hierarchical: true,
    ordered: false,
    scope: 'organization',
  },
  {
    key: 'teste_par',
    outwardLabel: 'est testé par',
    inwardLabel: 'teste',
    hierarchical: false,
    ordered: false,
    scope: 'project',
  },
];

const RULE = (key: string, scope: string, extra: Record<string, unknown> = {}) => ({
  key,
  scope,
  name: `Règle ${key}`,
  fromTracker: 'SRS',
  linkType: 'teste_par',
  direction: 'any',
  minCount: 1,
  statuses: [],
  threshold: { target: 100 },
  total: 0,
  covered: 0,
  rate: null,
  level: 'none',
  suspect: 0,
  gaps: [],
  atql: { total: '', gaps: '', suspect: '' },
  error: null,
  ...extra,
});

/** L'API simulée du lot L76 : types de lien et règles du projet (écritures appliquées), règles de l'organisation. */
function stubL76Api(roles: string[] = ['athena-admin']): Calls {
  const calls: Calls = { urls: [], writes: [] };
  let types: Array<Record<string, unknown>> = structuredClone(LINK_TYPES);
  let rules: Array<Record<string, unknown>> = [
    RULE('exig-testees', 'project', { threshold: { target: 90, warning: 70 } }),
    RULE('risques', 'organization', { name: 'Risques couverts', fromTracker: 'RISK' }),
  ];
  const orgRules = [
    RULE('risques', 'organization', { name: 'Risques couverts', fromTracker: 'RISK' }),
    RULE('exig-testees', 'organization', { name: 'Exigences (organisation)' }),
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'admin.dev',
            name: 'Admin Dev',
            email: null,
            roles,
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/projects/ARI/link-types') {
        if (method === 'POST') {
          calls.writes.push({ method, url, body });
          types = [...types, { ...body, ordered: false, scope: 'project' }];
          return json(201, { created: true });
        }
        return json(200, types);
      }
      if (url === '/v1/coverage-rules') return json(200, orgRules);
      if (url === '/v1/projects/ARI/coverage') return json(200, rules);
      if (url === '/v1/projects/ARI/coverage-rules' && method === 'POST') {
        calls.writes.push({ method, url, body });
        rules = [
          RULE(String(body!['key']), 'project', body!),
          ...rules.filter((r) => r['key'] !== body!['key']),
        ];
        return json(200, { key: body!['key'] });
      }
      const one = /^\/v1\/projects\/ARI\/coverage-rules\/([^/]+)$/.exec(url);
      if (one) {
        calls.writes.push({ method, url, body });
        const key = decodeURIComponent(one[1]!);
        if (method === 'DELETE') {
          rules = rules.filter((r) => !(r['key'] === key && r['scope'] === 'project'));
          return new Response(null, { status: 204 });
        }
        rules = rules.map((r) => (r['key'] === key ? { ...r, ...body } : r));
        return json(200, { key });
      }
      return json(404, { error: 'inconnu', message: url });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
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
        trackers: [
          { key: 'SRS', name: 'Exigences', category: null },
          { key: 'TST', name: 'Tests', category: null },
        ],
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

const pick = async (
  user: ReturnType<typeof userEvent.setup>,
  scope: HTMLElement,
  label: string,
  option: string,
) => {
  await user.click(within(scope).getByRole('button', { name: new RegExp(label) }));
  await user.click(
    within(await screen.findByRole('listbox')).getByRole('option', { name: option }),
  );
};

describe('Paramètres du projet — Types de lien (L76)', () => {
  it('liste les types et leur portée ; créer un type qui remplace celui de l’organisation : aperçu, POST, liste relue', async () => {
    const calls = stubL76Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/types-de-lien');
    const table = await screen.findByRole('table', { name: L.table.caption('ARI') });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText(L.scopes.organization)).toBeTruthy();
    expect(within(rows[2]!).getByText(L.scopes.project)).toBeTruthy();
    expect(screen.getByText(L.noEdit)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: L.create.button }));
    const dialog = await screen.findByRole('dialog', { name: L.create.title });
    await user.type(within(dialog).getByRole('textbox', { name: L.create.key }), 'teste par');
    expect(within(dialog).getByText(L.create.keyTaken)).toBeTruthy();
    await user.clear(within(dialog).getByRole('textbox', { name: L.create.key }));
    await user.type(within(dialog).getByRole('textbox', { name: L.create.key }), 'Parent');
    await user.type(within(dialog).getByRole('textbox', { name: L.create.outward }), 'contient');
    await user.type(
      within(dialog).getByRole('textbox', { name: L.create.inward }),
      'fait partie de',
    );
    await user.click(within(dialog).getByRole('checkbox', { name: L.create.hierarchical }));
    expect(within(dialog).getByText(L.create.keyNormalized('parent'))).toBeTruthy();
    expect(
      within(dialog).getByText(
        L.create.impact.create('parent', 'ARI', 'contient', 'fait partie de'),
      ),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(L.create.impact.replaces('parent', 'est parent de')),
    ).toBeTruthy();
    expect(within(dialog).getByText(L.create.impact.hierarchical)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.create.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        {
          method: 'POST',
          url: '/v1/projects/ARI/link-types',
          body: {
            key: 'parent',
            outwardLabel: 'contient',
            inwardLabel: 'fait partie de',
            hierarchical: true,
          },
        },
      ]),
    );
    expect(await screen.findByText(L.notifications.created('parent', 'ARI'))).toBeTruthy();
    await waitFor(() =>
      expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4),
    );
  });

  it('un membre d’équipe lit les types sans « Créer un type de lien »', async () => {
    stubL76Api(['athena-team-member']);
    mount('/p/ARI/parametres/types-de-lien', ['athena-team-member']);
    expect(await screen.findByRole('table', { name: L.table.caption('ARI') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: L.create.button })).toBeNull();
  });
});

describe('Paramètres du projet — Règles de couverture (L76)', () => {
  it('liste les règles du projet et celles reprises de l’organisation ; créer une règle qui en remplace une', async () => {
    const calls = stubL76Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/regles-de-couverture');
    const table = await screen.findByRole('table', { name: R.table.caption('ARI') });
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText(R.threshold(90, 70))).toBeTruthy();
    expect(within(rows[1]!).getByRole('button', { name: R.editOf('exig-testees') })).toBeTruthy();
    expect(within(rows[2]!).getByText(R.inherited)).toBeTruthy();
    expect(within(rows[2]!).queryByRole('button', { name: R.editOf('risques') })).toBeNull();

    await user.click(screen.getByRole('button', { name: R.create }));
    const dialog = await screen.findByRole('dialog', { name: R.dialog.createTitle });
    expect(within(dialog).getByText(R.dialog.impact.pending)).toBeTruthy();
    await user.type(within(dialog).getByRole('textbox', { name: R.dialog.key }), 'risques');
    await user.type(
      within(dialog).getByRole('textbox', { name: R.dialog.name }),
      'Risques mitigés',
    );
    await pick(user, dialog, R.dialog.fromTracker, 'TST — Tests');
    await pick(user, dialog, R.dialog.linkType, 'est testé par (teste_par)');
    const target = within(dialog).getByRole('textbox', { name: R.dialog.target });
    await user.clear(target);
    await user.type(target, '80');
    expect(
      within(dialog).getByText(R.dialog.impact.create('risques', 'TST', 'teste_par', 1, 80)),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(R.dialog.impact.replaces('risques', 'Risques couverts')),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: R.dialog.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        {
          method: 'POST',
          url: '/v1/projects/ARI/coverage-rules',
          body: {
            key: 'risques',
            name: 'Risques mitigés',
            fromTracker: 'TST',
            linkType: 'teste_par',
            direction: 'any',
            minCount: 1,
            statuses: [],
            threshold: { target: 80 },
          },
        },
      ]),
    );
    expect(await screen.findByText(R.notifications.created('risques', 'ARI'))).toBeTruthy();
  });

  it('modifier puis supprimer une règle du projet : PUT, puis confirmation qui annonce la règle de l’organisation de retour', async () => {
    const calls = stubL76Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/regles-de-couverture');
    await user.click(await screen.findByRole('button', { name: R.editOf('exig-testees') }));
    const dialog = await screen.findByRole('dialog', { name: R.dialog.editTitle('exig-testees') });
    const warning = within(dialog).getByRole('textbox', { name: R.dialog.warning });
    await user.clear(warning);
    await user.click(within(dialog).getByRole('button', { name: R.dialog.confirm }));
    await waitFor(() => expect(calls.writes[0]?.method).toBe('PUT'));
    expect(calls.writes[0]).toMatchObject({
      url: '/v1/projects/ARI/coverage-rules/exig-testees',
      body: { name: 'Règle exig-testees', threshold: { target: 90 } },
    });
    expect(await screen.findByText(R.notifications.updated('exig-testees'))).toBeTruthy();

    await user.click(await screen.findByRole('button', { name: R.removeOf('exig-testees') }));
    const confirm = await screen.findByRole('alertdialog', {
      name: R.removeDialog.title('exig-testees'),
    });
    expect(
      within(confirm).getByText(
        R.removeDialog.fallback('exig-testees', 'Exigences (organisation)'),
      ),
    ).toBeTruthy();
    await user.click(within(confirm).getByRole('button', { name: R.removeDialog.confirm }));
    await waitFor(() =>
      expect(calls.writes[1]).toEqual({
        method: 'DELETE',
        url: '/v1/projects/ARI/coverage-rules/exig-testees',
        body: null,
      }),
    );
    expect(await screen.findByText(R.notifications.removed('exig-testees'))).toBeTruthy();
  });

  it('la section est réservée à l’administrateur', async () => {
    stubL76Api(['athena-pm']);
    mount('/p/ARI/parametres/regles-de-couverture', ['athena-pm']);
    expect(await screen.findByText(fr.settings.reserved.title)).toBeTruthy();
  });
});
