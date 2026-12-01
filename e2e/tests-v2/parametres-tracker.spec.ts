import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubTrackerSettings,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Paramètres du tracker, section Champs (L63, phase J) : `/p/:p/parametres/trackers/:tracker?onglet=champs`,
 * atteint depuis la section Trackers des paramètres du projet ; et section Champs partagés du projet
 * (`/p/:p/parametres/champs-partages`) : bibliothèque du projet, copiée dans un tracker à l'ajout d'un champ.
 *
 * Règle de la phase J : chaque modification (ajout, modification, suppression d'un champ ; création, modification,
 * suppression d'un champ partagé) affiche l'aperçu d'impact dans la fenêtre avant le bouton « Valider » — celui de
 * l'API (`GET …/fields/:f/impact`) pour l'administrateur, calculé côté client sinon (B-19, D-58).
 *
 * En mode `stub`, l'API est simulée (`stubTrackerSettings`, lectures et écritures consignées) ; en mode `live`,
 * les pages sont lues contre la vraie pile (amorçage : le projet ARI et son tracker BUG viennent de
 * `global-setup.mjs`) et chaque écriture est revérifiée à l'API, avec nettoyage en fin de test.
 */

const CHAMPS = `${BASE}p/ARI/parametres/trackers/SRS?onglet=champs`;
const STATUTS = `${BASE}p/ARI/parametres/trackers/SRS?onglet=statuts`;
const TRACKERS_SECTION = `${BASE}p/ARI/parametres/trackers`;
const CHAMPS_PARTAGES = `${BASE}p/ARI/parametres/champs-partages`;

test.describe('Paramètres du tracker : API simulée (L63, phase J)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('section Champs : liste des champs, ajout depuis un champ partagé avec aperçu d’impact avant validation (POST consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTrackerSettings(page);
    await page.goto(CHAMPS);
    await expectStart(page);

    // entrée de rail Paramètres, titre de l'écran, navigation des 7 sections (Champs courante)
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link', { name: 'Paramètres' })).toHaveCount(1);
    await expect(
      page
        .locator('main#content')
        .getByRole('heading', { level: 1, name: 'Paramètres du tracker' }),
    ).toBeVisible();
    const sectionNav = page.getByRole('navigation', { name: 'Sections des paramètres du tracker' });
    await expect(sectionNav.getByRole('link', { name: 'Champs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(sectionNav.getByRole('link', { name: 'Statuts' })).toBeVisible();

    // la liste des champs : clé, libellé, type, droits
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/trackers/SRS');
    const table = page.getByRole('grid', { name: 'Champs du tracker SRS' });
    await expect(table).toBeVisible();
    await expect(table.getByText('severity')).toBeVisible();
    await expect(table.getByText('Sévérité')).toBeVisible();
    await expect(table.getByText('select')).toBeVisible();
    await expect(table.getByText(/athena-qa/)).toBeVisible();

    // ajout d'un champ depuis le champ partagé « severity » : aperçu d'impact avant validation, POST consigné
    await page.getByRole('button', { name: 'Ajouter un champ' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter un champ' });
    await expect(dialog.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: /Depuis un champ partagé/ }).click();
    await page
      .getByRole('listbox')
      .getByRole('option', { name: 'Sévérité commune (severity)' })
      .click();
    await dialog.getByRole('textbox', { name: 'Clé' }).fill('sev2');
    await expect(dialog).toContainText('est ajouté au tracker SRS (2 tickets)');
    await expect(dialog).toContainText('Copié du champ partagé « severity »');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/projects/ARI/trackers/SRS/fields');
    await expect(table.getByText('sev2')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('section Champs : modification avec aperçu d’impact de l’API (GET …/impact) avant validation (PATCH consigné), suppression avec purge (DELETE …?purge=true consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTrackerSettings(page);
    await page.goto(CHAMPS);
    await expectStart(page);

    const table = page.getByRole('grid', { name: 'Champs du tracker SRS' });
    const row = table.getByRole('row').filter({ hasText: 'Sévérité' });
    await row.getByRole('button', { name: 'Actions du champ severity' }).click();

    // — modification : l'aperçu de l'API est lu à l'ouverture de la fenêtre —
    await page.getByRole('menuitem', { name: 'Modifier' }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifier le champ severity' });
    await expect(dialog.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
    await expect
      .poll(() => sim.gets)
      .toContain('GET /v1/projects/ARI/trackers/SRS/fields/severity/impact');
    await expect(dialog).toContainText('2 tickets dans le tracker.');
    await expect(dialog).toContainText('1 avec une valeur pour ce champ.');
    await dialog.getByRole('textbox', { name: 'Libellé' }).fill('Gravité');
    await expect(dialog).toContainText('Libellé : « Sévérité » → « Gravité ».');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect
      .poll(() => sim.writes)
      .toContain('PATCH /v1/projects/ARI/trackers/SRS/fields/severity');
    await expect(table.getByText('Gravité')).toBeVisible();

    // — suppression : purge proposée (1 ticket a une valeur), validation bloquée sans purge —
    const row2 = table.getByRole('row').filter({ hasText: 'Gravité' });
    await row2.getByRole('button', { name: 'Actions du champ severity' }).click();
    await page.getByRole('menuitem', { name: 'Supprimer' }).click();
    const alert = page.getByRole('alertdialog', { name: 'Supprimer le champ severity ?' });
    await expect(alert.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
    await expect(alert).toContainText(
      '1 ticket ont une valeur pour ce champ : la purge la retirera de ces tickets',
    );
    await expect(alert.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    await alert.getByText(/Retirer aussi les valeurs/).click();
    await alert.getByRole('button', { name: 'Supprimer' }).click();
    await expect
      .poll(() => sim.writes)
      .toContain('DELETE /v1/projects/ARI/trackers/SRS/fields/severity?purge=true');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('section Statuts non livrée : note de non-livraison ; section Trackers du projet : liste et lien « Configurer »', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubTrackerSettings(page);
    await page.goto(STATUTS);
    await expectStart(page);
    await expect(
      page.getByText('Cette section arrive dans un prochain lot de la nouvelle interface.'),
    ).toBeVisible();

    await page.goto(TRACKERS_SECTION);
    await expectStart(page);
    const table = page.getByRole('grid', { name: 'Trackers du projet ARI' });
    await expect(table).toBeVisible();
    await expect(table.getByText('SRS')).toBeVisible();
    await expect(table.getByRole('link', { name: 'Configurer' })).toHaveAttribute(
      'href',
      '/v2/p/ARI/parametres/trackers/SRS?onglet=champs',
    );
    expect(sim.writes).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('section Champs partagés du projet : liste (projet + organisation), ajout avec aperçu d’impact (PUT consigné), suppression (DELETE consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTrackerSettings(page);
    await page.goto(CHAMPS_PARTAGES);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/shared-fields');
    const table = page.getByRole('grid', {
      name: 'Champs partagés du projet et de l’organisation',
    });
    await expect(table).toBeVisible();
    await expect(table.getByText('severity')).toBeVisible();
    await expect(table.getByText('Sévérité commune')).toBeVisible();
    await expect(table.getByRole('row').filter({ hasText: 'site' })).toContainText('Organisation');

    // ajout d'un champ partagé : aperçu d'impact avant validation, PUT consigné
    await page.getByRole('button', { name: 'Ajouter un champ partagé' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter un champ partagé' });
    await expect(dialog.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Clé' }).fill('priority');
    await dialog.getByRole('textbox', { name: 'Libellé' }).fill('Priorité');
    await dialog.getByRole('button', { name: /Type/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'select', exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Valeurs de la liste' }).fill('P1, P2');
    await expect(dialog).toContainText('est ajouté à la bibliothèque du projet ARI');
    await expect(dialog).toContainText('Les champs déjà copiés dans les trackers ne changent pas');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => sim.writes).toContain('PUT /v1/projects/ARI/shared-fields/priority');
    await expect(
      page
        .getByRole('grid', { name: 'Champs partagés du projet et de l’organisation' })
        .getByText('priority'),
    ).toBeVisible();

    // suppression du champ partagé du projet : confirmation avec aperçu, DELETE consigné
    const row = page
      .getByRole('grid', { name: 'Champs partagés du projet et de l’organisation' })
      .getByRole('row')
      .filter({ hasText: 'priority' });
    await row.getByRole('button', { name: 'Actions du champ partagé priority' }).click();
    await page.getByRole('menuitem', { name: 'Supprimer' }).click();
    const alert = page.getByRole('alertdialog', { name: 'Supprimer le champ partagé priority ?' });
    await expect(alert.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
    await expect(alert).toContainText('est supprimé de la bibliothèque du projet ARI');
    await alert.getByRole('button', { name: 'Supprimer' }).click();
    await expect.poll(() => sim.writes).toContain('DELETE /v1/projects/ARI/shared-fields/priority');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

// — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — —
// Mode live

/** Jeton direct (Keycloak) d'un compte de développement, pour lire l'état à l'API. */
async function tokenOf(
  request: APIRequestContext,
  username: string,
  password: string,
): Promise<string> {
  const response = await request.post(
    'http://localhost:8080/realms/athena/protocol/openid-connect/token',
    {
      form: { grant_type: 'password', client_id: 'athena-dev-cli', username, password },
    },
  );
  expect(response.ok(), `jeton de ${username}`).toBe(true);
  return ((await response.json()) as { access_token: string }).access_token;
}

test.describe('Paramètres du tracker : live sur 3100 (L63)', () => {
  test.skip(STUB, 'Mode stub : le parcours simulé est joué plus haut.');

  test('champs du tracker BUG et champs partagés du projet ARI contre la vraie pile — chaque écriture revérifiée à l’API, nettoyage en fin de test', async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as {
      csrf: string;
      user: { id: string; username: string };
    };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const token = await tokenOf(request, 'admin.dev', 'dev-only-admin');
    const apiHeaders = { Authorization: `Bearer ${token}`, Origin: ORIGIN };

    const fieldsApi = async () =>
      (
        (await (
          await page.request.get('/v1/projects/ARI/trackers/BUG', { headers: apiHeaders })
        ).json()) as { fields: { key: string; label: string; required: boolean }[] }
      ).fields;
    const sharedApi = async () =>
      (await (
        await page.request.get('/v1/projects/ARI/shared-fields', { headers: apiHeaders })
      ).json()) as { key: string; scope: string }[];

    const CHAMPS_LIVE = `${BASE}p/ARI/parametres/trackers/BUG?onglet=champs`;
    try {
      // — section Champs : la page rend les champs lus à l'API (title, severity) —
      await page.goto(CHAMPS_LIVE);
      await expectStart(page);
      const apiFields = await fieldsApi();
      expect(apiFields.map((f) => f.key)).toContain('severity');
      const table = page.getByRole('grid', { name: 'Champs du tracker BUG' });
      await expect(table).toBeVisible();
      for (const f of apiFields) await expect(table).toContainText(f.label);

      // ajout d'un champ depuis la page (aperçu d'impact avant validation), vérifié à l'API
      await page.getByRole('button', { name: 'Ajouter un champ' }).click();
      const dialog = page.getByRole('dialog', { name: 'Ajouter un champ' });
      await expect(dialog.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
      await dialog.getByRole('textbox', { name: 'Clé' }).fill('priority');
      await dialog.getByRole('textbox', { name: 'Libellé' }).fill('Priorité');
      await dialog.getByRole('button', { name: /Type/ }).click();
      await page.getByRole('listbox').getByRole('option', { name: 'select', exact: true }).click();
      await dialog.getByRole('textbox', { name: 'Valeurs de la liste' }).fill('P1, P2');
      await expect(dialog).toContainText('est ajouté au tracker BUG');
      await dialog.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () => (await fieldsApi()).some((f) => f.key === 'priority'))
        .toBe(true);
      await expect(table.getByText('priority')).toBeVisible();

      // modification du champ severity (libellé), aperçu d'impact de l'API lu, vérifiée à l'API
      const row = table.getByRole('row').filter({ hasText: 'Sévérité' });
      await row.getByRole('button', { name: 'Actions du champ severity' }).click();
      await page.getByRole('menuitem', { name: 'Modifier' }).click();
      const edit = page.getByRole('dialog', { name: 'Modifier le champ severity' });
      await expect(edit.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
      await expect(edit).toContainText('1 ticket dans le tracker.');
      await edit.getByRole('textbox', { name: 'Libellé' }).fill('Gravité');
      await edit.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () =>
          (await fieldsApi()).some((f) => f.key === 'severity' && f.label === 'Gravité'),
        )
        .toBe(true);

      // suppression du champ ajouté (aucune valeur : suppression directe), vérifiée à l'API
      const row2 = table.getByRole('row').filter({ hasText: 'Priorité' });
      await row2.getByRole('button', { name: 'Actions du champ priority' }).click();
      await page.getByRole('menuitem', { name: 'Supprimer' }).click();
      const alert = page.getByRole('alertdialog', { name: 'Supprimer le champ priority ?' });
      await expect(alert.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
      await alert.getByRole('button', { name: 'Supprimer' }).click();
      await expect
        .poll(async () => (await fieldsApi()).some((f) => f.key === 'priority'))
        .toBe(false);

      // — section Champs partagés : ajout puis suppression d'un champ du projet, vérifiés à l'API —
      // (la seed e2e n'a aucun champ partagé : la liste est vide au départ, le tableau n'apparaît qu'après l'ajout)
      await page.goto(CHAMPS_PARTAGES);
      await expectStart(page);
      await expect(
        page.getByRole('heading', { level: 2, name: 'Champs partagés' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Ajouter un champ partagé' }).click();
      const add = page.getByRole('dialog', { name: 'Ajouter un champ partagé' });
      await expect(add.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
      await add.getByRole('textbox', { name: 'Clé' }).fill('gravite');
      await add.getByRole('textbox', { name: 'Libellé' }).fill('Gravité commune');
      await add.getByRole('button', { name: /Type/ }).click();
      await page.getByRole('listbox').getByRole('option', { name: 'text', exact: true }).click();
      await expect(add).toContainText('est ajouté à la bibliothèque du projet ARI');
      await add.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () =>
          (await sharedApi()).some((f) => f.key === 'gravite' && f.scope === 'project'),
        )
        .toBe(true);
      const sharedTable = page.getByRole('grid', {
        name: 'Champs partagés du projet et de l’organisation',
      });
      await expect(sharedTable).toBeVisible();
      await expect(sharedTable.getByText('gravite')).toBeVisible();
      const srow = sharedTable.getByRole('row').filter({ hasText: 'gravite' });
      await srow.getByRole('button', { name: 'Actions du champ partagé gravite' }).click();
      await page.getByRole('menuitem', { name: 'Supprimer' }).click();
      const del = page.getByRole('alertdialog', { name: 'Supprimer le champ partagé gravite ?' });
      await expect(del.getByText('Aperçu d’impact', { exact: true })).toBeVisible();
      await del.getByRole('button', { name: 'Supprimer' }).click();
      await expect
        .poll(async () => (await sharedApi()).some((f) => f.key === 'gravite'))
        .toBe(false);
    } finally {
      // nettoyage : champ priority retiré, libellé de severity rendu, champ partagé gravite retiré
      await page.request.delete('/v1/projects/ARI/trackers/BUG/fields/priority?purge=true', {
        headers,
      });
      await page.request.patch('/v1/projects/ARI/trackers/BUG/fields/severity', {
        data: { label: 'Sévérité' },
        headers,
      });
      await page.request.delete('/v1/projects/ARI/shared-fields/gravite', { headers });
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
