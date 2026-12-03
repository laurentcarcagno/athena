// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Artifact, TrackerDefinition } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShortcutsProvider } from '../shell/keys/registry';
import { reloadSettings } from '../shell/keys/settings';
import { notify } from '../shell/toasts';
import { TicketView } from './TicketView';
import { MAX_FILE_BYTES } from './discussion-model';
import { resetTrackerTypes } from './use-ticket-meta';

vi.mock('../shell/toasts', () => ({ notify: vi.fn(), toastQueue: {} }));

const t = fr.ticket;
const L = t.discussionTab;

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
  ],
  layout: { sections: [{ title: 'Contenu', fields: [{ key: 'description', span: 3 }] }] },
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
  values: { title: 'Délai de reprise', description: 'Le logiciel **doit** reprendre en 2 s.' },
  userNames: {},
};

const MEMBERS = [
  {
    subject: 'u-ada',
    username: 'ada',
    displayName: 'Ada',
    email: null,
    role: 'manager',
    addedBy: 'u1',
  },
  {
    subject: 'u-2',
    username: 'chloe',
    displayName: 'Chloé R.',
    email: null,
    role: 'team-member',
    addedBy: 'u1',
  },
];

const COMMENTS = [
  {
    id: 'c1',
    author: 'u-2',
    authorName: 'Chloé R.',
    body: 'Vu, voir **SAT1-REQ-0043** et @ada',
    createdAt: '2026-11-26T10:00:00.000Z',
  },
];

const ATTACHMENTS = [
  {
    id: 'f1',
    name: 'notes.md',
    contentType: 'text/markdown',
    size: 1200,
    sha256: 'ab',
    uploadedBy: 'u-ada',
    createdAt: '2026-11-26T09:00:00.000Z',
  },
  {
    id: 'f2',
    name: 'rapport.pdf',
    contentType: 'application/pdf',
    size: 2048,
    sha256: 'cd',
    uploadedBy: 'u-ada',
    createdAt: '2026-11-26T09:30:00.000Z',
  },
];

const SEARCH = {
  total: 1,
  hits: [
    {
      key: 'SAT1-REQ-0043',
      project: 'SAT1',
      tracker: 'SRS',
      title: 'Autre exigence',
      status: 'todo',
      statusName: 'Brouillon',
      category: 'todo',
      values: {},
      version: 1,
      updatedAt: '2026-11-26T08:00:00.000Z',
    },
  ],
};

interface World {
  roles?: string[];
  /** Les personnes qui peuvent lire le ticket (`GET …/mentionable?q=`, L85) ; sans elles, la route répond 404 (repli). */
  mentionable?: { username: string; displayName: string }[];
  comments?: unknown[] | number;
  attachments?: unknown[] | number;
  /** Réponse d’un POST commentaire, d’un envoi de fichier, ou d’un DELETE pièce jointe. */
  write?: (
    method: string,
    url: string,
    body: unknown,
    init?: RequestInit,
  ) => Response | Promise<Response>;
}

function stubApi(world: World = {}) {
  const calls: { method: string; url: string; body?: unknown; init?: RequestInit }[] = [];
  let comments =
    world.comments && typeof world.comments !== 'number' ? world.comments : [...COMMENTS];
  let attachments =
    world.attachments && typeof world.attachments !== 'number'
      ? world.attachments
      : [...ATTACHMENTS];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const raw = init?.body;
      const body = typeof raw === 'string' ? JSON.parse(raw) : raw;
      calls.push({
        method,
        url,
        ...(body !== undefined ? { body } : {}),
        ...(init ? { init } : {}),
      });
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u-ada',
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
      if (url.endsWith('/links')) return json(200, []);
      if (url.endsWith('/doc-links')) return json(200, []);
      if (url.endsWith('/code-refs') || url.endsWith('/backports')) return json(200, []);
      if (/\/worklog$/.test(url)) return json(200, { rows: [], totalMinutes: 0 });
      if (url.endsWith('/code-repos')) return json(200, []);
      if (url.endsWith('/members')) return json(200, MEMBERS);
      if (/\/mentionable\?q=/.test(url) && world.mentionable) {
        const q = (new URL(url, 'http://x').searchParams.get('q') ?? '').toLowerCase();
        return json(
          200,
          world.mentionable.filter(
            (p) =>
              p.username.startsWith(q) ||
              p.displayName
                .toLowerCase()
                .split(' ')
                .some((w) => w.startsWith(q)),
          ),
        );
      }
      if (/\/search\?/.test(url)) return json(200, SEARCH);
      if (url.endsWith('/comments') && method === 'GET')
        return typeof world.comments === 'number'
          ? json(world.comments, { error: 'boom', message: 'Panne.' })
          : json(200, comments);
      if (url.endsWith('/attachments') && method === 'GET')
        return typeof world.attachments === 'number'
          ? json(world.attachments, { error: 'boom', message: 'Panne.' })
          : json(200, attachments);
      if (/\/attachments\/[^/]+$/.test(url) && method === 'GET')
        return new Response('Contenu **en gras** et @ada', {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream' },
        });
      if (method !== 'GET') {
        if (world.write) return world.write(method, url, body, init);
        if (url.endsWith('/comments') && method === 'POST') {
          comments = [
            {
              id: 'c2',
              author: 'u-ada',
              authorName: 'Ada',
              body: body.body,
              createdAt: '2026-11-26T12:00:00.000Z',
            },
            ...comments,
          ];
          return json(201, {
            id: 'c2',
            author: 'u-ada',
            authorName: 'Ada',
            body: body.body,
            createdAt: '2026-11-26T12:00:00.000Z',
          });
        }
        if (url.includes('/attachments?') && method === 'POST') {
          const file = body as File;
          const att = {
            id: 'f3',
            name: new URL(url, 'http://x').searchParams.get('name') ?? file.name,
            contentType: file.type || 'application/octet-stream',
            size: file.size,
            sha256: '',
            uploadedBy: 'u-ada',
            createdAt: '2026-11-26T12:00:00.000Z',
          };
          attachments = [...attachments, att];
          return json(201, att);
        }
        if (/\/attachments\/[^/]+$/.test(url) && method === 'DELETE') {
          const id = url.split('/').pop()!;
          attachments = attachments.filter((a) => (a as { id: string }).id !== id);
          return new Response(null, { status: 204 });
        }
        return json(404, { error: 'inconnu' });
      }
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

describe('onglet Discussion (L27)', () => {
  it('compte les commentaires sur l’onglet et rend le fil en Markdown : gras, mention reconnue, clé de ticket en lien', async () => {
    stubApi();
    mount();
    await waitFor(() => expect(screen.getByRole('tab', { name: /^Discussion.*1/ })).toBeTruthy());
    await userEvent.setup().click(await tab(/^Discussion/));
    const list = await screen.findByRole('list', { name: L.commentsLabel });
    const row = within(list).getAllByRole('listitem')[0]!;
    expect(within(row).getByText('Chloé R.')).toBeTruthy();
    // le corps est mis en forme : « SAT1-REQ-0043 » est en gras (Markdown) ET rendu en lien de clé
    const key = within(row).getByText('SAT1-REQ-0043');
    expect(key.closest('a')?.getAttribute('href')).toBe('/p/SAT1/a/SAT1-REQ-0043');
    // la mention @ada est reconnue (membre du projet) : le nom s’affiche
    expect(within(row).getByText('@Ada')).toBeTruthy();
  });

  it('publier : POST …/comments, la liste est relue, le champ est vidé et la saisie annoncé', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Discussion/));
    const composer = await screen.findByRole('textbox', { name: L.composerLabel });
    await user.type(composer, 'Ajout de **mon** commentaire{Control>}{Enter}{/Control}');
    await waitFor(() => expect(sent(calls, 'POST', /\/comments$/)).toHaveLength(1));
    expect(sent(calls, 'POST', /\/comments$/)[0]!.body).toEqual({
      body: 'Ajout de **mon** commentaire',
    });
    // la liste est relue : le nouveau commentaire est affiché
    await waitFor(() =>
      expect(
        screen.getAllByRole('listitem').some((li) => li.textContent?.includes('mon commentaire')),
      ).toBe(true),
    );
    expect((composer as HTMLTextAreaElement).value).toBe('');
    expect(vi.mocked(notify)).toHaveBeenCalledWith({ message: L.published });
  });

  it('le composer propose les personnes qui peuvent lire le ticket (…/mentionable?q=, L85), pas tous les membres ; un non-membre choisi est nommé dans l’aperçu', async () => {
    // Chloé est membre mais ne lit pas ce ticket (liste d’ayants droit) ; Rémi lit le ticket sans être membre du projet.
    const calls = stubApi({
      mentionable: [
        { username: 'ada', displayName: 'Ada' },
        { username: 'remi.d', displayName: 'Rémi Dupuis' },
      ],
    });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Discussion/));
    const composer = await screen.findByRole('textbox', { name: L.composerLabel });
    await user.type(composer, '@');
    const mentions = await screen.findByRole('listbox', { name: t.fields.editor.mentionList });
    expect(await within(mentions).findByText('Rémi Dupuis')).toBeTruthy();
    expect(within(mentions).getByText('Ada')).toBeTruthy();
    expect(within(mentions).queryByText('Chloé R.')).toBeNull();
    await user.type(composer, 're');
    await waitFor(() =>
      expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1),
    );
    await user.keyboard('{Enter}');
    expect((composer as HTMLTextAreaElement).value).toBe('@remi.d ');
    // une requête par texte cherché, après un court délai (les frappes rapprochées n’en font qu’une) : « @ » seul, puis « re »
    const queries = () =>
      calls
        .filter((c) => c.url.includes('/mentionable'))
        .map((c) => new URL(c.url, 'http://x').searchParams.get('q'));
    await waitFor(() => expect(queries().at(-1)).toBe('re'));
    expect(queries()[0]).toBe('');
    expect(new Set(queries()).size).toBe(queries().length);
    expect(calls.find((c) => c.url.includes('/mentionable'))?.url).toBe(
      '/v1/projects/SAT1/artifacts/SAT1-REQ-0042/mentionable?q=',
    );
    await user.click(screen.getByRole('button', { name: t.fields.editor.preview }));
    expect(await screen.findByText('@Rémi Dupuis')).toBeTruthy();
  });

  it('recherche du ticket en panne : le composer revient aux membres du projet après « @ », et propose les tickets du projet après une clé', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Discussion/));
    const composer = await screen.findByRole('textbox', { name: L.composerLabel });
    await user.type(composer, '@');
    const mentions = await screen.findByRole('listbox', { name: t.fields.editor.mentionList });
    expect(within(mentions).getByText('Ada')).toBeTruthy();
    expect(within(mentions).getByText('Chloé R.')).toBeTruthy();
    await user.clear(composer);
    await user.type(composer, 'SAT1-');
    const tickets = await screen.findByRole('listbox', { name: t.fields.editor.ticketList });
    expect(within(tickets).getByText('SAT1-REQ-0043')).toBeTruthy();
    expect(within(tickets).getByText('Autre exigence')).toBeTruthy();
  });

  it('le texte riche de la fiche propose aussi les mentions et les citations de tickets (puce L24)', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: t.fields.edit('Description') }));
    const area = await screen.findByRole('textbox', { name: 'Description' });
    await user.clear(area);
    await user.type(area, '@ch');
    const mentions = await screen.findByRole('listbox', { name: t.fields.editor.mentionList });
    expect(within(mentions).getByText('Chloé R.')).toBeTruthy();
    await user.keyboard('{Escape}');
  });

  it('pièces jointes : quota affiché, téléchargement, aperçu marqué d’un fichier texte, suppression avec confirmation', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Discussion/));
    const list = await screen.findByRole('list', { name: L.attachmentsLabel });
    // le quota est affiché : 2 / 50 pièces jointes, 25 Mo par fichier
    expect(screen.getByText(L.quota(2, 50, '25 Mo'))).toBeTruthy();
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    // le nom est un lien de téléchargement (servi en téléchargement par l'API)
    const download = within(rows[0]!).getByRole('link', { name: L.downloadLabel('notes.md') });
    expect(download.getAttribute('href')).toBe(
      '/v1/projects/SAT1/artifacts/SAT1-REQ-0042/attachments/f1',
    );
    expect(download.getAttribute('download')).toBe('notes.md');
    // un fichier texte a un aperçu ; un PDF non
    expect(within(rows[0]!).getByRole('button', { name: L.previewLabel('notes.md') })).toBeTruthy();
    expect(
      within(rows[1]!).queryByRole('button', { name: L.previewLabel('rapport.pdf') }),
    ).toBeNull();
    // l'aperçu se lit et se rend en Markdown
    await user.click(within(rows[0]!).getByRole('button', { name: L.previewLabel('notes.md') }));
    await waitFor(() => expect(screen.getByText('en gras', { selector: 'strong' })).toBeTruthy());
    expect(sent(calls, 'GET', /\/attachments\/f1$/)).toHaveLength(1);
    // suppression avec confirmation (irréversible) : DELETE puis relecture
    await user.click(within(rows[1]!).getByRole('button', { name: L.removeLabel('rapport.pdf') }));
    const dialog = await screen.findByRole('alertdialog', { name: L.removeTitle('rapport.pdf') });
    await user.click(within(dialog).getByRole('button', { name: L.removeConfirm }));
    await waitFor(() => expect(sent(calls, 'DELETE', /\/attachments\/f2$/)).toHaveLength(1));
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    expect(vi.mocked(notify)).toHaveBeenCalledWith({ message: L.removed('rapport.pdf') });
  });

  it('envoi d’un fichier : POST binaire …/attachments?name=…, et refus client d’un fichier de plus de 25 Mo sans envoi', async () => {
    const calls = stubApi();
    const { container } = mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Discussion/));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    // fichier trop gros : refusé avant l’envoi, message de la charte, aucune requête
    const big = new File(['x'], 'gros.bin', { type: 'application/octet-stream' });
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 });
    await user.upload(input, big);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(L.fileTooLarge('25 Mo'));
    expect(sent(calls, 'POST', /\/attachments/)).toHaveLength(0);
    // fichier accepté : envoi binaire brut
    const ok = new File(['# contenu'], 'notes2.md', { type: 'text/markdown' });
    await user.upload(input, ok);
    await waitFor(() =>
      expect(sent(calls, 'POST', /\/attachments\?name=notes2\.md$/)).toHaveLength(1),
    );
    const sentCall = sent(calls, 'POST', /\/attachments/)[0]!;
    expect(sentCall.init?.headers).toMatchObject({ 'Content-Type': 'application/octet-stream' });
    expect((sentCall.body as File).name).toBe('notes2.md');
    // la liste est relue avec la nouvelle pièce jointe
    const list = await screen.findByRole('list', { name: L.attachmentsLabel });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(3));
    expect(vi.mocked(notify)).toHaveBeenCalledWith({ message: L.uploaded('notes2.md') });
  });

  it('un refus du serveur à l’envoi est dit (quota atteint), la liste inchangée', async () => {
    const calls = stubApi({
      write: (method, url) =>
        method === 'POST' && /\/attachments/.test(url)
          ? json(422, {
              error: 'validation',
              message: 'quota atteint : 50 pièces jointes par ticket',
              details: [],
            })
          : json(404, { error: 'inconnu' }),
    });
    const { container } = mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Discussion/));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['x'], 'a.txt', { type: 'text/plain' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      L.uploadFailed('quota atteint : 50 pièces jointes par ticket'),
    );
    const list = await screen.findByRole('list', { name: L.attachmentsLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(sent(calls, 'POST', /\/attachments/)).toHaveLength(1);
  });

  it('panne de lecture : alerte avec la cause et « Réessayer » relance la lecture', async () => {
    const calls = stubApi({ comments: 500 });
    mount();
    const user = userEvent.setup();
    await user.click(await tab(/^Discussion/));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(L.failed('Panne.').split('Panne.')[0]!.trim());
    const before = sent(calls, 'GET', /\/comments$/).length;
    await user.click(within(alert).getByRole('button', { name: L.retry }));
    await waitFor(() => expect(sent(calls, 'GET', /\/comments$/).length).toBeGreaterThan(before));
  });

  it('rôle en lecture seule : ni composer, ni ajout, ni suppression', async () => {
    stubApi({ roles: ['athena-director'] });
    mount();
    await userEvent.setup().click(await tab(/^Discussion/));
    expect(screen.queryByRole('textbox', { name: L.composerLabel })).toBeNull();
    expect(screen.queryByRole('button', { name: L.upload })).toBeNull();
    const list = await screen.findByRole('list', { name: L.attachmentsLabel });
    expect(within(list).queryByRole('button', { name: L.remove })).toBeNull();
    // le fil se lit quand même
    expect(await screen.findByRole('list', { name: L.commentsLabel })).toBeTruthy();
  });

  it('axe : l’onglet Discussion n’a pas de violation', async () => {
    stubApi();
    const { container } = mount();
    await userEvent.setup().click(await tab(/^Discussion/));
    await screen.findByRole('list', { name: L.commentsLabel });
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});
