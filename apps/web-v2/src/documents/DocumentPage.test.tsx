// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { fr } from '../i18n/fr';
import { DocumentPage } from './DocumentPage';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.docs.page;
const SEARCH = fr.docs.search;

const TREE = {
  document: {
    id: 'urd.docs-urd',
    source: 'urd',
    path: 'docs/urd.sdoc',
    title: 'Exigences utilisateur',
    nodes: 4,
    requirements: 2,
    sourceUrl: 'https://gitlab.example/urd/-/blob/main/docs/urd.sdoc',
    gitSha: 'a1b2c3d4e5f6a7b8',
    indexedAt: '2026-11-06T10:00:00.000Z',
  },
  truncated: false,
  nodes: [
    {
      uid: null,
      type: 'SECTION',
      title: 'Connexion',
      statement: '',
      status: '',
      depth: 0,
      parentUid: null,
      position: 0,
      citations: 0,
    },
    {
      uid: 'URD-1',
      type: 'REQUIREMENT',
      title: 'Authentification',
      statement: 'L’utilisateur doit pouvoir se connecter.',
      status: 'validé',
      depth: 1,
      parentUid: '~urd.docs-urd:0',
      position: 1,
      citations: 2,
    },
    {
      uid: 'URD-2',
      type: 'REQUIREMENT',
      title: 'Journalisation',
      statement: 'Chaque connexion est journalisée.',
      status: '',
      depth: 1,
      parentUid: '~urd.docs-urd:0',
      position: 2,
      citations: 0,
    },
    {
      uid: null,
      type: 'TEXT',
      statement: 'Un texte introductif.',
      status: '',
      depth: 1,
      parentUid: '~urd.docs-urd:0',
      position: 3,
      citations: 0,
    },
  ],
};

const CITATIONS = [
  {
    key: 'ARI-BUG-0001',
    tracker: 'BUG',
    title: 'Crash au démarrage',
    status: 'Ouvert',
    category: 'todo',
    suspect: false,
    origin: 'athena',
  },
  {
    key: 'ARI-REQ-0007',
    tracker: 'REQ',
    title: 'Trace horodatée',
    status: 'Fini',
    category: 'done',
    suspect: true,
    origin: 'document',
  },
];

interface Calls {
  urls: string[];
}

function stubApi(
  options: { tree?: unknown; failTree?: boolean; nodeDetail?: unknown; citations?: unknown } = {},
) {
  const calls: Calls = { urls: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
      if (url === '/v1/projects/ARI/docs/urd.docs-urd/tree' && method === 'GET') {
        if (options.failTree) return json(500, { message: 'panne' });
        return json(200, options.tree ?? TREE);
      }
      if (url.startsWith('/v1/projects/ARI/docs/search')) {
        const q = new URL(`http://x${url}`).searchParams.get('q') ?? '';
        return json(
          200,
          q === 'authentification'
            ? [
                {
                  uid: 'URD-1',
                  docId: 'urd.docs-urd',
                  document: 'Exigences utilisateur',
                  type: 'REQUIREMENT',
                  title: 'Authentification',
                  snippet: '…',
                  match: 'text',
                },
              ]
            : [],
        );
      }
      const citations = /^\/v1\/projects\/ARI\/docs\/nodes\/([^/]+)\/citations/.exec(url);
      if (citations && method === 'GET') return json(200, options.citations ?? CITATIONS);
      const node = /^\/v1\/projects\/ARI\/docs\/nodes\/([^/]+)\?/.exec(url);
      if (node && method === 'GET')
        return json(
          200,
          options.nodeDetail ?? {
            uid: decodeURIComponent(node[1]!),
            type: 'REQUIREMENT',
            title: 'Authentification',
            statement: '…',
            status: 'validé',
            depth: 1,
            parentUid: '~urd.docs-urd:0',
            position: 1,
            citations: 2,
            source: 'urd',
            docId: 'urd.docs-urd',
            document: 'Exigences utilisateur',
            sourceUrl: 'https://gitlab.example/urd/-/blob/main/docs/urd.sdoc',
            parents: ['~urd.docs-urd:0'],
          },
        );
      return json(404, { error: 'inconnu', message: url });
    }),
  );
  return calls;
}

const shell = (roles: string[]): ShellState => ({
  roles: rolesOf(roles.map((r) => `athena-${r}`)),
  features: { status: 'ready', features: {} },
  readableFeatures: true,
  project: null,
  reloadProject: () => undefined,
  reloadFeatures: () => undefined,
  navigate: () => undefined,
});

const toasts = (
  <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
);

function mount(initialHash = '', roles: string[] = ['team-member']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <MemoryRouter initialEntries={[`/p/ARI/documents/urd.docs-urd${initialHash}`]}>
        <Routes>
          <Route
            path="/p/:p/documents/:doc"
            element={<DocumentPage project="ARI" docId="urd.docs-urd" />}
          />
        </Routes>
        {toasts}
      </MemoryRouter>
    </ShellContext.Provider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('page Document (L33)', () => {
  it('rend le plan en arbre et le document en lecture, avec métadonnées et source', async () => {
    stubApi();
    mount();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Exigences utilisateur' }),
    ).toBeTruthy();
    const tree = await screen.findByRole('tree', { name: T.treeLabel });
    // plan : section + exigences, niveaux ARIA
    const items = within(tree).getAllByRole('treeitem');
    expect(items.map((i) => i.getAttribute('aria-level'))).toEqual(['1', '2', '2', '2']);
    expect(within(tree).getByText('URD-1')).toBeTruthy();
    expect(within(tree).getByText('2 citations')).toBeTruthy();
    // contenu : titre de section, exigences, texte
    expect(screen.getByRole('heading', { name: /Connexion/ })).toBeTruthy();
    expect(screen.getByText('L’utilisateur doit pouvoir se connecter.')).toBeTruthy();
    expect(screen.getByText('Un texte introductif.')).toBeTruthy();
    expect(screen.getByText('validé')).toBeTruthy();
    expect(screen.getByText(/Lecture seule/)).toBeTruthy();
    expect(screen.getByText('a1b2c3d4')).toBeTruthy();
    expect(screen.getByRole('link', { name: new RegExp(T.openSource) }).getAttribute('href')).toBe(
      'https://gitlab.example/urd/-/blob/main/docs/urd.sdoc',
    );
    expect(
      screen.getByRole('link', { name: new RegExp(fr.docs.page.back) }).getAttribute('href'),
    ).toBe('/p/ARI/documents');
  });

  it('replie/déplie une section au clavier et sélectionne un nœud (ancre #UID)', async () => {
    stubApi();
    mount();
    const user = userEvent.setup();
    const tree = await screen.findByRole('tree', { name: T.treeLabel });
    const first = within(tree).getAllByRole('treeitem')[0]!;
    first.focus();
    expect(document.activeElement).toBe(first);
    // flèche gauche sur la section dépliée : repli
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(within(tree).queryByText('URD-1')).toBeNull());
    // flèche droite : dépli
    await user.keyboard('{ArrowRight}');
    expect(await within(tree).findByText('URD-1')).toBeTruthy();
    // flèche bas puis Entrée : sélection du nœud (ancre #UID), fiche chargée (parents)
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    const fiche = await screen.findByLabelText('URD-1');
    expect(within(fiche).getByText(fr.docs.page.parents)).toBeTruthy();
    expect(within(fiche).getByText('~urd.docs-urd:0')).toBeTruthy();
    // l'article sélectionné porte aria-current
    const article = document.getElementById('URD-1');
    expect(article?.getAttribute('aria-current')).toBe('true');
  });

  it('les citations d’une exigence se déplient à la demande (lien ticket, statut, suspect)', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 1, name: 'Exigences utilisateur' });
    const button = screen.getByRole('button', { name: T.citations(2) });
    expect(calls.urls.filter((u) => u.includes('/citations')).length).toBe(0);
    await user.click(button);
    const region = await screen.findByRole('region', { name: T.citationsOf('URD-1') });
    const ticketLink = await within(region).findByRole('link', { name: /ARI-BUG-0001/ });
    expect(ticketLink.getAttribute('href')).toBe('/p/ARI/a/ARI-BUG-0001');
    expect(within(region).getByText('Crash au démarrage')).toBeTruthy();
    expect(within(region).getByText('Ouvert')).toBeTruthy();
    expect(within(region).getByText(T.suspect)).toBeTruthy();
    expect(calls.urls.some((u) => u.includes('/docs/nodes/URD-1/citations?source=urd'))).toBe(true);
    // repli : plus de région
    await user.click(button);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: T.citationsOf('URD-1') })).toBeNull(),
    );
  });

  it('recherche limitée au document (?doc=)', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 1, name: 'Exigences utilisateur' });
    await user.type(
      screen.getByRole('searchbox', { name: `${SEARCH.inputLabel} — ${SEARCH.inDocument}` }),
      'authentification',
    );
    await user.click(screen.getByRole('button', { name: SEARCH.run }));
    const result = await screen.findByRole('link', { name: /URD-1/ });
    expect(result.getAttribute('href')).toBe('/p/ARI/documents/urd.docs-urd#URD-1');
    expect(
      calls.urls.some((u) => u.includes('/docs/search?') && u.includes('doc=urd.docs-urd')),
    ).toBe(true);
  });

  it('panne de l’arbre : état d’erreur avec « Réessayer »', async () => {
    stubApi({ failTree: true });
    mount();
    expect(await screen.findByText(fr.docs.loadError.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: fr.docs.loadError.retry })).toBeTruthy();
  });

  it('document tronqué : le bandeau le dit', async () => {
    stubApi({ tree: { ...TREE, truncated: true } });
    mount();
    expect(await screen.findByText(/Document tronqué/)).toBeTruthy();
  });

  it('accessibilité : aucune violation axe sur la page', async () => {
    stubApi();
    const { container } = mount('#URD-1');
    await screen.findByRole('heading', { level: 1, name: 'Exigences utilisateur' });
    await screen.findByLabelText('URD-1');
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});
