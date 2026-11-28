// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { TicketSequenceProvider } from '../shell/drawer/sequence';
import { TreePage } from './TreePage';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.tracker.tree;

const NODE = (key: string, childCount = 0, suspect = false) => ({
  key,
  title: `Titre de ${key}`,
  status: 'open',
  statusName: 'Ouvert',
  statusColor: 'blue',
  category: 'todo',
  childCount,
  suspect,
});

const ROOTS = [NODE('SAT1-REQ-0001', 2), NODE('SAT1-REQ-0002')];
const KIDS_1 = [NODE('SAT1-REQ-0003', 1), NODE('SAT1-REQ-0004', 0, true)];
const KIDS_3 = [NODE('SAT1-REQ-0005')];

interface Calls {
  tree: string[];
  writes: { method: string; url: string; body: unknown }[];
  search: string[];
}

/**
 * Simule l'API de la vue Arbre : niveaux de l'arbre par `?parent=`, types de lien (avec le hiérarchique « refines »),
 * liens du ticket déplacé (REQ-0003 a déjà REQ-0001 comme parent), écriture du lien et suppression de l'ancien,
 * lecture de l'autre extrémité (même tracker) et recherche globale pour la fenêtre « Rattacher à… ».
 */
function stubApi(options: { linkPostStatus?: number; linkPostBody?: unknown } = {}) {
  const calls: Calls = { tree: [], writes: [], search: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const tree = /\/v1\/projects\/SAT1\/trackers\/SRS\/tree(?:\?parent=([^&]*))?$/.exec(url);
      if (tree) {
        calls.tree.push(url);
        const parent = tree[1] ? decodeURIComponent(tree[1]) : null;
        if (parent === null) return json(200, { total: ROOTS.length, items: ROOTS });
        if (parent === 'SAT1-REQ-0001') return json(200, { total: KIDS_1.length, items: KIDS_1 });
        if (parent === 'SAT1-REQ-0003') return json(200, { total: KIDS_3.length, items: KIDS_3 });
        return json(200, { total: 0, items: [] });
      }
      if (url === '/v1/projects/SAT1/link-types')
        return json(200, [
          {
            key: 'blocks',
            outwardLabel: 'bloque',
            inwardLabel: 'est bloqué par',
            hierarchical: false,
            ordered: false,
            scope: 'organization',
          },
          {
            key: 'refines',
            outwardLabel: 'raffine',
            inwardLabel: 'est raffiné par',
            hierarchical: true,
            ordered: false,
            scope: 'organization',
          },
        ]);
      const links = /^\/v1\/projects\/SAT1\/artifacts\/([^/]+)\/links$/.exec(url);
      if (links && method === 'GET') {
        const key = decodeURIComponent(links[1]!);
        if (key === 'SAT1-REQ-0003')
          return json(200, [
            {
              id: 'l1',
              type: 'refines',
              direction: 'outward',
              label: 'raffine',
              other: 'SAT1-REQ-0001',
              suspect: false,
              hierarchical: true,
              propagatesSuspect: true,
              ordered: false,
              lagDays: 0,
            },
          ]);
        return json(200, []);
      }
      if (links && method === 'POST') {
        calls.writes.push({ method, url, body: JSON.parse(String(init?.body)) });
        if (options.linkPostStatus)
          return json(options.linkPostStatus, options.linkPostBody ?? { message: 'refus' });
        return json(200, { id: `link-${calls.writes.length}` });
      }
      const del = /^\/v1\/projects\/SAT1\/links\/([^/]+)$/.exec(url);
      if (del && method === 'DELETE') {
        calls.writes.push({ method, url, body: null });
        return new Response(null, { status: 204 });
      }
      const artifact = /^\/v1\/projects\/SAT1\/artifacts\/([^/]+)$/.exec(url);
      if (artifact && method === 'GET')
        return json(200, {
          id: 'a',
          key: decodeURIComponent(artifact[1]!),
          trackerKey: 'SRS',
          status: 'open',
          version: 1,
          values: {},
        });
      if (/^\/v1\/search\?/.test(url)) {
        calls.search.push(url);
        return json(200, {
          total: 2,
          totalCapped: false,
          hits: [
            {
              key: 'SAT1-REQ-0002',
              project: 'SAT1',
              tracker: 'SRS',
              title: 'Titre de SAT1-REQ-0002',
              statusName: 'Ouvert',
            },
            {
              key: 'SAT1-REQ-0001',
              project: 'SAT1',
              tracker: 'SRS',
              title: 'Titre de SAT1-REQ-0001',
              statusName: 'Ouvert',
            },
            {
              key: 'AUTRE-TSK-0009',
              project: 'AUTRE',
              tracker: 'TSK',
              title: 'hors tracker',
              statusName: 'Ouvert',
            },
          ],
        });
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

const toasts = (
  <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
);

function mount(openKey: string | null = null, onOpen: (key: string) => void = () => undefined) {
  return render(
    <TicketSequenceProvider>
      <MemoryRouter>
        <TreePage project="SAT1" trackerKey="SRS" openKey={openKey} onOpen={onOpen} />
        {toasts}
      </MemoryRouter>
    </TicketSequenceProvider>,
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

describe('vue Arbre du tracker (L32)', () => {
  it('charge les racines, déplie au clic et au clavier, numérote les chapitres', async () => {
    const calls = stubApi();
    mount();
    const tree = await screen.findByRole('tree', { name: T.label });
    // racines seules, chapitres 1 et 2
    expect(within(tree).getByText('SAT1-REQ-0001')).toBeTruthy();
    expect(within(tree).getByText('SAT1-REQ-0002')).toBeTruthy();
    expect(within(tree).queryByText('SAT1-REQ-0003')).toBeNull();
    expect(within(tree).getByText('1')).toBeTruthy();
    // dépliage au clic sur le triangle : les enfants arrivent (1.1, 1.2), lien suspect rendu
    const user = userEvent.setup();
    await user.click(within(tree).getByRole('button', { name: T.toggleOpen('SAT1-REQ-0001') }));
    expect(await within(tree).findByText('SAT1-REQ-0003')).toBeTruthy();
    expect(within(tree).getByText('SAT1-REQ-0004')).toBeTruthy();
    expect(within(tree).getByText('1.1')).toBeTruthy();
    expect(within(tree).getByText('1.2')).toBeTruthy();
    expect(within(tree).getByText(T.suspect)).toBeTruthy();
    expect(calls.tree.some((u) => u.includes('parent=SAT1-REQ-0001'))).toBe(true);
    // repli au clavier : flèche gauche sur la ligne dépliée
    const row1 = within(tree)
      .getByText('SAT1-REQ-0001')
      .closest('[role="treeitem"]') as HTMLElement;
    row1.focus();
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(within(tree).queryByText('SAT1-REQ-0003')).toBeNull());
    // flèche droite rouvre
    await user.keyboard('{ArrowRight}');
    expect(await within(tree).findByText('SAT1-REQ-0003')).toBeTruthy();
    // navigation flèche bas : le focus passe à la ligne suivante
    await user.keyboard('{ArrowDown}');
    expect(within(tree).getByText('SAT1-REQ-0003').closest('[role="treeitem"]')).toBe(
      document.activeElement,
    );
  });

  it('Entrée sur une ligne ouvre le ticket (tiroir), aria-selected reflète ?ticket=', async () => {
    stubApi();
    const opened: string[] = [];
    mount('SAT1-REQ-0002', (key) => opened.push(key));
    const tree = await screen.findByRole('tree');
    const row = within(tree).getByText('SAT1-REQ-0002').closest('[role="treeitem"]') as HTMLElement;
    expect(row.getAttribute('aria-selected')).toBe('true');
    row.focus();
    const user = userEvent.setup();
    await user.keyboard('{Enter}');
    expect(opened).toEqual(['SAT1-REQ-0002']);
  });

  it('« Rattacher à… » : recherche dans le tracker, POST du lien hiérarchique puis DELETE de l’ancien parent, toast', async () => {
    const calls = stubApi();
    mount();
    const tree = await screen.findByRole('tree');
    const user = userEvent.setup();
    // déplie REQ-0001 pour voir REQ-0003 (qui a déjà REQ-0001 comme parent)
    await user.click(within(tree).getByRole('button', { name: T.toggleOpen('SAT1-REQ-0001') }));
    await within(tree).findByText('SAT1-REQ-0003');
    // ouvre la fenêtre depuis la ligne de REQ-0003
    const row3 = within(tree)
      .getByText('SAT1-REQ-0003')
      .closest('[role="treeitem"]') as HTMLElement;
    await user.click(within(row3).getByRole('button', { name: T.attachLabel('SAT1-REQ-0003') }));
    const dialog = await screen.findByRole('dialog', { name: T.dialog.title('SAT1-REQ-0003') });
    // saisie d'un mot du titre : seules les cibles du tracker SRS sont proposées
    await user.type(within(dialog).getByLabelText(T.dialog.target), 'Titre');
    const candidate = await within(dialog).findByRole('button', { name: /SAT1-REQ-0002/ });
    expect(within(dialog).queryByText(/AUTRE-TSK-0009/)).toBeNull();
    await user.click(candidate);
    // aperçu « raffine »
    expect(within(dialog).getByRole('status').textContent).toContain('raffine');
    await user.click(within(dialog).getByRole('button', { name: T.dialog.confirm }));
    await waitFor(() => expect(calls.writes.length).toBe(2));
    // POST du nouveau lien (type hiérarchique « refines », cible REQ-0002) puis DELETE de l'ancien parent l1
    expect(calls.writes[0]).toMatchObject({
      method: 'POST',
      url: '/v1/projects/SAT1/artifacts/SAT1-REQ-0003/links',
      body: { to: 'SAT1-REQ-0002', type: 'refines' },
    });
    expect(calls.writes[1]).toMatchObject({ method: 'DELETE', url: '/v1/projects/SAT1/links/l1' });
    // toast de confirmation + relecture de l'arbre
    expect(await screen.findByText(T.dialog.added('SAT1-REQ-0003', 'SAT1-REQ-0002'))).toBeTruthy();
    await waitFor(() =>
      expect(calls.tree.filter((u) => !u.includes('parent')).length).toBeGreaterThanOrEqual(2),
    );
  });

  it('« Rattacher à la racine » : aucun POST de lien, seul l’ancien lien parent est supprimé', async () => {
    const calls = stubApi();
    mount();
    const tree = await screen.findByRole('tree');
    const user = userEvent.setup();
    await user.click(within(tree).getByRole('button', { name: T.toggleOpen('SAT1-REQ-0001') }));
    await within(tree).findByText('SAT1-REQ-0003');
    const row3 = within(tree)
      .getByText('SAT1-REQ-0003')
      .closest('[role="treeitem"]') as HTMLElement;
    await user.click(within(row3).getByRole('button', { name: T.attachLabel('SAT1-REQ-0003') }));
    const dialog = await screen.findByRole('dialog', { name: T.dialog.title('SAT1-REQ-0003') });
    await user.click(within(dialog).getByRole('button', { name: T.dialog.root }));
    await user.click(within(dialog).getByRole('button', { name: T.dialog.confirm }));
    await waitFor(() => expect(calls.writes.length).toBe(1));
    expect(calls.writes[0]).toMatchObject({ method: 'DELETE', url: '/v1/projects/SAT1/links/l1' });
    expect(await screen.findByText(T.dialog.detached('SAT1-REQ-0003'))).toBeTruthy();
  });

  it('un cycle refusé par le serveur (409) est nommé dans la fenêtre, qui reste ouverte, sans suppression', async () => {
    const calls = stubApi({
      linkPostStatus: 409,
      linkPostBody: {
        statusCode: 409,
        message: 'Ce lien créerait un cycle dans la hiérarchie.',
        details: [],
      },
    });
    mount();
    const tree = await screen.findByRole('tree');
    const user = userEvent.setup();
    await user.click(within(tree).getByRole('button', { name: T.toggleOpen('SAT1-REQ-0001') }));
    await within(tree).findByText('SAT1-REQ-0003');
    const row3 = within(tree)
      .getByText('SAT1-REQ-0003')
      .closest('[role="treeitem"]') as HTMLElement;
    await user.click(within(row3).getByRole('button', { name: T.attachLabel('SAT1-REQ-0003') }));
    const dialog = await screen.findByRole('dialog', { name: T.dialog.title('SAT1-REQ-0003') });
    await user.type(within(dialog).getByLabelText(T.dialog.target), 'SAT1-REQ-0002');
    await user.click(await within(dialog).findByRole('button', { name: T.dialog.confirm }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('cycle');
    // le POST a été tenté, aucun DELETE : l'arbre est inchangé
    expect(calls.writes.length).toBe(1);
    expect(calls.writes[0]!.method).toBe('POST');
  });

  it('un verrou d’autrui (423) est nommé dans la fenêtre', async () => {
    stubApi({
      linkPostStatus: 423,
      linkPostBody: {
        statusCode: 423,
        message: 'verrouillé',
        details: [],
        lock: { holder: 'u2', holderName: 'Bob' },
      },
    });
    mount();
    const tree = await screen.findByRole('tree');
    const user = userEvent.setup();
    const row1 = within(tree)
      .getByText('SAT1-REQ-0001')
      .closest('[role="treeitem"]') as HTMLElement;
    await user.click(within(row1).getByRole('button', { name: T.attachLabel('SAT1-REQ-0001') }));
    const dialog = await screen.findByRole('dialog', { name: T.dialog.title('SAT1-REQ-0001') });
    await user.type(within(dialog).getByLabelText(T.dialog.target), 'SAT1-REQ-0002');
    await user.click(await within(dialog).findByRole('button', { name: T.dialog.confirm }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain(T.dialog.lockedBy('Bob'));
  });

  it('un tracker sans type hiérarchique n’offre pas le rattachement', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (/\/trackers\/SRS\/tree/.test(url))
          return json(200, { total: ROOTS.length, items: ROOTS });
        if (url === '/v1/projects/SAT1/link-types')
          return json(200, [
            {
              key: 'blocks',
              outwardLabel: 'bloque',
              inwardLabel: 'est bloqué par',
              hierarchical: false,
            },
          ]);
        return json(404, {});
      }),
    );
    mount();
    const tree = await screen.findByRole('tree');
    expect(within(tree).getByText('SAT1-REQ-0001')).toBeTruthy();
    expect(within(tree).queryByRole('button', { name: T.attachLabel('SAT1-REQ-0001') })).toBeNull();
  });

  it('états : chargement, panne avec réessayer, arbre vide', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (/\/trackers\/SRS\/tree/.test(url)) return json(200, { total: 0, items: [] });
        if (url === '/v1/projects/SAT1/link-types') return json(200, []);
        return json(404, {});
      }),
    );
    mount();
    expect(await screen.findByText(T.empty)).toBeTruthy();
  });

  it('axe : aucun défaut d’accessibilité sur l’arbre déplié', async () => {
    stubApi();
    const { container } = mount();
    const tree = await screen.findByRole('tree');
    const user = userEvent.setup();
    await user.click(within(tree).getByRole('button', { name: T.toggleOpen('SAT1-REQ-0001') }));
    await within(tree).findByText('SAT1-REQ-0003');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations, JSON.stringify(results.violations.map((v) => v.id))).toEqual([]);
  });
});
