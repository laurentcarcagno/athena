import { expect, test, type Page, type Route } from '@playwright/test';
import {
  BASE,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubPortfolio,
  stubPortfolios,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuilles, gestion et rattachement des projets (L79, phase L) : « Créer un portefeuille » sur la liste,
 * « Modifier » et « Supprimer le portefeuille » dans l'en-tête, « Gérer les projets » dans la section Santé (rattacher,
 * forcer une santé avec une note, retirer). En mode `stub`, les écritures sont consignées ; en mode `live`, la page est
 * lue contre la vraie pile, sans écriture.
 */

/** Les écritures du lot sur `/v1/portfolios…` (après `stubPortfolio`) ; les lectures passent aux routes posées avant. */
async function stubWrites(page: Page): Promise<string[]> {
  const writes: string[] = [];
  await page.route(/\/v1\/portfolios(\/[^/?]+(\/projects\/[^/?]+)?)?$/, (route: Route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fallback();
    const path = new URL(request.url()).pathname;
    const body = request.postData();
    writes.push(`${request.method()} ${path}${body ? ` ${body}` : ''}`);
    if (request.method() === 'DELETE') return route.fulfill({ status: 204 });
    return route.fulfill({
      status: request.method() === 'POST' ? 201 : 200,
      contentType: 'application/json',
      body: '{}',
    });
  });
  return writes;
}

test.describe('Portefeuilles L79 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la page est lue contre la vraie pile plus bas.');

  test('créer un portefeuille : clé mise en forme, aperçu, POST, page du portefeuille ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolios(page);
    await stubPortfolio(page, 'sol');
    const writes = await stubWrites(page);
    await page.goto(`${BASE}portefeuilles`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Créer un portefeuille' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un portefeuille' });
    await dialog.getByRole('textbox', { name: 'Clé' }).fill('Sol');
    await dialog.getByRole('textbox', { name: 'Nom' }).fill('Segment sol');
    await expect(dialog.getByRole('status')).toContainText(
      'Le portefeuille « Segment sol » (sol) est créé, sans projet',
    );
    await atStep(page, 'portefeuille-creer');
    expect(writes).toEqual([]);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page).toHaveURL(/\/portefeuilles\/sol$/);
    expect(writes).toEqual(['POST /v1/portfolios {"key":"sol","name":"Segment sol","owner":null}']);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('gérer les projets : rattacher, forcer une santé avec une note ; supprimer le portefeuille', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    await stubPortfolios(page);
    const writes = await stubWrites(page);
    await page.goto(`${BASE}portefeuilles/obs`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Gérer les projets' }).click();
    const dialog = page.getByRole('dialog', { name: 'Projets du portefeuille Observation' });
    await dialog.getByRole('button', { name: 'Ajouter un projet' }).click();
    const attach = page.getByRole('dialog', { name: 'Ajouter un projet au portefeuille' });
    await attach.getByRole('button', { name: /Projet/ }).click();
    await page.getByRole('option', { name: 'ARI · Ariane' }).click();
    await expect(attach.getByRole('status')).toHaveText(
      'ARI rejoint le portefeuille comme projet de livraison.',
    );
    await atStep(page, 'portefeuille-ajouter-projet');
    await attach.getByRole('button', { name: 'Valider' }).click();
    await expect(attach).toBeHidden();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Modifier la santé de SAT1' }).click();
    const override = page.getByRole('dialog', { name: 'Santé de SAT1 dans le portefeuille' });
    await override.getByRole('button', { name: /Santé/ }).click();
    await page.getByRole('option', { name: 'Forcée : en difficulté' }).click();
    await override.getByRole('textbox', { name: 'Note' }).fill('Retard fournisseur');
    await atStep(page, 'portefeuille-sante-forcee');
    await override.getByRole('button', { name: 'Valider' }).click();
    await expect(override).toBeHidden();
    await dialog.getByRole('button', { name: 'Fermer' }).last().click();
    await page.getByRole('button', { name: 'Supprimer le portefeuille' }).click();
    const confirm = page.getByRole('alertdialog', {
      name: 'Supprimer le portefeuille Observation ?',
    });
    await expect(confirm).toContainText('5 projets sont détachés');
    await confirm.getByRole('button', { name: 'Supprimer le portefeuille' }).click();
    await expect(page).toHaveURL(/\/portefeuilles$/);
    expect(writes).toEqual([
      'PUT /v1/portfolios/obs/projects/ARI {"kind":"delivery"}',
      'PUT /v1/portfolios/obs/projects/SAT1 {"health":"critical","note":"Retard fournisseur"}',
      'DELETE /v1/portfolios/obs',
    ]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Portefeuilles L79 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('l’administrateur voit « Créer un portefeuille » sur la liste', async ({ page }) => {
    const csp = await watchCsp(page);
    await login(page, `${BASE}portefeuilles`);
    await expectStart(page);
    await expect(page.getByRole('button', { name: 'Créer un portefeuille' })).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
  });
});
