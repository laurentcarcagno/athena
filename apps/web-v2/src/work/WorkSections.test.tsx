// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { PreferencesProvider } from '../preferences/provider';
import { AriaRouter } from '../App';
import { WorkScreen } from '../dashboard/DashboardBoard';
import { resetHomeRedirectCheck } from './use-work';
import { weekDaysOf } from './work-model';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const W = fr.work;

const days = weekDaysOf(Date.now());
const dayLong = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(new Date(`${iso}T12:00:00Z`));

const HITS = {
  total: 2,
  hits: [
    {
      key: 'ARI-TSK-0108',
      project: 'ARI',
      tracker: 'TSK',
      title: 'Gestion des fragments',
      status: 'review',
      statusName: 'En revue',
      category: 'doing',
      values: {},
      version: 1,
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
    {
      key: 'ARI-REQ-0042',
      project: 'ARI',
      tracker: 'REQ',
      title: 'Revue de l’exigence',
      status: 'open',
      statusName: 'Ouvert',
      category: 'todo',
      values: {},
      version: 2,
      updatedAt: '2026-11-24T10:00:00.000Z',
    },
  ],
};

/** worklog de chaque ticket : mes saisies (u1) et celle d'un autre (u2) sur TSK-0108 le premier jour. */
const WORKLOG: Record<string, unknown> = {
  'ARI-TSK-0108': {
    rows: [
      {
        id: 'w1',
        ticket: 'ARI-TSK-0108',
        subject: 'u1',
        person: 'Ada',
        day: days[0],
        minutes: 240,
        comment: '',
      },
      {
        id: 'w2',
        ticket: 'ARI-TSK-0108',
        subject: 'u1',
        person: 'Ada',
        day: days[0],
        minutes: 90,
        comment: '',
      },
      {
        id: 'w3',
        ticket: 'ARI-TSK-0108',
        subject: 'u2',
        person: 'Bruno',
        day: days[0],
        minutes: 60,
        comment: '',
      },
      {
        id: 'w4',
        ticket: 'ARI-TSK-0108',
        subject: 'u1',
        person: 'Ada',
        day: days[2],
        minutes: 360,
        comment: '',
      },
    ],
    totalMinutes: 750,
  },
  'ARI-REQ-0042': {
    rows: [
      {
        id: 'w5',
        ticket: 'ARI-REQ-0042',
        subject: 'u1',
        person: 'Ada',
        day: days[1],
        minutes: 120,
        comment: '',
      },
    ],
    totalMinutes: 120,
  },
};

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/**
 * L'API simulée de Mon travail : moteur (L35, disposition à deux cartes), préférences (locale fr), mes tickets, worklog par
 * ticket, ppm-settings, liens suspects. Les écritures sont consignées.
 */
function stubWorkApi(options: { home?: 'work' | 'projects'; suspectTotal?: number } = {}): Calls {
  const calls: Calls = { urls: [], writes: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      if (method !== 'GET') calls.writes.push({ method, url, body });
      calls.urls.push(`${method} ${url}`);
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
      if (url === '/v1/me/preferences')
        return json(200, { locale: 'fr', ...(options.home ? { home: options.home } : {}) });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/me/dashboard/catalog') return json(200, { kinds: [] });
      if (url === '/v1/searches') return json(200, []);
      if (url.startsWith('/v1/me/dashboard/tabs'))
        return json(200, { tabs: [{ id: '', title: null }] });
      if (url.startsWith('/v1/me/dashboard'))
        return json(200, {
          widgets: [
            {
              id: 'assigned',
              kind: 'search',
              query: 'assignee = currentUser()',
              x: 0,
              y: 0,
              w: 7,
              h: 3,
            },
            { id: 'approvals', kind: 'approvals', x: 7, y: 0, w: 5, h: 3 },
          ],
          isDefault: true,
        });
      if (url === '/v1/me/approvals') return json(200, { items: [] });
      if (url.startsWith('/v1/ppm-settings')) return json(200, { workdayMinutes: 468 });
      if (url.startsWith('/v1/search')) {
        const q = new URL(`http://x${url}`).searchParams.get('q') ?? '';
        if (q.includes('suspect()'))
          return json(200, { total: options.suspectTotal ?? 2, hits: [] });
        return json(200, HITS);
      }
      const worklogGet = /^\/v1\/projects\/([^/]+)\/artifacts\/([^/]+)\/worklog$/.exec(url);
      if (worklogGet && method === 'GET')
        return json(
          200,
          WORKLOG[decodeURIComponent(worklogGet[2]!)] ?? { rows: [], totalMinutes: 0 },
        );
      if (/^\/v1\/projects\/[^/]+\/artifacts\/[^/]+\/worklog$/.test(url) && method === 'POST')
        return json(201, { id: 'w-new', ...(body as object) });
      if (/^\/v1\/projects\/[^/]+\/worklog\/[^/]+$/.test(url) && method === 'DELETE')
        return new Response(null, { status: 204 });
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function mount(path: string) {
  return render(
    <SessionProvider>
      <PreferencesProvider>
        <MemoryRouter initialEntries={[path]}>
          <AriaRouter>
            <Routes>
              <Route path="/" element={<WorkScreen />} />
              <Route path="/projets" element={<div>projets</div>} />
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
    </SessionProvider>,
  );
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

/** La section fixe dont le titre est donné. */
async function sectionByTitle(title: string): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { level: 2, name: title });
  return heading.closest('.ath-work__section') as HTMLElement;
}

/** La case (textbox) d'une ligne et d'un jour : libellé « <jour long> <clé> ». */
const cellOf = (table: HTMLElement, key: string, dayIndex: number): HTMLElement =>
  within(table).getByRole('textbox', { name: `${dayLong(days[dayIndex]!)} ${key}` });

/** L'entrée de navigation du document (adresse au chargement, type de navigation). */
function stubNavigation(name: string, type: string): void {
  vi.spyOn(performance, 'getEntriesByType').mockImplementation((t: string) =>
    t === 'navigation' ? [{ name, type } as PerformanceNavigationTiming] : [],
  );
}

beforeEach(() => {
  resetSharedEventStream();
  resetHomeRedirectCheck();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Mon travail : sections fixes (L38)', () => {
  it('feuille de temps : grille posée (5 jours + totaux), saisies de la personne seules, totaux, soumission des cases modifiées', async () => {
    const user = userEvent.setup();
    const calls = stubWorkApi();
    mount('/');
    const sheet = await sectionByTitle(W.sheet.title);
    expect(sheet.getAttribute('role')).toBe('group');
    // en-tête : « Semaine du … · journée de 7 h 48 » (ppm-settings) ; Soumettre d'abord désactivé (rien à soumettre)
    await waitFor(() =>
      expect(within(sheet).getByText(/Semaine du .*· journée de 7 h 48/)).toBeTruthy(),
    );
    const submit = within(sheet).getByRole('button', { name: W.sheet.submit });
    expect(submit).toHaveProperty('disabled', true);

    const table = within(sheet).getByRole('table', { name: W.sheet.tableLabel });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4); // en-tête + 2 tickets + total du jour
    expect(within(rows[0]!).getAllByRole('columnheader')).toHaveLength(7); // Ticket + 5 jours + Total

    // les saisies de u1 seules : TSK-0108 lundi = 240+90 = 5:30 (pas les 60 min de u2)
    const mondayTsk = cellOf(table, 'ARI-TSK-0108', 0);
    await waitFor(() => expect(mondayTsk).toHaveProperty('value', '5:30'));
    expect(cellOf(table, 'ARI-TSK-0108', 2)).toHaveProperty('value', '6:00');
    expect(cellOf(table, 'ARI-REQ-0042', 1)).toHaveProperty('value', '2:00');

    // totaux de lignes (dernière cellule de la ligne) et total du jour
    const rowOf = (key: string) =>
      within(table)
        .getByRole('link', { name: W.sheet.openTicket(key) })
        .closest('[role="row"]')!;
    expect(rowOf('ARI-TSK-0108').lastElementChild!.textContent).toBe('11:30');
    expect(rowOf('ARI-REQ-0042').lastElementChild!.textContent).toBe('2:00');
    const foot = rows[rows.length - 1]!;
    expect(within(foot).getByText(W.sheet.dayTotal)).toBeTruthy();
    expect(foot.lastElementChild!.textContent).toBe('13:30');

    // saisie au clavier en h:mm : lundi de TSK-0108 passe à 6:00 (5:30 -> 6:00 : un changement)
    await user.clear(mondayTsk);
    await user.type(mondayTsk, '6:00');
    expect(submit).toHaveProperty('disabled', false);
    // une case illisible est signalée (aria-invalid) ; revenue à la valeur lue, elle ne bloque plus
    const tuesdayReq = cellOf(table, 'ARI-REQ-0042', 1);
    await user.clear(tuesdayReq);
    await user.type(tuesdayReq, 'abc');
    expect(tuesdayReq.getAttribute('aria-invalid')).toBe('true');
    await user.clear(tuesdayReq);
    await user.type(tuesdayReq, '2:00');
    expect(tuesdayReq.getAttribute('aria-invalid')).toBeNull();
    // REQ mardi passe à 3:00 (2:00 -> 3:00 : un second changement)
    await user.clear(tuesdayReq);
    await user.type(tuesdayReq, '3:00');

    // flèches entre les cases : ArrowRight depuis lundi TSK-0108 focusse mardi TSK-0108
    await user.click(mondayTsk);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(cellOf(table, 'ARI-TSK-0108', 1));
    // ArrowDown depuis mardi TSK-0108 focusse mardi REQ-0042
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(cellOf(table, 'ARI-REQ-0042', 1));

    // soumission : les saisies du jour remplacées sont retirées (DELETE) puis la durée est réécrite (POST)
    await user.click(submit);
    await waitFor(() => expect(calls.writes.length).toBeGreaterThan(0));
    const posts = calls.writes.filter((w) => w.method === 'POST');
    expect(posts).toEqual([
      {
        method: 'POST',
        url: '/v1/projects/ARI/artifacts/ARI-TSK-0108/worklog',
        body: { day: days[0], minutes: 360, comment: '' },
      },
      {
        method: 'POST',
        url: '/v1/projects/ARI/artifacts/ARI-REQ-0042/worklog',
        body: { day: days[1], minutes: 180, comment: '' },
      },
    ]);
    expect(
      calls.writes
        .filter((w) => w.method === 'DELETE')
        .map((w) => w.url)
        .sort(),
    ).toEqual([
      '/v1/projects/ARI/worklog/w1',
      '/v1/projects/ARI/worklog/w2',
      '/v1/projects/ARI/worklog/w5',
    ]);
    // toast de soumission
    await waitFor(() => expect(screen.getByText(W.sheet.submitted(2))).toBeTruthy());
  });

  it('liens suspects : compte + lien « Revoir » vers la recherche ATQL', async () => {
    stubWorkApi({ suspectTotal: 2 });
    mount('/');
    const section = await sectionByTitle(W.suspects.title);
    const link = await within(section).findByRole('link', { name: W.suspects.open });
    expect(link.getAttribute('href')).toBe(
      `/recherche?atql=${encodeURIComponent('suspect() AND assignee = currentUser()')}`,
    );
    expect(within(link).getByText(W.suspects.onMyTickets(2))).toBeTruthy();
    expect(within(link).getByText(W.suspects.review)).toBeTruthy();
  });

  it('liens suspects à zéro : état vide nommé', async () => {
    stubWorkApi({ suspectTotal: 0 });
    mount('/');
    const section = await sectionByTitle(W.suspects.title);
    await waitFor(() => expect(within(section).getByText(W.suspects.empty)).toBeTruthy());
  });

  it('axe : les sections fixes de Mon travail sont sans violation', async () => {
    stubWorkApi();
    const { container } = mount('/');
    const sheet = await sectionByTitle(W.sheet.title);
    await sectionByTitle(W.suspects.title);
    await waitFor(() =>
      expect(
        within(within(sheet).getByRole('table', { name: W.sheet.tableLabel })).getAllByRole('row')
          .length,
      ).toBe(4),
    );
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });
});

describe('Mon travail : accueil selon la préférence « home » (L38)', () => {
  it('préférence « projects » + arrivée sur la racine depuis l’extérieur : /projets (entrée remplacée)', async () => {
    stubWorkApi({ home: 'projects' });
    stubNavigation('http://localhost/v2/', 'navigate');
    window.history.replaceState(null, '', '/v2/');
    mount('/');
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/projets'));
  });

  it('préférence « work » + arrivée sur la racine : reste sur Mon travail', async () => {
    stubWorkApi({ home: 'work' });
    stubNavigation('http://localhost/v2/', 'navigate');
    window.history.replaceState(null, '', '/v2/');
    mount('/');
    await screen.findByRole('heading', { level: 1, name: 'Mon travail' });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/'));
  });

  it('document chargé ailleurs (ex. /v2/p/ARI) puis navigation interne sur `/` : pas de redirection (D-04)', async () => {
    stubWorkApi({ home: 'projects' });
    stubNavigation('http://localhost/v2/p/ARI', 'navigate');
    window.history.replaceState(null, '', '/v2/p/ARI');
    mount('/');
    await screen.findByRole('heading', { level: 1, name: 'Mon travail' });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/'));
  });

  it('rechargement de la racine (navigation « reload ») : pas de redirection', async () => {
    stubWorkApi({ home: 'projects' });
    stubNavigation('http://localhost/v2/', 'reload');
    window.history.replaceState(null, '', '/v2/');
    mount('/');
    await screen.findByRole('heading', { level: 1, name: 'Mon travail' });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/'));
  });
});
