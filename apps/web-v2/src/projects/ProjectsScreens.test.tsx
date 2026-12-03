// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { AriaRouter } from '../App';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { PreferencesProvider } from '../preferences/provider';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { ProjectsScreen } from './ProjectsScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const P = fr.projects;

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

const TEMPLATES = [
  {
    key: 'spatial',
    name: 'Projet spatial',
    description: '',
    builtin: true,
    modified: false,
    trackers: [{ key: 'REQ' }, { key: 'RSK' }],
    normative: {
      criticality: {
        label: 'Catégorie',
        categories: [
          { key: 'A', name: 'Catastrophique' },
          { key: 'B', name: 'Critique' },
        ],
      },
    },
    parent: null,
    version: '1.1',
    status: 'published',
    versions: ['1.0', '1.1'],
  },
];

/** L'API simulée : session, préférences, liste des projets, gabarits et création (consignée). */
function stubApi(options: { roles?: string[]; projects?: unknown; createStatus?: number } = {}) {
  const calls: Call[] = [];
  const roles = options.roles ?? ['athena-admin'];
  let projects = (options.projects as { key: string; name: string }[] | undefined) ?? [
    { key: 'ARI', name: 'Ariane' },
    { key: 'SAT1', name: 'Logiciel de vol' },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ method, url, body });
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: { id: 'u1', username: 'admin.dev', name: 'Admin', email: null, roles, groups: [] },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/projects' && method === 'GET') return json(200, projects);
      if (url === '/v1/projects' && method === 'POST') {
        if (options.createStatus) return json(options.createStatus, { message: 'clé déjà prise' });
        const b = body as { key: string; name: string };
        projects = [...projects, { key: b.key, name: b.name }];
        return json(201, {
          key: b.key,
          name: b.name,
          trackers: ['REQ', 'RSK'],
          templateVersion: '1.1',
        });
      }
      if (url === '/v1/project-templates') return json(200, TEMPLATES);
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function shell(roles: string[]): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
    readableFeatures: true,
    project: null,
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

function mount(roles: string[] = ['athena-admin']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <PreferencesProvider>
          <MemoryRouter initialEntries={['/projets']}>
            <AriaRouter>
              <Routes>
                <Route path="/projets" element={<ProjectsScreen />} />
                <Route path="/p/:p" element={null} />
              </Routes>
              <Where />
              <ToastRegion
                queue={toastQueue}
                label={fr.shell.toasts}
                closeLabel={fr.shell.closeToast}
              />
            </AriaRouter>
          </MemoryRouter>
        </PreferencesProvider>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

const isDisabled = (el: Element) =>
  (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('écran Projets (L73)', () => {
  it('liste les projets visibles : clé et nom en lien vers la vue d’ensemble ; le filtre réduit la liste', async () => {
    const user = userEvent.setup();
    stubApi({ roles: ['athena-team-member'] });
    mount(['athena-team-member']);
    await screen.findByRole('heading', { level: 1, name: fr.shell.screens.projects });
    const table = await screen.findByRole('table', { name: P.table.caption });
    const link = within(table).getByRole('link', { name: 'Logiciel de vol' });
    expect(link.getAttribute('href')).toBe('/p/SAT1');
    expect(screen.getByText(P.count(2, 2)).getAttribute('role')).toBe('status');
    // pas administrateur : pas de création
    expect(screen.queryByRole('button', { name: P.create.button })).toBeNull();
    await user.type(screen.getByRole('searchbox', { name: P.filter.label }), 'vol');
    expect(within(table).queryByRole('link', { name: 'Ariane' })).toBeNull();
    expect(screen.getByText(P.count(1, 2))).toBeTruthy();
    await user.clear(screen.getByRole('searchbox', { name: P.filter.label }));
    await user.type(screen.getByRole('searchbox', { name: P.filter.label }), 'zzz');
    expect(await screen.findByText(P.noMatch)).toBeTruthy();
  });

  it('liste vide : le message dit qui crée les projets', async () => {
    stubApi({ roles: ['athena-team-member'], projects: [] });
    mount(['athena-team-member']);
    expect(await screen.findByText(new RegExp(P.emptyOther))).toBeTruthy();
  });

  it('création par un administrateur : aperçu avant validation, POST consigné, toast et ouverture du projet', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount();
    await user.click(await screen.findByRole('button', { name: P.create.button }));
    const dialog = await screen.findByRole('dialog', { name: P.create.title });
    // les gabarits ne sont lus qu'à l'ouverture de la fenêtre
    await waitFor(() => expect(calls.some((c) => c.url === '/v1/project-templates')).toBe(true));
    expect(within(dialog).getByText(P.impact.pending)).toBeTruthy();
    const confirm = within(dialog).getByRole('button', { name: P.create.confirm });
    expect(isDisabled(confirm)).toBe(true);
    // clé déjà prise
    await user.type(within(dialog).getByRole('textbox', { name: P.create.key }), 'ari');
    expect(within(dialog).getByText(P.create.keyTaken('ARI'))).toBeTruthy();
    await user.clear(within(dialog).getByRole('textbox', { name: P.create.key }));
    await user.type(within(dialog).getByRole('textbox', { name: P.create.key }), 'sat2');
    await user.type(within(dialog).getByRole('textbox', { name: P.create.name }), 'Satellite 2');
    expect(within(dialog).getByText(P.impact.project('Satellite 2', 'SAT2'))).toBeTruthy();
    expect(within(dialog).getByText(P.impact.noTemplate)).toBeTruthy();
    // gabarit, puis criticité
    await user.click(within(dialog).getByRole('button', { name: new RegExp(P.create.template) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: P.create.templateOption('Projet spatial', 'spatial', '1.1'),
      }),
    );
    expect(
      within(dialog).getByText(P.impact.template('Projet spatial', 'spatial', '1.1')),
    ).toBeTruthy();
    expect(within(dialog).getByText(P.impact.trackers(2, 'REQ, RSK'))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: /Catégorie/ }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: 'Critique' }),
    );
    expect(within(dialog).getByText(P.impact.criticality('Catégorie', 'Critique'))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: P.create.confirm }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/p/SAT2'));
    expect(calls.find((c) => c.method === 'POST' && c.url === '/v1/projects')?.body).toEqual({
      key: 'SAT2',
      name: 'Satellite 2',
      template: 'spatial',
      criticality: 'B',
    });
    expect(await screen.findByText(P.notifications.created('Satellite 2', 'SAT2'))).toBeTruthy();
  });

  it('un refus du serveur reste dans la fenêtre, avec son motif', async () => {
    const user = userEvent.setup();
    stubApi({ createStatus: 409 });
    mount();
    await user.click(await screen.findByRole('button', { name: P.create.button }));
    const dialog = await screen.findByRole('dialog', { name: P.create.title });
    await user.type(within(dialog).getByRole('textbox', { name: P.create.key }), 'NEW');
    await user.type(within(dialog).getByRole('textbox', { name: P.create.name }), 'Nouveau');
    await user.click(within(dialog).getByRole('button', { name: P.create.confirm }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('La création a été refusée');
    expect(screen.getByTestId('where').textContent).toBe('/projets');
  });
});
