// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream, setFeatures } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { AdminScreen } from './AdminScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const L = fr.admin.l68;

const FEATURES = {
  'ppm.portfolios': true,
  'ppm.roadmap': true,
  'ppm.finance': false,
  'ppm.demand': false,
  'ui.v2': true,
};

const CALENDAR = {
  workDays: [1, 2, 3, 4, 5],
  holidays: [{ day: '2026-05-01', label: 'Fête du travail' }],
};

const APPEARANCE = { defaultTheme: 'encre', allowedThemes: [] as string[] };

const BRAND = [
  {
    theme: '*',
    kind: 'mark',
    contentType: 'image/png',
    size: 1200,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const LIFECYCLE = {
  customized: true,
  states: [
    { key: 'idea', name: 'Idée', category: 'pipeline', position: 0, hidden: false },
    { key: 'in_progress', name: 'En cours', category: 'active', position: 1, hidden: false },
    { key: 'on_hold', name: 'Suspendu', category: 'suspended', position: 2, hidden: true },
    { key: 'completed', name: 'Terminé', category: 'closed', position: 3, hidden: false },
    { key: 'cancelled', name: 'Annulé', category: 'cancelled', position: 4, hidden: false },
    { key: 'archived', name: 'Archivé', category: 'archived', position: 5, hidden: false },
  ],
  transitions: [
    { from: 'idea', to: 'in_progress', roles: ['pmo'] },
    { from: 'in_progress', to: 'on_hold', roles: ['manager', 'pmo'] },
  ],
};

const PPM = {
  workdayMinutes: 468,
  snapshotFrequency: 'weekly',
  snapshotWeeklyRetentionWeeks: 26,
  snapshotReviewRetentionMonths: null,
  overloadPercent: 110,
  statusNoteStaleDays: 30,
};

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API des cinq sections de l'Administration livrées en L68. */
function stubL68() {
  const calls: Calls = { urls: [], writes: [] };
  const features: Record<string, boolean> = { ...FEATURES };
  let calendar = { ...CALENDAR, holidays: [...CALENDAR.holidays] };
  let appearance = { ...APPEARANCE, allowedThemes: [...APPEARANCE.allowedThemes] };
  let brand = BRAND.map((b) => ({ ...b }));
  let lifecycle = {
    customized: true,
    states: LIFECYCLE.states.map((s) => ({ ...s })),
    transitions: LIFECYCLE.transitions.map((t) => ({ ...t, roles: [...t.roles] })),
  };
  let ppm = { ...PPM };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
      const body =
        init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : (init?.body ?? null);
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
      if (url === '/v1/features') {
        if (method === 'GET') return json(200, features);
      }
      let m = /^\/v1\/admin\/features\/([^/?]+)$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        features[decodeURIComponent(m[1]!)] = (body as { enabled: boolean }).enabled;
        return json(200, features);
      }
      if (url === '/v1/calendar') {
        if (method === 'GET') return json(200, calendar);
      }
      if (url === '/v1/admin/calendar' && method === 'PUT') {
        calls.writes.push({ method, url, body });
        calendar = body as typeof calendar;
        return json(200, calendar);
      }
      if (url === '/v1/appearance') {
        if (method === 'GET') return json(200, appearance);
      }
      if (url === '/v1/admin/appearance' && method === 'PUT') {
        calls.writes.push({ method, url, body });
        appearance = body as typeof appearance;
        return json(200, appearance);
      }
      if (url === '/v1/brand') {
        if (method === 'GET') return json(200, brand);
      }
      m = /^\/v1\/admin\/brand\/([^/?]+)\/([^/?]+)(\?.*)?$/.exec(url);
      if (m && method === 'PUT') {
        calls.writes.push({ method, url, body });
        const entry = {
          theme: decodeURIComponent(m[1]!),
          kind: decodeURIComponent(m[2]!) as 'mark' | 'logo',
          contentType: (init?.headers as Record<string, string>)?.['X-File-Type'] ?? 'image/png',
          size: (body as File)?.size ?? 0,
          updatedAt: '2026-02-01T00:00:00.000Z',
        };
        brand = [
          ...brand.filter((b) => !(b.theme === entry.theme && b.kind === entry.kind)),
          entry,
        ];
        return json(200, entry);
      }
      if (m && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        brand = brand.filter(
          (b) => !(b.theme === decodeURIComponent(m[1]!) && b.kind === decodeURIComponent(m[2]!)),
        );
        return new Response(null, { status: 204 });
      }
      if (url === '/v1/lifecycle') {
        if (method === 'GET') return json(200, lifecycle);
      }
      if (url === '/v1/admin/lifecycle' && method === 'PUT') {
        calls.writes.push({ method, url, body });
        lifecycle = { ...(body as typeof lifecycle), customized: true };
        return json(200, lifecycle);
      }
      if (url === '/v1/admin/lifecycle' && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        lifecycle = {
          customized: false,
          states: LIFECYCLE.states.map((s) => ({ ...s })),
          transitions: LIFECYCLE.transitions.map((t) => ({ ...t })),
        };
        return json(200, lifecycle);
      }
      if (url === '/v1/ppm-settings') {
        if (method === 'GET') return json(200, ppm);
      }
      if (url === '/v1/admin/ppm-settings' && method === 'PUT') {
        calls.writes.push({ method, url, body });
        ppm = { ...ppm, ...(body as object) };
        return json(200, ppm);
      }
      if (url.startsWith('/v1/search')) return json(200, { total: 0, hits: [] });
      if (url.startsWith('/v1/me/')) return json(200, {});
      return json(404, { error: 'inconnu', message: url });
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

// Le tableau virtualisé lit les hauteurs réelles : jsdom ne les calcule pas.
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

const toasts = (
  <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
);

const shell: ShellState = {
  roles: rolesOf(['athena-admin']),
  features: { status: 'ready', features: { ...FEATURES } },
  readableFeatures: true,
  project: null,
  reloadProject: () => undefined,
  reloadFeatures: () => undefined,
  navigate: () => undefined,
};

function mount(path: string) {
  return render(
    <ShellContext.Provider value={shell}>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/admin" element={<AdminScreen />} />
            <Route path="/admin/:s" element={<AdminScreen />} />
          </Routes>
          {toasts}
        </MemoryRouter>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
  setFeatures({ ...FEATURES });
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
  setFeatures(null);
});

// ————————————————————————————————————————————————————————————————————————————

describe('Administration L68 — modules (/admin/modules)', () => {
  it('liste les modules, bascule avec aperçu d’impact avant Valider (PUT consigné)', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    mount('/admin/modules');
    const table = await screen.findByRole('grid', { name: L.modules.table.label });
    expect(within(table).getByText('ppm.finance')).toBeTruthy();
    expect(within(table).getByText('Finances')).toBeTruthy();
    expect(within(table).getAllByText(L.modules.off).length).toBeGreaterThan(0);
    expect(calls.urls).toContain('GET /v1/features');

    // désactiver Portefeuilles : aperçu des adresses qui disparaissent avant Valider
    const row = within(table).getByRole('row', { name: /ppm\.portfolios/ });
    await user.click(
      within(row).getByRole('switch', { name: L.modules.switchLabel('Portefeuilles', true) }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: L.modules.dialog.titleOff('Portefeuilles'),
    });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(
      within(dialog).getByText(
        /Disparaissent : Portefeuilles, Portefeuille \(toutes ses sections\)/,
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.modules.dialog.confirmOff }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'PUT' && w.url === '/v1/admin/features/ppm.portfolios',
        ),
      ).toBe(true),
    );
    const put = calls.writes.find((w) => w.url === '/v1/admin/features/ppm.portfolios');
    expect(put?.body).toEqual({ enabled: false });
    await waitFor(() =>
      expect(screen.getByText(L.modules.toggled('Portefeuilles', false))).toBeTruthy(),
    );
  });
});

describe('Administration L68 — calendrier (/admin/calendrier)', () => {
  it('semaine ouvrée et jours fériés, aperçu avant Valider (PUT consigné)', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    mount('/admin/calendrier');
    expect(await screen.findByText(L.calendrier.weekLegend)).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Lundi' })).toBeTruthy();
    expect(screen.getByText('2026-05-01')).toBeTruthy();
    expect(screen.getByText('Fête du travail')).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/calendar');

    // retirer le samedi de la semaine ouvrée et ajouter un jour férié
    await user.click(screen.getByRole('checkbox', { name: 'Samedi' }));
    await user.type(screen.getByLabelText(L.calendrier.date), '2026-07-14');
    await user.type(screen.getByLabelText(L.calendrier.label), 'Fête nationale');
    await user.click(screen.getByRole('button', { name: L.calendrier.add }));
    expect(screen.getByText('Fête nationale')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: L.calendrier.save }));
    const dialog = await screen.findByRole('dialog', { name: L.calendrier.dialog.title });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(within(dialog).getByText(/Jours ouvrés ajoutés : Samedi/)).toBeTruthy();
    expect(
      within(dialog).getByText(/Jour férié ajouté : 2026-07-14 — Fête nationale/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/admin/calendar')).toBe(
        true,
      ),
    );
    const put = calls.writes.find((w) => w.url === '/v1/admin/calendar');
    expect(put?.body).toMatchObject({
      workDays: [1, 2, 3, 4, 5, 6],
      holidays: [
        { day: '2026-05-01', label: 'Fête du travail' },
        { day: '2026-07-14', label: 'Fête nationale' },
      ],
    });
  });

  it('refuse un jour férié en double avec le message de saisie', async () => {
    stubL68();
    const user = userEvent.setup();
    mount('/admin/calendrier');
    await screen.findByText(L.calendrier.weekLegend);
    await user.type(screen.getByLabelText(L.calendrier.date), '2026-05-01');
    await user.type(screen.getByLabelText(L.calendrier.label), 'Doublon');
    await user.click(screen.getByRole('button', { name: L.calendrier.add }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      L.calendrier.problems.duplicateDay,
    );
  });
});

describe('Administration L68 — apparence (/admin/apparence)', () => {
  it('thème par défaut et thèmes proposés, aperçu avant Valider (PUT consigné)', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    mount('/admin/apparence');
    expect(await screen.findByText(L.apparence.defaultLegend)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Encre' })).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/appearance');

    // thème par défaut « Encre contraste », et « Encre » retiré de la liste proposée
    await user.click(screen.getByRole('radio', { name: 'Encre contraste' }));
    await user.click(screen.getByRole('checkbox', { name: L.apparence.offered('Encre') }));

    await user.click(screen.getByRole('button', { name: L.apparence.save }));
    const dialog = await screen.findByRole('dialog', { name: L.apparence.dialog.title });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(
      within(dialog).getByText(/Thème par défaut : Encre devient Encre contraste/),
    ).toBeTruthy();
    expect(within(dialog).getByText(/Thèmes retirés de la liste : Encre/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/admin/appearance')).toBe(
        true,
      ),
    );
    const put = calls.writes.find((w) => w.url === '/v1/admin/appearance');
    expect(put?.body).toEqual({
      defaultTheme: 'encre-contraste',
      allowedThemes: ['encre-contraste'],
    });
  });

  it('icône de marque : liste, envoi avec aperçu avant Valider (PUT octets consignés), retrait (DELETE consigné)', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    const view = mount('/admin/apparence');
    expect(
      await screen.findByRole('heading', { level: 2, name: L.apparence.brand.markTitle }),
    ).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/brand');
    // aperçu de l'image de « tous les thèmes » servie par l'API
    const img = view.container.querySelector('.ath-admin__brand-preview img');
    expect(img?.getAttribute('src')).toBe('/v1/brand/*/mark?v=2026-01-01T00%3A00%3A00.000Z');

    // envoi d'une image pour tous les thèmes : aperçu (remplace) avant Valider
    const fileInput = view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([new Uint8Array(2048)], 'mark.png', { type: 'image/png' });
    await user.click(
      screen.getAllByRole('button', {
        name: L.apparence.brand.uploadFor(L.apparence.brand.scopeAll),
      })[0]!,
    );
    await userEvent.upload(fileInput, file);
    const dialog = await screen.findByRole('alertdialog', {
      name: L.apparence.brand.dialog.uploadTitle(L.apparence.brand.scopeAll, 'mark.png'),
    });
    expect(within(dialog).getByText(/remplace l’image actuelle/)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: L.apparence.brand.dialog.confirmUpload }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'PUT' && w.url.startsWith('/v1/admin/brand/*/mark')),
      ).toBe(true),
    );
    const put = calls.writes.find((w) => w.url.startsWith('/v1/admin/brand/*/mark'));
    expect((put?.body as File).name).toBe('mark.png');

    // retrait de l'image de « tous les thèmes » : fenêtre alertdialog puis DELETE
    await screen.findByRole('heading', { level: 2, name: L.apparence.brand.markTitle });
    await user.click(
      screen.getAllByRole('button', {
        name: L.apparence.brand.removeFor(L.apparence.brand.scopeAll),
      })[0]!,
    );
    const confirm = await screen.findByRole('alertdialog', {
      name: L.apparence.brand.dialog.removeTitle(L.apparence.brand.scopeAll),
    });
    expect(within(confirm).getByText(L.apparence.brand.impact.remove)).toBeTruthy();
    await user.click(
      within(confirm).getByRole('button', { name: L.apparence.brand.dialog.confirmRemove }),
    );
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'DELETE' && w.url.startsWith('/v1/admin/brand/*/mark'),
        ),
      ).toBe(true),
    );
  });

  it('refus d’un fichier trop gros côté client (pas d’écriture)', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    const view = mount('/admin/apparence');
    await screen.findByRole('heading', { level: 2, name: L.apparence.brand.markTitle });
    const fileInput = view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const big = new File([new Uint8Array(70 * 1024)], 'gros.png', { type: 'image/png' });
    await user.click(
      screen.getAllByRole('button', {
        name: L.apparence.brand.uploadFor(L.apparence.brand.scopeAll),
      })[0]!,
    );
    await userEvent.upload(fileInput, big);
    expect((await screen.findByRole('alert')).textContent).toContain(
      L.apparence.brand.fileProblem.size,
    );
    expect(calls.writes.some((w) => w.url.includes('/v1/admin/brand'))).toBe(false);
  });
});

describe('Administration L68 — cycle de vie (/admin/cycle-de-vie)', () => {
  it('renomme un état, ajoute une transition, aperçu avant Valider (PUT consigné)', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    mount('/admin/cycle-de-vie');
    const states = await screen.findByRole('grid', { name: L.cycleDeVie.statesTable.label });
    expect(within(states).getByText('idea')).toBeTruthy();
    expect(within(states).getByDisplayValue('En cours')).toBeTruthy();
    expect(calls.urls).toContain('GET /v1/lifecycle');

    // renommer « En cours »
    const nameField = within(states).getByDisplayValue('En cours');
    await user.clear(nameField);
    await user.type(nameField, 'En développement');

    // ajouter une transition in_progress → completed
    const edges = await screen.findByRole('grid', { name: L.cycleDeVie.transitionsTable.label });
    expect(within(edges).getByText('Idée')).toBeTruthy();
    await user.click(screen.getAllByLabelText(L.cycleDeVie.addTransition.from)[0]!);
    await user.click(await screen.findByRole('option', { name: 'En développement' }));
    await user.click(screen.getAllByLabelText(L.cycleDeVie.addTransition.to)[0]!);
    await user.click(await screen.findByRole('option', { name: 'Terminé' }));
    await user.click(screen.getByRole('button', { name: L.cycleDeVie.addTransition.add }));

    await user.click(screen.getByRole('button', { name: L.cycleDeVie.save }));
    const dialog = await screen.findByRole('dialog', { name: L.cycleDeVie.dialog.title });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(within(dialog).getByText(/« En cours » est renommé « En développement »/)).toBeTruthy();
    expect(
      within(dialog).getByText(/1 transition ajoutée : En développement → Terminé/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/admin/lifecycle')).toBe(
        true,
      ),
    );
    const put = calls.writes.find((w) => w.url === '/v1/admin/lifecycle');
    const putBody = put?.body as { states: unknown[]; transitions: unknown[] };
    expect(putBody.states).toContainEqual({
      key: 'in_progress',
      name: 'En développement',
      category: 'active',
      hidden: false,
    });
    expect(putBody.transitions).toContainEqual({
      from: 'in_progress',
      to: 'completed',
      roles: ['pmo'],
    });
  });

  it('rétablir la configuration d’origine : fenêtre avec compte, DELETE consigné', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    mount('/admin/cycle-de-vie');
    await screen.findByRole('grid', { name: L.cycleDeVie.statesTable.label });
    await user.click(screen.getByRole('button', { name: L.cycleDeVie.reset }));
    const confirm = await screen.findByRole('alertdialog', {
      name: L.cycleDeVie.resetDialog.title,
    });
    expect(within(confirm).getByText(/6 états et 2 transitions/)).toBeTruthy();
    await user.click(within(confirm).getByRole('button', { name: L.cycleDeVie.reset }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'DELETE' && w.url === '/v1/admin/lifecycle'),
      ).toBe(true),
    );
  });
});

describe('Administration L68 — réglages PPM (/admin/reglages-ppm)', () => {
  it('modifie la journée ouvrée, aperçu avant Valider (correctif partiel consigné)', async () => {
    const calls = stubL68();
    const user = userEvent.setup();
    mount('/admin/reglages-ppm');
    const workday = await screen.findByLabelText(/Durée de la journée ouvrée/);
    expect(calls.urls).toContain('GET /v1/ppm-settings');
    expect(screen.getByText(/Soit 7 h 48/)).toBeTruthy();

    await user.clear(workday);
    await user.type(workday, '480');
    await user.click(screen.getByRole('button', { name: L.reglagesPpm.save }));
    const dialog = await screen.findByRole('dialog', { name: L.reglagesPpm.dialog.title });
    expect(within(dialog).getByText(L.common.impactTitle)).toBeTruthy();
    expect(within(dialog).getByText(/Journée ouvrée : 7 h 48 devient 8 h 00/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: L.common.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/admin/ppm-settings'),
      ).toBe(true),
    );
    const put = calls.writes.find((w) => w.url === '/v1/admin/ppm-settings');
    expect(put?.body).toEqual({ workdayMinutes: 480 });
  });

  it('module Portefeuilles désactivé : panneau « module désactivé », aucun appel aux réglages', async () => {
    const calls = stubL68();
    setFeatures({ ...FEATURES, 'ppm.portfolios': false });
    mount('/admin/reglages-ppm');
    expect(await screen.findByText(L.reglagesPpm.moduleOffTitle)).toBeTruthy();
    expect(screen.getByRole('button', { name: L.reglagesPpm.goModules })).toBeTruthy();
    expect(calls.urls).not.toContain('GET /v1/ppm-settings');
  });
});
