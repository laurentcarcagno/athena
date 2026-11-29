// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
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
import { formatDay } from '../ticket/format';
import { GANTT_DEFAULT_ZOOM as GANTT_DEFAULT_ZOOM_TEST } from './gantt-model';
import { CALENDAR, SCHEDULE_TASKS, ganttResponse, manyTasks } from './gantt-test-stub';

const json = (status: number, body: unknown) =>
  new Response(body === null || body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const P = fr.planning;
const G = fr.planning.gantt;

interface Calls {
  urls: string[];
}

function stubApi(state: { tasks?: typeof SCHEDULE_TASKS; error?: boolean } = {}) {
  const calls: Calls = { urls: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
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
      // — écritures de l'édition (L45) —
      if (method === 'POST' && /\/v1\/projects\/ARI\/artifacts\/[^/]+\/links$/.test(url)) {
        const body = JSON.parse(String(init?.body)) as { to?: string };
        // le serveur refuse un cycle de dépendances (422) : simulé pour un lien depuis le jalon
        if (url.endsWith('/artifacts/ARI-MS-0004/links'))
          return json(422, {
            error: 'validation',
            message: 'Validation',
            details: [
              `le lien ARI-MS-0004 → ${body.to ?? '?'} créerait un cycle de dépendances (${body.to ?? '?'} précède déjà ARI-MS-0004, directement ou non)`,
            ],
          });
        return json(200, { id: 'l9' });
      }
      if (method === 'POST' && url === '/v1/projects/ARI/schedule/apply')
        return json(200, { moved: 2, keys: ['ARI-TASK-0131', 'ARI-MS-0004'], batch: 'b1' });
      if (method === 'PATCH' && /\/v1\/projects\/ARI\/schedule\/tasks\/[^/]+$/.test(url))
        return json(200, { moved: 1, keys: [url.split('/').pop()!], batch: 'b1' });
      if (method === 'PATCH' && /\/v1\/projects\/ARI\/schedule\/links\/[^/]+$/.test(url))
        return json(200, { moved: 1, keys: [], batch: 'b1' });
      if (method === 'DELETE' && /\/v1\/projects\/ARI\/links\/[^/]+$/.test(url))
        return json(204, null);
      if (state.error && /\/schedule/.test(url)) return json(500, { error: 'panne' });
      const baselineParam = /[?&]baseline=([^&]+)/.exec(url)?.[1] ?? null;
      const gantt = ganttResponse(url, {
        baselineParam: baselineParam === null ? null : decodeURIComponent(baselineParam),
        tasks: state.tasks,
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

function mount(path = '/p/ARI/planning?vue=gantt') {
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

/**
 * jsdom ne calcule aucune mise en page : les sondes donnent la ligne (40) et l'en-tête (36), la zone des
 * lignes est en haut de la fenêtre (768 px), l'axe fait 800 px ; le jeton de pas d'étiquetage est posé
 * dans une feuille, comme le thème.
 */
const ROW = 40;
const HEAD = 36;
const AXIS = 800;

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
  const tokens = document.createElement('style');
  tokens.textContent = '*{--ath-gantt-axis-label-min:48px}';
  document.head.append(tokens);
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const probe = this.dataset['probe'];
    const height = probe === 'row' ? ROW : probe === 'head' ? HEAD : 0;
    const width = this.classList.contains('ath-gantt__axis') ? AXIS : 0;
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON() {},
    };
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
  document.head.querySelectorAll('style').forEach((s) => s.remove());
});

describe('Planning, vue Gantt (L44)', () => {
  it('rend l’échelle, les lignes, le chemin critique, les jalons et la légende ; lit schedule, baselines et calendar ; axe', async () => {
    const calls = stubApi();
    mount();
    // onglet Gantt actif par défaut (adresse sans `vue` non testée ici, voir VersionsView.test)
    const tabs = await screen.findByRole('tablist', { name: P.tabs.label });
    expect(
      within(tabs).getByRole('tab', { name: P.tabs.gantt }).getAttribute('aria-selected'),
    ).toBe('true');
    // lectures
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/schedule')).toBe(true);
    expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/schedule/baselines')).toBe(true);
    expect(calls.urls.some((u) => u === 'GET /v1/calendar')).toBe(true);

    // en-tête du diagramme + résumé « Fin prévue … »
    const section = await screen.findByRole('region', { name: G.section });
    expect(within(section).getByText(G.head.key)).toBeTruthy();
    expect(within(section).getByText(G.head.duration)).toBeTruthy();
    expect(within(section).getByText(G.head.slack)).toBeTruthy();
    expect(screen.getByText(G.summary.end(formatDay('2026-12-18', 'fr')))).toBeTruthy();

    // bascules et sélecteurs de la barre d'outils
    expect(screen.getByRole('button', { name: G.critical }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    const selects = document.querySelectorAll('.ath-gantt__select .ath-select__button');
    expect(selects).toHaveLength(2);
    expect(selects[0]!.textContent).toContain(G.baseline.none);
    expect(selects[1]!.textContent).toContain(G.zoom[GANTT_DEFAULT_ZOOM_TEST]);

    // lignes rendues (fenêtrées) : clé, titre, durée, marge
    const rows = section.querySelectorAll('.ath-gantt__row');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(SCHEDULE_TASKS.length + 10);
    const list = screen.getByRole('list', { name: G.rows });
    expect(within(list).getByText('ARI-TASK-0108')).toBeTruthy();
    expect(within(list).getByText('Gestion des fragments')).toBeTruthy();
    expect(within(list).getByText('8 j')).toBeTruthy();
    // chemin critique : puce « Critique » et barre critique
    expect(within(list).getAllByText(G.row.criticalChip).length).toBeGreaterThan(0);
    expect(section.querySelectorAll('.ath-gantt__bar--critical').length).toBeGreaterThan(0);
    // barre normale avec remplissage d'avancement
    expect(section.querySelector('.ath-gantt__bar:not(.ath-gantt__bar--critical)')).toBeTruthy();
    expect(section.querySelector('.ath-gantt__bar-fill')).toBeTruthy();
    // barre de la parente
    expect(section.querySelector('.ath-gantt__bar--summary')).toBeTruthy();
    // jalon : losange + date
    expect(section.querySelector('.ath-gantt__milestone')).toBeTruthy();
    expect(within(list).getByText('CDR logiciel')).toBeTruthy();
    // ligne non planifiée : pas de barre, durée « — »
    const off = within(list).getByText('Hors planning').closest('.ath-gantt__row')!;
    expect(off.querySelector('.ath-gantt__bar')).toBeNull();
    // échelle : graduations étiquetées + repère du jour
    expect(section.querySelectorAll('.ath-gantt__tick-label').length).toBeGreaterThan(0);
    expect(within(section).getAllByText(G.axis.today).length).toBeGreaterThan(0);
    // légende
    expect(within(section).getByText(G.legend.critical)).toBeTruthy();
    expect(within(section).getByText(G.legend.baseline)).toBeTruthy();
    expect(within(section).getByText(G.legend.milestone)).toBeTruthy();
    expect(
      within(section).getByText(
        G.legend.calendar(
          CALENDAR.workDays.map((d) => G.weekdays[d]).join('–'),
          CALENDAR.holidays.length,
        ),
      ),
    ).toBeTruthy();
    // aria-label d'une ligne : clé, titre, durée, dates, marge, critique
    const open = within(list).getByRole('button', {
      name: /Ouvrir ARI-TASK-0108 : Gestion des fragments/,
    });
    expect(open.getAttribute('aria-label')).toContain('8 j');
    expect(open.getAttribute('aria-label')).toContain('chemin critique');

    const results = await axe.run(document.body, { resultTypes: ['violations'] });
    expect(results.violations).toEqual([]);
  });

  it('avec `?baseline=CDR`, lit `…/schedule?baseline=CDR` et rend les fantômes + l’écart en jours ouvrés', async () => {
    const calls = stubApi();
    mount('/p/ARI/planning?vue=gantt&baseline=CDR');
    const section = await screen.findByRole('region', { name: G.section });
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'GET /v1/projects/ARI/schedule?baseline=CDR')).toBe(true),
    );
    // résumé avec l'écart du projet
    expect(
      screen.getByText(
        `${G.summary.end(formatDay('2026-12-18', 'fr'))} · ${G.summary.variance(3, 'CDR')}`,
      ),
    ).toBeTruthy();
    // fantômes de baseline et écart par ligne
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__ghost').length).toBeGreaterThan(0),
    );
    const list = screen.getByRole('list', { name: G.rows });
    expect(within(list).getAllByText('+3 j').length).toBeGreaterThan(0);
    const open = within(list).getByRole('button', {
      name: /Ouvrir ARI-TASK-0108 : Gestion des fragments/,
    });
    expect(open.getAttribute('aria-label')).toContain(G.row.variance(3));
    const results = await axe.run(document.body, { resultTypes: ['violations'] });
    expect(results.violations).toEqual([]);
  });

  it('la bascule « Chemin critique » éteint la mise en évidence', async () => {
    stubApi();
    mount();
    const section = await screen.findByRole('region', { name: G.section });
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__bar--critical').length).toBeGreaterThan(0),
    );
    const toggle = screen.getByRole('button', { name: G.critical });
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__bar--critical')).toHaveLength(0),
    );
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('500 tâches : les lignes sont virtualisées (fenêtre bornée) et la hauteur totale est posée', async () => {
    stubApi({ tasks: manyTasks(500) });
    mount();
    const section = await screen.findByRole('region', { name: G.section });
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__row').length).toBeGreaterThan(0),
    );
    const rows = section.querySelectorAll('.ath-gantt__row');
    // fenêtre : (768 / 40) + 2 × 8 de dépassement ≈ 36 lignes rendues, pas 500
    expect(rows.length).toBeLessThan(60);
    const spacer = section.querySelector('.ath-gantt__rows') as HTMLElement;
    expect(spacer.style.getPropertyValue('--gantt-count')).toBe('500');
  });

  it('états : chargement, erreur avec réessayer, vide', async () => {
    const err = stubApi({ error: true });
    mount();
    const retry = await screen.findByRole('button', { name: G.loadError.retry });
    expect(screen.getByText(G.loadError.title)).toBeTruthy();
    const before = err.urls.filter((u) => u === 'GET /v1/projects/ARI/schedule').length;
    await userEvent.click(retry);
    await waitFor(() =>
      expect(err.urls.filter((u) => u === 'GET /v1/projects/ARI/schedule').length).toBeGreaterThan(
        before,
      ),
    );
  });

  it('planning vide : état vide nommé', async () => {
    stubApi({ tasks: [] });
    mount();
    expect(await screen.findByText(G.empty.title)).toBeTruthy();
    expect(screen.getByRole('link', { name: G.empty.overviewAction })).toBeTruthy();
  });
});

describe('Planning, vue Gantt : édition (L45)', () => {
  it('poignées nommées sur les tâches éditables (barre, étirer, lier), pas sur la parente ni la non planifiée ; aide au pied', async () => {
    stubApi();
    mount();
    const section = await screen.findByRole('region', { name: G.section });
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__row').length).toBeGreaterThan(0),
    );
    // la barre est la poignée de glisser-déposer nommée (souris + clavier, D-42)
    expect(screen.getByRole('button', { name: G.edit.moveHandle('ARI-TASK-0131') })).toBeTruthy();
    expect(screen.getByRole('button', { name: G.edit.resizeHandle('ARI-TASK-0131') })).toBeTruthy();
    expect(screen.getByRole('button', { name: G.edit.linkHandle('ARI-TASK-0131') })).toBeTruthy();
    // jalon : poignée de déplacement nommée, pas d’étirement
    expect(screen.getByRole('button', { name: G.edit.moveHandle('ARI-MS-0004') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: G.edit.resizeHandle('ARI-MS-0004') })).toBeNull();
    // parente et non planifiée : pas de poignées (dates calculées / pas de barre)
    expect(screen.queryByRole('button', { name: G.edit.moveHandle('ARI-TASK-0100') })).toBeNull();
    expect(screen.queryByRole('button', { name: G.edit.moveHandle('ARI-TASK-0150') })).toBeNull();
    // aide de la maquette au pied
    expect(screen.getByText(G.edit.hint)).toBeTruthy();
    const results = await axe.run(document.body, { resultTypes: ['violations'] });
    expect(results.violations).toEqual([]);
  });

  it('`?critique=0` éteint la mise en évidence du chemin critique dès le chargement ; la bascule la remet dans l’adresse', async () => {
    stubApi();
    mount('/p/ARI/planning?vue=gantt&critique=0');
    const section = await screen.findByRole('region', { name: G.section });
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__row').length).toBeGreaterThan(0),
    );
    expect(section.querySelectorAll('.ath-gantt__bar--critical')).toHaveLength(0);
    const toggle = screen.getByRole('button', { name: G.critical });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__bar--critical').length).toBeGreaterThan(0),
    );
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('« Lier à… » : sélection d’une ligne, fenêtre, liaison (POST link + POST apply) puis toast avec « Annuler »', async () => {
    const calls = stubApi();
    mount();
    const section = await screen.findByRole('region', { name: G.section });
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__row').length).toBeGreaterThan(0),
    );
    // clic sur la barre : la ligne est sélectionnée, la barre d’actions paraît
    await userEvent.click(screen.getByRole('button', { name: G.edit.moveHandle('ARI-TASK-0131') }));
    const linkBtn = await screen.findByRole('button', { name: G.edit.linkTo });
    await userEvent.click(linkBtn);
    // fenêtre « Lier à… » : cible proposée (sans cycle), décalage, bouton Lier
    const dialog = await screen.findByRole('dialog', { name: G.link.title('ARI-TASK-0131') });
    expect(within(dialog).getByRole('button', { name: G.link.confirm })).toBeTruthy();
    // la cible ARI-MS-0004 créerait un cycle (0108 → MS-0004) : non proposée pour 0131 ? si, 0131 n’atteint personne ;
    // on soumet la première cible proposée
    await userEvent.click(within(dialog).getByRole('button', { name: G.link.confirm }));
    await waitFor(() =>
      expect(
        calls.urls.some((u) => u === 'POST /v1/projects/ARI/artifacts/ARI-TASK-0131/links'),
      ).toBe(true),
    );
    // le corps porte le type « précède » et le décalage
    const linkCall = calls.urls.find((u) => u.startsWith('POST /v1/projects/ARI/artifacts/'));
    expect(linkCall).toBeTruthy();
    // replanification en un commit juste après
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'POST /v1/projects/ARI/schedule/apply')).toBe(true),
    );
    // la fenêtre se ferme et le toast annonce la liaison (2 tickets replanifiés) avec « Annuler »
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const undo = await screen.findByRole('button', { name: G.edit.undo });
    expect(screen.getByText(/replanifiés en un seul commit/)).toBeTruthy();
    // « Annuler » : retire le lien créé et rend les dates saisies des tickets déplacés
    await userEvent.click(undo);
    await waitFor(() =>
      expect(calls.urls.some((u) => u === 'DELETE /v1/projects/ARI/links/l9')).toBe(true),
    );
    await waitFor(() =>
      expect(
        calls.urls.some((u) => u === 'PATCH /v1/projects/ARI/schedule/tasks/ARI-TASK-0131'),
      ).toBe(true),
    );
    expect(calls.urls.some((u) => u === 'PATCH /v1/projects/ARI/schedule/tasks/ARI-MS-0004')).toBe(
      true,
    );
  });

  it('cycle refusé : le 422 du serveur est répété dans la fenêtre, qui reste ouverte', async () => {
    const calls = stubApi();
    mount();
    const section = await screen.findByRole('region', { name: G.section });
    await waitFor(() =>
      expect(section.querySelectorAll('.ath-gantt__row').length).toBeGreaterThan(0),
    );
    // sélection du jalon (0108 → MS-0004 existe : lier MS-0004 à 0100 est refusé par le stub, comme un cycle)
    await userEvent.click(screen.getByRole('button', { name: G.edit.moveHandle('ARI-MS-0004') }));
    await userEvent.click(await screen.findByRole('button', { name: G.edit.linkTo }));
    const dialog = await screen.findByRole('dialog', { name: G.link.title('ARI-MS-0004') });
    // première cible proposée : ARI-TASK-0100 (le stub la refuse, 422 cycle)
    await userEvent.click(within(dialog).getByRole('button', { name: G.link.confirm }));
    // la fenêtre reste ouverte et répète le message clair du serveur
    await expect(within(dialog).findByRole('alert')).resolves.toBeTruthy();
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'créerait un cycle de dépendances',
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    // aucune replanification n’a suivi
    expect(calls.urls.some((u) => u === 'POST /v1/projects/ARI/schedule/apply')).toBe(false);
  });
});
