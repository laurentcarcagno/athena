import { expect, test } from '@playwright/test';
import {
  BASE,
  STUB,
  expectStart,
  login,
  stubApi,
  stubGantt,
  stubTicketMeta,
  stubTrackerView,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Planning : vues Board et Liste et « Figer une baseline » (L46, planche Planning) — `/p/:p/planning?vue=board|liste`
 * sur le même périmètre que le Gantt (`GET …/schedule`), filtres dans l'adresse (`?q=`, `?filtre=`, `?moi=1`) gardés
 * d'un onglet à l'autre, et la modale « Figer une baseline » (`POST …/baselines`, responsable du projet).
 *
 * En mode `stub`, l'API est simulée (`stubGantt`, lectures et écritures consignées) ; en mode `live`, le parcours est
 * joué contre la vraie pile : un tracker de planification et des tickets datés sont créés par l'API, le Board et la
 * Liste sont comparés à `GET …/schedule`, et `POST …/baselines` est tenté (503 sans dépôt GitLab sur ARI, hors lot).
 */

const PLANNING = `${BASE}p/ARI/planning`;
const BOARD = `${PLANNING}?vue=board`;
const LISTE = `${PLANNING}?vue=liste`;

test.describe('Planning Board/Liste/Figer (L46) : API simulée', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('onglet Board : colonnes par catégorie de statut, cartes, filtres dans l’adresse, tiroir — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page); // le tiroir, si un ticket est ouvert
    await stubTrackerView(page, { project: 'ARI', tracker: 'TASK' }); // la fiche du ticket ouvert dans le tiroir
    const sim = await stubGantt(page);
    await page.goto(BOARD);
    await expectStart(page);
    // onglet Board actif ; lecture du même périmètre que le Gantt
    const tabs = page.getByRole('tablist', { name: 'Vues du planning' });
    await expect(tabs.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true');
    expect(sim.gets).toContain('GET /v1/projects/ARI/schedule');
    // board : une colonne « À faire » (toutes les tâches simulées sont « todo »), cartes avec clé et titre
    const region = page.getByRole('region', { name: 'Board du planning' });
    await expect(region).toBeVisible();
    await expect(region.getByText('À faire')).toBeVisible();
    await expect(region.getByText('ARI-TASK-0108')).toBeVisible();
    await expect(region.getByText('ARI-MS-0004')).toBeVisible();
    // barre de filtres partagée (L46)
    const search = page.getByRole('searchbox', { name: 'Rechercher une tâche (clé ou titre)' });
    await expect(search).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mes tickets' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Figer une baseline' })).toBeVisible();

    // `?q=` : ne garde que la tâche visée (et sa parente dans le périmètre, hors cartes)
    await search.fill('fragments');
    await expect(page).toHaveURL(/[?&]q=fragments/);
    await expect(region.getByText('ARI-TASK-0108')).toBeVisible();
    await expect(region.getByText('ARI-TASK-0131')).toHaveCount(0);

    // `?filtre=jalons` via le sélecteur : adresse + une seule carte (le jalon) — la recherche est vidée d’abord
    await search.fill('');
    await expect(page).not.toHaveURL(/[?&]q=/);
    await page.locator('.ath-planning__select .ath-select__button').click();
    await page.getByRole('option', { name: 'Jalons' }).click();
    await expect(page).toHaveURL(/[?&]filtre=jalons/);
    await expect(region.getByText('ARI-MS-0004')).toBeVisible();
    await expect(region.getByText('ARI-TASK-0108')).toHaveCount(0);

    // « Mes tickets » : `?moi=1`, aucune tâche simulée n’est assignée → message « aucune tâche »
    await page.getByRole('button', { name: 'Mes tickets' }).click();
    await expect(page).toHaveURL(/[?&]moi=1/);
    await expect(page.getByText('Aucune tâche ne correspond aux filtres.')).toBeVisible();
    // réinitialiser retire les filtres de l’adresse
    await page.getByRole('button', { name: 'Réinitialiser les filtres' }).click();
    await expect(page).not.toHaveURL(/[?&](q=|filtre=|moi=1)/);
    await expect(region.getByText('ARI-TASK-0108')).toBeVisible();

    // les onglets portent les filtres dans leur adresse (gardés d’un onglet à l’autre)
    await expect(tabs.getByRole('tab', { name: 'Liste' })).toHaveAttribute('href', /vue=liste$/);

    // un clic sur une carte ouvre le ticket dans le tiroir (?ticket=)
    await region
      .getByRole('button', { name: /Ouvrir ARI-TASK-0108 : Gestion des fragments/ })
      .click();
    await expect(page).toHaveURL(/[?&]ticket=ARI-TASK-0108/);
    await expect(
      page.getByRole('complementary', { name: 'Détail de ARI-TASK-0108' }),
    ).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('onglet Liste : liste dense (en-têtes, lignes du périmètre, hiérarchie), filtres dans l’adresse, tiroir', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    await stubTrackerView(page, { project: 'ARI', tracker: 'TASK' });
    const sim = await stubGantt(page);
    await page.goto(`${PLANNING}?vue=liste&q=fragments`);
    await expectStart(page);
    const tabs = page.getByRole('tablist', { name: 'Vues du planning' });
    await expect(tabs.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
    expect(sim.gets).toContain('GET /v1/projects/ARI/schedule');
    const grid = page.getByRole('grid', { name: 'Tâches du planning' });
    await expect(grid).toBeVisible();
    for (const head of [
      'Clé',
      'Titre',
      'État',
      'Début',
      'Fin',
      'Durée',
      'Marge',
      'Avancement',
      'Restant',
    ])
      await expect(grid.getByText(head, { exact: true })).toBeVisible();
    // `?q=fragments` garde la tâche et sa parente (hiérarchie lisible), pas les autres
    await expect(grid.getByText('ARI-TASK-0108')).toBeVisible();
    await expect(grid.getByText('ARI-TASK-0100')).toBeVisible();
    await expect(grid.getByText('ARI-TASK-0131')).toHaveCount(0);
    await expect(grid.getByText('ARI-MS-0004')).toHaveCount(0);
    // clic sur une ligne : tiroir
    await grid.getByText('ARI-TASK-0108').click();
    await expect(page).toHaveURL(/[?&]ticket=ARI-TASK-0108/);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('« Figer une baseline » : modale, POST …/baselines consigné, `?baseline=` posé, toast ; 409 nom pris et 503 « sans GitLab » repris', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubGantt(page);
    await page.goto(BOARD);
    await expectStart(page);
    await page.getByRole('region', { name: 'Board du planning' }).waitFor();

    // nom invalide : refusé localement, aucun POST
    await page.getByRole('button', { name: 'Figer une baseline' }).click();
    const dialog = page.getByRole('dialog', { name: 'Figer une baseline' });
    await dialog.getByLabel('Nom de la baseline').fill('avec espace');
    await dialog.getByRole('button', { name: 'Figer', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText(/Nom invalide/);
    expect(sim.writes).toEqual([]);

    // nom valide : POST consigné, adresse `?baseline=REVUE-1`, toast, la liste GET reflète la création
    await dialog.getByLabel('Nom de la baseline').fill('REVUE-1');
    await dialog.getByRole('button', { name: 'Figer', exact: true }).click();
    await expect(page).toHaveURL(/[?&]baseline=REVUE-1/);
    expect(sim.writes).toEqual([
      `POST /v1/projects/ARI/baselines ${JSON.stringify({ name: 'REVUE-1' })}`,
    ]);
    await expect(page.getByText(/Baseline « REVUE-1 » figée/)).toBeVisible();
    await page.goto(`${PLANNING}?vue=gantt`); // la vue Gantt relit la liste des baselines
    await expectStart(page);
    const section = page.getByRole('region', { name: 'Diagramme de Gantt' });
    await expect(section).toBeVisible();
    await page.locator('.ath-gantt__select .ath-select__button').first().click();
    await expect(page.getByRole('option', { name: 'Baseline : REVUE-1' })).toBeVisible();

    // 409 : nom déjà pris, message du serveur repris dans la modale
    await page.goto(BOARD);
    await page.getByRole('region', { name: 'Board du planning' }).waitFor();
    await page.getByRole('button', { name: 'Figer une baseline' }).click();
    const dialog2 = page.getByRole('dialog', { name: 'Figer une baseline' });
    await dialog2.getByLabel('Nom de la baseline').fill('CDR');
    await dialog2.getByRole('button', { name: 'Figer', exact: true }).click();
    await expect(dialog2.getByRole('alert')).toContainText('La baseline « CDR » existe déjà.');

    // 503 : « sans GitLab », message repris tel quel
    await dialog2.getByLabel('Nom de la baseline').fill('SansGitLab');
    await dialog2.getByRole('button', { name: 'Figer', exact: true }).click();
    await expect(dialog2.getByRole('alert')).toContainText('Historique GitLab non configuré.');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // les 409/503 volontaires sont journalisés par le navigateur : filtrés, comme le 404 de baseline de L44
    expect(
      errors.filter((e) => !/\/baselines/.test(e)),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});

test.describe('Planning Board/Liste/Figer (L46) : API réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('Board et Liste relus contre `GET …/schedule`, filtres dans l’adresse ; POST …/baselines tenté (503 sans dépôt GitLab sur ARI, hors lot)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = {
      'X-CSRF-Token': session.csrf,
      Origin: `http://localhost:${process.env['E2E_V2_PORT'] ?? '3000'}`,
    };
    const stamp = Date.now();

    // un tracker de planification et trois tickets datés (deux tâches, un jalon), créés par l'API
    const tracker = await page.request.post('/v1/projects/ARI/trackers', {
      data: {
        key: 'P46',
        name: `Planification L46 ${stamp}`,
        fields: [
          { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
          { key: 'start', label: 'Début', type: 'date', semanticRole: 'start_date' },
          { key: 'due', label: 'Échéance', type: 'date', semanticRole: 'due_date' },
        ],
        statuses: [
          { key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
          { key: 'done', name: 'Fini', category: 'done', color: 'green' },
        ],
        transitions: [{ name: 'Terminer', from: 'open', to: 'done' }],
      },
      headers,
    });
    expect(
      tracker.ok(),
      `POST trackers : ${tracker.status()} ${await tracker.text()}`,
    ).toBeTruthy();
    const keys: string[] = [];
    for (const [title, start, due] of [
      [`Concevoir L46 ${stamp}`, '2026-12-01', '2026-12-08'],
      [`Réaliser L46 ${stamp}`, '2026-12-09', '2026-12-16'],
      [`Jalon L46 ${stamp}`, null, '2026-12-18'],
    ] as const) {
      const made = await page.request.post('/v1/projects/ARI/trackers/P46/artifacts', {
        data: { values: { title, ...(start === null ? {} : { start }), due } },
        headers,
      });
      expect(made.ok(), `POST artifacts : ${made.status()} ${await made.text()}`).toBeTruthy();
      keys.push(((await made.json()) as { key: string }).key);
    }

    // la référence : GET …/schedule par l'API
    const reference = (await (await page.request.get('/v1/projects/ARI/schedule')).json()) as {
      tasks: { key: string; milestone: boolean; scheduled: boolean }[];
    };
    const planned = reference.tasks.filter((t) => t.scheduled);
    expect(planned.map((t) => t.key)).toEqual(expect.arrayContaining(keys));

    // — Board : colonnes par catégorie, cartes du périmètre —
    await page.goto(BOARD);
    await expectStart(page);
    const tabs = page.getByRole('tablist', { name: 'Vues du planning' });
    await expect(tabs.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true');
    const region = page.getByRole('region', { name: 'Board du planning' });
    await expect(region).toBeVisible();
    for (const key of keys) await expect(region.getByText(key)).toBeVisible();

    // — Liste avec `?filtre=jalons` : seul le jalon est listé —
    await page.goto(`${PLANNING}?vue=liste&filtre=jalons`);
    await expectStart(page);
    const grid = page.getByRole('grid', { name: 'Tâches du planning' });
    await expect(grid).toBeVisible();
    await expect(grid.getByText(keys[2]!)).toBeVisible();
    await expect(grid.getByText(keys[0]!)).toHaveCount(0);
    await expect(grid.getByText(keys[1]!)).toHaveCount(0);

    // — « Figer une baseline » : POST …/baselines — 503 sans dépôt GitLab sur ARI (hors lot), sinon la baseline est créée et comparée —
    await page.goto(BOARD);
    await expectStart(page);
    await page.getByRole('region', { name: 'Board du planning' }).waitFor();
    const name = `L46-${stamp}`;
    await page.getByRole('button', { name: 'Figer une baseline' }).click();
    const dialog = page.getByRole('dialog', { name: 'Figer une baseline' });
    await dialog.getByLabel('Nom de la baseline').fill(name);
    await dialog.getByRole('button', { name: 'Figer', exact: true }).click();
    const created = await page
      .waitForURL(new RegExp(`[?&]baseline=${name}`), { timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    if (created) {
      // l’infra GitLab de dev est saine : la baseline est listée par Planning_baselines
      const choices = (await (
        await page.request.get('/v1/projects/ARI/schedule/baselines')
      ).json()) as { name: string }[];
      expect(choices.some((b) => b.name === name)).toBe(true);
    } else {
      // 503 attendu sur ARI (pas de dépôt GitLab) : le message du serveur est repris dans la modale
      await expect(dialog.getByRole('alert').first()).toContainText(/GitLab|existe déjà/);
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // le 503 volontaire de POST …/baselines est journalisé par le navigateur : filtré, comme le 503 /code-repos (hors lot)
    expect(
      errors.filter((e) => !/\/baselines/.test(e)),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});
