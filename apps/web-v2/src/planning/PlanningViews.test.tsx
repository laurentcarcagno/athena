// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { PlanningScreen } from './PlanningScreen';
import { ganttResponse, SCHEDULE_TASKS } from './gantt-test-stub';
import { formatDay } from '../ticket/format';

const json = (status: number, body: unknown) =>
  new Response(body === null || body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const P = fr.planning;
const F = fr.planning.filters;
const B = fr.planning.board;
const L = fr.planning.liste;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Baselines simulées, alimentées par le POST (comme le serveur : un nom existe déjà → 409). */
let baselines: { name: string; createdAt: string; tasks: number }[];

function stubApi() {
  const calls: Calls = { urls: [], writes: [] };
  baselines = [
    { name: 'CDR', createdAt: '2026-11-20T09:00:00.000Z', tasks: 12 },
    { name: 'PDR', createdAt: '2026-10-02T09:00:00.000Z', tasks: 9 },
  ];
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
            name: 'Admin',
            email: null,
            roles: ['athena-admin'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/projects/ARI/modules')
        return json(200, { modules: ['overview', 'trackers', 'planning', 'activity', 'members'] });
      if (url === '/v1/projects/ARI/trackers') return json(200, []);
      if (url === '/v1/projects/ARI/members') return json(200, []);
      if (url === '/v1/projects/ARI/roadmap') return json(200, []);
      // — « Figer une baseline » (L46) : POST …/baselines consigné, 409 si le nom existe, 503 « sans GitLab » —
      if (method === 'POST' && url === '/v1/projects/ARI/baselines') {
        calls.writes.push({ method, url, body });
        const name = (body as { name?: string } | null)?.name ?? '';
        if (name === 'SansGitLab')
          return json(503, {
            error: 'unavailable',
            message: 'Historique GitLab non configuré.',
            details: [],
          });
        if (baselines.some((b) => b.name === name))
          return json(409, {
            error: 'conflict',
            message: 'Conflit',
            details: [`La baseline « ${name} » existe déjà.`],
          });
        baselines = [{ name, createdAt: '2026-12-09T10:00:00.000Z', tasks: 4 }, ...baselines];
        return json(200, {
          name,
          gitTag: `baseline/${name}`,
          gitSha: 'abc123',
          docShas: {},
          createdBy: 'u1',
          createdAt: '2026-12-09T10:00:00.000Z',
        });
      }
      if (method === 'GET' && url === '/v1/projects/ARI/schedule/baselines')
        return json(200, baselines);
      const gantt = ganttResponse(url, {
        baselineParam: /[?&]baseline=([^&]+)/.exec(url)?.[1] ?? null,
        tasks: SCHEDULE_TASKS,
      });
      if (gantt) return json(gantt.status, gantt.body);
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

function shell(): ShellState {
  return {
    roles: rolesOf(['athena-admin']),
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
}

/** L'adresse courante, pour vérifier que les filtres y sont posés. */
function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

function mount(path: string) {
  return render(
    <ShellContext.Provider value={shell()}>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <main id="content">
            <Routes>
              <Route path="/p/:p/planning" element={<PlanningScreen />} />
            </Routes>
            <Where />
          </main>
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

const where = () => screen.getByTestId('where').textContent ?? '';

// Le tableau virtualisé lit les hauteurs réelles : jsdom ne les calcule pas, on les fixe comme dans `Table.test.tsx`.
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

describe('Planning, vue Board (L46)', () => {
  it('colonnes par catégorie de statut sur le périmètre du schedule, cartes avec clé, statut, dates ; lecture seule', async () => {
    const calls = stubApi();
    mount('/p/ARI/planning?vue=board');
    const region = await screen.findByRole('region', { name: B.label });
    // lecture du même périmètre que le Gantt
    expect(calls.urls).toContain('GET /v1/projects/ARI/schedule');
    // colonnes : toutes les tâches simulées sont « todo » sauf le jalon aussi « todo » → une colonne
    expect(within(region).getByText(B.categories.todo)).toBeTruthy();
    // cartes : clé, titre, pastille de statut, dates
    expect(within(region).getByText('ARI-TASK-0108')).toBeTruthy();
    expect(
      within(region).getByRole('button', {
        name: B.cardOpen('ARI-TASK-0108', 'Gestion des fragments'),
      }),
    ).toBeTruthy();
    expect(within(region).getAllByText('Ouvert').length).toBeGreaterThan(0);
    // jalon : date au lieu d’une plage
    expect(within(region).getByText(B.at(formatDay('2026-12-18', 'fr')))).toBeTruthy();
    // barre de filtres partagée (L46)
    expect(screen.getByRole('searchbox', { name: F.search })).toBeTruthy();
    // le bouton « Figer une baseline » est rendu pour un responsable (admin)
    expect(screen.getByRole('button', { name: F.freeze })).toBeTruthy();
    // axe
    expect((await axe.run(document.body)).violations).toEqual([]);
  });

  it('les filtres de l’adresse filtrent le board : `?q=` ne garde que la tâche visée ; `?filtre=jalons` ne garde que le jalon', async () => {
    stubApi();
    const { unmount } = mount('/p/ARI/planning?vue=board&q=fragments');
    const region = await screen.findByRole('region', { name: B.label });
    // la tâche retenue ; la parente (tâche parente) reste dans le périmètre mais n’a pas de carte ; les autres n’y sont plus
    expect(within(region).getByText('ARI-TASK-0108')).toBeTruthy();
    expect(within(region).queryByText('ARI-TASK-0131')).toBeNull();
    expect(within(region).queryByText('ARI-MS-0004')).toBeNull();
    // puce de filtre active
    expect(screen.getByText(F.chipText('fragments'))).toBeTruthy();
    unmount();

    mount('/p/ARI/planning?vue=board&filtre=jalons');
    const region2 = await screen.findByRole('region', { name: B.label });
    expect(within(region2).getByText('ARI-MS-0004')).toBeTruthy();
    expect(within(region2).queryByText('ARI-TASK-0108')).toBeNull();
  });

  it('un filtre sans résultat affiche le message « aucune tâche » ; un clic sur une carte ouvre le tiroir (`?ticket=`)`', async () => {
    stubApi();
    const user = userEvent.setup();
    const { unmount } = mount('/p/ARI/planning?vue=board&q=zzz');
    expect(await screen.findByText(B.noMatch)).toBeTruthy();
    unmount();

    mount('/p/ARI/planning?vue=board');
    const region = await screen.findByRole('region', { name: B.label });
    await user.click(
      within(region).getByRole('button', {
        name: B.cardOpen('ARI-TASK-0131', 'Restauration du contexte NVM'),
      }),
    );
    await waitFor(() => expect(where()).toContain('ticket=ARI-TASK-0131'));
  });
});

describe('Planning, vue Liste (L46)', () => {
  it('liste dense : en-têtes, lignes du périmètre, hiérarchie en retrait, statut en pastille ; `?q=` garde la parente ; `?moi=1` filtre', async () => {
    const calls = stubApi();
    const first = mount('/p/ARI/planning?vue=liste');
    const grid = await screen.findByRole('grid', { name: L.label });
    expect(calls.urls).toContain('GET /v1/projects/ARI/schedule');
    for (const head of [
      L.head.key,
      L.head.title,
      L.head.status,
      L.head.start,
      L.head.end,
      L.head.duration,
      L.head.slack,
      L.head.progress,
      L.head.remaining,
    ])
      expect(within(grid).getByText(head)).toBeTruthy();
    // lignes : la parente, ses enfants, le jalon, la non planifiée
    for (const key of [
      'ARI-TASK-0100',
      'ARI-TASK-0108',
      'ARI-TASK-0131',
      'ARI-MS-0004',
      'ARI-TASK-0150',
    ])
      expect(within(grid).getByText(key)).toBeTruthy();
    // durée du jalon : « Jalon »
    expect(within(grid).getByText(L.milestone)).toBeTruthy();
    // le résumé compte les lignes
    expect(screen.getByText(L.summary(5))).toBeTruthy();
    first.unmount();

    // `?q=` garde la tâche et sa parente (hiérarchie lisible dans la liste)
    const q = mount('/p/ARI/planning?vue=liste&q=fragments');
    const gridQ = await screen.findByRole('grid', { name: L.label });
    expect(within(gridQ).getByText('ARI-TASK-0108')).toBeTruthy();
    expect(within(gridQ).getByText('ARI-TASK-0100')).toBeTruthy(); // la parente reste
    expect(within(gridQ).queryByText('ARI-TASK-0131')).toBeNull();
    q.unmount();

    // `?moi=1` : aucune tâche simulée n’est assignée à admin.dev → aucune ligne
    mount('/p/ARI/planning?vue=liste&moi=1');
    await waitFor(() => expect(screen.getAllByText(L.noMatch).length).toBeGreaterThan(0));
  });

  it('un clic sur une ligne ouvre le ticket dans le tiroir (`?ticket=`)', async () => {
    stubApi();
    const user = userEvent.setup();
    mount('/p/ARI/planning?vue=liste');
    const grid = await screen.findByRole('grid', { name: L.label });
    await user.click(within(grid).getByText('ARI-TASK-0108'));
    await waitFor(() => expect(where()).toContain('ticket=ARI-TASK-0108'));
  });
});

describe('Planning, barre de filtres partagée (L46)', () => {
  it('la recherche pose `?q=` dans l’adresse, le sélecteur pose `?filtre=`, « Mes tickets » pose `?moi=1`, et l’onglet garde les filtres', async () => {
    stubApi();
    const user = userEvent.setup();
    mount('/p/ARI/planning?vue=board');
    await screen.findByRole('region', { name: B.label });

    // recherche : `?q=` posé
    await user.type(screen.getByRole('searchbox', { name: F.search }), 'csp');
    await waitFor(() => expect(where()).toContain('q=csp'));
    expect(screen.getByText(F.chipText('csp'))).toBeTruthy();

    // « Mes tickets » : `?moi=1`
    await user.click(screen.getByRole('button', { name: F.mine }));
    await waitFor(() => expect(where()).toContain('moi=1'));

    // le filtre texte n’a rien retenu + moi → aucune tâche
    expect(await screen.findByText(B.noMatch)).toBeTruthy();

    // réinitialiser retire tout
    await user.click(screen.getByRole('button', { name: F.reset }));
    await waitFor(() => expect(where()).not.toContain('q='));
    expect(where()).not.toContain('moi=1');

    // critère via le sélecteur : `?filtre=jalons`
    const selectButton = document.querySelector('.ath-planning__select .ath-select__button');
    expect(selectButton).not.toBeNull();
    await user.click(selectButton as HTMLElement);
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: F.filtres.jalons }));
    await waitFor(() => expect(where()).toContain('filtre=jalons'));

    // le board ne montre plus que le jalon
    const region = await screen.findByRole('region', { name: B.label });
    expect(within(region).getByText('ARI-MS-0004')).toBeTruthy();
    expect(within(region).queryByText('ARI-TASK-0108')).toBeNull();

    // les onglets portent les filtres dans leur adresse : passer à Liste les garde
    const tabs = screen.getByRole('tablist', { name: P.tabs.label });
    const listeTab = within(tabs).getByRole('tab', { name: P.tabs.liste });
    const href = listeTab.getAttribute('href') ?? '';
    expect(href).toContain('vue=liste');
    expect(href).toContain('filtre=jalons');
  });
});

describe('Planning, « Figer une baseline » (L46)', () => {
  it('modale : nom invalide refusé localement, POST …/baselines consigné, `?baseline=` posé et toast ; 409 et 503 repris dans la modale', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/p/ARI/planning?vue=board');
    await screen.findByRole('region', { name: B.label });

    await user.click(screen.getByRole('button', { name: F.freeze }));
    const dialog = await screen.findByRole('dialog', { name: P.freeze.title });

    // nom invalide : refusé sans appel
    await user.type(within(dialog).getByLabelText(P.freeze.name), 'avec espace');
    await user.click(within(dialog).getByRole('button', { name: P.freeze.confirm }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(P.freeze.invalid);
    expect(calls.writes).toEqual([]);

    // nom valide : POST consigné, adresse `?baseline=…`, toast
    await user.clear(within(dialog).getByLabelText(P.freeze.name));
    await user.type(within(dialog).getByLabelText(P.freeze.name), 'REVUE-1');
    await user.click(within(dialog).getByRole('button', { name: P.freeze.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        { method: 'POST', url: '/v1/projects/ARI/baselines', body: { name: 'REVUE-1' } },
      ]),
    );
    await waitFor(() => expect(where()).toContain('baseline=REVUE-1'));
    expect(await screen.findByText(P.freeze.created('REVUE-1'))).toBeTruthy();

    // nom déjà pris : 409 repris dans la modale
    await user.click(screen.getByRole('button', { name: F.freeze }));
    const dialog2 = await screen.findByRole('dialog', { name: P.freeze.title });
    await user.type(within(dialog2).getByLabelText(P.freeze.name), 'CDR');
    await user.click(within(dialog2).getByRole('button', { name: P.freeze.confirm }));
    expect((await within(dialog2).findByRole('alert')).textContent).toContain(
      'La baseline « CDR » existe déjà.',
    );

    // 503 « sans GitLab » : message repris tel quel
    await user.clear(within(dialog2).getByLabelText(P.freeze.name));
    await user.type(within(dialog2).getByLabelText(P.freeze.name), 'SansGitLab');
    await user.click(within(dialog2).getByRole('button', { name: P.freeze.confirm }));
    expect((await within(dialog2).findByRole('alert')).textContent).toContain(
      'Historique GitLab non configuré.',
    );
  });
});
