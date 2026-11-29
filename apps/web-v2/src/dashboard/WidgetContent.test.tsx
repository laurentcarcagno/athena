// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { PreferencesProvider } from '../preferences/provider';
import { AriaRouter } from '../App';
import { WorkScreen } from './DashboardBoard';
import { ProjectOverviewScreen } from '../overview/OverviewScreen';
import { overviewResponse } from '../overview/overview-test-stub';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const D = fr.dashboard;

/** Une date `AAAA-MM-JJ` dans `n` jours (pour l’échéance affichée en J+n). */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const HITS = {
  total: 2,
  totalCapped: false,
  hits: [
    {
      key: 'ARI-BUG-0001',
      project: 'ARI',
      tracker: 'BUG',
      title: 'Crash au démarrage',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      values: { echeance: inDays(3) },
      version: 3,
      updatedAt: '2026-11-24T10:00:00.000Z',
    },
    {
      key: 'ARI-TSK-0007',
      project: 'ARI',
      tracker: 'TSK',
      title: 'Reprise après watchdog',
      status: 'review',
      statusName: 'En revue',
      statusColor: 'yellow',
      category: 'doing',
      values: {},
      version: 1,
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
  ],
};

const FACETS = {
  field: 'status',
  total: 12,
  buckets: [
    { value: 'open', label: 'Ouvert', count: 7 },
    { value: 'review', label: 'En revue', count: 5 },
  ],
  others: 0,
};

const MENTIONS = {
  unread: 1,
  items: [
    {
      id: 'n1',
      event: 'mention',
      project: 'ARI',
      key: 'ARI-SYS-0012',
      actor: 'alice',
      actorName: 'Alice',
      payload: { commentId: 'c1' },
      read: false,
      createdAt: '2026-11-26T10:00:00.000Z',
    },
  ],
};

const ACTIVITY = {
  items: [
    {
      id: 'r1',
      kind: 'created',
      at: '2026-11-26T10:00:00.000Z',
      key: 'ARI-BUG-0001',
      tracker: 'BUG',
      actor: 'alice',
      actorName: 'Alice',
      fields: [],
      from: null,
      to: null,
    },
    {
      id: 'r2',
      kind: 'transition',
      at: '2026-11-26T09:00:00.000Z',
      key: 'ARI-BUG-0002',
      tracker: 'BUG',
      actor: 'bruno',
      actorName: 'Bruno',
      fields: [],
      from: 'Ouvert',
      to: 'En revue',
    },
  ],
  next: null,
  people: [],
};

const KPIS = {
  project: {
    key: 'ARI',
    name: 'Ariane',
    createdAt: '2026-01-05T00:00:00.000Z',
    members: 6,
    managers: ['Pierre'],
  },
  progress: { total: 10, done: 4, inProgress: 3, todo: 3, percent: 40 },
  late: 1,
  blocked: 2,
  dueSoon: 3,
  open: 6,
  workload: [{ assignee: 'Ada', count: 3 }],
  velocity: { average: 5, forecast: 6, sprints: 3 },
  sprint: null,
  health: { state: 'attention', reasons: ['retards'] },
};

const OVERVIEW = {
  trackers: [
    {
      key: 'BUG',
      name: 'Anomalies',
      artifacts: 5,
      statuses: [
        { category: 'todo', count: 2 },
        { category: 'in_progress', count: 1 },
        { category: 'done', count: 2 },
      ],
    },
  ],
};

const FINANCE = {
  project: 'ARI',
  lines: [
    {
      category: 'dev',
      budget: 100000,
      committed: 80000,
      actual: 70000,
      forecast: 90000,
      eac: 95000,
      variance: -5000,
    },
  ],
  totals: {
    budget: 100000,
    committed: 80000,
    actual: 70000,
    forecast: 90000,
    eac: 95000,
    variance: -5000,
  },
  alerts: [],
  curve: [],
};

const RISK_MATRIX = {
  cells: [{ probability: 5, impact: 4, count: 2 }],
  top: [{ key: 'ARI-RSK-0004', project: 'ARI', probability: 5, impact: 4, criticality: 20 }],
  total: 2,
};

const PLATFORM = {
  history: { pending: 3, oldestMinutes: 42, reconcileErrors: 1 },
  webhooks: { failed: 0, late: 0 },
  plugins: { installed: 4, disabled: 1 },
  tokens: { expiring: 0 },
};

/** Disposition de l’onglet principal : les genres de la première série (L36) et des cartes de pilotage (L37). */
const LAYOUT = {
  widgets: [
    { id: 'assigned', kind: 'search', query: 'assignee = currentUser()', x: 0, y: 0, w: 6, h: 3 },
    {
      id: 'kpi',
      kind: 'chart',
      title: 'Chiffre',
      query: 'category != done',
      form: 'count',
      field: 'status',
      x: 6,
      y: 0,
      w: 3,
      h: 3,
    },
    {
      id: 'ring',
      kind: 'chart',
      title: 'Anneau',
      query: 'category != done',
      form: 'donut',
      field: 'status',
      x: 9,
      y: 0,
      w: 3,
      h: 3,
    },
    {
      id: 'bars',
      kind: 'chart',
      title: 'Par statut',
      query: '',
      form: 'bars',
      field: 'tracker',
      x: 0,
      y: 3,
      w: 6,
      h: 3,
    },
    { id: 'mentions', kind: 'mentions', x: 6, y: 3, w: 3, h: 3 },
    { id: 'activity', kind: 'activity', projects: ['ARI'], x: 9, y: 3, w: 3, h: 3 },
    { id: 'approvals', kind: 'approvals', x: 0, y: 6, w: 4, h: 3 },
    { id: 'favorites', kind: 'favorites', x: 4, y: 6, w: 4, h: 3 },
    { id: 'health', kind: 'health', projects: ['ARI'], x: 8, y: 6, w: 4, h: 3 },
    { id: 'tracker-status', kind: 'tracker-status', projects: ['ARI'], x: 0, y: 9, w: 4, h: 3 },
    { id: 'project-finance', kind: 'project-finance', projects: ['ARI'], x: 4, y: 9, w: 4, h: 3 },
    { id: 'risk-matrix', kind: 'risk-matrix', projects: ['ARI'], x: 8, y: 9, w: 4, h: 3 },
    { id: 'platform-ops', kind: 'platform-ops', x: 0, y: 12, w: 4, h: 3 },
  ],
  isDefault: true,
};

const TABS = { tabs: [{ id: '', title: null }] };
const CATALOG = { kinds: [] };

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** L’API simulée : moteur (L35) + lectures des cartes (L36). `fail` fait échouer une lecture. */
function stubApi(
  fail: { search?: boolean; facets?: boolean; mentions?: boolean; activity?: boolean } = {},
): Calls {
  const calls: Calls = { urls: [], writes: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(url);
      if (method !== 'GET')
        calls.writes.push({
          method,
          url,
          body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null,
        });
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-pm', 'athena-team-member'],
            groups: [],
          },
        });
      if (url === '/v1/me/dashboard/catalog') return json(200, CATALOG);
      // préférences du compte : locale fr (sinon le fournisseur retombe sur la langue du navigateur) ; sections fixes L38
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url.startsWith('/v1/ppm-settings')) return json(200, { workdayMinutes: 468 });
      if (url === '/v1/searches') return json(200, []);
      if (url.startsWith('/v1/me/dashboard/tabs')) return json(200, TABS);
      if (url.startsWith('/v1/me/dashboard')) return json(200, LAYOUT);
      if (url.startsWith('/v1/projects/ARI/search'))
        return fail.search ? json(500, { error: 'panne' }) : json(200, HITS);
      if (url.startsWith('/v1/search/facets'))
        return fail.facets ? json(500, { error: 'panne' }) : json(200, FACETS);
      if (url.startsWith('/v1/search'))
        return fail.search ? json(500, { error: 'panne' }) : json(200, HITS);
      if (url.startsWith('/v1/me/notifications'))
        return fail.mentions ? json(500, { error: 'panne' }) : json(200, MENTIONS);
      if (url.startsWith('/v1/projects/ARI/activity'))
        return fail.activity ? json(500, { error: 'panne' }) : json(200, ACTIVITY);
      if (url === '/v1/me/approvals')
        return json(200, {
          items: [{ project: 'ARI', key: 'ARI-BUG-0009', tracker: 'BUG', step: 'Revue QA' }],
        });
      if (url === '/v1/me/pins')
        return json(200, {
          favorites: [
            {
              id: 'p1',
              kind: 'project',
              project: 'ARI',
              ref: 'ARI',
              label: 'Ariane',
              favorite: true,
            },
          ],
          recents: [],
        });
      if (url === '/v1/projects/ARI/kpis') return json(200, KPIS);
      if (url === '/v1/projects/ARI/overview') return json(200, OVERVIEW);
      if (url === '/v1/finance/projects/ARI') return json(200, FINANCE);
      if (url === '/v1/projects/ARI/risk-matrix') return json(200, RISK_MATRIX);
      if (url === '/v1/admin/platform-status') return json(200, PLATFORM);
      if (url === '/v1/projects/ARI/artifacts/ARI-BUG-0009/approval/decision' && method === 'POST')
        return json(200, { state: 'approved' });
      const overview = overviewResponse(url);
      if (overview) return overview;
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

/** Contexte de coque pour la vue d'ensemble : rôle pm, projet ARI connu, modules de base actifs. */
const shell: ShellState = {
  roles: rolesOf(['athena-pm', 'athena-team-member']),
  features: { status: 'ready', features: {} },
  readableFeatures: true,
  project: {
    status: 'ready',
    value: {
      project: 'ARI',
      modules: new Set(['overview', 'trackers', 'planning', 'activity', 'members']),
      trackers: [],
    },
  },
  reloadProject: () => undefined,
  reloadFeatures: () => undefined,
  navigate: () => undefined,
};

function mount(path: string) {
  return render(
    <ShellContext.Provider value={shell}>
      <SessionProvider>
        <PreferencesProvider>
          <MemoryRouter initialEntries={[path]}>
            <AriaRouter>
              <Routes>
                <Route path="/" element={<WorkScreen />} />
                <Route path="/p/:p" element={<ProjectOverviewScreen />} />
              </Routes>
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

/** La carte dont le titre est donné, attendue (la disposition se lit en asynchrone). */
async function cardByTitle(title: string): Promise<HTMLElement> {
  // le nom accessible de l'en-tête inclut le compteur (« À approuver 1 résultats ») : match par sous-chaîne
  const heading = await screen.findByRole(
    'heading',
    // préfixe du nom accessible (le compteur suit le titre : « À approuver 1 résultats »)
    { level: 2, name: (name: string) => name.startsWith(title) },
    { timeout: 10000 },
  );
  return heading.closest('.ath-dashboard__card') as HTMLElement;
}

beforeEach(() => {
  resetSharedEventStream();
  // langue du navigateur déterministe : le fournisseur de préférences retombe dessus avant la réponse du compte
  Object.defineProperty(navigator, 'languages', { value: ['fr-FR'], configurable: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('contenu des cartes (L36)', () => {
  it('liste : lignes de la recherche (clé, titre, état, échéance en J+), lien vers le tiroir, lien source conservé', async () => {
    const calls = stubApi();
    mount('/');
    const card = await cardByTitle('Mes tickets');
    // groupe nommé + lien source obligatoire (L35) toujours présents
    expect(card.getAttribute('role')).toBe('group');
    expect(
      within(card)
        .getByRole('link', { name: /Tout voir/ })
        .getAttribute('href'),
    ).toBe(`/recherche?atql=${encodeURIComponent('assignee = currentUser()')}`);
    await waitFor(() => expect(within(card).getByText('Crash au démarrage')).toBeTruthy());
    const rows = within(card).getAllByRole('link', { name: /Ouvrir ARI-/ });
    expect(rows).toHaveLength(2);
    expect(rows[0]!.getAttribute('href')).toBe('/?ticket=ARI-BUG-0001');
    expect(within(rows[0]!).getByText('Ouvert')).toBeTruthy();
    expect(within(rows[0]!).getByText('J+3')).toBeTruthy(); // échéance lue dans les valeurs du ticket
    expect(within(rows[1]!).getByText('En revue')).toBeTruthy();
    // la lecture de la carte passe par la recherche globale, bornée
    expect(calls.urls.some((u) => u.startsWith('/v1/search?q=') && u.includes('limit=8'))).toBe(
      true,
    );
  });

  it('indicateur (count) : total en grand + précision cliquable vers la facette ; anneau et barres : légende nommée, liens par valeur', async () => {
    stubApi();
    mount('/');
    const kpi = await cardByTitle('Chiffre');
    await waitFor(() => expect(within(kpi).getByText('12')).toBeTruthy());
    const hint = within(kpi).getByRole('link', { name: /dont 7 « Ouvert »/ });
    expect(new URL(`http://x${hint.getAttribute('href')}`).searchParams.get('atql')).toContain(
      'status = open',
    );

    // anneau : image nommée (total + parts) + légende
    const ringCard = await cardByTitle('Anneau');
    await waitFor(() =>
      expect(within(ringCard).getByRole('img', { name: /12 au total/ })).toBeTruthy(),
    );
    const legend = [...ringCard.querySelectorAll<HTMLAnchorElement>('.ath-dashboard__legend-link')];
    expect(legend.map((l) => l.textContent)).toEqual(['Ouvert7', 'En revue5']);
    expect(
      new URL(`http://x${legend[0]!.getAttribute('href')}`).searchParams.get('atql'),
    ).toContain('status = open');

    // barres : une ligne par valeur, compteur et libellé
    const barsCard = await cardByTitle('Par statut');
    await waitFor(() =>
      expect(within(barsCard).getAllByRole('link', { name: /tickets, tout voir/ })).toHaveLength(2),
    );
  }, 20000);

  it('mentions : lignes nommées (acteur + clé), lien vers le ticket ; activité : phrases du fil (portée projet)', async () => {
    stubApi();
    mount('/p/ARI');
    const mentions = await cardByTitle('Mentions');
    await waitFor(() => expect(within(mentions).getByText('Alice')).toBeTruthy());
    const row = within(mentions).getByRole('link', {
      name: 'Alice vous a mentionné sur ARI-SYS-0012',
    });
    expect(row.getAttribute('href')).toBe('/p/ARI?ticket=ARI-SYS-0012');

    // la carte « Activité récente » de la vue d'ensemble (L41) partage le titre : on prend celle du tableau de bord
    const activity = (
      await screen.findAllByRole('heading', {
        level: 2,
        name: (name: string) => name.startsWith('Activité récente'),
      })
    )
      .map((h) => h.closest('.ath-dashboard__card') as HTMLElement | null)
      .find((c) => c !== null && !c.className.includes('ath-overview__card'))!;
    await waitFor(() =>
      expect(within(activity).getByText('Alice a ouvert ARI-BUG-0001')).toBeTruthy(),
    );
    expect(
      within(activity).getByText('Bruno a passé ARI-BUG-0002 de « Ouvert » à « En revue »'),
    ).toBeTruthy();
  });

  it('états : vide, erreur avec « Réessayer » ; la carte « À approuver » rend sa liste même quand la recherche est en panne', async () => {
    stubApi({ search: true, mentions: true });
    mount('/');
    // carte de recherche en panne : état d’erreur nommé, le titre et le lien source restent
    const card = await cardByTitle('Mes tickets');
    await waitFor(() => expect(within(card).getByText(D.card.error.title)).toBeTruthy());
    expect(within(card).getByRole('button', { name: D.card.error.retry })).toBeTruthy();
    expect(within(card).getByRole('heading', { level: 2, name: 'Mes tickets' })).toBeTruthy();
    expect(within(card).getByRole('link', { name: /Tout voir/ })).toBeTruthy();
    // mentions en panne aussi
    const mentions = await cardByTitle('Mentions');
    await waitFor(() => expect(within(mentions).getByText(D.card.error.title)).toBeTruthy());
    // la carte « À approuver » (L37) rend sa liste même quand la recherche est en panne
    const approvals = await cardByTitle('À approuver');
    await waitFor(() =>
      expect(within(approvals).getByRole('link', { name: /Ouvrir ARI-BUG-0009/ })).toBeTruthy(),
    );
  });

  it('carte vide : message nommé + action vers la source', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: {
              id: 'u1',
              username: 'ada',
              name: 'Ada',
              email: null,
              roles: ['athena-team-member'],
              groups: [],
            },
          });
        if (url === '/v1/me/dashboard/catalog') return json(200, CATALOG);
        if (url === '/v1/searches') return json(200, []);
        if (url.startsWith('/v1/me/dashboard/tabs')) return json(200, TABS);
        if (url.startsWith('/v1/me/dashboard'))
          return json(200, {
            widgets: [
              {
                id: 'assigned',
                kind: 'search',
                query: 'assignee = currentUser()',
                x: 0,
                y: 0,
                w: 6,
                h: 3,
              },
            ],
            isDefault: true,
          });
        if (url.startsWith('/v1/search')) return json(200, { total: 0, hits: [] });
        const overview = overviewResponse(url);
        if (overview) return overview;
        return json(404, { error: 'inconnu' });
      }),
    );
    mount('/');
    const card = await cardByTitle('Mes tickets');
    await waitFor(() => expect(within(card).getByText(D.card.list.empty)).toBeTruthy());
    // l’action de l’état vide mène à la source (en plus du lien d’en-tête)
    expect(
      within(card).getAllByRole('link', { name: D.source.seeAll }).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('axe : aucun défaut sur la page avec les contenus rendus', async () => {
    stubApi();
    const { container } = mount('/p/ARI');
    await waitFor(() => expect(screen.getByText('Alice a ouvert ARI-BUG-0001')).toBeTruthy());
    const violations = (
      await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
    ).violations;
    expect(violations).toEqual([]);
  });
});

describe('Mon travail : action « Approuver » de la carte À approuver (L38)', () => {
  it('le bouton « Approuver » enregistre la décision (POST consigné), annonce le toast et recharge la liste', async () => {
    const calls = stubApi();
    mount('/p/ARI');
    const user = userEvent.setup();
    const approvals = await cardByTitle('À approuver');
    const button = await within(approvals).findByRole('button', {
      name: D.card.approvals.approveItem('ARI-BUG-0009'),
    });
    // la ligne reste un lien vers le tiroir, le bouton est à côté (pas imbriqué)
    expect(within(approvals).getByRole('link', { name: /Ouvrir ARI-BUG-0009/ })).toBeTruthy();
    await user.click(button);
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/artifacts/ARI-BUG-0009/approval/decision' &&
            (w.body as { decision?: string }).decision === 'approved',
        ),
      ).toBe(true),
    );
    // toast au passé + rechargement de la liste
    await waitFor(() =>
      expect(screen.getByText(D.card.approvals.approved('ARI-BUG-0009'))).toBeTruthy(),
    );
    expect(calls.urls.filter((u) => u === '/v1/me/approvals').length).toBeGreaterThanOrEqual(2);
  }, 20000);
});

describe('contenu des cartes de pilotage (L37)', () => {
  it('approbations, favoris, santé, trackers, finances, risques, plateforme : contenus rendus, compteur dans l’en-tête', async () => {
    stubApi();
    mount('/p/ARI');

    // approbations : ligne nommée (clé + étape), lien vers le tiroir, compteur « 1 » dans l’en-tête
    const approvals = await cardByTitle('À approuver');
    await waitFor(() =>
      expect(within(approvals).getByRole('link', { name: /Ouvrir ARI-BUG-0009/ })).toBeTruthy(),
    );
    expect(approvals.querySelector('.ath-card__link')!.getAttribute('href')).toBe('/notifications');
    await waitFor(() =>
      expect(
        approvals.querySelector('.ath-card__count span[aria-hidden="true"]')?.textContent,
      ).toBe('1'),
    );

    // favoris : libellé du projet épinglé, lien vers le projet
    const fav = await cardByTitle('Projets favoris');
    const favLink = await within(fav).findByRole('link', { name: 'Ariane' });
    expect(favLink.getAttribute('href')).toBe('/p/ARI');

    // santé du projet : pastille nommée « Attention » et bloqués en grand
    const health = await cardByTitle('Santé du projet');
    await waitFor(() => expect(within(health).getByText('Attention')).toBeTruthy());
    expect(within(health).getByText('2')).toBeTruthy();

    // trackers par statut : barre nommée (image) + légende
    const trackers = await cardByTitle('Trackers par statut');
    await waitFor(() =>
      expect(
        within(trackers).getByRole('img', {
          name: 'Anomalies : 2 à faire, 1 en cours, 2 terminés',
        }),
      ).toBeTruthy(),
    );
    await waitFor(() =>
      expect(trackers.querySelector('.ath-card__count span[aria-hidden="true"]')?.textContent).toBe(
        '1',
      ),
    );

    // finances du projet : totaux en euros, écart négatif signalé
    const finance = await cardByTitle('Finances du projet');
    await waitFor(() => expect(within(finance).getByText(/100 000/)).toBeTruthy());
    expect(within(finance).getByText(/dépassement/)).toBeTruthy();

    // matrice des risques : tableau nommé + le plus critique en lien vers le tiroir
    const risks = await cardByTitle('Risques consolidés');
    await waitFor(() =>
      expect(
        within(risks).getByRole('table', { name: /Matrice des risques : 2 ouverts/ }),
      ).toBeTruthy(),
    );
    const top = await within(risks).findByRole('link', { name: /ARI-RSK-0004/ });
    expect(top.getAttribute('href')).toBe('/p/ARI?ticket=ARI-RSK-0004');

    // état de la plateforme : lignes nommées, compteurs
    const ops = await cardByTitle('État de la plateforme');
    await waitFor(() => expect(within(ops).getByText(/3 en retard/)).toBeTruthy());
    expect(within(ops).getByText(/1 en échec/)).toBeTruthy();

    // compteur de la carte liste : « Mes tickets 2 » (total de la recherche)
    const list = await cardByTitle('Mes tickets');
    await waitFor(() =>
      expect(list.querySelector('.ath-card__count span[aria-hidden="true"]')?.textContent).toBe(
        '2',
      ),
    );

    // chaque carte garde son groupe nommé et son lien source
    for (const card of Array.from(document.querySelectorAll<HTMLElement>('.ath-dashboard__card'))) {
      expect(card.getAttribute('role')).toBe('group');
      expect(card.querySelector('a.ath-card__link')).toBeTruthy();
    }
  });

  it('rechargement SSE (resync) : la carte est rejouée, l’annonce role="status" est faite, la première lecture n’annonce rien', async () => {
    let searchBody: unknown = HITS;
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
      emit(type: string, data?: unknown) {
        for (const listener of this.listeners.get(type) ?? [])
          listener({ data: data === undefined ? undefined : JSON.stringify(data) });
      }
    }
    vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: {
              id: 'u1',
              username: 'ada',
              name: 'Ada',
              email: null,
              roles: ['athena-team-member'],
              groups: [],
            },
          });
        if (url === '/v1/me/dashboard/catalog') return json(200, CATALOG);
        if (url === '/v1/searches') return json(200, []);
        if (url.startsWith('/v1/me/dashboard/tabs')) return json(200, TABS);
        if (url.startsWith('/v1/me/dashboard'))
          return json(200, {
            widgets: [
              {
                id: 'assigned',
                kind: 'search',
                query: 'assignee = currentUser()',
                x: 0,
                y: 0,
                w: 6,
                h: 3,
              },
            ],
            isDefault: true,
          });
        if (url.startsWith('/v1/search')) return json(200, searchBody);
        const overview = overviewResponse(url);
        if (overview) return overview;
        return json(404, { error: 'inconnu' });
      }),
    );
    mount('/');
    let card = await cardByTitle('Mes tickets');
    await waitFor(() => expect(within(card).getByText('Crash au démarrage')).toBeTruthy());
    // la première lecture n’annonce rien (pas de région de statut tant que rien n’a changé)
    const before = card.querySelector('span[role="status"]');
    expect(before === null || before.textContent === '').toBe(true);
    // le contenu change puis le flux resynchronise : la lecture est rejouée et annoncée
    searchBody = {
      total: 1,
      totalCapped: false,
      hits: [{ ...HITS.hits[0]!, version: 99, title: 'Crash corrigé' }],
    };
    const source = FakeSource.all[FakeSource.all.length - 1]!;
    // un changement de ticket rejoue la carte sans remonter la grille : l'annonce est faite dans la carte
    await act(async () => {
      source.emit('ticket', { project: 'ARI', key: 'ARI-BUG-0001', event: 'artifact.updated' });
    });
    await waitFor(() => expect(within(card).getByText('Crash corrigé')).toBeTruthy());
    await waitFor(() =>
      expect(card.querySelector('span[role="status"]')?.textContent).toBe(D.card.updated),
    );
    // le flux repart (resync) : le tableau de bord est rechargé et annoncé au niveau du moteur
    await act(async () => {
      source.emit('error', undefined);
      source.emit('heartbeat', '{}');
    });
    await waitFor(() =>
      expect(document.querySelector('.ath-dashboard > span[role="status"]')?.textContent).toBe(
        D.liveUpdated,
      ),
    );
  });
});
