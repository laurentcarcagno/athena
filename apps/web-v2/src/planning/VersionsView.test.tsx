// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { PlanningScreen } from './PlanningScreen';
import { versionsResponse } from './versions-test-stub';
import { ganttResponse, SCHEDULE_TASKS } from './gantt-test-stub';

const json = (status: number, body: unknown) =>
  new Response(body === null || body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const P = fr.planning;
const V = fr.planning.versions;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

function stubApi(state: { empty?: boolean; roadmapError?: boolean } = {}) {
  const calls: Calls = { urls: [], writes: [] };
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
      if (url === '/v1/projects/ARI/roadmap' && state.roadmapError)
        return json(500, { error: 'panne', message: 'panne serveur' });
      if (url === '/v1/projects/ARI/roadmap' && state.empty) return json(200, []);
      // le planning (Gantt, Board, Liste) est simulé aussi (L46)
      const gantt = ganttResponse(url, {
        baselineParam: /[?&]baseline=([^&]+)/.exec(url)?.[1] ?? null,
        tasks: SCHEDULE_TASKS,
      });
      if (gantt) return json(gantt.status, gantt.body);
      const versions = versionsResponse(url, method, body, calls.writes);
      if (versions) return json(versions.status, versions.body);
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

function mount(path = '/p/ARI/planning?vue=versions') {
  return render(
    <ShellContext.Provider value={shell()}>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <main id="content">
            <Routes>
              <Route path="/p/:p/planning" element={<PlanningScreen />} />
            </Routes>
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

describe('Planning, vue Versions (L43)', () => {
  it('rend les quatre onglets, la frise (SVG, repère du jour), la liste des versions et le détail de la première non publiée ; axe', async () => {
    const calls = stubApi();
    mount();
    // onglets du planning, Versions actif
    const tabs = await screen.findByRole('tablist', { name: P.tabs.label });
    expect(
      within(tabs).getByRole('tab', { name: P.tabs.versions }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(within(tabs).getByRole('tab', { name: P.tabs.gantt }).getAttribute('href')).toContain(
      'vue=gantt',
    );
    // frise lue et tracée
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/roadmap')).toBe(true);
    const frise = screen.getByRole('group', {
      name: /Frise de 2 versions/,
    }) as unknown as SVGSVGElement;
    expect(frise).toBeTruthy();
    expect(frise.querySelectorAll('.ath-planning__frise-bar')).toHaveLength(2);
    expect(screen.getByText(V.frise.today)).toBeTruthy();
    // liste des deux versions, états et avancement
    const list = screen.getByRole('region', { name: V.list.label }).querySelector('ul')!;
    expect(within(list).getByText('V1.0')).toBeTruthy();
    expect(within(list).getByText(V.list.states.released)).toBeTruthy();
    expect(within(list).getByText(V.list.states.planned)).toBeTruthy();
    expect(within(list).getByText(V.list.counts(1, 2, 2, 10))).toBeTruthy();
    // détail de la version sélectionnée par défaut : V2.0 (première non publiée)
    const detail = await screen.findByRole('region', { name: V.detail.section('V2.0') });
    const rows = detail.querySelectorAll('.ath-planning__item-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('ARI-TASK-0010');
    expect(rows[1]!.textContent).toContain('ARI-TASK-0011');
    expect(within(detail).getByText('Revoir le parsing')).toBeTruthy();
    expect(within(detail).getByText(V.detail.items.points(8))).toBeTruthy();
    // notes de version lues et rendues en Markdown
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/releases/rel-2/items')).toBe(true);
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/releases/rel-2/notes')).toBe(true);
    expect(within(detail).getByRole('heading', { name: 'Notes de version — V2.0' })).toBeTruthy();
    expect(within(detail).getByText('Nettoyer le dépôt')).toBeTruthy();
    const results = await axe.run(document.body, { resultTypes: ['violations'] });
    expect(results.violations).toEqual([]);
  });

  it('?version=rel-1 sélectionne la version publiée : détail sans formulaire d’ajout, mention « publiée »', async () => {
    stubApi();
    mount('/p/ARI/planning?vue=versions&version=rel-1');
    const detail = await screen.findByRole('region', { name: V.detail.section('V1.0') });
    expect(within(detail).getByText(V.detail.published)).toBeTruthy();
    expect(within(detail).queryByLabelText(V.detail.add.label)).toBeNull();
    // la sélection suit l’adresse
    const tabs = screen.getByRole('tablist', { name: P.tabs.label });
    expect(
      within(tabs).getByRole('tab', { name: P.tabs.versions }).getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('ajoute un ticket à la version par sa clé : POST …/items { artifact } consigné', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: V.detail.section('V2.0') });
    await user.type(within(detail).getByLabelText(V.detail.add.label), 'ARI-TASK-0042');
    await user.click(within(detail).getByRole('button', { name: V.detail.add.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/releases/rel-2/items' &&
            (w.body as { artifact: string }).artifact === 'ARI-TASK-0042',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(V.detail.add.done('ARI-TASK-0042', 'V2.0'))).toBeTruthy();
  });

  it('retire un ticket de la version depuis la ligne : DELETE consigné', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: V.detail.section('V2.0') });
    await waitFor(() => expect(detail.querySelectorAll('.ath-planning__item-row')).toHaveLength(2)); // contenu chargé
    const row = Array.from(detail.querySelectorAll('.ath-planning__item-row')).find((li) =>
      li.textContent?.includes('ARI-TASK-0011'),
    ) as HTMLElement;
    await user.click(
      within(row).getByRole('button', { name: V.detail.items.menu('ARI-TASK-0011') }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: V.detail.remove.menu('ARI-TASK-0011') }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'DELETE' &&
            w.url === '/v1/projects/ARI/releases/rel-2/items/ARI-TASK-0011',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(V.detail.remove.done('ARI-TASK-0011'))).toBeTruthy();
  });

  it('crée une version depuis la modale : POST …/releases consigné ; sans dates, rien n’est envoyé', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await screen.findByRole('group', { name: /Frise de 2 versions/ });
    await user.click(screen.getByRole('button', { name: V.create }));
    const dialog = await screen.findByRole('dialog', { name: V.createDialog.title });
    await user.click(within(dialog).getByRole('button', { name: V.createDialog.submit }));
    expect(await within(dialog).findByText(V.createDialog.errorName)).toBeTruthy();
    expect(calls.writes.filter((w) => w.url === '/v1/projects/ARI/releases')).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(V.createDialog.name), 'V3.0');
    const startGroup = within(dialog).getByRole('group', { name: V.createDialog.startsOn });
    const [startDay] = within(startGroup).getAllByRole('spinbutton');
    await user.click(startDay!);
    await user.keyboard('01022027');
    const endGroup = within(dialog).getByRole('group', { name: V.createDialog.endsOn });
    const [endDay] = within(endGroup).getAllByRole('spinbutton');
    await user.click(endDay!);
    await user.keyboard('22032027');
    await user.click(within(dialog).getByRole('button', { name: V.createDialog.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/releases' &&
            (w.body as { name: string }).name === 'V3.0' &&
            (w.body as { startsOn: string }).startsOn === '2027-02-01' &&
            (w.body as { endsOn: string }).endsOn === '2027-03-22',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(V.createDialog.created('V3.0'))).toBeTruthy();
  });

  it('publie la version sélectionnée depuis la modale, après aperçu des notes : POST …/publish consigné', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: V.detail.section('V2.0') });
    await user.click(within(detail).getByRole('button', { name: V.detail.publish }));
    const dialog = await screen.findByRole('dialog', { name: V.publishDialog.title('V2.0') });
    // aperçu des notes rendu dans la modale
    expect(
      await within(dialog).findByRole('heading', { name: 'Notes de version — V2.0' }),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: V.publishDialog.submit }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/releases/rel-2/publish',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(V.detail.publishDone('V2.0'))).toBeTruthy();
  });

  it('exporte les notes de version en Markdown (nom de fichier dérivé du nom)', async () => {
    stubApi();
    const created: string[] = [];
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:notes') as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (this.download) created.push(this.download);
    };
    try {
      mount();
      const user = userEvent.setup();
      const detail = await screen.findByRole('region', { name: V.detail.section('V2.0') });
      await user.click(within(detail).getByRole('button', { name: V.detail.notes.export }));
      expect(created).toEqual(['notes-v2-0.md']);
      expect(await screen.findByText(V.detail.notes.exported('notes-v2-0.md'))).toBeTruthy();
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      HTMLAnchorElement.prototype.click = click;
    }
  });

  it('roadmap vide : état vide avec l’action de création (responsable) ; erreur : état d’erreur avec réessayer', async () => {
    stubApi({ empty: true });
    mount();
    expect(await screen.findByRole('heading', { name: V.empty.title, level: 2 })).toBeTruthy();
    // le bouton d’en-tête et l’action de l’état vide portent la même création
    expect(screen.getAllByRole('button', { name: V.empty.createAction })).toHaveLength(2);
  });

  it('roadmap en panne : état d’erreur, « Réessayer » relance la lecture', async () => {
    const state = { roadmapError: true };
    const calls = stubApi(state);
    mount();
    const error = await screen.findByRole('heading', { name: V.loadError.title, level: 2 });
    expect(error).toBeTruthy();
    const before = calls.urls.filter((u) => u === 'GET /v1/projects/ARI/roadmap').length;
    state.roadmapError = false; // la panne cesse
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: V.loadError.retry }));
    await waitFor(() =>
      expect(calls.urls.filter((u) => u === 'GET /v1/projects/ARI/roadmap').length).toBeGreaterThan(
        before,
      ),
    );
    // la vue se rétablit : la frise réapparaît
    expect(await screen.findByRole('group', { name: /Frise de 2 versions/ })).toBeTruthy();
  });

  it('la vue par défaut est le Gantt depuis L44 ; `?vue=board` affiche le board du planning (L46)', async () => {
    stubApi();
    const first = mount('/p/ARI/planning');
    const tabs = await screen.findByRole('tablist', { name: P.tabs.label });
    expect(
      within(tabs).getByRole('tab', { name: P.tabs.gantt }).getAttribute('aria-selected'),
    ).toBe('true');
    first.unmount();
    mount('/p/ARI/planning?vue=board');
    // le board du planning : colonnes par catégorie de statut sur le périmètre du schedule
    expect(await screen.findByRole('region', { name: P.board.label })).toBeTruthy();
    expect(await screen.findByText(P.board.categories.todo)).toBeTruthy();
    expect(await screen.findByText('ARI-TASK-0108')).toBeTruthy();
  });
});
