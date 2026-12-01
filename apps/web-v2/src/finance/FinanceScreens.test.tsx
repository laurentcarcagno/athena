// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { FinancesScreen } from './FinancesScreen';
import { financeResponse } from './finance-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const F = fr.finances;

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

/** L'API simulée : session, préférences, coque et lectures/écritures de l'écran Finances (consignées). */
function stubApi(
  options: {
    roles?: string[];
    features?: Record<string, boolean>;
    fail?: 'categories' | 'rates' | 'project' | 'projects';
    moduleOff?: boolean;
    forbidden?: boolean;
    projectsForbidden?: boolean;
  } = {},
) {
  const calls: Call[] = [];
  const roles = options.roles ?? ['athena-admin'];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      calls.push({
        method,
        url,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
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
      if (url === '/v1/features') return json(200, options.features ?? {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/users')
        return json(200, [
          { subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' },
          { subject: 'u2', username: 'user.dev', displayName: 'User Dev' },
        ]);
      if (options.projectsForbidden && method === 'GET' && url === '/v1/projects')
        return json(403, { error: 'forbidden', message: 'Lecture interdite.' });
      const finance = financeResponse(method, url, {
        ...(options.fail !== undefined ? { fail: options.fail } : {}),
        ...(options.moduleOff !== undefined ? { moduleOff: options.moduleOff } : {}),
        ...(options.forbidden !== undefined ? { forbidden: options.forbidden } : {}),
      });
      if (finance) return finance;
      return json(404, { error: 'inconnu' });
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

function shell(roles: string[], features: Record<string, boolean> = {}): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features },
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

function mount(entry: string, roles: string[], features: Record<string, boolean> = {}) {
  return render(
    <ShellContext.Provider value={shell(roles, features)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/finances" element={<FinancesScreen />} />
            <Route path="/p/:p" element={<p>projet</p>} />
          </Routes>
          <Where />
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

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      return 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() {
      return 0;
    },
  });
  HTMLElement.prototype.getBoundingClientRect = function () {
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 1000,
      bottom: 0,
      width: 1000,
      height: 0,
    } as DOMRect;
  } as typeof HTMLElement.prototype.getBoundingClientRect;
});

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('écran Finances (/finances, L60)', () => {
  it('onglet Catégories par défaut : liste des catégories et création (PUT consigné, clé en minuscules)', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/finances', ['athena-admin']);
    await screen.findByRole('heading', { level: 1, name: 'Finances' });
    // l'onglet par défaut reste hors de l'adresse
    expect(screen.getByTestId('where').textContent).toBe('/finances');

    const table = await screen.findByRole('table', { name: F.categories.table.caption });
    expect(within(table).getByText('dev')).toBeTruthy();
    expect(within(table).getByText('Développement')).toBeTruthy();
    expect(within(table).getByText('Licence')).toBeTruthy();
    expect(within(table).getByText('Service')).toBeTruthy();
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'GET' && c.url === '/v1/finance/categories')).toBe(
        true,
      ),
    );

    // création : PUT /v1/finance/categories avec la clé en minuscules
    await user.click(await screen.findByRole('button', { name: F.categories.create }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(F.categories.dialogs.create.key), 'Nouvelle-Cat');
    await user.type(
      within(dialog).getByLabelText(F.categories.dialogs.create.name),
      'Nouvelle cat',
    );
    await user.click(
      within(dialog).getByRole('button', { name: F.categories.dialogs.create.confirm }),
    );
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'PUT' &&
            c.url === '/v1/finance/categories' &&
            (c.body as { key: string }).key === 'nouvelle-cat',
        ),
      ).toBe(true),
    );
  });

  it('onglet Taux : taux en vigueur rendus en €/h et ajout par profil (POST consigné)', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/finances?onglet=taux', ['athena-finance']);
    await screen.findByRole('heading', { level: 1, name: 'Finances' });

    const table = await screen.findByRole('table', { name: F.taux.table.caption });
    expect(within(table).getByText('User Dev (u2)')).toBeTruthy();
    expect(within(table).getByText('Développeur')).toBeTruthy();
    expect(within(table).getByText(/75\D€\/h/)).toBeTruthy();
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'GET' && c.url === '/v1/finance/rates')).toBe(true),
    );

    // ajout par profil : POST /v1/finance/rates avec roleLabel seul
    await user.click(await screen.findByRole('button', { name: F.taux.add }));
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(F.taux.dialogs.add.kind.label) }),
    );
    const listbox = await screen.findByRole('listbox');
    await user.click(
      within(listbox).getByRole('option', { name: F.taux.dialogs.add.kind.profile }),
    );
    await user.type(within(dialog).getByLabelText(F.taux.dialogs.add.roleLabel), 'Dev senior');
    await user.type(within(dialog).getByLabelText(F.taux.dialogs.add.rate), '80');
    await user.click(within(dialog).getByRole('button', { name: F.taux.dialogs.add.confirm }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'POST' &&
            c.url === '/v1/finance/rates' &&
            (c.body as { roleLabel?: string }).roleLabel === 'Dev senior' &&
            (c.body as { subject?: string }).subject === undefined,
        ),
      ).toBe(true),
    );
  });

  it('onglet Projet : ?projet= posé, finances par catégorie avec totaux et alerte nommée, courbe en S, budget et engagement (POST consignés)', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/finances?onglet=projet', ['athena-admin']);
    await screen.findByRole('heading', { level: 1, name: 'Finances' });

    // le premier projet de la liste est posé dans l'adresse
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/finances?onglet=projet&projet=ARI'),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'GET' && c.url === '/v1/finance/projects/ARI')).toBe(
        true,
      ),
    );

    // tableau par catégorie avec totaux et alerte nommée
    const table = await screen.findByRole('table', { name: F.projet.finances.tableCaption('ARI') });
    expect(within(table).getByText('dev')).toBeTruthy();
    expect(within(table).getByText('licences')).toBeTruthy();
    expect(within(table).getByText(/110\D{0,2}000\D?€/)).toBeTruthy();
    expect(screen.getByText('Dépassement du réel')).toBeTruthy();
    expect(screen.getByText(/de 2\D?000/)).toBeTruthy();

    // courbe en S : SVG décrit, deux polylines, et sa vue tableau
    const curve = screen.getByRole('img', { name: F.projet.finances.curve.label('ARI') });
    expect(curve.querySelectorAll('polyline')).toHaveLength(2);
    expect(curve.querySelectorAll('title')).toHaveLength(2);
    const curveTable = screen.getByRole('table', {
      name: F.projet.finances.curve.tableCaption('ARI'),
    });
    expect(within(curveTable).getByText(/57\D?000/)).toBeTruthy();
    expect(within(curveTable).getByText(/87\D?000/)).toBeTruthy();
    // lien vers la vue d'ensemble du projet
    expect(screen.getByRole('link', { name: F.projet.openProject }).getAttribute('href')).toBe(
      '/p/ARI',
    );

    // saisir le budget : POST /v1/finance/budget
    await user.click(await screen.findByRole('button', { name: F.projet.budget.add }));
    let dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', {
        name: new RegExp(F.projet.dialogs.budget.category.label),
      }),
    );
    let listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Développement (dev)' }));
    await user.type(within(dialog).getByLabelText(F.projet.dialogs.budget.amount), '50000');
    await user.click(within(dialog).getByRole('button', { name: F.projet.dialogs.budget.confirm }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'POST' &&
            c.url === '/v1/finance/budget' &&
            (c.body as { project: string; category: string; kind: string; amount: number })
              .project === 'ARI' &&
            (c.body as { category: string }).category === 'dev' &&
            (c.body as { kind: string }).kind === 'initial' &&
            (c.body as { amount: number }).amount === 50000,
        ),
      ).toBe(true),
    );

    // ajouter un engagement : POST /v1/finance/commitments (date du jour par défaut)
    await user.click(await screen.findByRole('button', { name: F.projet.commitment.add }));
    dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', {
        name: new RegExp(F.projet.dialogs.commitment.category.label),
      }),
    );
    listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Licences (licences)' }));
    await user.type(within(dialog).getByLabelText(F.projet.dialogs.commitment.amount), '8000');
    await user.type(within(dialog).getByLabelText(F.projet.dialogs.commitment.reference), 'BC-42');
    await user.click(
      within(dialog).getByRole('button', { name: F.projet.dialogs.commitment.confirm }),
    );
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'POST' &&
            c.url === '/v1/finance/commitments' &&
            (
              c.body as {
                project: string;
                category: string;
                amount: number;
                reference: string;
                committedOn: string;
              }
            ).reference === 'BC-42',
        ),
      ).toBe(true),
    );
  });

  it('un rôle hors des sections (pm) voit « réservé », sans aucun appel aux finances', async () => {
    const calls = stubApi({ roles: ['athena-pm', 'athena-team-member'] });
    mount('/finances', ['athena-pm', 'athena-team-member']);
    await screen.findByRole('heading', { level: 1, name: 'Finances' });
    expect(await screen.findByText(F.reserved.title)).toBeTruthy();
    expect(screen.getByText('Finance')).toBeTruthy();
    expect(screen.getByText('PMO')).toBeTruthy();
    expect(screen.getByText('Administrateur')).toBeTruthy();
    expect(calls.some((c) => c.url.includes('/v1/finance'))).toBe(false);
  });

  it('module inactif (404 de l’API) : la note « module désactivé » est dite, sans erreur', async () => {
    stubApi({ moduleOff: true });
    mount('/finances', ['athena-admin']);
    await screen.findByRole('heading', { level: 1, name: 'Finances' });
    expect(await screen.findByText(F.moduleOff)).toBeTruthy();
  });

  it('onglet Projet sans liste de projets (403, compte finance seul) : saisie manuelle de la clé', async () => {
    const calls = stubApi({ projectsForbidden: true });
    mount('/finances?onglet=projet', ['athena-finance']);
    await screen.findByRole('heading', { level: 1, name: 'Finances' });
    const field = await screen.findByLabelText(F.projet.projectManual.label);
    expect(field).toBeTruthy();
    const user = userEvent.setup();
    await user.type(field, 'NOVA');
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('projet=NOVA'));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'GET' && c.url === '/v1/finance/projects/NOVA')).toBe(
        true,
      ),
    );
  });
});
