// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { TicketSequenceProvider } from '../shell/drawer/sequence';
import { ShortcutsProvider } from '../shell/keys/registry';
import { reloadSettings } from '../shell/keys/settings';
import { BoardScreen } from './BoardScreen';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const B = fr.board;

const DEF = {
  key: 'TSK',
  name: 'Tâches',
  typeKey: 'task',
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
      key: 'assignee',
      label: 'Responsable',
      type: 'user',
      config: {},
      required: false,
      semanticRole: 'assignee',
    },
  ],
  statuses: [
    { id: 's1', key: 'todo', name: 'À faire', category: 'todo', color: 'slate' },
    { id: 's2', key: 'doing', name: 'En cours', category: 'in_progress', color: 'blue' },
    { id: 's3', key: 'done', name: 'Terminé', category: 'done', color: 'green' },
  ],
  transitions: [
    { id: 't1', name: 'Démarrer', fromStatusId: 's1', toStatusId: 's2' },
    { id: 't2', name: 'Terminer', fromStatusId: 's2', toStatusId: 's3' },
    { id: 't3', name: 'Reprendre', fromStatusId: null, toStatusId: 's1' },
  ],
};

const BOARD = {
  key: 'kanban',
  name: 'Sprint 14',
  unmapped: 1,
  trackers: ['TSK'],
  columns: [
    {
      name: 'À faire',
      statuses: ['todo'],
      color: 'slate',
      wipLimit: null,
      count: 2,
      overLimit: false,
      creatable: true,
      cards: [
        {
          key: 'SAT1-TSK-0140',
          tracker: 'TSK',
          trackerName: 'Tâches',
          title: 'Tests unitaires du réassembleur de fragments CSP',
          status: 'todo',
          statusName: 'À faire',
          statusColor: 'slate',
          assignee: 'u-bt',
          assigneeName: 'Bruno T',
          version: 3,
          estimate: '3',
          estimateLabel: 'Points',
          blocked: false,
          blockedBy: null,
          suspect: false,
          mr: null,
          branch: null,
        },
        {
          key: 'SAT1-TSK-0143',
          tracker: 'TSK',
          trackerName: 'Tâches',
          title: 'Mettre à jour le mapping mémoire XNG',
          status: 'todo',
          statusName: 'À faire',
          statusColor: 'slate',
          assignee: 'u-am',
          assigneeName: 'Amina M',
          version: 1,
          estimate: '5',
          estimateLabel: 'Points',
          blocked: false,
          blockedBy: null,
          suspect: false,
          mr: null,
          branch: null,
        },
      ],
    },
    {
      name: 'En cours',
      statuses: ['doing'],
      color: 'blue',
      wipLimit: 2,
      count: 3,
      overLimit: true,
      creatable: false,
      cards: [
        {
          key: 'SAT1-TSK-0108',
          tracker: 'TSK',
          trackerName: 'Tâches',
          title: 'Pilote CSP sur CAN — gestion des fragments',
          status: 'doing',
          statusName: 'En cours',
          statusColor: 'blue',
          assignee: 'u-lc',
          assigneeName: 'Laurent C',
          version: 8,
          estimate: '8',
          estimateLabel: 'Points',
          blocked: false,
          blockedBy: null,
          suspect: false,
          mr: { ref: '412', state: 'opened', pipeline: 'success' },
          branch: null,
        },
        {
          key: 'SAT1-TSK-0131',
          tracker: 'TSK',
          trackerName: 'Tâches',
          title: 'Restauration du contexte NVM après reset',
          status: 'doing',
          statusName: 'En cours',
          statusColor: 'blue',
          assignee: 'u-cr',
          assigneeName: 'Chloé R',
          version: 2,
          blocked: false,
          blockedBy: null,
          suspect: true,
          mr: null,
          branch: null,
        },
        {
          key: 'SAT1-TSK-0126',
          tracker: 'TSK',
          trackerName: 'Tâches',
          title: 'Intégration crypto SDLS sur la chaîne TC',
          status: 'doing',
          statusName: 'En cours',
          statusColor: 'blue',
          assignee: 'u-dl',
          assigneeName: 'David L',
          version: 5,
          blocked: true,
          blockedBy: 'SAT1-SPR-0057',
          suspect: false,
          mr: { ref: '98', state: 'merged', pipeline: 'failed' },
          branch: { ref: 'develop', pipeline: 'success' },
        },
      ],
    },
    {
      name: 'Terminé',
      statuses: ['done'],
      color: 'green',
      wipLimit: null,
      count: 0,
      overLimit: false,
      creatable: false,
      cards: [],
    },
  ],
};

interface Calls {
  writes: { method: string; url: string; body: unknown }[];
  boardReads: number;
}

/** Simule l'API du board : liste, vue, définitions de tracker, déplacement de carte. */
function stubApi(options: { moveStatus?: number; moveBody?: unknown } = {}) {
  const calls: Calls = { writes: [], boardReads: 0 };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-team-member'],
            groups: [],
          },
        });
      if (url === '/v1/projects/SAT1/boards')
        return json(200, [{ key: 'kanban', name: 'Sprint 14', trackerKeys: ['TSK'] }]);
      if (url === '/v1/projects/SAT1/boards/kanban') {
        calls.boardReads++;
        return json(200, BOARD);
      }
      if (url === '/v1/projects/SAT1/overview')
        return json(200, {
          trackers: [
            {
              key: 'TSK',
              name: 'Tâches',
              typeKey: 'task',
              category: 'development',
              artifacts: 6,
              mine: 1,
              lastActivity: null,
              statuses: [],
            },
          ],
        });
      if (url === '/v1/projects/SAT1/trackers/TSK') return json(200, DEF);
      if (url === '/v1/projects/SAT1/members')
        return json(200, [
          { subject: 'u1', displayName: 'Ada', username: 'ada' },
          { subject: 'u-lc', displayName: 'Laurent C', username: 'laurent' },
        ]);
      if (url === '/v1/projects/SAT1/link-types')
        return json(200, [
          { key: 'blocks', outwardLabel: 'bloque', inwardLabel: 'est bloqué par' },
        ]);
      if (url === '/v1/projects/SAT1/sprints')
        return json(200, [{ id: 'sp1', name: 'Sprint 14', state: 'active' }]);
      if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+\/sprint$/.test(url))
        return json(200, { sprint: null });
      const move = /^\/v1\/projects\/SAT1\/boards\/kanban\/cards\/([^/]+)\/move$/.exec(url);
      if (move && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        calls.writes.push({ method, url, body });
        if (options.moveStatus)
          return json(options.moveStatus, options.moveBody ?? { message: 'refus' });
        return json(200, {
          id: 'a1',
          key: decodeURIComponent(move[1]!),
          trackerKey: 'TSK',
          status: 'doing',
          version: 9,
          values: {},
        });
      }
      if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+$/.test(url) && method === 'GET')
        return json(200, {
          id: 'a1',
          key: 'SAT1-TSK-0140',
          trackerKey: 'TSK',
          status: 'todo',
          version: 3,
          values: {},
        });
      if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+\/transitions$/.test(url) && method === 'POST') {
        calls.writes.push({ method, url, body: JSON.parse(String(init?.body)) });
        return json(200, {
          id: 'a1',
          key: 'SAT1-TSK-0140',
          trackerKey: 'TSK',
          status: 'doing',
          version: 4,
          values: {},
        });
      }
      if (/^\/v1\/projects\/SAT1\/artifacts\/[^/]+\/links$/.test(url) && method === 'POST') {
        calls.writes.push({ method, url, body: JSON.parse(String(init?.body)) });
        return json(200, { id: 'l1' });
      }
      if (/^\/v1\/projects\/SAT1\/links\/[^/]+$/.test(url) && method === 'DELETE')
        return new Response(null, { status: 204 });
      if (/^\/v1\/projects\/SAT1\/sprints\/[^/]+\/items$/.test(url) && method === 'POST')
        return new Response(null, { status: 204 });
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}

const toasts = (
  <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
);

function mount(path: string) {
  return render(
    <SessionProvider>
      <TicketSequenceProvider>
        <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/p/:p/board" element={<BoardScreen />} />
              <Route path="/p/:p/board/:board" element={<BoardScreen />} />
            </Routes>
            <Where />
            {toasts}
          </MemoryRouter>
        </ShortcutsProvider>
      </TicketSequenceProvider>
    </SessionProvider>,
  );
}

beforeEach(() => {
  reloadSettings();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('écran Board (L31)', () => {
  it('index `/p/:p/board` : boards configurés et boards des trackers, avec liens', async () => {
    stubApi();
    mount('/p/SAT1/board');
    expect(await screen.findByRole('heading', { level: 1, name: 'Board' })).toBeTruthy();
    const configured = screen.getByRole('region', { name: B.index.configured });
    expect(
      within(configured).getByRole('link', { name: B.index.openNamed('Sprint 14') }),
    ).toBeTruthy();
    const trackerBoards = screen.getByRole('region', { name: B.index.trackerBoards });
    const link = within(trackerBoards).getByRole('link', { name: B.index.openNamed('Tâches') });
    expect(link.getAttribute('href')).toBe('/p/SAT1/board/~TSK');
    expect(within(trackerBoards).getByText('6 tickets')).toBeTruthy();
  });

  it('page d’un board : colonnes, compteurs, limite WIP dépassée nommée, cartes enrichies, hors-colonnes', async () => {
    stubApi();
    mount('/p/SAT1/board/kanban');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sprint 14' })).toBeTruthy();
    const grid = await screen.findByRole('group', { name: B.gridLabel });
    const board = within(grid);
    // trois colonnes, compteurs, limite WIP
    expect(board.getByRole('region', { name: 'À faire' })).toBeTruthy();
    expect(board.getByRole('region', { name: /En cours/ })).toBeTruthy();
    expect(board.getByRole('region', { name: 'Terminé' })).toBeTruthy();
    const doing = board.getByRole('region', { name: /En cours/ });
    expect(within(doing).getByText('3')).toBeTruthy();
    expect(within(doing).getByText('limite 2')).toBeTruthy();
    // la limite dépassée est nommée dans le nom accessible de la colonne
    expect(doing.getAttribute('aria-label')).toContain(B.column.overLimit('En cours', 2));
    // colonne vide
    expect(
      within(board.getByRole('region', { name: 'Terminé' })).getByText(B.column.empty),
    ).toBeTruthy();
    // tickets hors colonnes
    expect(screen.getByText(B.unmapped(1))).toBeTruthy();
    // cartes : clé, titre, points, enrichissements
    expect(board.getByText('SAT1-TSK-0108')).toBeTruthy();
    expect(board.getByText('Pilote CSP sur CAN — gestion des fragments')).toBeTruthy();
    expect(board.getByText('8')).toBeTruthy(); // points
    expect(board.getByText(/MR !412/)).toBeTruthy();
    expect(board.getAllByText(/pipeline réussi/).length).toBeGreaterThan(0);
    expect(board.getByText(B.card.suspect)).toBeTruthy();
    expect(board.getByText(B.card.blockedBy('SAT1-SPR-0057'))).toBeTruthy();
    expect(board.getByText(/MR !98/)).toBeTruthy();
    expect(board.getByText(/develop/)).toBeTruthy();
    expect(board.getByText(/pipeline en échec/)).toBeTruthy();
    // responsable en avatar
    expect(board.getByText('LC')).toBeTruthy();
  });

  it('déplacer une carte par le menu clavier appelle POST …/move avec la version lue, annonce et relit', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/board/kanban');
    const grid = await screen.findByRole('group', { name: B.gridLabel });
    const before = calls.boardReads;
    // alternative au clavier : le menu « Déplacer vers » de la carte
    await user.click(within(grid).getByRole('button', { name: B.card.moveTo('SAT1-TSK-0140') }));
    const menu = await screen.findByRole('menu', { name: B.card.moveMenu });
    await user.click(within(menu).getByRole('menuitem', { name: 'En cours' }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/SAT1/boards/kanban/cards/SAT1-TSK-0140/move' &&
            (w.body as { column: string; version: number }).column === 'En cours' &&
            (w.body as { column: string; version: number }).version === 3,
        ),
      ).toBe(true),
    );
    // toast de confirmation + relecture du board
    expect(await screen.findByText(B.move.done('SAT1-TSK-0140', 'En cours'))).toBeTruthy();
    await waitFor(() => expect(calls.boardReads).toBeGreaterThan(before));
  });

  it('poignée de glisser (dnd-kit) : Espace saisit la carte, Échap annule sans rien écrire (le dépôt clavier est couvert par l’e2e)', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/board/kanban');
    const grid = await screen.findByRole('group', { name: B.gridLabel });
    const handle = within(grid).getByRole('button', { name: B.dnd.handle('SAT1-TSK-0140') });
    // la poignée porte les attributs du glisser-déposer au clavier
    expect(handle.getAttribute('aria-roledescription')).toBe('draggable');
    handle.focus();
    await user.keyboard(' ');
    // la carte est saisie (classe posée par useDraggable sur la carte en cours de déplacement)
    expect(document.querySelector('.ath-board-card--drag')).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.querySelector('.ath-board-card--drag')).toBeNull());
    // annulation : aucune écriture
    expect(calls.writes).toEqual([]);
  });

  it('un refus de déplacement (limite WIP, 409) est nommé dans le toast', async () => {
    const calls = stubApi({
      moveStatus: 409,
      moveBody: { message: 'Limite WIP atteinte pour « En cours » (2).' },
    });
    const user = userEvent.setup();
    mount('/p/SAT1/board/kanban');
    const grid = await screen.findByRole('group', { name: B.gridLabel });
    await user.click(within(grid).getByRole('button', { name: B.card.moveTo('SAT1-TSK-0143') }));
    const menu = await screen.findByRole('menu', { name: B.card.moveMenu });
    await user.click(within(menu).getByRole('menuitem', { name: 'En cours' }));
    expect(await screen.findByText(/Limite WIP atteinte/)).toBeTruthy();
    expect(calls.writes).toHaveLength(1);
  });

  it('les filtres sont dans l’adresse : puce ?q= retirée réécrit l’adresse, ?couloir= découpe en couloirs', async () => {
    stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/board/kanban?q=nvm&couloir=assignee');
    // un couloir par responsable : une grille par couloir
    const grids = await screen.findAllByRole('group', { name: B.gridLabel });
    // puce du filtre texte
    expect(
      await screen.findByRole('button', { name: B.filters.remove(B.filters.chipText('nvm')) }),
    ).toBeTruthy();
    // seules les cartes « nvm » restent
    const allText = grids.map((g) => g.textContent ?? '').join(' ');
    expect(allText).toContain('SAT1-TSK-0131');
    expect(allText).not.toContain('SAT1-TSK-0140');
    // couloirs par responsable : une section par responsable visible
    expect(screen.getByRole('region', { name: B.lane.section('Chloé R') })).toBeTruthy();
    expect(screen.queryByRole('region', { name: B.lane.section('Laurent C') })).toBeNull(); // filtré par q=nvm
    // retirer la puce réécrit l'adresse (replace)
    await user.click(
      screen.getByRole('button', { name: B.filters.remove(B.filters.chipText('nvm')) }),
    );
    await waitFor(() =>
      expect(
        new URLSearchParams(screen.getByTestId('where').textContent!.split('?')[1] ?? ''),
      ).not.toHaveProperty('q'),
    );
    // le sélecteur de couloirs pose ?couloir=
    const laneSelect = screen.getByRole('button', { name: new RegExp(B.lane.label) });
    await user.click(laneSelect);
    await user.click(await screen.findByRole('option', { name: B.lane.tracker }));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toContain('couloir=tracker'),
    );
  });

  it('sélection d’une carte : la barre de masse (L30) apparaît, son compteur est annoncé, T ouvre l’aperçu', async () => {
    stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/board/kanban');
    const grid = await screen.findByRole('group', { name: B.gridLabel });
    await user.click(
      await within(grid).findByRole('checkbox', { name: B.card.select('SAT1-TSK-0140') }),
    );
    const bar = await screen.findByRole('toolbar', { name: fr.tracker.mass.bar });
    expect(within(bar).getByRole('status').textContent).toContain(fr.tracker.mass.count(1));
    // T ouvre l'aperçu de transition (définition du tracker lue pour le board)
    await user.keyboard('t');
    expect(
      await screen.findByRole('dialog', { name: fr.tracker.mass.dialog.transition(1) }),
    ).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('le titre d’une carte ouvre le tiroir dans l’adresse (?ticket=)', async () => {
    stubApi();
    const user = userEvent.setup();
    mount('/p/SAT1/board/kanban');
    const grid = await screen.findByRole('group', { name: B.gridLabel });
    await user.click(
      await within(grid).findByRole('button', { name: B.card.open('SAT1-TSK-0140') }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toContain('ticket=SAT1-TSK-0140'),
    );
  });

  it('board inconnu : écran « introuvable » avec retour aux boards', async () => {
    stubApi();
    mount('/p/SAT1/board/inconnu');
    expect(await screen.findByText(B.notFound.title)).toBeTruthy();
    expect(screen.getByText(B.notFound.message('inconnu', 'SAT1'))).toBeTruthy();
    expect(screen.getByRole('link', { name: B.notFound.back }).getAttribute('href')).toBe(
      '/p/SAT1/board',
    );
  });

  it('axe : aucun défaut d’accessibilité sur le board chargé', async () => {
    stubApi();
    const { container } = mount('/p/SAT1/board/kanban');
    await screen.findByRole('group', { name: B.gridLabel });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
