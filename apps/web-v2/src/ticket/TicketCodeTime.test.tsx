// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Artifact, TrackerDefinition } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { writeTimer } from '../shell/bar/timer-store';
import { ShortcutsProvider } from '../shell/keys/registry';
import { reloadSettings } from '../shell/keys/settings';
import { notify } from '../shell/toasts';
import { TicketView } from './TicketView';
import { resetTrackerTypes } from './use-ticket-meta';

vi.mock('../shell/toasts', () => ({ notify: vi.fn(), toastQueue: {} }));

const t = fr.ticket;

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
      key: 'points',
      label: 'Points',
      type: 'number',
      config: {},
      required: false,
      semanticRole: 'estimate',
    },
    {
      id: '3',
      key: 'rest',
      label: 'Reste à faire (jours)',
      type: 'number',
      config: {},
      required: false,
      semanticRole: 'remaining',
    },
  ],
  layout: {
    sections: [
      {
        title: 'Suivi',
        fields: [
          { key: 'points', span: 1 },
          { key: 'rest', span: 1 },
        ],
      },
    ],
  },
  statuses: [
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
  values: { title: 'Délai de reprise', points: 3.5, rest: 0.5 },
  userNames: {},
};

const BRANCH = {
  kind: 'branch',
  ref: 'feature/SAT1-REQ-0042-reprise',
  title: 'feature/SAT1-REQ-0042-reprise',
  url: 'https://git.example/g/a/-/tree/feature',
  state: '',
  pipeline: 'success',
};
const MR = {
  kind: 'mr',
  ref: '418',
  title: 'SAT1-REQ-0042: Délai',
  url: 'https://git.example/g/a/-/merge_requests/418',
  state: 'opened',
  pipeline: null,
};
const COMMIT = {
  kind: 'commit',
  ref: 'a41f9c2d0e',
  title: 'Refs SAT1-REQ-0042',
  url: '',
  state: '',
  pipeline: null,
};

const ME = 'u-ada';
const WORKLOG = {
  rows: [
    {
      id: 'w1',
      ticket: 'SAT1-REQ-0042',
      subject: ME,
      person: 'Ada',
      day: '2026-11-25',
      minutes: 300,
      comment: 'revue',
    },
    {
      id: 'w2',
      ticket: 'SAT1-REQ-0042',
      subject: 'u-2',
      person: 'Chloé R.',
      day: '2026-11-24',
      minutes: 216,
      comment: '',
    },
  ],
  totalMinutes: 516,
};

interface World {
  roles?: string[];
  refs?: unknown[] | number;
  backports?: unknown[];
  repos?: unknown[] | number;
  worklog?: typeof WORKLOG;
  /** Réponse d'un POST (branch, merge-request, backports, backports/cancel, worklog) ou d'un DELETE. */
  write?: (method: string, url: string, body: any) => Response | Promise<Response>;
}

function stubApi(world: World = {}) {
  const calls: { method: string; url: string; body?: any }[] = [];
  let worklog = world.worklog ?? { rows: [], totalMinutes: 0 };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, ...(body ? { body } : {}) });
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: ME,
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: world.roles ?? ['athena-team-member'],
            groups: [],
          },
        });
      if (/\/lock$/.test(url)) return json(200, { lock: null });
      if (/\/trackers\/SRS$/.test(url)) return json(200, TRACKER);
      if (/\/artifacts\/[^/]+$/.test(url) && method === 'GET') return json(200, ARTIFACT);
      if (url === '/v1/tracker-types') return json(200, [{ key: 'requirement', name: 'Exigence' }]);
      if (url.endsWith('/history')) return json(200, []);
      if (url.endsWith('/links') && method === 'GET') return json(200, []);
      if (url.endsWith('/doc-links')) return json(200, []);
      // la discussion (L27) : commentaires et pièces jointes vides, tickets citables du projet
      if (url.endsWith('/comments')) return json(200, []);
      if (url.endsWith('/attachments')) return json(200, []);
      if (url.includes('/members')) return json(200, []);
      if (/\/projects\/[^/]+\/search\?/.test(url)) return json(200, { total: 0, hits: [] });
      if (url.endsWith('/code-refs'))
        return typeof world.refs === 'number'
          ? json(world.refs, { error: 'boom', message: 'Panne.' })
          : json(200, world.refs ?? []);
      if (url.endsWith('/backports') && method === 'GET') return json(200, world.backports ?? []);
      if (url.endsWith('/code-repos'))
        return typeof world.repos === 'number'
          ? json(world.repos, { error: 'unavailable', message: 'GitLab non configuré.' })
          : json(200, world.repos ?? [{ path: 'g/a', defaultBranch: 'main' }]);
      if (/\/worklog$/.test(url) && method === 'GET') return json(200, worklog);
      if (method !== 'GET' && (world.write || /\/worklog/.test(url))) {
        if (world.write) return world.write(method, url, body);
        if (method === 'POST') {
          worklog = {
            rows: [
              { id: 'new', ticket: 'SAT1-REQ-0042', subject: ME, person: 'Ada', ...body },
              ...worklog.rows,
            ],
            totalMinutes: worklog.totalMinutes + body.minutes,
          };
          return json(201, { id: 'new' });
        }
        worklog = { ...worklog, rows: worklog.rows.filter((r) => !url.endsWith(`/${r.id}`)) };
        return new Response(null, { status: 204 });
      }
      if (method === 'POST' && url.endsWith('/branch'))
        return json(201, { branch: 'feature/SAT1-REQ-0042-delai', url: 'u', repo: 'g/a' });
      if (method === 'POST' && url.endsWith('/merge-request'))
        return json(201, { iid: 419, url: 'u', repo: 'g/a' });
      if (method === 'POST' && url.endsWith('/backports')) return json(201, []);
      if (method === 'POST' && url.endsWith('/backports/cancel'))
        return new Response(null, { status: 204 });
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function mount() {
  return render(
    <SessionProvider>
      <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
        <TicketView project="SAT1" artifact={ARTIFACT} tracker={TRACKER} mode="page" />
      </ShortcutsProvider>
    </SessionProvider>,
  );
}

const tab = (name: RegExp) => screen.findByRole('tab', { name });
const sent = (calls: ReturnType<typeof stubApi>, method: string, part: RegExp) =>
  calls.filter((c) => c.method === method && part.test(c.url));

beforeEach(() => {
  vi.mocked(notify).mockClear();
  localStorage.clear();
  reloadSettings();
  resetTrackerTypes();
});
afterEach(() => vi.unstubAllGlobals());

describe('onglet Code', () => {
  it('liste la branche, la merge request, le commit, leur état et leur pipeline ; le nombre est celui des références', async () => {
    stubApi({ refs: [BRANCH, MR, COMMIT] });
    mount();
    await waitFor(() => expect(screen.getByRole('tab', { name: /^Code.*3/ })).toBeTruthy());
    await userEvent.setup().click(await tab(/^Code/));
    const list = await screen.findByRole('list', { name: t.codeTab.listLabel });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('feature/SAT1-REQ-0042-reprise')).toBeTruthy();
    expect(within(rows[0]!).getByText(t.codeTab.pipeline.success)).toBeTruthy();
    expect(within(rows[1]!).getByText('MR !418')).toBeTruthy();
    expect(within(rows[1]!).getByText('ouverte')).toBeTruthy();
    // le hachage est abrégé ; les adresses de GitLab s'ouvrent dans un nouvel onglet
    expect(within(rows[2]!).getByText('a41f9c2d')).toBeTruthy();
    const open = within(rows[1]!).getByRole('link', { name: t.codeTab.openLabel('MR !418') });
    expect(open.getAttribute('href')).toBe('https://git.example/g/a/-/merge_requests/418');
    expect(open.getAttribute('target')).toBe('_blank');
    expect(open.getAttribute('rel')).toContain('noopener');
  });

  it('le bloc Développement de la colonne des champs montre la branche, son pipeline et la merge request', async () => {
    stubApi({ refs: [BRANCH, MR] });
    mount();
    const aside = await screen.findByRole('complementary', { name: t.infoLabel });
    const block = await within(aside).findByRole('region', { name: t.development.title });
    expect(within(block).getByText('feature/SAT1-REQ-0042-reprise')).toBeTruthy();
    expect(within(block).getByText(t.codeTab.pipeline.success)).toBeTruthy();
    expect(within(block).getByText('MR !418')).toBeTruthy();
    expect(within(block).getByRole('button', { name: t.codeTab.newBranch })).toBeTruthy();
    expect(within(block).getByRole('button', { name: t.codeTab.backportNew })).toBeTruthy();
  });

  it('crée une branche du type du ticket, le dit, et relit le code', async () => {
    const calls = stubApi({ refs: [] });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Code/));
    await screen.findByText(t.codeTab.emptyWrite);
    const before = sent(calls, 'GET', /code-refs$/).length;
    await user.click(
      await within(await screen.findByRole('tabpanel')).findByRole('button', {
        name: t.codeTab.newBranch,
      }),
    );
    const dialog = await screen.findByRole('dialog');
    // un seul dépôt : le serveur le choisit, la fenêtre ne le demande pas
    expect(within(dialog).queryByText(t.branchDialog.repo)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: t.branchDialog.confirm }));
    await waitFor(() => expect(sent(calls, 'POST', /\/branch$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /\/branch$/)[0]?.body).toEqual({ type: 'feature' });
    expect(notify).toHaveBeenCalledWith({
      message: t.branchDialog.created('feature/SAT1-REQ-0042-delai'),
    });
    await waitFor(() => expect(sent(calls, 'GET', /code-refs$/).length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('plusieurs dépôts : la fenêtre demande lequel et l’envoie', async () => {
    const calls = stubApi({
      refs: [],
      repos: [
        { path: 'g/a', defaultBranch: 'main' },
        { path: 'g/b', defaultBranch: 'main' },
      ],
    });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Code/));
    await user.click(
      await within(await screen.findByRole('tabpanel')).findByRole('button', {
        name: t.codeTab.newBranch,
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(t.branchDialog.repo)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: t.branchDialog.confirm }));
    await waitFor(() => expect(sent(calls, 'POST', /\/branch$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /\/branch$/)[0]?.body).toEqual({ type: 'feature', repo: 'g/a' });
  });

  it('un refus du serveur est dit dans la fenêtre, qui reste ouverte', async () => {
    stubApi({
      refs: [],
      write: () => json(409, { error: 'conflict', message: 'La branche « x » existe déjà.' }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Code/));
    await user.click(
      await within(await screen.findByRole('tabpanel')).findByRole('button', {
        name: t.codeTab.newBranch,
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: t.branchDialog.confirm }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('existe déjà');
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });

  it('ouvre une merge request depuis la branche du ticket, une seule fois (jamais quand il y en a déjà une)', async () => {
    const calls = stubApi({ refs: [BRANCH] });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Code/));
    await user.click(await screen.findByRole('button', { name: t.codeTab.newMrLabel(BRANCH.ref) }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: t.codeTab.newMr }));
    await waitFor(() => expect(sent(calls, 'POST', /merge-request$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /merge-request$/)[0]?.body).toEqual({ branch: BRANCH.ref });
    expect(notify).toHaveBeenCalledWith({ message: t.mrDialog.created('419', BRANCH.ref) });
  });

  it('pas de merge request à créer quand le ticket en a déjà une, ni depuis une branche d’un autre ticket', async () => {
    stubApi({ refs: [BRANCH, MR] });
    mount();
    await userEvent.setup().click(await tab(/^Code/));
    await screen.findByRole('list', { name: t.codeTab.listLabel });
    expect(screen.queryByRole('button', { name: t.codeTab.newMrLabel(BRANCH.ref) })).toBeNull();
  });

  it('sans dépôt relié, la création de branche est impossible et le dit ; GitLab absent aussi', async () => {
    stubApi({ refs: [], repos: [] });
    const first = mount();
    await userEvent.setup().click(await tab(/^Code/));
    expect(await screen.findByText(t.codeTab.noRepos)).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: t.codeTab.newBranch }) as HTMLButtonElement).disabled,
    ).toBe(true);
    first.unmount();
    stubApi({ refs: [], repos: 503 });
    mount();
    await userEvent.setup().click(await tab(/^Code/));
    expect(await screen.findByText(t.codeTab.noGitlab)).toBeTruthy();
  });

  it('planifie des rétroportages : la version suffit, une branche invalide est nommée sans rien envoyer', async () => {
    const calls = stubApi({ refs: [] });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Code/));
    await user.click(
      await within(await screen.findByRole('tabpanel')).findByRole('button', {
        name: t.codeTab.backportNew,
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const field = within(dialog).getByRole('textbox', { name: t.backportDialog.branches });
    await user.type(field, '1.2 mauvais!');
    await user.click(within(dialog).getByRole('button', { name: t.backportDialog.confirm }));
    expect(await within(dialog).findByText(/release\/mauvais!/)).toBeTruthy();
    expect(sent(calls, 'POST', /\/backports$/)).toHaveLength(0);
    await user.clear(field);
    await user.type(field, '1.2, release/1.3');
    await user.click(within(dialog).getByRole('button', { name: t.backportDialog.confirm }));
    await waitFor(() => expect(sent(calls, 'POST', /\/backports$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /\/backports$/)[0]?.body).toEqual({
      branches: ['release/1.2', 'release/1.3'],
    });
    expect(notify).toHaveBeenCalledWith({ message: t.backportDialog.planned(2) });
  });

  const BACKPORTS = [
    { branch: 'release/1.1', state: 'done', mr: '77', doneAt: '2026-11-20T10:00:00.000Z' },
    { branch: 'release/1.2', state: 'pending', mr: null, doneAt: null },
  ];

  it('suit les rétroportages (en attente, fait) ; seule l’administration annule', async () => {
    stubApi({ refs: [], backports: BACKPORTS });
    mount();
    await userEvent.setup().click(await tab(/^Code/));
    const section = await screen.findByRole('region', { name: t.codeTab.backportsLabel });
    await within(section).findByText('release/1.2');
    expect(within(section).getByText(t.codeTab.backportState.pending)).toBeTruthy();
    expect(within(section).getByText(t.codeTab.backportState.done)).toBeTruthy();
    expect(within(section).getByText(/MR !77/)).toBeTruthy();
    expect(within(section).queryByRole('button')).toBeNull();
  });

  it('l’administration annule un rétroportage en attente après confirmation, et le focus ne se perd pas', async () => {
    const calls = stubApi({ roles: ['athena-admin'], refs: [], backports: BACKPORTS });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Code/));
    await user.click(
      await screen.findByRole('button', { name: t.codeTab.backportCancelLabel('release/1.2') }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: t.codeTab.backportCancelConfirm }));
    await waitFor(() => expect(sent(calls, 'POST', /backports\/cancel$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /backports\/cancel$/)[0]?.body).toEqual({ branch: 'release/1.2' });
    expect(notify).toHaveBeenCalledWith({ message: t.codeTab.backportCanceled('release/1.2') });
    await waitFor(() => expect(document.activeElement?.textContent).toBe(t.codeTab.backportNew));
  });

  it('un rôle de lecture seule voit le code sans aucune action', async () => {
    stubApi({ roles: ['athena-director'], refs: [BRANCH, MR], backports: BACKPORTS });
    mount();
    await userEvent.setup().click(await tab(/^Code/));
    await screen.findByRole('list', { name: t.codeTab.listLabel });
    for (const name of [t.codeTab.newBranch, t.codeTab.backportNew])
      expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('une panne de lecture est une alerte avec « Réessayer » ; l’onglet n’a pas de nombre', async () => {
    const calls = stubApi({ refs: 500 });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Code/));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(t.codeTab.failed('Panne.'));
    expect(screen.getByRole('tab', { name: /^Code$/ })).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: t.codeTab.retry }));
    await waitFor(() => expect(sent(calls, 'GET', /code-refs$/).length).toBeGreaterThan(1));
  });

  it('aucune violation d’accessibilité', async () => {
    stubApi({ roles: ['athena-admin'], refs: [BRANCH, MR, COMMIT], backports: BACKPORTS });
    const { container } = mount();
    await userEvent.setup().click(await tab(/^Code/));
    await screen.findByRole('list', { name: t.codeTab.listLabel });
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
});

describe('onglet Temps et bloc Temps', () => {
  it('le bloc Temps montre l’estimé et le reste des champs du tracker et le temps passé saisi', async () => {
    stubApi({ worklog: WORKLOG });
    mount();
    const block = await screen.findByRole('region', { name: t.figures.label });
    await waitFor(() => expect(within(block).getByText('8 h 36')).toBeTruthy());
    const tiles = [...block.querySelectorAll('.ath-figures__tile')].map((n) => n.textContent);
    expect(tiles[0]).toContain('3,5');
    expect(tiles[2]).toContain('0,5');
    // l'unité n'est pas dite par l'API : le nom du champ se lit avec le nombre
    expect(block.querySelector('.ath-figures__tile')?.getAttribute('title')).toBe('Points');
  });

  it('liste les saisies, le total et le temps par personne', async () => {
    stubApi({ worklog: WORKLOG });
    mount();
    await userEvent.setup().click(await tab(/^Temps/));
    const list = await screen.findByRole('list', { name: t.timeTab.listLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('revue')).toBeTruthy();
    expect((await screen.findByText(t.timeTab.total('8 h 36', 2))).getAttribute('role')).toBe(
      'status',
    );
    const people = screen.getByRole('list', { name: t.timeTab.byPersonLabel });
    expect(within(people).getByText(/Ada/).textContent).toContain('5 h 00');
  });

  it('saisit du temps : durée, jour d’aujourd’hui, commentaire ; la liste et le total se relisent', async () => {
    const calls = stubApi({ worklog: WORKLOG });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Temps/));
    const duration = await screen.findByRole('textbox', { name: t.timeTab.duration });
    await user.type(duration, '1 h 30{Enter}');
    await waitFor(() => expect(sent(calls, 'POST', /\/worklog$/)).toHaveLength(1));
    const body = sent(calls, 'POST', /\/worklog$/)[0]!.body;
    expect(body.minutes).toBe(90);
    expect(body.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.comment).toBe('');
    expect(notify).toHaveBeenCalledWith({ message: t.timeTab.saved('1 h 30', 'SAT1-REQ-0042') });
    await screen.findByText(t.timeTab.total('10 h 06', 3));
    // la saisie est vidée et le focus reste sur la durée : on enchaîne
    expect((duration as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(duration);
  });

  it('une durée invalide est dite sans rien envoyer', async () => {
    const calls = stubApi({ worklog: WORKLOG });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Temps/));
    await user.type(
      await screen.findByRole('textbox', { name: t.timeTab.duration }),
      'beaucoup{Enter}',
    );
    expect(await screen.findByText(t.timeTab.durationInvalid)).toBeTruthy();
    expect(sent(calls, 'POST', /\/worklog$/)).toHaveLength(0);
  });

  it('le refus du serveur est dit et la saisie est gardée', async () => {
    stubApi({
      write: () => json(422, { error: 'validation', message: 'Le ticket est fermé.', details: [] }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Temps/));
    const duration = await screen.findByRole('textbox', { name: t.timeTab.duration });
    await user.type(duration, '45 min{Enter}');
    expect((await screen.findByRole('alert')).textContent).toContain('Le ticket est fermé.');
    expect((duration as HTMLInputElement).value).toBe('45 min');
  });

  it('on supprime sa propre saisie après confirmation ; celle d’un autre n’a pas de bouton, sauf pour l’administration', async () => {
    const calls = stubApi({ worklog: WORKLOG });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Temps/));
    const list = await screen.findByRole('list', { name: t.timeTab.listLabel });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    await user.click(
      within(list).getByRole('button', {
        name: t.timeTab.removeLabel('Ada', '2026-11-25', '5 h 00'),
      }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: t.timeTab.removeConfirm,
      }),
    );
    await waitFor(() => expect(sent(calls, 'DELETE', /\/worklog\/w1$/)).toHaveLength(1));
    await screen.findByText(t.timeTab.total('3 h 36', 1));
    expect(document.activeElement).not.toBe(document.body);
  });

  it('l’administration supprime la saisie d’une autre personne', async () => {
    stubApi({ roles: ['athena-admin'], worklog: WORKLOG });
    mount();
    await userEvent.setup().click(await tab(/^Temps/));
    const list = await screen.findByRole('list', { name: t.timeTab.listLabel });
    expect(within(list).getAllByRole('button')).toHaveLength(2);
  });

  it('un rôle de lecture seule voit le temps sans formulaire ni bouton', async () => {
    stubApi({ roles: ['athena-director'], worklog: WORKLOG });
    mount();
    await userEvent.setup().click(await tab(/^Temps/));
    await screen.findByRole('list', { name: t.timeTab.listLabel });
    expect(screen.queryByRole('textbox', { name: t.timeTab.duration })).toBeNull();
    expect(screen.queryByRole('button', { name: t.timeTab.save })).toBeNull();
  });

  it('H ouvre l’onglet Temps et met le focus sur la durée', async () => {
    stubApi({ worklog: WORKLOG });
    mount();
    await screen.findByRole('tab', { name: /^Liens/ });
    await userEvent.setup().keyboard('h');
    const duration = await screen.findByRole('textbox', { name: t.timeTab.duration });
    await waitFor(() => expect(document.activeElement).toBe(duration));
    expect(screen.getByRole('tab', { name: /^Temps/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('le chronomètre démarre depuis l’onglet ; un autre ticket chronométré l’empêche', async () => {
    stubApi();
    const first = mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Temps/));
    expect(await screen.findByText(t.timeTab.chronoNone)).toBeTruthy();
    const section = screen.getByRole('region', { name: t.timeTab.chronoTitle });
    await user.click(within(section).getByRole('button', { name: t.actions.timerStart }));
    expect(await screen.findByText(t.timeTab.chronoHere)).toBeTruthy();
    expect(within(section).getByRole('button', { name: t.timeTab.chronoFinish })).toBeTruthy();
    first.unmount();
    writeTimer('ada', {
      project: 'SAT1',
      ticket: 'SAT1-TSK-0108',
      day: '2026-11-26',
      state: { elapsedMs: 0, startedAt: Date.now() },
    });
    mount();
    await user.click(await tab(/^Temps/));
    expect(await screen.findByText(t.timeTab.chronoElsewhere('SAT1-TSK-0108'))).toBeTruthy();
    expect(
      (
        within(screen.getByRole('region', { name: t.timeTab.chronoTitle })).getByRole('button', {
          name: t.actions.timerStart,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('terminer le chronomètre depuis l’onglet enregistre le temps et la liste se relit', async () => {
    const calls = stubApi({ worklog: WORKLOG });
    writeTimer('ada', {
      project: 'SAT1',
      ticket: 'SAT1-REQ-0042',
      day: '2026-11-26',
      state: { elapsedMs: 15 * 60_000, startedAt: null },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Temps/));
    await user.click(await screen.findByRole('button', { name: t.timeTab.chronoFinish }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: fr.shell.bar.timer.dialog.save }));
    await waitFor(() => expect(sent(calls, 'POST', /\/worklog$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /\/worklog$/)[0]?.body.minutes).toBe(15);
    await screen.findByText(t.timeTab.total('8 h 51', 3));
  });

  it('une panne de lecture est une alerte avec « Réessayer »', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: {
              id: ME,
              username: 'ada',
              name: 'Ada',
              email: null,
              roles: ['athena-team-member'],
              groups: [],
            },
          });
        if (/\/worklog$/.test(url)) return json(500, { error: 'boom', message: 'Panne.' });
        if (/\/trackers\/SRS$/.test(url)) return json(200, TRACKER);
        if (/\/lock$/.test(url)) return json(200, { lock: null });
        if (url.endsWith('/links') || url.endsWith('/doc-links')) return json(200, []);
        return json(404, { error: 'inconnu' });
      }),
    );
    mount();
    await userEvent.setup().click(await tab(/^Temps/));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(t.timeTab.failed('Panne.'));
    expect(within(alert).getByRole('button', { name: t.timeTab.retry })).toBeTruthy();
  });

  it('aucune violation d’accessibilité', async () => {
    stubApi({ worklog: WORKLOG });
    const { container } = mount();
    await userEvent.setup().click(await tab(/^Temps/));
    await screen.findByRole('list', { name: t.timeTab.listLabel });
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
});
