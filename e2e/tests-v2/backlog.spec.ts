import { expect, test, type Route } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubBacklog,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Backlog et sprints (L42, motifs M-Colonnes et M-Liste) : `/p/:p/backlog` rend le sprint actif et le backlog ordonné
 * (réordonnancement au clavier — menu Monter/Descendre ou poignée de glisser-déposer — et glisser vers le sprint),
 * le volet des sprints (créer, démarrer, clôturer avec report) ; `/p/:p/sprints/:id` rend le sprint, sa liste de tickets
 * et son burndown.
 *
 * En mode `stub`, l'API est simulée (`stubBacklog`, écritures consignées) ; en mode `live`, le parcours est joué contre la
 * vraie pile : le tracker BUG d'ARI passe en type Tâche par l'API, des tickets sont créés par l'API, et chaque écriture de
 * l'interface est relue par l'API.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const BACKLOG = `${BASE}p/ARI/backlog`;
const SPRINT = `${BASE}p/ARI/sprints/s-active`;
const KEY3 = 'ARI-TASK-0003';
const KEY11 = 'ARI-TASK-0011';

test.describe('Backlog : API simulée (L42)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('page du backlog complète : colonnes, volet des sprints, lien recherche, réordonnancement et ajouts consignés — CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page); // le tiroir, si un ticket est ouvert
    const sim = await stubBacklog(page);
    await page.goto(BACKLOG);
    await expectStart(page);
    // en-tête + entrée du rail « Backlog » visible (écran livré)
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Backlog' }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Backlog' }),
    ).toBeVisible();
    // lien « Voir dans la recherche » (ATQL figée, Core_search)
    await expect(page.getByRole('link', { name: 'Voir dans la recherche' })).toHaveAttribute(
      'href',
      /\/p\/ARI\/recherche\?atql=type%20%3D%20%22task%22%20AND%20category%20!%3D%20done$/,
    );
    // colonne du sprint actif avec ses deux tickets
    const sprintCol = page.getByRole('region', { name: 'Sprint actif · Sprint 14' });
    await expect(sprintCol.getByText(KEY11)).toBeVisible();
    await expect(sprintCol.getByText('2 tickets')).toBeVisible();
    // colonne du backlog, dans l'ordre rendu
    const backlogCol = page.getByRole('region', { name: 'Backlog' });
    await expect(backlogCol.getByText(KEY3)).toBeVisible();
    await expect(backlogCol.getByText('5 pts')).toBeVisible();
    await expect(backlogCol.getByText('3 tickets')).toBeVisible();
    // volet des sprints : trois sprints, états, actions du responsable (compte simulé : admin)
    const panel = page.getByRole('complementary', { name: 'Sprints' });
    await expect(
      panel.getByRole('link', { name: 'Ouvrir le sprint « Sprint 14 »' }),
    ).toHaveAttribute('href', '/v2/p/ARI/sprints/s-active');
    await expect(panel.getByText('Actif')).toBeVisible();
    await expect(panel.getByText('Planifié')).toBeVisible();
    await expect(panel.getByText('Clos')).toBeVisible();

    // — réordonnancement au clavier depuis le menu : « Monter » sur le dernier ticket —
    const card = backlogCol.locator(`[data-backlog-card="ARI-TASK-0002"]`);
    await card.getByRole('button', { name: 'Actions de ARI-TASK-0002' }).click();
    await page.getByRole('menuitem', { name: 'Monter' }).click();
    await expect
      .poll(() => sim.writes.filter((w) => w.url === '/v1/projects/ARI/backlog/rank').length)
      .toBe(1);
    expect(sim.writes.find((w) => w.url === '/v1/projects/ARI/backlog/rank')?.body).toEqual({
      key: 'ARI-TASK-0002',
      after: 'ARI-TASK-0003',
    });
    // toast au passé
    await expect(page.getByText('ARI-TASK-0002 est placé après ARI-TASK-0003.')).toBeVisible();

    // — ajout au sprint actif depuis le menu —
    await backlogCol
      .locator(`[data-backlog-card="${KEY3}"]`)
      .getByRole('button', { name: `Actions de ${KEY3}` })
      .click();
    await page.getByRole('menuitem', { name: 'Ajouter au sprint « Sprint 14 »' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter(
            (w) => w.url === '/v1/projects/ARI/sprints/s-active/items' && w.method === 'POST',
          ).length,
      )
      .toBe(1);
    expect(
      sim.writes.find((w) => w.url === '/v1/projects/ARI/sprints/s-active/items')?.body,
    ).toEqual({ artifact: KEY3 });

    // — retrait du sprint depuis la carte du sprint actif —
    await sprintCol
      .locator(`[data-backlog-card="${KEY11}"]`)
      .getByRole('button', { name: `Actions de ${KEY11}` })
      .click();
    await page.getByRole('menuitem', { name: 'Retirer du sprint' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter(
            (w) =>
              w.method === 'DELETE' && w.url === `/v1/projects/ARI/sprints/s-active/items/${KEY11}`,
          ).length,
      )
      .toBe(1);

    // — glisser-déposer au clavier : poignée, Espace, flèche bas (carte suivante), Espace → réordonnancement —
    const handle = backlogCol.getByRole('button', {
      name: `Déplacer ${KEY3} (poignée de glisser-déposer)`,
    });
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(page.locator('.ath-backlog-card--drag')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    // la cible de dépôt survolée est la carte suivante (ARI-TASK-0001)
    await expect(backlogCol.locator('[data-backlog-card="ARI-TASK-0001"]')).toHaveClass(
      /ath-backlog-card--drop/,
    );
    await page.keyboard.press('Space');
    await expect
      .poll(() => sim.writes.filter((w) => w.url === '/v1/projects/ARI/backlog/rank').length)
      .toBeGreaterThanOrEqual(2);
    expect(
      sim.writes.filter((w) => w.url === '/v1/projects/ARI/backlog/rank').at(-1)?.body,
    ).toEqual({
      key: KEY3,
      after: 'ARI-TASK-0001',
    });

    // — un ticket s'ouvre dans le tiroir (?ticket=) —
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-TASK-0003$/, (route) =>
      json(route, {
        id: 'a3',
        key: KEY3,
        trackerKey: 'TSK',
        status: 'open',
        version: 2,
        values: { title: 'Préparer le banc de test' },
      }),
    );
    await page.route(/\/v1\/projects\/ARI\/trackers\/TSK$/, (route) =>
      json(route, {
        key: 'TSK',
        name: 'Tâches',
        typeKey: 'task',
        fields: [
          {
            id: 'f1',
            key: 'title',
            label: 'Titre',
            type: 'text',
            config: {},
            required: true,
            semanticRole: 'title',
          },
          {
            id: 'f2',
            key: 'estimate',
            label: 'Points',
            type: 'number',
            config: {},
            required: false,
            semanticRole: 'estimate',
          },
        ],
        statuses: [
          { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
          { id: 's2', key: 'done', name: 'Fini', category: 'done', color: 'green' },
        ],
        transitions: [{ id: 't1', name: 'Terminer', fromStatusId: 's1', toStatusId: 's2' }],
        linkTypes: [],
      }),
    );
    await backlogCol
      .getByRole('button', { name: `Ouvrir ${KEY3} : Préparer le banc de test` })
      .click();
    await expect(page).toHaveURL(new RegExp(`ticket=${KEY3}`));
    await expect(page.getByRole('complementary', { name: `Détail de ${KEY3}` })).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('volet des sprints : créer, démarrer, clôturer avec report — écritures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubBacklog(page);
    await page.goto(BACKLOG);
    await expectStart(page);
    const panel = page.getByRole('complementary', { name: 'Sprints' });
    // créer un sprint : modale, nom + dates, POST consigné
    await page.getByRole('button', { name: 'Créer un sprint' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nouveau sprint' });
    await dialog.getByLabel('Nom').fill('Sprint 16');
    const starts = dialog.getByRole('group', { name: 'Début' });
    await starts.getByRole('spinbutton').first().click();
    await page.keyboard.type('08122026');
    const ends = dialog.getByRole('group', { name: 'Fin' });
    await ends.getByRole('spinbutton').first().click();
    await page.keyboard.type('19122026');
    await dialog.getByRole('button', { name: 'Créer le sprint' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/sprints')
            .length,
      )
      .toBe(1);
    expect(sim.writes.find((w) => w.url === '/v1/projects/ARI/sprints')?.body).toEqual({
      name: 'Sprint 16',
      startsOn: '2026-12-08',
      endsOn: '2026-12-19',
    });
    await expect(page.getByText('Le sprint « Sprint 16 » est créé.')).toBeVisible();
    // démarrer « Sprint 15 » (planifié)
    const row15 = panel
      .getByRole('link', { name: 'Ouvrir le sprint « Sprint 15 »' })
      .locator('xpath=ancestor::li[1]');
    await row15.getByRole('button', { name: 'Démarrer' }).click();
    await expect
      .poll(
        () => sim.writes.filter((w) => w.url === '/v1/projects/ARI/sprints/s-next/start').length,
      )
      .toBe(1);
    // clôturer « Sprint 14 » (actif) avec report vers « Sprint 15 »
    const row14 = panel
      .getByRole('link', { name: 'Ouvrir le sprint « Sprint 14 »' })
      .locator('xpath=ancestor::li[1]');
    await row14.getByRole('button', { name: 'Clôturer…' }).click();
    const close = page.getByRole('dialog', { name: 'Clôturer « Sprint 14 »' });
    await close.getByRole('button', { name: /Reporter les tickets non terminés vers/ }).click();
    await page.getByRole('option', { name: /Sprint 15/ }).click();
    await close.getByRole('button', { name: 'Clôturer le sprint' }).click();
    await expect
      .poll(
        () => sim.writes.filter((w) => w.url === '/v1/projects/ARI/sprints/s-active/close').length,
      )
      .toBe(1);
    expect(
      sim.writes.find((w) => w.url === '/v1/projects/ARI/sprints/s-active/close')?.body,
    ).toEqual({
      moveTo: 's-next',
    });
    await expect(
      page.getByText(/Le sprint « Sprint 14 » est clos, 1 ticket non terminé reporté\./),
    ).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('page du sprint : en-tête, tickets, burndown, retrait — CSP propre', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    const sim = await stubBacklog(page);
    await page.goto(SPRINT);
    await expectStart(page);
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Sprint 14' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retour au backlog' })).toHaveAttribute(
      'href',
      '/v2/p/ARI/backlog',
    );
    await expect(page.getByText('Stabiliser le noyau')).toBeVisible();
    await expect(page.getByText('2 sur 10 pts terminés')).toBeVisible();
    // tickets du sprint
    await expect(page.getByText(KEY11)).toBeVisible();
    // burndown lu et tracé en SVG (courbe + légende + vue tableau)
    expect(sim.gets.some((g) => g === 'GET /v1/projects/ARI/sprints/s-active/burndown')).toBe(true);
    await expect(page.getByRole('heading', { name: 'Burndown' })).toBeVisible();
    await expect(page.locator('svg.ath-backlog__burndown-svg')).toBeVisible();
    const legend = page.locator('.ath-backlog__burndown-legend');
    await expect(legend).toContainText('Reste à faire');
    await expect(legend).toContainText('Idéal');
    // vue tableau des mêmes valeurs
    await page.locator('details.ath-backlog__burndown-table summary').click();
    await expect(page.locator('.ath-backlog__burndown-table tbody tr').first()).toContainText('10');
    // retrait d'un ticket depuis la ligne : DELETE consigné
    await page
      .locator('.ath-backlog__ticket-row', { hasText: 'ARI-TASK-0011' })
      .getByRole('button', { name: 'Actions de ARI-TASK-0011' })
      .click();
    await page.getByRole('menuitem', { name: 'Retirer ARI-TASK-0011 du sprint' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter(
            (w) =>
              w.method === 'DELETE' && w.url === `/v1/projects/ARI/sprints/s-active/items/${KEY11}`,
          ).length,
      )
      .toBe(1);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Backlog et sprints : API réelle (L42)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  // Le tracker BUG d'ARI est détaché de tout type dans la graine : on le restore après chaque test pour ne pas
  // polluer les specs suivantes (clavier/ticket/tracker lisent BUG comme tracker de bugs).
  test.afterEach(async ({ page }) => {
    try {
      const session = (await (await page.request.get('/auth/session')).json()) as { csrf?: string };
      if (!session.csrf) return;
      await page.request.patch('/v1/projects/ARI/trackers/BUG/type', {
        data: { typeKey: null },
        headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
      });
    } catch {
      // nettoyage au mieux : la base est recrémée avant chaque série live
    }
  });

  test('réordonnancement, ajout au sprint et retraits relus par l’API sur ARI', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const stamp = Date.now();
    // le tracker BUG d'ARI devient un tracker de type Tâche : ses tickets ouverts entrent au backlog
    const typed = await page.request.patch('/v1/projects/ARI/trackers/BUG/type', {
      data: { typeKey: 'task' },
      headers,
    });
    expect(typed.ok(), `PATCH type : ${typed.status()} ${await typed.text()}`).toBeTruthy();
    const mkBug = async (title: string) => {
      const made = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
        data: { values: { title, severity: 'mineure' } },
        headers,
      });
      expect(made.ok(), `POST artifacts : ${made.status()} ${await made.text()}`).toBeTruthy();
      return ((await made.json()) as { key: string }).key;
    };
    const bugA = await mkBug(`Bug backlog A ${stamp}`);
    const bugB = await mkBug(`Bug backlog B ${stamp}`);
    // un sprint planifié créé par l'API
    const sprint = await page.request.post('/v1/projects/ARI/sprints', {
      data: { name: `Sprint L42 ${stamp}`, startsOn: '2026-11-24', endsOn: '2026-12-19' },
      headers,
    });
    expect(sprint.ok(), `POST sprints : ${sprint.status()} ${await sprint.text()}`).toBeTruthy();
    const sprintId = ((await sprint.json()) as { id: string }).id;

    await page.goto(BACKLOG);
    await expectStart(page);
    const backlogCol = page.getByRole('region', { name: 'Backlog' });
    await expect(backlogCol.getByText(bugA)).toBeVisible();
    await expect(backlogCol.getByText(bugB)).toBeVisible();

    // réordonnancement au clavier : « Monter » sur le second ticket créé, relu par GET /backlog
    const before = (await (await page.request.get('/v1/projects/ARI/backlog')).json()) as {
      items: { key: string }[];
    };
    const at = before.items.findIndex((i) => i.key === bugB);
    expect(at, 'bugB au backlog').toBeGreaterThanOrEqual(0);
    await backlogCol
      .locator(`[data-backlog-card="${bugB}"]`)
      .getByRole('button', { name: `Actions de ${bugB}` })
      .click();
    await page.getByRole('menuitem', { name: 'Monter' }).click();
    await expect
      .poll(async () => {
        const after = (await (await page.request.get('/v1/projects/ARI/backlog')).json()) as {
          items: { key: string }[];
        };
        return after.items.findIndex((i) => i.key === bugB);
      })
      .toBe(at - 1);

    // ajout au sprint depuis le menu « Ajouter au sprint » (le sprint planifié apparaît dans le volet)
    const panel = page.getByRole('complementary', { name: 'Sprints' });
    await expect(
      panel.getByRole('link', { name: `Ouvrir le sprint « Sprint L42 ${stamp} »` }),
    ).toBeVisible();
    await backlogCol
      .locator(`[data-backlog-card="${bugA}"]`)
      .getByRole('button', { name: `Actions de ${bugA}` })
      .click();
    await page.getByRole('menuitem', { name: `Ajouter au sprint « Sprint L42 ${stamp} »` }).click();
    await expect
      .poll(async () => {
        const view = (await (
          await page.request.get(`/v1/projects/ARI/sprints/${sprintId}`)
        ).json()) as { items: { key: string }[] };
        return view.items.some((i) => i.key === bugA);
      })
      .toBe(true);
    // le ticket a quitté le backlog
    await expect
      .poll(async () => {
        const after = (await (await page.request.get('/v1/projects/ARI/backlog')).json()) as {
          items: { key: string }[];
        };
        return after.items.some((i) => i.key === bugA);
      })
      .toBe(false);

    // page du sprint : le ticket y est, le burndown est lu
    await page.goto(`${BASE}p/ARI/sprints/${sprintId}`);
    await expectStart(page);
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: `Sprint L42 ${stamp}` }),
    ).toBeVisible();
    await expect(page.getByText(bugA)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Burndown' })).toBeVisible();
    // retrait depuis la page du sprint : DELETE, le ticket revient au backlog
    await page
      .locator('.ath-backlog__ticket-row', { hasText: bugA })
      .getByRole('button', { name: `Actions de ${bugA}` })
      .click();
    await page.getByRole('menuitem', { name: `Retirer ${bugA} du sprint` }).click();
    await expect
      .poll(async () => {
        const after = (await (await page.request.get('/v1/projects/ARI/backlog')).json()) as {
          items: { key: string }[];
        };
        return after.items.some((i) => i.key === bugA);
      })
      .toBe(true);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('démarrer puis clôturer avec report vers un sprint planifié, relus par l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const stamp = Date.now();
    const typed = await page.request.patch('/v1/projects/ARI/trackers/BUG/type', {
      data: { typeKey: 'task' },
      headers,
    });
    expect(typed.ok()).toBeTruthy();
    const made = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
      data: { values: { title: `Bug sprint L42 ${stamp}`, severity: 'mineure' } },
      headers,
    });
    const bug = ((await made.json()) as { key: string }).key;
    const mkSprint = async (name: string) => {
      const r = await page.request.post('/v1/projects/ARI/sprints', {
        data: { name, startsOn: '2026-11-24', endsOn: '2026-12-19' },
        headers,
      });
      expect(r.ok(), `POST sprints : ${r.status()} ${await r.text()}`).toBeTruthy();
      return ((await r.json()) as { id: string }).id;
    };
    const s1 = await mkSprint(`Sprint L42a ${stamp}`);
    const s2 = await mkSprint(`Sprint L42b ${stamp}`);
    const added = await page.request.post(`/v1/projects/ARI/sprints/${s1}/items`, {
      data: { artifact: bug },
      headers,
    });
    expect(added.ok(), `POST items : ${added.status()} ${await added.text()}`).toBeTruthy();

    // démarrer le sprint 1 depuis le volet du backlog
    await page.goto(BACKLOG);
    await expectStart(page);
    const panel = page.getByRole('complementary', { name: 'Sprints' });
    const row1 = panel
      .getByRole('link', { name: `Ouvrir le sprint « Sprint L42a ${stamp} »` })
      .locator('xpath=ancestor::li[1]');
    await row1.getByRole('button', { name: 'Démarrer' }).click();
    await expect
      .poll(async () => {
        const view = (await (await page.request.get(`/v1/projects/ARI/sprints/${s1}`)).json()) as {
          state: string;
        };
        return view.state;
      })
      .toBe('active');

    // page du sprint actif : burndown présent, puis clôture avec report vers le sprint 2
    await page.goto(`${BASE}p/ARI/sprints/${s1}`);
    await expectStart(page);
    await expect(page.getByRole('heading', { name: 'Burndown' })).toBeVisible();
    await page.getByRole('button', { name: 'Clôturer le sprint…' }).click();
    const dialog = page.getByRole('dialog', { name: `Clôturer « Sprint L42a ${stamp} »` });
    await dialog.getByRole('button', { name: /Reporter les tickets non terminés vers/ }).click();
    await page.getByRole('option', { name: new RegExp(`Sprint L42b ${stamp}`) }).click();
    await dialog.getByRole('button', { name: 'Clôturer le sprint' }).click();
    // relu par l'API : s1 clos, le ticket non terminé est passé à s2
    await expect
      .poll(async () => {
        const view = (await (await page.request.get(`/v1/projects/ARI/sprints/${s1}`)).json()) as {
          state: string;
        };
        return view.state;
      })
      .toBe('closed');
    await expect
      .poll(async () => {
        const view = (await (await page.request.get(`/v1/projects/ARI/sprints/${s2}`)).json()) as {
          items: { key: string }[];
        };
        return view.items.some((i) => i.key === bug);
      })
      .toBe(true);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
