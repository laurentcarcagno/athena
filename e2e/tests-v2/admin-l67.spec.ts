import { expect, test } from '@playwright/test';
import {
  BASE,
  STUB,
  expectStart,
  login,
  stubApi,
  stubL67Admin,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Administration, première partie (L67, phase J) : les six sections d'organisation de `/admin/:s` — types de
 * tracker, gabarits de tracker, gabarits de projet versionnés (publication, export, import, aperçu, montée de
 * version), types de lien, règles de couverture, champs partagés de l'organisation — liste (M-Liste) et
 * écritures avec aperçu d'impact avant « Valider » (règle de la phase J, calculé côté client sauf montée de
 * version où l'API fournit le rapport).
 *
 * En mode `stub`, l'API est simulée (`stubL67Admin`) et les écritures consignées ; en mode `live`, les listes
 * sont lues contre la vraie pile et une règle de couverture est créée par l'interface, relue par l'API, puis
 * supprimée.
 */

const TYPES = `${BASE}admin/types-de-tracker`;
const TTEMPLATES = `${BASE}admin/gabarits-de-tracker`;
const PTEMPLATES = `${BASE}admin/gabarits-de-projet`;
const LINKS = `${BASE}admin/types-de-lien`;
const COVERAGE = `${BASE}admin/regles-de-couverture`;
const SHARED = `${BASE}admin/champs-partages`;

async function openRowMenu(
  page: import('@playwright/test').Page,
  btn: import('@playwright/test').Locator,
) {
  await btn.click();
  await expect(page.getByRole('menu')).toBeVisible();
}

test.describe('Administration L67 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('types de tracker : liste, création avec aperçu avant Valider (POST consigné), suppression (DELETE consigné) — CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL67Admin(page);
    await page.goto(TYPES);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Sections de l’administration' });
    await expect(
      nav.getByRole('link', { name: 'Types de tracker', current: 'page' }),
    ).toBeVisible();
    const table = page.getByRole('grid', { name: 'Types de tracker' });
    await expect(table).toBeVisible();
    await expect(table.getByText('bug', { exact: true })).toBeVisible();
    await expect(table.getByText('Livré')).toBeVisible();
    await expect(table.getByText('Organisation')).toBeVisible();
    expect(calls.gets).toContain('GET /v1/tracker-types');

    // création : aperçu d'impact avant le bouton Valider
    await page.getByRole('button', { name: 'Créer un type' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un type de tracker' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog.getByText('Renseignez le formulaire pour voir l’aperçu.')).toBeVisible();
    await dialog.getByLabel('Clé', { exact: true }).fill('type-e2e');
    await dialog.getByLabel('Nom', { exact: true }).fill('Type e2e');
    await expect(dialog.getByText(/Le type type-e2e « Type e2e » est créé/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('« type-e2e » créé.')).toBeVisible();
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/tracker-types');
    expect(post?.body).toMatchObject({ key: 'type-e2e', name: 'Type e2e' });

    // suppression avec aperçu dans une fenêtre alertdialog
    const row = table.getByRole('row', { name: /mon-type/ });
    await openRowMenu(page, row.getByRole('button', { name: /mon-type/ }));
    await page.getByRole('menuitem', { name: 'Supprimer mon-type' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Supprimer le type mon-type' });
    await expect(confirm.getByText('Aperçu d’impact')).toBeVisible();
    await confirm.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByText('« mon-type » supprimé.')).toBeVisible();
    expect(
      calls.writes.some((w) => w.method === 'DELETE' && w.url === '/v1/tracker-types/mon-type'),
    ).toBe(true);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('gabarits de tracker : création depuis un tracker de projet (POST fromTracker consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL67Admin(page);
    await page.goto(TTEMPLATES);
    await expectStart(page);
    const table = page.getByRole('grid', { name: 'Gabarits de tracker' });
    await expect(table).toBeVisible();
    await expect(table.getByText('BUG', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Créer un gabarit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un gabarit de tracker' });
    await dialog.getByLabel('Clé', { exact: true }).fill('gab-e2e');
    await dialog.getByLabel('Nom', { exact: true }).fill('Gabarit e2e');
    await dialog.getByRole('button', { name: /Projet/ }).click();
    await page.getByRole('option', { name: /Ariane/ }).click();
    await dialog.getByRole('button', { name: /Tracker du projet/ }).click();
    await page.getByRole('option', { name: /Anomalies/ }).click();
    await expect(dialog.getByText(/Le gabarit gab-e2e reprend le tracker BUG/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('« gab-e2e » créé.')).toBeVisible();
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/tracker-templates');
    expect(post?.body).toMatchObject({
      key: 'gab-e2e',
      fromTracker: { project: 'ARI', tracker: 'BUG' },
    });
    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('gabarits de projet : publication avec aperçu (POST consigné), versions, aperçu résolu, import YAML', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL67Admin(page);
    await page.goto(PTEMPLATES);
    await expectStart(page);
    const table = page.getByRole('grid', { name: 'Gabarits de projet' });
    await expect(table).toBeVisible();
    await expect(table.getByText('qualite', { exact: true })).toBeVisible();
    await expect(table.getByText('2.0', { exact: true })).toBeVisible();
    await expect(table.getByText('Publié')).toBeVisible();
    await expect(table.getByText('Brouillon')).toBeVisible();

    // publication de « mon-gabarit » : aperçu (version 1.0 figée) avant Valider
    const row = table.getByRole('row', { name: /mon-gabarit/ });
    await openRowMenu(page, row.getByRole('button', { name: /mon-gabarit/ }));
    await page.getByRole('menuitem', { name: 'Publier une version' }).click();
    const publish = page.getByRole('dialog', { name: 'Publier une version de mon-gabarit' });
    await expect(publish.getByText(/La version 1\.0 de mon-gabarit est figée/)).toBeVisible();
    await publish.getByRole('button', { name: 'Publier' }).click();
    await expect(page.getByText('Version 1.0 de « mon-gabarit » publiée.')).toBeVisible();
    expect(
      calls.writes.some(
        (w) => w.method === 'POST' && w.url === '/v1/project-templates/mon-gabarit/publish',
      ),
    ).toBe(true);

    // versions publiées de « qualite »
    const rowQ = table.getByRole('row', { name: /qualite/ });
    await openRowMenu(page, rowQ.getByRole('button', { name: /qualite/ }));
    await page.getByRole('menuitem', { name: 'Versions publiées' }).click();
    const versions = page.getByRole('dialog', { name: 'Versions publiées de qualite' });
    await expect(versions.getByText('1.0')).toBeVisible();
    await expect(versions.getByText('2.0')).toBeVisible();
    await page.keyboard.press('Escape');

    // aperçu résolu
    await openRowMenu(page, rowQ.getByRole('button', { name: /qualite/ }));
    await page.getByRole('menuitem', { name: 'Aperçu résolu' }).click();
    const resolved = page.getByRole('dialog', { name: 'Aperçu résolu de qualite' });
    await expect(resolved.getByText('REQ')).toBeVisible();
    await page.keyboard.press('Escape');

    // import YAML avec aperçu (taille) avant Valider
    await page.getByRole('button', { name: 'Importer un YAML' }).click();
    const imp = page.getByRole('dialog', { name: 'Importer un gabarit en YAML' });
    await imp.getByLabel('Contenu YAML').fill('key: importe\nname: Importé\n');
    await expect(imp.getByText(/caractères à importer/)).toBeVisible();
    await imp.getByRole('button', { name: 'Importer' }).click();
    await expect(page.getByText('Gabarit « importe » créé depuis le YAML.')).toBeVisible();
    expect(
      calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/project-templates/import'),
    ).toBe(true);

    // montée de version du projet ARI (?projet=ARI) : rapport d'impact de l'API avant « Appliquer »
    await page.goto(`${PTEMPLATES}?projet=ARI`);
    await expect(page.getByText('Gabarit qualite, version épinglée 1.0.')).toBeVisible();
    await page.getByRole('button', { name: 'Aperçu de la montée de version' }).click();
    const report = page.getByRole('dialog', { name: 'Rapport d’impact : 1.0 → 2.0' });
    await expect(report.getByText(/1 tracker modifié, 3 tickets concernés/)).toBeVisible();
    await expect(report.getByText(/Règles ajoutées : req-couverte/)).toBeVisible();
    await report.getByRole('button', { name: 'Appliquer la montée de version' }).click();
    await expect(page.getByText('Montée de version appliquée : version 2.0.')).toBeVisible();
    expect(
      calls.writes.some(
        (w) => w.method === 'POST' && w.url === `/v1/projects/ARI/template/upgrade`,
      ),
    ).toBe(true);
    expect(
      calls.writes.some(
        (w) => w.method === 'POST' && w.url === `/v1/projects/ARI/template/upgrade-preview`,
      ),
    ).toBe(true);

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('types de lien, règles de couverture, champs partagés : listes et créations avec aperçu (POST/PUT consignés)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL67Admin(page);

    await page.goto(LINKS);
    await expectStart(page);
    const links = page.getByRole('grid', { name: 'Types de lien' });
    await expect(links.getByText('blocks', { exact: true })).toBeVisible();
    await expect(links.getByText('bug → task')).toBeVisible();
    await page.getByRole('button', { name: 'Créer un type de lien' }).click();
    const ld = page.getByRole('dialog', { name: 'Créer un type de lien' });
    await ld.getByLabel('Clé', { exact: true }).fill('relates_e2e');
    await ld.getByLabel('Libellé aller').fill('relie');
    await ld.getByLabel('Libellé retour').fill('est relié à');
    await expect(
      ld.getByText(/Le type relates_e2e « relie \/ est relié à » est créé/),
    ).toBeVisible();
    await ld.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('« relates_e2e » créé.')).toBeVisible();
    expect(calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/link-types')).toBe(true);

    await page.goto(COVERAGE);
    const coverage = page.getByRole('grid', { name: 'Règles de couverture' });
    await expect(coverage.getByText('req-couverte', { exact: true })).toBeVisible();
    await expect(coverage.getByText('90 % / 50 %')).toBeVisible();
    await page.getByRole('button', { name: 'Créer une règle' }).click();
    const cd = page.getByRole('dialog', { name: 'Créer une règle de couverture' });
    await cd.getByLabel('Clé', { exact: true }).fill('regle-e2e');
    await cd.getByLabel('Nom', { exact: true }).fill('Règle e2e');
    await cd.getByLabel('Tracker visé (clé en majuscules, ex. REQ)').fill('BUG');
    await cd.getByRole('button', { name: /Type de lien/ }).click();
    await page.getByRole('option', { name: /bloque/ }).click();
    await expect(
      cd.getByText(/La règle regle-e2e exigera 1 lien de type blocks sur BUG/),
    ).toBeVisible();
    await cd.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('« regle-e2e » créé.')).toBeVisible();
    const postRule = calls.writes.find(
      (w) => w.method === 'POST' && w.url === '/v1/coverage-rules',
    );
    expect(postRule?.body).toMatchObject({
      key: 'regle-e2e',
      fromTracker: 'BUG',
      linkType: 'blocks',
    });

    await page.goto(SHARED);
    const shared = page.getByRole('grid', { name: 'Champs partagés de l’organisation' });
    await expect(shared.getByText('priorite', { exact: true })).toBeVisible();
    await expect(shared.getByText('haute, basse')).toBeVisible();
    await page.getByRole('button', { name: 'Créer un champ' }).click();
    const sd = page.getByRole('dialog', { name: 'Créer un champ partagé' });
    await sd.getByLabel('Clé', { exact: true }).fill('site_e2e');
    await sd.getByLabel('Libellé').fill('Site e2e');
    await expect(
      sd.getByText(/Le champ partagé site_e2e « Site e2e » \(text\) est créé/),
    ).toBeVisible();
    await sd.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('« site_e2e » créé.')).toBeVisible();
    expect(
      calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/shared-fields/site_e2e'),
    ).toBe(true);

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });
});

test.describe('Administration L67 : live', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('listes lues contre la vraie pile ; une règle de couverture créée par l’interface, relue par l’API, puis supprimée', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, COVERAGE);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Règles de couverture' }),
    ).toBeVisible();
    // la liste de l'organisation est servie par l'API (éventuellement vide à l'amorçage)
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf };
    const before = (await (await page.request.get('/v1/coverage-rules', { headers })).json()) as {
      key: string;
    }[];
    expect(Array.isArray(before)).toBe(true);

    // création par l'interface, avec aperçu d'impact avant Valider
    await page.getByRole('button', { name: 'Créer une règle' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer une règle de couverture' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await dialog.getByLabel('Clé', { exact: true }).fill('e2e-l67');
    await dialog.getByLabel('Nom', { exact: true }).fill('Règle e2e L67');
    await dialog.getByLabel('Tracker visé (clé en majuscules, ex. REQ)').fill('BUG');
    await dialog.getByRole('button', { name: /Type de lien/ }).click();
    await page.getByRole('option', { name: /bloque/ }).click();
    await expect(
      dialog.getByText(/La règle e2e-l67 exigera 1 lien de type blocks sur BUG/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('« e2e-l67 » créé.')).toBeVisible();
    const after = (await (await page.request.get('/v1/coverage-rules', { headers })).json()) as {
      key: string;
      name: string;
    }[];
    expect(after.some((r) => r.key === 'e2e-l67' && r.name === 'Règle e2e L67')).toBe(true);

    // suppression par l'interface, relue par l'API
    const table = page.getByRole('grid', { name: 'Règles de couverture' });
    await expect(table).toBeVisible();
    const row = table.getByRole('row', { name: /e2e-l67/ });
    await openRowMenu(page, row.getByRole('button', { name: /e2e-l67/ }));
    await page.getByRole('menuitem', { name: 'Supprimer e2e-l67' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Supprimer la règle e2e-l67' });
    await confirm.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByText('« e2e-l67 » supprimé.')).toBeVisible();
    const afterDelete = (await (
      await page.request.get('/v1/coverage-rules', { headers })
    ).json()) as {
      key: string;
    }[];
    expect(afterDelete.some((r) => r.key === 'e2e-l67')).toBe(false);

    // les autres sections se lisent contre la vraie pile
    for (const [address, label] of [
      [TYPES, 'Types de tracker'],
      [TTEMPLATES, 'Gabarits de tracker'],
      [PTEMPLATES, 'Gabarits de projet'],
      [LINKS, 'Types de lien'],
      [SHARED, 'Champs partagés'],
    ] as const) {
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 2, name: label })).toBeVisible();
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
