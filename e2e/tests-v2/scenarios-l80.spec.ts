import { expect, test, type Route } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubPortfolio,
  stubPrioritization,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuille, section Scénarios : « Créer un scénario » (L80, phase L, admin et pmo). Un nom et des changements
 * (décaler un ticket, réallouer des ETP, écart budgétaire), une phrase d'aperçu, `POST …/scenarios`, puis l'évaluation
 * du scénario créé dans l'adresse (`?id=`). En mode `stub`, l'écriture est consignée ; en mode `live`, la section est lue
 * contre la vraie pile, sans écriture.
 */

const CREATED = '88888888-8888-4888-8888-888888888888';

test.describe('Scénarios L80 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la section est lue contre la vraie pile plus bas.');

  test('créer un scénario à deux changements : aperçu, POST, évaluation ouverte ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubPrioritization(page);
    const writes: string[] = [];
    await page.route(/\/v1\/portfolios\/obs\/scenarios$/, (route: Route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      writes.push(`POST ${route.request().postData()}`);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: CREATED, name: 'Retard fournisseur', changes: [] }),
      });
    });
    await page.goto(`${BASE}portefeuilles/obs/scenarios`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Créer un scénario' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un scénario' });
    await dialog.getByRole('textbox', { name: 'Nom du scénario' }).fill('Retard fournisseur');

    const first = dialog.getByRole('group', { name: 'Changement 1 sur 1' });
    await first.getByRole('textbox', { name: 'Ticket' }).fill('cry1-req-0002');
    await first.getByRole('textbox', { name: 'Décalage (jours)' }).fill('10');

    await dialog.getByRole('button', { name: 'Ajouter un changement' }).click();
    const second = dialog.getByRole('group', { name: 'Changement 2 sur 2' });
    await second.getByRole('button', { name: /Type de changement/ }).click();
    await page.getByRole('option', { name: 'Écart budgétaire' }).click();
    await second.getByRole('button', { name: /Projet/ }).click();
    await page.getByRole('option', { name: 'ARI · Ariane' }).click();
    await second.getByRole('textbox', { name: 'Montant (€)' }).fill('-50000');

    const preview = dialog.getByRole('status');
    await expect(preview).toContainText(
      'Le scénario « Retard fournisseur » est créé avec 2 changements',
    );
    await expect(preview).toContainText('CRY1-REQ-0002 décalé de +10 j');
    await expect(preview).toContainText('le plan officiel ne change pas');
    await atStep(page, 'scenario-creer');
    expect(writes).toEqual([]);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page).toHaveURL(new RegExp(`\\?id=${CREATED}$`));
    await expect
      .poll(() => sim.gets)
      .toContain(`GET /v1/portfolios/obs/scenarios/${CREATED}/evaluate`);
    expect(writes).toEqual([
      'POST {"name":"Retard fournisseur","changes":[{"kind":"shift_ticket","ticket":"CRY1-REQ-0002","shiftDays":10},{"kind":"budget_delta","project":"ARI","amount":-50000}]}',
    ]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Scénarios L80 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');
  const KEY = 'l80-e2e';

  // Nettoyage de l’amorçage quoi qu’il arrive : le portefeuille est supprimé (ses scénarios avec).
  test.afterEach(async ({ page }) => {
    if (STUB) return;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
  });

  test('l’administrateur crée un scénario par l’interface, relu par l’API', async ({ page }) => {
    const csp = await watchCsp(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const feat = await page.request.put('/v1/admin/features/ppm.demand', {
      data: { enabled: true },
      headers,
    });
    expect(feat.ok(), `PUT feature ppm.demand : ${feat.status()}`).toBeTruthy();
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    const created = await page.request.post('/v1/portfolios', {
      data: { key: KEY, name: 'L80 e2e' },
      headers,
    });
    expect(created.ok(), `POST /v1/portfolios : ${created.status()}`).toBeTruthy();

    await page.goto(`${BASE}portefeuilles/${KEY}/scenarios`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Créer un scénario' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un scénario' });
    await dialog.getByRole('textbox', { name: 'Nom du scénario' }).fill('Surcoût ARI');
    const first = dialog.getByRole('group', { name: 'Changement 1 sur 1' });
    await first.getByRole('button', { name: /Type de changement/ }).click();
    await page.getByRole('option', { name: 'Écart budgétaire' }).click();
    await first.getByRole('button', { name: /Projet/ }).click();
    await page.getByRole('option', { name: /^ARI · / }).click();
    await first.getByRole('textbox', { name: 'Montant (€)' }).fill('25000');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page).toHaveURL(/\?id=[0-9a-f-]{36}$/);
    await expect(page.getByText('Évaluation de « Surcoût ARI »')).toBeVisible();

    const list = (await (
      await page.request.get(`/v1/portfolios/${KEY}/scenarios`, { headers })
    ).json()) as { name: string; changeCount: number }[];
    expect(list.map((s) => [s.name, s.changeCount])).toEqual([['Surcoût ARI', 1]]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
  });
});
