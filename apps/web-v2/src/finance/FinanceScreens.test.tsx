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
    fail?: 'categories' | 'rates' | 'project' | 'projects' | 'timeCost';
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
  // jsdom n’imite pas Blob.text() : lecture du CSV par FileReader
  if (typeof File.prototype.text !== 'function') {
    File.prototype.text = function (this: File) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(this);
      });
    };
  }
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
    // la personne est nommée par son nom et son identifiant de connexion, jamais par son identifiant de compte
    expect(within(table).getByText('User Dev (user.dev)')).toBeTruthy();
    expect(within(table).queryByText(/u2/)).toBeNull();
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

  it('onglet Projet (L61) : coût du temps passé rendu, réel (POST), prévision (PUT) et import CSV (POST + compte rendu) consignés', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/finances?onglet=projet', ['athena-admin']);
    await screen.findByRole('heading', { level: 1, name: 'Finances' });
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/finances?onglet=projet&projet=ARI'),
    );

    // coût du temps passé lu et rendu (5 100 min = 85:00, dont 480 min = 8:00 non valorisées)
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'GET' && c.url === '/v1/finance/projects/ARI/time-cost'),
      ).toBe(true),
    );
    const tcTable = await screen.findByRole('table', { name: F.projet.timeCost.caption('ARI') });
    expect(within(tcTable).getByText(/6\D?375/)).toBeTruthy();
    expect(within(tcTable).getByText('85:00')).toBeTruthy();
    expect(within(tcTable).getByText('8:00')).toBeTruthy();

    // ajouter un réel : POST /v1/finance/actuals (période effacée puis saisie, mois courant par défaut)
    await user.click(await screen.findByRole('button', { name: F.projet.actual.add }));
    let dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', {
        name: new RegExp(F.projet.dialogs.actual.category.label),
      }),
    );
    let listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Développement (dev)' }));
    const period = within(dialog).getByLabelText(F.projet.dialogs.actual.period.label);
    await user.clear(period);
    await user.type(period, '2026-11');
    await user.type(within(dialog).getByLabelText(F.projet.dialogs.actual.amount), '1200');
    await user.click(within(dialog).getByRole('button', { name: F.projet.dialogs.actual.confirm }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'POST' &&
            c.url === '/v1/finance/actuals' &&
            (c.body as { project: string; category: string; period: string; amount: number })
              .project === 'ARI' &&
            (c.body as { category: string }).category === 'dev' &&
            (c.body as { period: string }).period === '2026-11' &&
            (c.body as { amount: number }).amount === 1200,
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // saisir la prévision : PUT /v1/finance/forecasts
    await user.click(await screen.findByRole('button', { name: F.projet.forecast.add }));
    dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', {
        name: new RegExp(F.projet.dialogs.forecast.category.label),
      }),
    );
    listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Licences (licences)' }));
    const periodF = within(dialog).getByLabelText(F.projet.dialogs.forecast.period.label);
    await user.clear(periodF);
    await user.type(periodF, '2026-12');
    await user.type(within(dialog).getByLabelText(F.projet.dialogs.forecast.amount), '3000');
    await user.click(
      within(dialog).getByRole('button', { name: F.projet.dialogs.forecast.confirm }),
    );
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'PUT' &&
            c.url === '/v1/finance/forecasts' &&
            (c.body as { project: string; category: string; period: string; amount: number })
              .project === 'ARI' &&
            (c.body as { category: string }).category === 'licences' &&
            (c.body as { period: string }).period === '2026-12' &&
            (c.body as { amount: number }).amount === 3000,
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // importer des réels (CSV) : POST /v1/finance/actuals/import, compte rendu rendu dans la modale
    await user.click(await screen.findByRole('button', { name: F.projet.importCsv.add }));
    dialog = await screen.findByRole('dialog');
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(
      input,
      new File(
        [
          [
            'projet;catégorie;période;montant',
            'ARI;dev;2026-11;100',
            'ARI;inconnu;2026-11;50',
          ].join('\n'),
        ],
        'reels.csv',
        { type: 'text/csv' },
      ),
    );
    // aperçu du nombre de lignes de données (en-tête facultatif)
    await waitFor(() =>
      expect(within(dialog).getByText(/reels\.csv/).textContent).toContain(
        F.projet.dialogs.import.rows(2),
      ),
    );
    await user.click(within(dialog).getByRole('button', { name: F.projet.dialogs.import.confirm }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'POST' &&
            c.url === '/v1/finance/actuals/import' &&
            (c.body as { fileName: string }).fileName === 'reels.csv' &&
            (c.body as { content: string }).content.includes('ARI;dev;2026-11;100'),
        ),
      ).toBe(true),
    );
    // compte rendu : synthèse + ligne refusée avec son motif — la modale reste ouverte après le rechargement
    await waitFor(() =>
      expect(
        within(dialog).getByText(F.projet.dialogs.import.report.summary(2, 1, 1)),
      ).toBeTruthy(),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    const reportTable = within(dialog).getByRole('table', {
      name: F.projet.dialogs.import.reportCaption('reels.csv'),
    });
    expect(within(reportTable).getByText('catégorie inconnue : inconnu')).toBeTruthy();
    expect(within(reportTable).getByText('3')).toBeTruthy();
    // « Fermer » referme la modale une fois le compte rendu affiché (bouton de pied de modale)
    const closeButtons = within(dialog).getAllByRole('button', {
      name: F.projet.dialogs.import.close,
    });
    await user.click(closeButtons[closeButtons.length - 1]!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
