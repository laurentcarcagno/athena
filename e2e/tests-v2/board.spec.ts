import { expect, test, type Page, type Route } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubBoard,
  stubTicketMeta,
  stubTrackerView,
  watchCsp,
  watchErrors,
} from './support';

/**
 * L'écran Board (L31, planche Board) : `/p/:p/board` (index des boards) et `/p/:p/board/:board` (colonnes par statut,
 * limite WIP, couloirs, cartes enrichies, déplacement par menu au clavier), plus la vue `board` d'un tracker. En mode
 * `stub`, l'API est simulée dans le navigateur (`stubBoard`) ; en mode `live`, un vrai board est créé par l'API sur le
 * projet ARI (tracker BUG), déplacé par l'interface, puis relu par l'API.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const INDEX = `${BASE}p/ARI/board`;
const BOARD = `${BASE}p/ARI/board/kanban`;
const KEY = 'ARI-SRS-0040';

test.describe('board : API simulée (L31)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('index `/p/ARI/board` : boards configurés et boards des trackers', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    await stubBoard(page);
    await page.route(/\/v1\/projects\/ARI\/overview$/, (route) =>
      json(route, {
        trackers: [
          { key: 'SRS', name: 'Exigences logicielles', typeKey: 'bug', category: 'development', artifacts: 2, mine: 0, lastActivity: null, statuses: [] },
        ],
      }),
    );
    await page.goto(INDEX);
    await expectStart(page);
    await expect(page.locator('main#content').getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    // le board configuré et le board du tracker SRS (clé ~SRS)
    await expect(page.getByRole('link', { name: 'Ouvrir le board « Sprint 14 »' })).toHaveAttribute('href', /\/p\/ARI\/board\/kanban$/);
    await expect(page.getByRole('link', { name: 'Ouvrir le board « Exigences logicielles »' })).toHaveAttribute('href', /\/p\/ARI\/board\/~SRS$/);
    // l'entrée Board du rail est visible (écran livré)
    await expect(page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Board' })).toBeVisible();
    expect(csp).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('page d’un board : colonnes, limite WIP, cartes enrichies, déplacement au clavier, filtres et couloirs dans l’adresse', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    await stubTicketMeta(page); // le tiroir, si une carte est ouverte
    // le ticket ouvert dans le tiroir
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-SRS-0040$/, (route) =>
      json(route, {
        id: 'a40',
        key: KEY,
        trackerKey: 'SRS',
        status: 'open',
        version: 1,
        values: { title: 'Passage en mode survie sur perte de pointage' },
      }),
    );
    const sim = await stubBoard(page);
    await page.goto(BOARD);
    await expectStart(page);
    await expect(page.locator('main#content').getByRole('heading', { level: 1, name: 'Sprint 14' })).toBeVisible();
    // colonnes par statut, avec compteur et limite WIP
    const grid = page.getByRole('group', { name: 'Colonnes du board' });
    await expect(grid.getByRole('region', { name: 'Ouvert' })).toBeVisible();
    await expect(grid.getByRole('region', { name: 'Fini' })).toBeVisible();
    await expect(grid.getByText('limite 1')).toBeVisible();
    // cartes enrichies : lien suspect + MR/pipeline sur l'une, bloquée par + branche/pipeline sur l'autre
    await expect(grid.getByText(KEY, { exact: true })).toBeVisible();
    await expect(grid.getByText('lien suspect')).toBeVisible();
    await expect(grid.getByText(/MR !412/)).toBeVisible();
    await expect(grid.getByText(/pipeline réussi/)).toBeVisible();
    await expect(grid.getByText('Bloquée par ARI-SRS-0040')).toBeVisible();
    await expect(grid.getByText(/develop/)).toBeVisible();
    await expect(grid.getByText(/pipeline en échec/)).toBeVisible();
    // couloir par responsable : une section par responsable, la carte dans la sienne
    await page.goto(`${BOARD}?couloir=assignee`);
    await expectStart(page);
    await expect(page.getByRole('region', { name: 'Couloir « Admin Dev »' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Couloir « Admin Dev »' }).getByText(KEY, { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Couloir « Sans responsable »' })).toBeVisible();
    // retour sans couloir
    await page.goto(BOARD);
    await expectStart(page);
    await expect(page.getByRole('group', { name: 'Colonnes du board' }).getByRole('region', { name: 'Ouvert' })).toBeVisible();
    // — déplacement au clavier (alternative au glisser) : menu « Déplacer vers » de la carte —
    await page.getByRole('button', { name: `Déplacer ${KEY} vers une autre colonne` }).click();
    await page.getByRole('menuitem', { name: 'Fini' }).click();
    await expect
      .poll(() => sim.writes.filter((w) => w.url.endsWith(`/cards/${KEY}/move`)).length)
      .toBe(1);
    expect(sim.writes.find((w) => w.url.endsWith(`/cards/${KEY}/move`))?.body).toEqual({ column: 'Fini', version: 1 });
    // le board est relu après le déplacement
    await expect.poll(() => sim.reads).toBeGreaterThan(1);
    // — déplacement au clavier (dnd-kit) : poignée, Espace, flèche, Espace —
    // (après le rechargement qui suit le premier déplacement, on attend que la poignée soit bien réattachée)
    const handle = page.getByRole('button', { name: `Déplacer la carte ${KEY} (poignée de glisser-déposer)` });
    await expect(handle).toBeVisible();
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(page.locator('.ath-board-card--drag')).toHaveCount(1); // la carte est saisie
    await page.keyboard.press('ArrowRight'); // la cible passe à la colonne suivante
    await page.keyboard.press('Space'); // dépôt
    await expect
      .poll(() => sim.writes.filter((w) => w.url.endsWith(`/cards/${KEY}/move`)).length)
      .toBe(2);
    expect(
      sim.writes.filter((w) => w.url.endsWith(`/cards/${KEY}/move`)).at(-1)?.body,
    ).toEqual({ column: 'Fini', version: 1 });
    // — filtre texte dans l’adresse —
    await page.goto(`${BOARD}?q=survie`);
    await expectStart(page);
    await expect(page.getByRole('button', { name: 'Retirer le filtre Texte : « survie »' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Colonnes du board' }).getByText(KEY, { exact: true })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Colonnes du board' }).getByText('ARI-SRS-0042')).toBeHidden();
    // retirer la puce réécrit l’adresse
    await page.getByRole('button', { name: 'Retirer le filtre Texte : « survie »' }).click();
    await expect(page).not.toHaveURL(/[?&]q=/);
    // — sélection et barre de masse (L30) —
    await page.getByRole('checkbox', { name: `Sélectionner ${KEY}` }).click({ force: true });
    const bar = page.getByRole('toolbar', { name: 'Actions sur la sélection' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('status')).toContainText('1 sélectionnée');
    // — une carte s’ouvre dans le tiroir (?ticket=) —
    await page.getByRole('button', { name: `Ouvrir ${KEY} dans le tiroir de détail` }).click();
    await expect(page).toHaveURL(new RegExp(`ticket=${KEY}`));
    await expect(page.getByRole('complementary', { name: `Détail de ${KEY}` })).toBeVisible();
    expect(csp).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('board introuvable : écran nommé avec retour ; vue board du tracker rend le board virtuel ~SRS', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    await stubBoard(page);
    await page.goto(`${BASE}p/ARI/board/inconnu`);
    await expectStart(page);
    await expect(page.getByText('Board introuvable')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retour aux boards' })).toHaveAttribute('href', /\/p\/ARI\/board$/);
    // la vue board du tracker : le board virtuel ~SRS sous la barre de vues
    await stubTrackerView(page, { tracker: 'SRS' });
    await page.goto(`${BASE}p/ARI/t/SRS/board`);
    await expectStart(page);
    await expect(page.getByRole('group', { name: 'Colonnes du board' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Ouvert' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Fini' })).toBeVisible();
    // la seule erreur de console attendue est le 404 simulé du board inconnu (cas testé ci-dessus)
    const attendues = errors.filter((e) => !(e.includes('404') && e.includes('/boards/inconnu')));
    expect(attendues, `erreurs : ${attendues.join(' | ')}`).toEqual([]);
  });
});

test.describe('board : API réelle (L31)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('un board créé par l’API sur ARI : index, colonnes, déplacement d’une carte relu par l’API', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const stamp = Date.now();
    // un board sur le tracker BUG : « Ouvert » (limite WIP 1) et « Fini »
    const made = await page.request.post('/v1/projects/ARI/boards', {
      data: {
        key: `l31-${stamp % 100000}`,
        name: `Board L31 ${stamp}`,
        trackerKeys: ['BUG'],
        columns: [
          { name: 'Ouvert', statuses: ['open'], wipLimit: 1 },
          { name: 'Fini', statuses: ['done'] },
        ],
      },
      headers,
    });
    expect(made.ok(), `POST boards : ${made.status()} ${await made.text()}`).toBeTruthy();
    const boardKey = `l31-${stamp % 100000}`;
    // un bug créé par l'API, à déplacer
    const bug = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
      data: { values: { title: `Bug board L31 ${stamp}`, severity: 'mineure' } },
      headers,
    });
    expect(bug.ok(), `POST artifacts : ${bug.status()}`).toBeTruthy();
    const bugKey = ((await bug.json()) as { key: string }).key;
    const bugVersion = ((await bug.json()) as { version: number }).version;
    try {
      // l'index liste le board créé
      await page.goto(INDEX);
      await expectStart(page);
      await expect(page.getByRole('link', { name: new RegExp(`Ouvrir le board « Board L31 ${stamp} »`) })).toBeVisible();
      // la page du board : colonnes Ouvert/Fini, la carte du bug en « Ouvert"
      await page.goto(`${BASE}p/ARI/board/${boardKey}`);
      await expectStart(page);
      const grid = page.getByRole('group', { name: 'Colonnes du board' });
      await expect(grid.getByRole('region', { name: 'Ouvert' })).toBeVisible();
      await expect(grid.getByRole('region', { name: 'Fini' })).toBeVisible();
      await expect(grid.getByText('limite 1')).toBeVisible();
      await expect(grid.getByText(bugKey)).toBeVisible();
      // déplacement au clavier : menu « Déplacer vers » → « Fini »
      await page.getByRole('button', { name: `Déplacer ${bugKey} vers une autre colonne` }).click();
      await page.getByRole('menuitem', { name: 'Fini' }).click();
      // relu par l'API : le bug est « Fini » (transition du workflow appliquée par le serveur)
      await expect
        .poll(async () => {
          const read = await page.request.get(`/v1/projects/ARI/artifacts/${bugKey}`);
          return ((await read.json()) as { status: string }).status;
        })
        .toBe('done');
      // et la carte a rejoint la colonne « Fini » à la relecture
      await expect(grid.getByRole('region', { name: 'Fini' }).getByText(bugKey)).toBeVisible();
      // le board virtuel du tracker BUG fonctionne aussi
      await page.goto(`${BASE}p/ARI/board/~BUG`);
      await expectStart(page);
      await expect(page.getByRole('group', { name: 'Colonnes du board' }).getByText(bugKey)).toBeVisible();
      expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
      expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    } finally {
      void bugVersion;
    }
  });
});
