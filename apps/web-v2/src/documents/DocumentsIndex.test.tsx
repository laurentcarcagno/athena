// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf } from '../shell/roles';
import { fr } from '../i18n/fr';
import { DocumentsIndex } from './DocumentsIndex';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.docs;

const DOCS = [
  {
    id: 'urd.docs-urd',
    source: 'urd',
    path: 'docs/urd.sdoc',
    title: 'Exigences utilisateur',
    nodes: 5,
    requirements: 2,
    sourceUrl: 'https://gitlab.example/urd/-/blob/main/docs/urd.sdoc',
    gitSha: 'a1b2c3d4e5f6a7b8',
    indexedAt: '2026-11-06T10:00:00.000Z',
  },
  {
    id: 'srs.docs-srs',
    source: 'srs',
    path: 'docs/srs.sdoc',
    title: 'Exigences logicielles',
    nodes: 3,
    requirements: 3,
    sourceUrl: null,
    gitSha: null,
    indexedAt: '2026-11-07T10:00:00.000Z',
  },
];

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/**
 * Simule l'API de l'écran Documents : liste des documents, recherche, couverture par source, trackers du projet,
 * et les écritures d'administration (sync, writeback) consignées dans `calls.writes`.
 */
function stubApi(options: { coverage?: unknown; syncStatus?: number; writeback?: unknown } = {}) {
  const calls: Calls = { urls: [], writes: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      if (url === '/v1/projects/ARI/docs' && method === 'GET') return json(200, DOCS);
      if (url.startsWith('/v1/projects/ARI/docs/search')) {
        const q = new URL(`http://x${url}`).searchParams.get('q') ?? '';
        if (q === 'URD-1')
          return json(200, [
            {
              uid: 'URD-1',
              docId: 'urd.docs-urd',
              document: 'Exigences utilisateur',
              type: 'REQUIREMENT',
              title: 'Authentification',
              snippet: '…',
              match: 'uid',
            },
          ]);
        return json(200, []);
      }
      const coverage = /^\/v1\/projects\/ARI\/docs\/([^/]+)\/coverage/.exec(url);
      if (coverage && method === 'GET')
        return json(
          200,
          options.coverage ?? {
            requirementsWithoutArtifact: ['URD-2'],
            artifactsWithoutRequirement: ['ARI-BUG-0001'],
            covered: 1,
            total: 2,
          },
        );
      const sync = /^\/v1\/projects\/ARI\/docs\/([^/]+)\/sync$/.exec(url);
      if (sync && method === 'POST') {
        calls.writes.push({ method, url, body });
        if (options.syncStatus) return json(options.syncStatus, { message: 'dépôt introuvable' });
        return json(200, {
          nodes: 5,
          linksCreated: 0,
          linksSuspected: 0,
          written: 5,
          removed: 0,
          files: 1,
          sha: 'a1b2c3d4e5f6a7b8',
        });
      }
      const writeback = /^\/v1\/projects\/ARI\/docs\/([^/]+)\/writeback$/.exec(url);
      if (writeback && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(
          200,
          options.writeback ?? {
            files: 1,
            updatedNodes: 2,
            mergeRequest: { iid: 7, webUrl: 'https://gitlab.example/mr/7' },
          },
        );
      }
      if (url === '/v1/projects/ARI/trackers' && method === 'GET')
        return json(200, [
          { key: 'REQ', name: 'Exigences' },
          { key: 'BUG', name: 'Bugs' },
        ]);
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

function mount(roles: string[] = ['admin', 'team-member']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <MemoryRouter initialEntries={['/p/ARI/documents']}>
        <DocumentsIndex project="ARI" />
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

describe('index Documents (L33)', () => {
  it('liste les documents groupés par source, avec couverture et métadonnées', async () => {
    stubApi();
    mount();
    expect(await screen.findByText('Exigences utilisateur')).toBeTruthy();
    expect(screen.getByText('Exigences logicielles')).toBeTruthy();
    // regroupés par source, dans l'ordre
    const sources = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(sources).toEqual(['srs', 'urd']);
    // métadonnées d'indexation et compteurs
    expect(screen.getByText('docs/urd.sdoc')).toBeTruthy();
    expect(screen.getByText(/2 exigences/)).toBeTruthy();
    expect(screen.getByText('a1b2c3d4')).toBeTruthy();
    // lien vers la source GitLab
    const ext = screen.getByRole('link', { name: new RegExp(T.docRow.openSource) });
    expect(ext.getAttribute('href')).toBe('https://gitlab.example/urd/-/blob/main/docs/urd.sdoc');
    // couverture lue par source (anneau 50 % pour urd)
    await waitFor(() => expect(screen.getAllByText('50 %').length).toBeGreaterThan(0));
    // dépliage de la couverture : exigence sans ticket et ticket sans exigence
    const user = userEvent.setup();
    const buttons = screen.getAllByRole('button', { name: T.source.coverage });
    await user.click(buttons[0]!);
    expect(await screen.findByText('URD-2')).toBeTruthy();
    const orphan = screen.getByRole('link', { name: 'ARI-BUG-0001' });
    expect(orphan.getAttribute('href')).toBe('/p/ARI/a/ARI-BUG-0001');
    expect(screen.getByText(T.source.coverageValue(1, 2))).toBeTruthy();
  });

  it('recherche par UID et affiche les résultats menant au document ancré', async () => {
    const calls = stubApi();
    mount();
    const user = userEvent.setup();
    await screen.findByText('Exigences utilisateur');
    await user.type(screen.getByRole('searchbox', { name: T.search.inputLabel }), 'URD-1');
    await user.click(screen.getByRole('button', { name: T.search.run }));
    const result = await screen.findByRole('link', { name: /URD-1/ });
    expect(result.getAttribute('href')).toBe('/p/ARI/documents/urd.docs-urd#URD-1');
    expect(screen.getByText(T.search.results(1))).toBeTruthy();
    expect(calls.urls.some((u) => u.includes('/docs/search?q=URD-1'))).toBe(true);
    // aucun résultat
    await user.clear(screen.getByRole('searchbox', { name: T.search.inputLabel }));
    await user.type(screen.getByRole('searchbox', { name: T.search.inputLabel }), 'zzzz');
    await user.click(screen.getByRole('button', { name: T.search.run }));
    expect(await screen.findByText(T.search.noHit)).toBeTruthy();
  });

  it('état vide quand aucun document n’est indexé', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/v1/projects/ARI/docs') return json(200, []);
        if (url === '/v1/projects/ARI/trackers') return json(200, []);
        return json(404, {});
      }),
    );
    mount();
    expect(await screen.findByText(T.empty)).toBeTruthy();
    expect(screen.getByText(T.emptyHint)).toBeTruthy();
  });

  it('panne de lecture : état d’erreur avec « Réessayer »', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/v1/projects/ARI/docs') return json(500, { message: 'panne' });
        if (url === '/v1/projects/ARI/trackers') return json(200, []);
        return json(404, {});
      }),
    );
    mount();
    expect(await screen.findByText(T.loadError.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: T.loadError.retry })).toBeTruthy();
  });

  it('admin : synchroniser une source écrit par POST …/sync et annonce le résultat', async () => {
    const calls = stubApi();
    mount(['admin', 'team-member']);
    const user = userEvent.setup();
    await screen.findByText('Exigences utilisateur');
    const syncButtons = screen.getAllByRole('button', { name: T.source.sync });
    await user.click(syncButtons[1]!); // source urd (deuxième groupe)
    const dialog = await screen.findByRole('dialog', { name: T.syncDialog.title('urd') });
    await user.type(within(dialog).getByLabelText(T.syncDialog.repo), 'group/docs');
    await user.click(within(dialog).getByRole('button', { name: T.syncDialog.submit }));
    await waitFor(() =>
      expect(
        calls.writes.find((w) => w.method === 'POST' && w.url.endsWith('/docs/urd/sync')),
      ).toMatchObject({ body: { repo: 'group/docs', ref: 'main' } }),
    );
    expect(
      (await screen.findAllByText(/Source synchronisée : 1 fichier, 5 nœuds indexés/)).length,
    ).toBeGreaterThan(0);
  });

  it('admin : réécriture (writeback) ouvre la merge request, refus nommés', async () => {
    const calls = stubApi({ syncStatus: 422 });
    mount(['admin', 'team-member']);
    const user = userEvent.setup();
    await screen.findByText('Exigences utilisateur');
    const wbButtons = screen.getAllByRole('button', { name: T.source.writeback });
    await user.click(wbButtons[0]!); // source srs
    const dialog = await screen.findByRole('dialog', { name: T.writebackDialog.title('srs') });
    await user.type(within(dialog).getByLabelText(T.writebackDialog.repo), 'group/docs');
    await user.click(within(dialog).getByRole('button', { name: T.writebackDialog.submit }));
    await waitFor(() =>
      expect(calls.writes.find((w) => w.url.endsWith('/docs/srs/writeback'))).toMatchObject({
        body: { repo: 'group/docs', ref: 'main' },
      }),
    );
    expect((await screen.findAllByText(/Merge request !7 ouverte/)).length).toBeGreaterThan(0);
    const link = within(dialog).getByRole('link', { name: 'https://gitlab.example/mr/7' });
    expect(link.getAttribute('href')).toBe('https://gitlab.example/mr/7');
    // ferme la modale de réécriture avant d'en ouvrir une autre (bouton du pied, le dernier « Fermer »)
    const closers = within(dialog).getAllByRole('button', { name: T.writebackDialog.close });
    await user.click(closers[closers.length - 1]!);
    // refus du serveur : message nommé dans la modale (ici sur sync avec 422)
    const syncButtons = screen.getAllByRole('button', { name: T.source.sync });
    await user.click(syncButtons[0]!);
    const syncDialog = await screen.findByRole('dialog', { name: T.syncDialog.title('srs') });
    await user.type(within(syncDialog).getByLabelText(T.syncDialog.repo), 'group/docs');
    await user.click(within(syncDialog).getByRole('button', { name: T.syncDialog.submit }));
    expect(await within(syncDialog).findByRole('alert')).toBeTruthy();
  });

  it('non-admin : aucune action de synchronisation ni de réécriture', async () => {
    stubApi();
    mount(['team-member']);
    await screen.findByText('Exigences utilisateur');
    expect(screen.queryByRole('button', { name: T.source.sync })).toBeNull();
    expect(screen.queryByRole('button', { name: T.source.writeback })).toBeNull();
  });

  it('accessibilité : aucune violation axe sur l’index', async () => {
    stubApi();
    const { container } = mount();
    await screen.findByText('Exigences utilisateur');
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});
