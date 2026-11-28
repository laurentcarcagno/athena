// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { AriaRouter } from '../App';
import { ProjectOverviewScreen, WorkScreen } from './DashboardBoard';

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

/** Disposition de l’onglet principal : une carte de chaque genre de la première série (L36) + un placeholder. */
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
  ],
  isDefault: true,
};

const TABS = { tabs: [{ id: '', title: null }] };
const CATALOG = { kinds: [] };

interface Calls {
  urls: string[];
}

/** L’API simulée : moteur (L35) + lectures des cartes (L36). `fail` fait échouer une lecture. */
function stubApi(
  fail: { search?: boolean; facets?: boolean; mentions?: boolean; activity?: boolean } = {},
): Calls {
  const calls: Calls = { urls: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.urls.push(url);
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
      if (url === '/v1/searches') return json(200, []);
      if (url.startsWith('/v1/me/dashboard/tabs')) return json(200, TABS);
      if (url.startsWith('/v1/me/dashboard')) return json(200, LAYOUT);
      if (url.startsWith('/v1/search/facets'))
        return fail.facets ? json(500, { error: 'panne' }) : json(200, FACETS);
      if (url.startsWith('/v1/search'))
        return fail.search ? json(500, { error: 'panne' }) : json(200, HITS);
      if (url.startsWith('/v1/me/notifications'))
        return fail.mentions ? json(500, { error: 'panne' }) : json(200, MENTIONS);
      if (url.startsWith('/v1/projects/ARI/activity'))
        return fail.activity ? json(500, { error: 'panne' }) : json(200, ACTIVITY);
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function mount(path: string) {
  return render(
    <SessionProvider>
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
    </SessionProvider>,
  );
}

/** La carte dont le titre est donné, attendue (la disposition se lit en asynchrone). */
async function cardByTitle(title: string): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { level: 2, name: title });
  return heading.closest('.ath-dashboard__card') as HTMLElement;
}

beforeEach(() => {
  resetSharedEventStream();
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
  });

  it('mentions : lignes nommées (acteur + clé), lien vers le ticket ; activité : phrases du fil (portée projet)', async () => {
    stubApi();
    mount('/p/ARI');
    const mentions = await cardByTitle('Mentions');
    await waitFor(() => expect(within(mentions).getByText('Alice')).toBeTruthy());
    const row = within(mentions).getByRole('link', {
      name: 'Alice vous a mentionné sur ARI-SYS-0012',
    });
    expect(row.getAttribute('href')).toBe('/p/ARI?ticket=ARI-SYS-0012');

    const activity = await cardByTitle('Activité récente');
    await waitFor(() =>
      expect(within(activity).getByText('Alice a ouvert ARI-BUG-0001')).toBeTruthy(),
    );
    expect(
      within(activity).getByText('Bruno a passé ARI-BUG-0002 de « Ouvert » à « En revue »'),
    ).toBeTruthy();
  });

  it('états : vide, erreur avec « Réessayer », et placeholder « bientôt » pour un genre hors première série', async () => {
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
    // genre non livré en L36 : placeholder
    const approvals = await cardByTitle('À approuver');
    expect(within(approvals).getByText(D.card.soon)).toBeTruthy();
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
