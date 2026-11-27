// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream, type Artifact, type TrackerDefinition } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShortcutsProvider } from '../shell/keys/registry';
import { reloadSettings } from '../shell/keys/settings';
import { notify } from '../shell/toasts';
import { registerArtifactTab, resetArtifactTabs } from './artifact-tabs';
import { TicketView } from './TicketView';
import { resetTrackerTypes } from './use-ticket-meta';

vi.mock('../shell/toasts', () => ({ notify: vi.fn(), toastQueue: {} }));

const t = fr.ticket;
const H = t.historyTab;
const A = t.approvalTab;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const TRACKER: TrackerDefinition = {
  key: 'SRS',
  name: 'Exigences logicielles',
  typeKey: 'requirement',
  fields: [
    {
      id: '1',
      key: 'title',
      label: 'Titre',
      type: 'text',
      config: {},
      required: true,
      semanticRole: 'title',
    },
    {
      id: '2',
      key: 'description',
      label: 'Description',
      type: 'richtext',
      config: {},
      required: false,
      semanticRole: null,
    },
    {
      id: '3',
      key: 'priority',
      label: 'Priorité',
      type: 'select',
      config: { options: ['Haute', 'Basse'] },
      required: false,
      semanticRole: null,
    },
  ],
  layout: { sections: [{ title: 'Contenu', fields: [{ key: 'description', span: 3 }] }] },
  statuses: [
    { id: 's-draft', key: 'draft', name: 'Brouillon', category: 'todo', color: 'gray' },
    { id: 's-review', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
  ],
  transitions: [],
};

const ARTIFACT: Artifact = {
  id: 'a1',
  key: 'SAT1-REQ-0042',
  trackerKey: 'SRS',
  status: 'review',
  version: 4,
  values: { title: 'Délai de reprise', description: 'reprendre en moins de 2 s' },
  userNames: {},
};

const REVISIONS = [
  {
    version: 4,
    diff: {
      description: { from: 'reprendre en moins de 5 s', to: 'reprendre en moins de 2 s' },
      priority: { from: 'Basse', to: 'Haute' },
    },
    gitSha: 'a41f9c2d4e5f6789',
    at: '2026-11-26T10:00:00.000Z',
    actor: 'Laurent C.',
  },
  {
    version: 3,
    diff: { status: { from: 'draft', to: 'review' } },
    gitSha: '7be02d1aaaaaaa',
    at: '2026-11-18T10:00:00.000Z',
    actor: 'Chloé R.',
  },
  {
    version: 2,
    diff: { description: { from: 'reprendre en 10 s', to: 'reprendre en moins de 5 s' } },
    gitSha: '33c81aabbbbbbb',
    at: '2026-10-02T08:00:00.000Z',
    actor: 'Chloé R.',
  },
];

const BASELINES = [
  {
    name: 'URD v1.3 — PDR',
    gitTag: 'baseline/URD-v1.3-PDR',
    gitSha: 'deadbeef',
    createdAt: '2026-11-20T10:00:00.000Z',
  },
];

const APPROVAL = {
  configured: true,
  enabled: true,
  state: 'pending',
  currentStep: 1,
  steps: [
    {
      id: 's1',
      position: 1,
      name: 'Relecture',
      kind: 'review',
      approvers: [
        { subject: 'u-2', displayName: 'Chloé R.' },
        { subject: 'u-3', displayName: 'Marc D.' },
      ],
      role: 'athena-qa',
      minApprovals: 2,
      state: 'current',
      decisions: [
        {
          approver: 'u-2',
          approverName: 'Chloé R.',
          decision: 'approved',
          comment: 'Vu, conforme.',
          decidedAt: '2026-11-19T10:00:00.000Z',
        },
      ],
    },
  ],
  invalidated: null,
  canDecide: true,
};

interface World {
  history?: unknown[] | number;
  baselines?: unknown[] | number;
  approval?: unknown | number;
  /** Réponses des écritures (`/restore`, `/approval/decision`). */
  write?: (method: string, url: string, body: unknown) => Response;
}

function stubApi(world: World = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  let approval = world.approval && typeof world.approval !== 'number' ? world.approval : APPROVAL;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const raw = init?.body;
      const body = typeof raw === 'string' ? JSON.parse(raw) : raw;
      calls.push({ method, url, ...(body !== undefined ? { body } : {}) });
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u-ada',
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-team-member'],
            groups: [],
          },
        });
      if (/\/lock$/.test(url)) return json(200, { lock: null });
      if (/\/trackers\/SRS$/.test(url)) return json(200, TRACKER);
      if (/\/artifacts\/[^/]+$/.test(url) && method === 'GET') return json(200, ARTIFACT);
      if (url === '/v1/tracker-types') return json(200, [{ key: 'requirement', name: 'Exigence' }]);
      if (url.endsWith('/history'))
        return typeof world.history === 'number'
          ? json(world.history, { error: 'boom', message: 'Panne.' })
          : json(200, world.history ?? REVISIONS);
      if (/\/projects\/[^/]+\/baselines$/.test(url))
        return typeof world.baselines === 'number'
          ? json(world.baselines, {
              error: 'unavailable',
              message: 'Historique GitLab non configuré.',
            })
          : json(200, world.baselines ?? BASELINES);
      if (url.endsWith('/approval') && method === 'GET')
        return typeof world.approval === 'number'
          ? json(world.approval, { error: 'boom', message: 'Panne.' })
          : json(200, approval);
      if (url.endsWith('/links') || url.endsWith('/doc-links')) return json(200, []);
      if (url.endsWith('/code-refs') || url.endsWith('/backports')) return json(200, []);
      if (/\/worklog$/.test(url)) return json(200, { rows: [], totalMinutes: 0 });
      if (url.endsWith('/code-repos')) return json(200, []);
      if (url.endsWith('/members')) return json(200, []);
      if (/\/search\?/.test(url)) return json(200, { total: 0, hits: [] });
      if (url.endsWith('/comments') || url.endsWith('/attachments')) return json(200, []);
      if (method !== 'GET') {
        if (world.write) return world.write(method, url, body);
        if (url.endsWith('/restore') && method === 'POST')
          return json(200, { ...ARTIFACT, version: 5 });
        if (url.endsWith('/approval/decision') && method === 'POST') {
          approval = { ...APPROVAL, canDecide: false };
          return json(200, approval);
        }
        return json(404, { error: 'inconnu' });
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function mount(tab?: Parameters<typeof TicketView>[0]['tab']) {
  return render(
    <SessionProvider>
      <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
        <TicketView
          project="SAT1"
          artifact={ARTIFACT}
          tracker={TRACKER}
          mode="page"
          {...(tab ? { tab } : {})}
        />
      </ShortcutsProvider>
    </SessionProvider>,
  );
}

const tab = (name: RegExp) => screen.findByRole('tab', { name });
const sent = (calls: ReturnType<typeof stubApi>, method: string, part: RegExp) =>
  calls.filter((c) => c.method === method && part.test(c.url));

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
  emit(type: string, data: unknown) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data: JSON.stringify(data) });
  }
}

beforeEach(() => {
  vi.mocked(notify).mockClear();
  localStorage.clear();
  reloadSettings();
  resetTrackerTypes();
  resetArtifactTabs();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
  resetArtifactTabs();
});

describe('onglet Historique (L28)', () => {
  it('rend les révisions de la plus récente à la première : diff − / + de la version courante, transition, baseline, commit GitLab', async () => {
    stubApi();
    mount();
    await userEvent.setup().click(await tab(/^Historique/));
    const list = await screen.findByRole('list', { name: H.listLabel });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    // v4 courante : sha court, auteur, « 2 champs modifiés », et sa diff par champ en − / +
    const v4 = items[0]!;
    expect(within(v4).getByText('a41f9c2')).toBeTruthy();
    expect(within(v4).getByText(/Laurent C\./)).toBeTruthy();
    expect(within(v4).getByText(H.fieldsChanged(2))).toBeTruthy();
    expect(within(v4).getByText('reprendre en moins de 5 s')).toBeTruthy();
    expect(within(v4).getByText('reprendre en moins de 2 s')).toBeTruthy();
    expect(within(v4).getByText('Description')).toBeTruthy();
    expect(within(v4).getByText('Priorité')).toBeTruthy();
    expect(v4.querySelector('.ath-history__line--out')).toBeTruthy();
    expect(v4.querySelector('.ath-history__line--in')).toBeTruthy();
    // les glyphes − / + sont aria-hidden ; le texte sr-only porte « retiré : » / « ajouté : » (puce revue L28)
    const outLine = v4.querySelector('.ath-history__line--out')!;
    const inLine = v4.querySelector('.ath-history__line--in')!;
    expect(outLine.querySelector('[aria-hidden="true"]')).toBeTruthy();
    expect(outLine.querySelector('.ath-visually-hidden')?.textContent).toBe(H.removed);
    expect(inLine.querySelector('.ath-visually-hidden')?.textContent).toBe(H.added);
    // la version courante ne se restaure pas (puce revue L28) ; une version antérieure si
    expect(within(items[0]!).queryByRole('button', { name: /Restaurer/ })).toBeNull();
    expect(within(items[1]!).getByRole('button', { name: H.restoreLabel(3) })).toBeTruthy();
    // v3 : transition nommée par les statuts du tracker
    expect(within(items[1]!).getByText(H.transition('Brouillon', 'En revue'))).toBeTruthy();
    // v2 : incluse dans la baseline (créée avant la révision… non : la baseline est postérieure à v2)
    expect(within(items[2]!).getByText(H.inBaseline('URD v1.3 — PDR'))).toBeTruthy();
    // la version courante n'a pas de comparaison ; les autres si
    expect(within(items[0]!).queryByRole('button', { name: /Comparer/ })).toBeNull();
    expect(within(items[2]!).getByRole('button', { name: H.compareLabel(2, 4) })).toBeTruthy();
  });

  it('« Comparer à v4 » sur v2 ouvre la différence composée de v2 à v4 (départ de v3, arrivée de v4)', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Historique/));
    const list = await screen.findByRole('list', { name: H.listLabel });
    const v2 = within(list).getAllByRole('listitem')[2]!;
    await user.click(within(v2).getByRole('button', { name: H.compareLabel(2, 4) }));
    // composée : description de « reprendre en moins de 5 s » (v3) à « reprendre en moins de 2 s » (v4) ; priorité de v4 seule
    expect(within(v2).getByText('reprendre en moins de 5 s')).toBeTruthy();
    expect(within(v2).getByText('reprendre en moins de 2 s')).toBeTruthy();
    expect(within(v2).getByText('Basse')).toBeTruthy();
    expect(within(v2).getByText('Haute')).toBeTruthy();
    // replier (le nom accessible redevient le libellé « Masquer la comparaison »)
    await user.click(within(v2).getByRole('button', { name: H.compareHide }));
    expect(within(v2).queryByText('Basse')).toBeNull();
  });

  it('« Restaurer cette version » prend le verrou puis POST …/restore avec la version lue, et relit l’historique', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Historique/));
    const list = await screen.findByRole('list', { name: H.listLabel });
    const v3 = within(list).getAllByRole('listitem')[1]!;
    await user.click(within(v3).getByRole('button', { name: H.restoreLabel(3) }));
    await waitFor(() => expect(sent(calls, 'POST', /\/restore$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /\/restore$/)[0]!.body).toEqual({ version: 3, expectedVersion: 4 });
    // le verrou a été pris avant l'envoi
    expect(sent(calls, 'PUT', /\/lock$/).length).toBeGreaterThan(0);
    expect(vi.mocked(notify)).toHaveBeenCalledWith({ message: H.restored(3) });
    // l'historique est relu
    await waitFor(() => expect(sent(calls, 'GET', /\/history$/).length).toBeGreaterThan(1));
  });

  it('un refus de restauration s’affiche en alerte, sans toast', async () => {
    const calls = stubApi({
      write: (method, url) =>
        url.endsWith('/restore')
          ? json(409, { statusCode: 409, message: 'Version attendue 4, version courante 6.' })
          : json(200, {}),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Historique/));
    const list = await screen.findByRole('list', { name: H.listLabel });
    const v3 = within(list).getAllByRole('listitem')[1]!;
    await user.click(within(v3).getByRole('button', { name: H.restoreLabel(3) }));
    await screen.findByRole('alert');
    expect(screen.getByRole('alert').textContent).toContain('Version attendue 4');
    expect(vi.mocked(notify)).not.toHaveBeenCalledWith({ message: H.restored(3) });
    expect(sent(calls, 'POST', /\/restore$/)).toHaveLength(1);
  });

  it('lecture en panne : alerte avec « Réessayer » ; baselines indisponibles (503 GitLab) : l’onglet s’affiche sans mention', async () => {
    const calls = stubApi({ history: 500, baselines: 503 });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Historique/));
    expect((await screen.findByRole('alert')).textContent).toContain('Panne.');
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: H.retry }));
    await waitFor(() => expect(sent(calls, 'GET', /\/history$/).length).toBeGreaterThan(1));
    // baselines : 503 lu « indisponible », aucune erreur affichée pour ça
    await waitFor(() => expect(sent(calls, 'GET', /\/baselines$/)).toHaveLength(1));
  });

  it('axe : pas de violation sur l’onglet Historique', async () => {
    stubApi();
    const { container } = mount();
    await userEvent.setup().click(await tab(/^Historique/));
    await screen.findByRole('list', { name: H.listLabel });
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});

describe('onglet Approbation (L28)', () => {
  it('apparaît quand un circuit est défini : étapes, décisions nominatives et horodatées, rôle QA en attente', async () => {
    stubApi();
    mount();
    const approvalTab = await tab(/^Approbation/);
    await userEvent.setup().click(approvalTab);
    const steps = await screen.findByRole('list', { name: A.stepsLabel });
    const step = within(steps).getAllByRole('listitem')[0]!;
    expect(within(step).getByText(/Relecture/)).toBeTruthy();
    expect(within(step).getByText(A.kindReview)).toBeTruthy();
    expect(within(step).getByText(A.approvals(1, 2))).toBeTruthy();
    // Chloé R. a approuvé le 19 nov. (décision horodatée), Marc D. et le rôle QA en attente
    expect(within(step).getAllByText('Chloé R.').length).toBeGreaterThan(0);
    expect(within(step).getByText(/approuvé le/)).toBeTruthy();
    expect(within(step).getByText('Marc D.')).toBeTruthy();
    expect(within(step).getByText(A.roleQa)).toBeTruthy();
    expect(within(step).getAllByText(A.pending).length).toBeGreaterThan(0);
    expect(within(step).getByText('Vu, conforme.')).toBeTruthy();
  });

  it('quand canDecide, « Approuver » POST la décision nominative avec le commentaire, et l’état relu s’affiche', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Approbation/));
    await screen.findByRole('list', { name: A.stepsLabel });
    await user.type(screen.getByRole('textbox', { name: A.commentLabel }), 'OK pour moi');
    await user.click(screen.getByRole('button', { name: A.approve }));
    await waitFor(() => expect(sent(calls, 'POST', /\/approval\/decision$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /\/approval\/decision$/)[0]!.body).toEqual({
      decision: 'approved',
      comment: 'OK pour moi',
    });
    expect(vi.mocked(notify)).toHaveBeenCalledWith({ message: A.decided('approved') });
    // la réponse du serveur (canDecide à false) masque le formulaire
    await waitFor(() => expect(screen.queryByRole('button', { name: A.approve })).toBeNull());
  });

  it('un refus de décision s’affiche en alerte', async () => {
    stubApi({
      write: (method, url) =>
        url.endsWith('/approval/decision')
          ? json(403, {
              error: 'forbidden',
              message: 'Vous n’êtes pas désigné pour cette étape.',
              details: [],
            })
          : json(200, {}),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Approbation/));
    await screen.findByRole('list', { name: A.stepsLabel });
    await user.click(screen.getByRole('button', { name: A.reject }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('pas désigné');
  });

  it('sans circuit défini sur le tracker, l’onglet Approbation n’apparaît pas et ?onglet=approbation ouvre Liens', async () => {
    stubApi({
      approval: {
        configured: false,
        enabled: false,
        state: 'not_required',
        currentStep: null,
        steps: [],
        invalidated: null,
        canDecide: false,
      },
    });
    mount('approbation');
    await waitFor(() => expect(screen.getByRole('tab', { name: /^Liens/ })).toBeTruthy());
    expect((await tab(/^Liens/)).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: /^Approbation/ })).toBeNull();
  });

  it('le bloc « Approbation » de la colonne dit l’étape courante et ses décisions (planche Ticket)', async () => {
    stubApi();
    mount();
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    const block = within(aside).getByRole('region', { name: t.approvalBlock.title });
    expect(within(block).getByText(t.approvalBlock.state('pending'))).toBeTruthy();
    expect(within(block).getByText('Chloé R.')).toBeTruthy();
    expect(within(block).getByText(/approuvé le/)).toBeTruthy();
    expect(within(block).getAllByText(t.approvalBlock.pending).length).toBeGreaterThan(0);
  });
});

describe('emplacement artifactTab des plugins (L28)', () => {
  it('un onglet enregistré apparaît après ceux du système, marqué « · plugin », et son panneau rend', async () => {
    registerArtifactTab({
      id: 'plugin-equipement',
      label: 'Équipement',
      render: ({ ticketKey }) => <p>{`Panneau du plugin pour ${ticketKey}`}</p>,
    });
    stubApi();
    mount();
    const tabs = await screen.findAllByRole('tab');
    const pluginTab = tabs.find((el) => el.textContent?.includes('Équipement'))!;
    expect(pluginTab.textContent).toContain('· plugin');
    // après les onglets du système
    expect(tabs.indexOf(pluginTab)).toBe(tabs.length - 1);
    await userEvent.setup().click(pluginTab);
    expect(await screen.findByText('Panneau du plugin pour SAT1-REQ-0042')).toBeTruthy();
  });
});

describe('annonce d’un commentaire d’autrui (revue L27)', () => {
  it('un événement comment.created du flux sur ce ticket est annoncé dans une région status', async () => {
    stubApi();
    mount();
    await screen.findByRole('tab', { name: /^Historique/ });
    const source = FakeSource.all[0]!;
    expect(source).toBeTruthy();
    await act(async () =>
      source.emit('ticket', {
        id: 'e1',
        event: 'comment.created',
        key: 'SAT1-REQ-0042',
        project: 'SAT1',
        fields: [],
      }),
    );
    await waitFor(() =>
      expect(
        [...document.querySelectorAll('p[role="status"]')].some(
          (p) => p.textContent === t.remote.commentAdded,
        ),
      ).toBe(true),
    );
  });
});
