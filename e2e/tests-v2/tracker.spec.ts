import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, ORIGIN, STUB, expectStart, login, stubApi, stubTicketMeta, stubTrackerView, watchCsp, watchErrors } from './support';

/**
 * Vue du tracker et index des trackers (L29), sous les en-têtes de production. En mode `stub`, l'API est simulée dans le
 * navigateur (`stubTrackerView`) : bandeau de workflow, puces de filtre et ATQL dans l'adresse, filtres enregistrés
 * (`?filtre=`, alias v1 `?v=`), regroupement, ouverture dans le tiroir et mise à jour en direct par le flux. En mode `live`,
 * le vrai projet ARI et son tracker BUG sont lus, un filtre y est enregistré par l'API puis appliqué par l'adresse.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const VIEW = `${BASE}p/ARI/t/SRS/tableau`;
const KEY = 'ARI-SRS-0042';

test.describe('vue du tracker : API simulée (L29)', () => {
  test.skip(!STUB, 'Mode live : la même vue est essayée contre la vraie pile plus bas.');

  test('liste dense : en-tête, bandeau de workflow, tableau, pied ; la requête impose le tracker', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    await page.goto(VIEW);
    await expectStart(page);
    await expect(page.locator('main#content').getByRole('heading', { level: 1, name: 'Exigences logicielles' })).toBeVisible();
    // bandeau de workflow avec les compteurs
    const workflow = page.getByRole('group', { name: 'Workflow' });
    await expect(workflow.getByText('Ouvert')).toBeVisible();
    await expect(workflow.getByText('En revue')).toBeVisible();
    // lignes du tableau
    await expect(page.getByRole('grid', { name: 'Exigences logicielles' }).getByText(KEY)).toBeVisible();
    await expect(page.getByText('Passage en mode survie sur perte de pointage')).toBeVisible();
    await expect(page.getByText('majeure')).toBeVisible();
    // la requête envoyée à la recherche impose la clause du tracker
    await expect.poll(() => sim.queries.length).toBe(1);
    expect(sim.queries[0]).toBe('tracker = SRS');
    expect(csp).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('puces de filtre depuis ?atql=, retrait dans l’adresse, ?v= accepté comme alias de ?filtre=', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    sim.filters.push({ id: 'f1', name: 'Mes revues', query: 'status = "review" ORDER BY key desc', owner: 'u1', shared: true, trackerKey: 'SRS', view: 'tableau', columns: null, isDefault: false });
    await page.goto(`${VIEW}?atql=${encodeURIComponent('status = "review" AND assignee = "admin.dev"')}`);
    await expectStart(page);
    // les puces lisent le fragment ATQL
    await expect(page.getByRole('button', { name: 'Retirer le filtre État : En revue' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retirer le filtre Assigné à moi' })).toBeVisible();
    await expect.poll(() => sim.queries[0]).toContain('tracker = SRS AND (status = "review" AND assignee = "admin.dev")');
    // retirer la puce d’état réécrit l’adresse
    await page.getByRole('button', { name: 'Retirer le filtre État : En revue' }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('atql')).toBe('assignee = "admin.dev"');
    // alias v1 ?v=<id> : accepté comme filtre, remplacé par la forme canonique, requête enregistrée appliquée
    await page.goto(`${VIEW}?v=f1`);
    await expect(page).toHaveURL(/filtre=f1/);
    await expect(page).not.toHaveURL(/[?&]v=f1/);
    await expect(page.getByRole('button', { name: 'Retirer le filtre État : En revue' })).toBeVisible();
    await expect.poll(() => sim.queries.at(-1)).toContain('ORDER BY key desc');
    expect(errors).toEqual([]);
  });

  test('regroupement ?groupe=status, tri ?tri= dans la requête, ligne ouverte dans le tiroir (?ticket=)', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    // le tiroir lit le ticket ouvert et sa fiche
    await stubTicketMeta(page);
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-SRS-0042$/, (route) =>
      json(route, { id: 'a1', key: KEY, trackerKey: 'SRS', status: 'review', version: 4, values: { title: 'Délai de reprise après reset watchdog' } }),
    );
    // posée en dernier : sa route de recherche gagne sur celle de `stubTicketMeta`
    const sim = await stubTrackerView(page);
    await page.goto(`${VIEW}?groupe=status&tri=-key`);
    await expectStart(page);
    // groupes repliables par état, une fois la liste lue
    const grid = page.getByRole('treegrid', { name: 'Exigences logicielles' });
    await expect(grid.getByText(KEY)).toBeVisible();
    await expect(grid.getByRole('row', { name: 'En revue, 1 lignes' })).toBeVisible();
    await expect(grid.getByRole('row', { name: 'Ouvert, 1 lignes' })).toBeVisible();
    // le tri part dans la requête ATQL
    await expect.poll(() => sim.queries.at(-1)).toContain('ORDER BY key desc');
    // un clic sur une ligne ouvre le tiroir dans l’adresse
    await page.getByRole('treegrid').getByText(KEY).click();
    await expect(page).toHaveURL(/ticket=ARI-SRS-0042/);
    await expect(page.getByRole('complementary', { name: `Détail de ${KEY}` })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('mise à jour en direct : un événement ticket du flux rejoue la recherche', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    // le flux émet un changement de ticket du projet puis un battement
    await page.route('**/v1/me/events', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: `event: ticket\ndata: ${JSON.stringify({ id: 'e1', event: 'artifact.updated', key: KEY, project: 'ARI', fields: ['title'] })}\n\nevent: heartbeat\ndata: {}\n\n`,
      }),
    );
    await page.goto(VIEW);
    await expectStart(page);
    await expect.poll(() => sim.queries.length).toBe(1);
    // l'événement reçu par le flux déclenche une nouvelle lecture
    await expect.poll(() => sim.queries.length).toBeGreaterThan(1);
    expect(errors).toEqual([]);
  });

  test('« Enregistrer la vue » POST le filtre enregistré puis pose ?filtre= dans l’adresse', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    await page.goto(`${VIEW}?atql=${encodeURIComponent('severity = majeure')}`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Enregistrer la vue' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer la vue' });
    await dialog.getByLabel('Nom de la vue').fill('Mes majeures');
    await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => sim.writes.length).toBe(1);
    expect(sim.writes[0]!.method).toBe('POST');
    expect(sim.writes[0]!.body).toMatchObject({ name: 'Mes majeures', query: 'severity = majeure', trackerKey: 'SRS', view: 'tableau' });
    await expect(page).toHaveURL(/filtre=f1/);
    expect(errors).toEqual([]);
  });

  test('index /p/ARI/trackers : les trackers du projet, groupés, menant à leur vue', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    await stubTrackerView(page);
    await page.goto(`${BASE}p/ARI/trackers`);
    await expectStart(page);
    await expect(page.locator('main#content').getByRole('heading', { level: 1, name: 'Trackers' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Développement' })).toBeVisible();
    const link = page.locator('main#content').getByRole('link', { name: /Exigences logicielles/ });
    await expect(link).toBeVisible();
    expect(new URL((await link.getAttribute('href'))!, ORIGIN).pathname).toBe('/v2/p/ARI/t/SRS/tableau');
    expect(csp).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('création contextuelle et actions de masse : API simulée (L30)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('N sur la vue du tracker ouvre la création dans le tracker de la page, POST, toast « Ouvrir <clé> » qui ouvre le tiroir', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    await stubTicketMeta(page);
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-SRS-0100$/, (route) =>
      json(route, { id: 'a100', key: 'ARI-SRS-0100', trackerKey: 'SRS', status: 'open', version: 1, values: { title: 'Nouveau délai' } }),
    );
    await page.goto(VIEW);
    await expectStart(page);
    await page.keyboard.press('n');
    const dialog = page.getByRole('dialog', { name: 'Créer un ticket' });
    await expect(dialog).toBeVisible();
    // la cible est déduite de l'adresse : le tracker SRS est pré-choisi (pas de sélecteur de projet)
    await expect(dialog.getByRole('button', { name: /Projet/ })).toHaveCount(0);
    await dialog.getByLabel('Titre').fill('Nouveau délai');
    await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
    await expect.poll(() => sim.writes.length).toBe(1);
    expect(sim.writes[0]!.method).toBe('POST');
    expect(sim.writes[0]!.url).toContain('/v1/projects/ARI/trackers/SRS/artifacts');
    expect(sim.writes[0]!.body).toMatchObject({ values: { title: 'Nouveau délai' } });
    // on reste sur la page, le toast propose « Ouvrir ARI-SRS-0100 »
    await expect(page).toHaveURL(new RegExp(`${BASE}p/ARI/t/SRS/tableau`));
    const open = page.getByRole('button', { name: 'Ouvrir ARI-SRS-0100' });
    await expect(open).toBeVisible();
    await open.click();
    await expect(page).toHaveURL(/ticket=ARI-SRS-0100/);
    await expect(page.getByRole('complementary', { name: 'Détail de ARI-SRS-0100' })).toBeVisible();
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('barre de masse : sélection, transition de masse avec aperçu, toast « Annuler » qui rejoue l’inverse', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    await page.goto(VIEW);
    await expectStart(page);
    // sélection de la ligne ouverte (état « Ouvert »)
    await page.getByRole('checkbox', { name: 'Sélectionner ARI-SRS-0040' }).click({ force: true });
    const bar = page.getByRole('toolbar', { name: 'Actions sur la sélection' });
    await expect(bar).toBeVisible();
    await expect(bar.getByText('1 sélectionnée')).toBeVisible();
    // T ouvre l'aperçu de transition
    await page.keyboard.press('t');
    const dialog = page.getByRole('dialog', { name: 'Transition du ticket' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('ARI-SRS-0040')).toBeVisible();
    await dialog.getByRole('button', { name: 'Exécuter' }).click();
    await expect.poll(() => sim.writes.length).toBe(1);
    expect(sim.writes[0]!.method).toBe('POST');
    expect(sim.writes[0]!.url).toContain('/artifacts/ARI-SRS-0040/transitions');
    expect(sim.writes[0]!.body).toMatchObject({ name: 'Mettre en revue', version: 1 });
    // la sélection est effacée, la barre part, le toast propose « Annuler »
    await expect(bar).toHaveCount(0);
    const undo = page.getByRole('button', { name: 'Annuler' });
    await expect(undo).toBeVisible();
    await undo.click();
    // l'annulation rejoue la transition inverse « Reprendre »
    await expect.poll(() => sim.writes.length).toBe(2);
    expect(sim.writes[1]!.body).toMatchObject({ name: 'Reprendre' });
    expect(errors).toEqual([]);
  });

  test('barre de masse : assigner (PATCH), lier (POST lien) et déplacer (POST sprint)', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    // la recherche de tickets citables (champ « Ticket cible » de « Lier ») passe par la recherche globale
    await page.route(/\/v1\/search\?/, (route) => json(route, { total: 0, hits: [] }));
    await page.goto(VIEW);
    await expectStart(page);
    await page.getByRole('checkbox', { name: 'Sélectionner ARI-SRS-0042' }).click({ force: true });
    // assigner
    await page.getByRole('button', { name: /Assigner/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Assigner le ticket' });
    await dialog.getByRole('button', { name: /Nouveau responsable/ }).click();
    await page.getByRole('option', { name: 'Bob' }).click();
    await dialog.getByRole('button', { name: 'Exécuter' }).click();
    await expect.poll(() => sim.writes.length).toBe(1);
    expect(sim.writes[0]!.method).toBe('PATCH');
    expect(sim.writes[0]!.body).toMatchObject({ values: { assignee: 'u2' }, version: 4 });
    // sélectionner à nouveau pour lier
    await page.getByRole('checkbox', { name: 'Sélectionner ARI-SRS-0040' }).click({ force: true });
    await page.getByRole('button', { name: /Lier/ }).click();
    const linkDialog = page.getByRole('dialog', { name: 'Lier le ticket' });
    await linkDialog.getByLabel('Ticket cible').fill('ARI-SRS-0042');
    await linkDialog.getByRole('button', { name: 'Exécuter' }).click();
    await expect.poll(() => sim.writes.length).toBe(2);
    expect(sim.writes[1]!.url).toContain('/artifacts/ARI-SRS-0040/links');
    expect(sim.writes[1]!.body).toMatchObject({ to: 'ARI-SRS-0042', type: 'blocks' });
    // déplacer vers Sprint 15
    await page.getByRole('checkbox', { name: 'Sélectionner ARI-SRS-0040' }).click({ force: true });
    await page.getByRole('button', { name: /Déplacer/ }).click();
    const moveDialog = page.getByRole('dialog', { name: 'Déplacer le ticket' });
    await moveDialog.getByRole('button', { name: /Sprint cible/ }).click();
    await page.getByRole('option', { name: 'Sprint 15' }).click();
    await moveDialog.getByRole('button', { name: 'Exécuter' }).click();
    await expect.poll(() => sim.writes.length).toBe(3);
    expect(sim.writes[2]!.url).toContain('/sprints/sp2/items');
    expect(sim.writes[2]!.body).toMatchObject({ artifact: 'ARI-SRS-0040' });
    expect(errors).toEqual([]);
  });

  test('l’alias ?v= est purgé même quand ?filtre= est présent', async ({ page }) => {
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTrackerView(page);
    sim.filters.push({ id: 'f2', name: 'Toutes', query: '', owner: 'u1', shared: false, trackerKey: 'SRS', view: 'tableau', columns: null, isDefault: false });
    await page.goto(`${VIEW}?v=f1&filtre=f2`);
    await expectStart(page);
    await expect(page).toHaveURL(/filtre=f2/);
    await expect(page).not.toHaveURL(/[?&]v=/);
    expect(errors).toEqual([]);
  });
});

test.describe('vue du tracker : API réelle (L29)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('index du projet ARI, vue du tracker BUG, puce depuis ?atql= et filtre enregistré appliqué par ?filtre=', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    // un filtre enregistré sur le tracker BUG, posé par l'API (nom unique à chaque passage)
    const name = `Majeures L29 ${Date.now()}`;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const created = await page.request.post('/v1/projects/ARI/filters', {
      data: { name, query: 'severity = "majeure"', trackerKey: 'BUG', shared: true },
      headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
    });
    if (!created.ok()) console.log('POST filters :', created.status(), await created.text());
    expect(created.ok()).toBeTruthy();
    const filter = (await created.json()) as { id: string };
    try {
      // index : le tracker BUG du projet ARI mène à sa vue
      await page.goto(`${BASE}p/ARI/trackers`);
      await expectStart(page);
      const link = page.locator('main#content').getByRole('link', { name: /Bugs/ });
      await expect(link).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${BASE}p/ARI/t/BUG/tableau`));
      await expectStart(page);
      // la vue : le bug de démonstration d'ARI est listé
      const grid = page.locator('main#content').getByRole('grid');
      await expect(grid.getByText(/ARI-BUG-\d+/).first()).toBeVisible();
      // bandeau de workflow avec les statuts du tracker
      await expect(page.getByRole('group', { name: 'Workflow' })).toBeVisible();
      // puce depuis ?atql= : la requête envoyée contient le fragment
      const statuses = (await (await page.request.get('/v1/projects/ARI/trackers/BUG')).json()) as {
        statuses: { key: string; name: string }[];
      };
      const first = statuses.statuses[0]!;
      await page.goto(`${BASE}p/ARI/t/BUG/tableau?atql=${encodeURIComponent(`status = "${first.key}"`)}`);
      await expect(page.getByRole('button', { name: `Retirer le filtre État : ${first.name}` })).toBeVisible();
      // ?filtre=<id> : la requête enregistrée s'applique (puce de sévérité)
      await page.goto(`${BASE}p/ARI/t/BUG/tableau?filtre=${filter.id}`);
      await expect(page.getByRole('button', { name: 'Retirer le filtre Sévérité : majeure' })).toBeVisible();
      // une ligne s'ouvre dans le tiroir
      await page.locator('main#content').getByRole('grid').getByText(/ARI-BUG-\d+/).first().click();
      await expect(page).toHaveURL(/ticket=ARI-BUG-\d+/);
      await expect(page.getByRole('complementary', { name: /Détail de ARI-BUG-\d+/ })).toBeVisible();
      expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
      expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    } finally {
      await page.request.delete(`/v1/projects/ARI/filters/${filter.id}`, {
        headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
      });
    }
  });

  test('création contextuelle (N) et transition de masse, relues par l’API (L30)', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    // un ticket créé par l'API pour la transition de masse
    const stamp = Date.now();
    const made = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
      data: { values: { title: `Bug masse L30 ${stamp}`, severity: 'mineure' } },
      headers,
    });
    expect(made.ok(), `POST artifacts : ${made.status()}`).toBeTruthy();
    const massKey = ((await made.json()) as { key: string }).key;
    try {
      await page.goto(`${BASE}p/ARI/t/BUG/tableau`);
      await expectStart(page);
      // — création par N : la cible est le tracker BUG de la page —
      await page.keyboard.press('n');
      const dialog = page.getByRole('dialog', { name: 'Créer un ticket' });
      await expect(dialog).toBeVisible();
      const title = `Bug créé par N L30 ${stamp}`;
      await dialog.getByLabel('Titre').fill(title);
      await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
      const open = page.getByRole('button', { name: /^Ouvrir ARI-BUG-\d+$/ });
      await expect(open).toBeVisible();
      const createdKey = (await open.textContent())!.replace('Ouvrir ', '');
      const read = await page.request.get(`/v1/projects/ARI/artifacts/${createdKey}`);
      expect(read.ok()).toBeTruthy();
      expect(((await read.json()) as { values: { title: string }; status: string }).values.title).toBe(title);
      // le toast ouvre le tiroir
      await open.click();
      await expect(page).toHaveURL(new RegExp(`ticket=${createdKey}`));
      await expect(page.getByRole('complementary', { name: `Détail de ${createdKey}` })).toBeVisible();
      // on referme le tiroir (Retour en arrière) : la sélection de masse agit tiroir fermé
      await page.goBack();
      await expect(page).not.toHaveURL(/ticket=/);
      // — transition de masse sur le ticket de l'API —
      await page.getByRole('checkbox', { name: `Sélectionner ${massKey}` }).click({ force: true });
      const bar = page.getByRole('toolbar', { name: 'Actions sur la sélection' });
      await expect(bar).toBeVisible();
      await page.keyboard.press('t');
      const mass = page.getByRole('dialog', { name: 'Transition du ticket' });
      await expect(mass).toBeVisible();
      await mass.getByRole('button', { name: /Terminer/ }).click();
      await mass.getByRole('button', { name: 'Exécuter' }).click();
      await expect(page.getByText(/passé par « Terminer »/)).toBeVisible();
      await expect.poll(async () => {
        const artifact = await page.request.get(`/v1/projects/ARI/artifacts/${massKey}`);
        return ((await artifact.json()) as { status: string }).status;
      }, 'done').toBe('done');
      // pas de transition inverse « Fini → Ouvert » sur ce tracker : pas de toast « Annuler »
      await expect(page.getByRole('button', { name: 'Annuler' })).toHaveCount(0);
      expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
      expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    } finally {
      // le ticket de masse reste « Fini » (pas de transition inverse dans ce tracker de démo)
      void massKey;
    }
  });
});
