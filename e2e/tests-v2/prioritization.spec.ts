import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubPortfolio,
  stubPrioritization,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuille, sections Dépendances, Objectifs, Scoring, Scénarios et Valeur acquise (L57, maquette
 * « Portefeuille » de `design/`, motif M-Synthèse) : `/portefeuilles/:clé/dependances` (graphe `GET …/dependencies`,
 * matrice et liens, « Ajouter une dépendance » `POST /v1/dependencies` et suppression
 * `DELETE /v1/dependencies/:id` admin/pmo, « Propager un retard » `POST …/dependencies/propagate` en lecture),
 * `/portefeuilles/:clé/objectifs` (flux `GET …/objectives`, création `POST /v1/objectives` et rattachement
 * `POST …/objectives/:key/projects` admin/pmo), `/portefeuilles/:clé/scoring` (modèle versionné et classement
 * `GET …/ranking[?version=]`, `?version=` dans l’adresse, notation `POST …/scores` et publication
 * `POST …/scoring-model` admin/pmo), `/portefeuilles/:clé/scenarios` (liste `GET …/scenarios` et évaluation en
 * lecture seule `?id=` → `GET …/scenarios/:id/evaluate`) et `/portefeuilles/:clé/valeur-acquise`
 * (`GET …/earned-value`). Les quatre dernières sections sont derrière le module `ppm.demand` ; lectures réservées
 * aux rôles de pilotage (admin, pm, pmo, director), valeur acquise réservée à admin, pmo, director, finance.
 *
 * En mode `stub`, l'API est simulée (`stubPortfolio` + `stubPrioritization`, lectures et écritures consignées) ;
 * en mode `live`, les sections sont lues contre la vraie pile (amorçage API : portefeuille créé, projet ARI
 * rattaché, module `ppm.demand` allumé, un objectif créé et rattaché par l'interface, un modèle de scoring publié
 * par l'interface, une propagation calculée) et comparées aux réponses de l'API.
 */

const PAGE = `${BASE}portefeuilles/obs`;
const SCENARIO_ID = '66666666-6666-4666-8666-666666666666';

test.describe('Portefeuille — Dépendances, Objectifs, Scoring, Scénarios, Valeur acquise : API simulée (L57)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('la section Dépendances rend la matrice et les liens, ajoute, supprime et propage — lectures et écritures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubPrioritization(page);
    await page.goto(`${PAGE}/dependances`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/dependencies');
    const nav = page.getByRole('navigation', { name: 'Sections du portefeuille' });
    await expect(nav.getByRole('link', { name: 'Dépendances' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // sous-titre : 3 liens dont 2 critiques ; matrice (en-tête + 3 projets) et liens (en-tête + 3)
    await expect(page.getByText('3 liens · 2 critiques')).toBeVisible();
    const matrix = page.getByRole('grid', { name: /Matrice des dépendances entre 3 projets/ });
    await expect(matrix.getByRole('row')).toHaveCount(4);
    const links = page.getByRole('grid', {
      name: /Liens de dépendance du portefeuille Observation/,
    });
    await expect(links.getByRole('row')).toHaveCount(4);
    await expect(links.getByRole('link', { name: 'SAT1-REQ-0001' })).toHaveAttribute(
      'href',
      '/v2/p/SAT1/a/SAT1-REQ-0001',
    );
    await expect(links.getByText('critique')).toBeVisible();
    await expect(links.getByText('violée')).toBeVisible();

    // « Ajouter une dépendance » (admin en stub) : POST /v1/dependencies consigné
    await page.getByRole('button', { name: 'Ajouter une dépendance' }).click();
    const add = page.getByRole('dialog', { name: 'Ajouter une dépendance' });
    await add.getByLabel('Ticket prédécesseur').fill('SAT1-REQ-0001');
    await add.getByLabel('Ticket successeur').fill('CRY1-REQ-0002');
    await add.getByRole('button', { name: 'Ajouter le lien' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/dependencies');
    await expect(page.getByText('Dépendance ajoutée.')).toBeVisible();

    // « Supprimer » : modale de confirmation puis DELETE consigné
    const linksAgain = page.getByRole('grid', {
      name: /Liens de dépendance du portefeuille Observation/,
    });
    await linksAgain
      .getByRole('button', { name: /Supprimer le lien de / })
      .first()
      .click();
    const remove = page.getByRole('dialog', { name: 'Supprimer la dépendance' });
    await remove.getByRole('button', { name: 'Supprimer' }).click();
    await expect
      .poll(() => sim.writes)
      .toContain(`DELETE /v1/dependencies/aaaaaaa1-0000-4000-8000-000000000001`);
    await expect(page.getByText('Dépendance supprimée.')).toBeVisible();

    // « Propager un retard » : POST …/propagate consigné, impacts rendus dans la modale (lecture seule)
    await page.getByRole('button', { name: 'Propager un retard' }).click();
    const prop = page.getByRole('dialog', { name: 'Propager un retard' });
    await prop.getByLabel('Ticket d’origine').fill('SAT1-REQ-0001');
    await prop.getByLabel('Glissement (jours ouvrés)').fill('5');
    await prop.getByRole('button', { name: 'Calculer la propagation' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/dependencies/propagate');
    await expect(prop.getByText(/Si SAT1-REQ-0001 glisse de 5 j/)).toBeVisible();
    const impacts = prop.getByRole('grid', {
      name: /Impacts si SAT1-REQ-0001 glisse de 5 j : 2 tickets touchés/,
    });
    await expect(impacts.getByRole('row')).toHaveCount(3);
    await expect(impacts.getByRole('link', { name: 'CRY1-REQ-0002' })).toHaveAttribute(
      'href',
      '/v2/p/CRY1/a/CRY1-REQ-0002',
    );
    await expect(prop.getByText(/Calcul en lecture seule/)).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Objectifs rend le flux, crée un objectif et rattache un projet — écritures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubPrioritization(page);
    await page.goto(`${PAGE}/objectifs`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/objectives');
    await expect(
      page.getByText('2 objectifs · 2 projets rattachés · 1 sans objectif'),
    ).toBeVisible();
    await expect(page.getByText('Croissance du segment observation')).toBeVisible();
    const grid = page.getByRole('grid', {
      name: /Rattachements objectifs → projets du portefeuille Observation/,
    });
    await expect(grid.getByRole('row')).toHaveCount(4); // en-tête + 3 rattachements
    await expect(grid.getByRole('link', { name: 'SAT1' })).toHaveAttribute('href', '/v2/p/SAT1');
    await expect(page.getByText('Sans objectif : SOL1')).toBeVisible();

    // « Créer un objectif » : POST /v1/objectives consigné
    await page.getByRole('button', { name: 'Créer un objectif' }).click();
    const create = page.getByRole('dialog', { name: 'Créer un objectif' });
    await create.getByLabel('Clé').fill('e2e-obj');
    await create.getByLabel('Nom').fill('Objectif e2e L57');
    await create.getByRole('button', { name: 'Créer l’objectif' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/objectives');
    await expect(page.getByText('Objectif créé.')).toBeVisible();

    // « Rattacher un projet » : POST …/objectives/:key/projects consigné
    await page.getByRole('button', { name: 'Rattacher un projet' }).click();
    const link = page.getByRole('dialog', { name: 'Rattacher un projet à un objectif' });
    await link.getByRole('button', { name: 'Objectif', exact: false }).click();
    await page.getByRole('option', { name: /croissance/ }).click();
    await link.getByRole('button', { name: 'Projet', exact: false }).click();
    await page.getByRole('option', { name: /SAT1/ }).click();
    await link.getByRole('button', { name: 'Rattacher' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/objectives/croissance/projects');
    await expect(page.getByText('Projet rattaché à l’objectif.')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Scoring rend le modèle versionné et le classement, filtre par version, note et publie — écritures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubPrioritization(page);
    await page.goto(`${PAGE}/scoring`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/ranking');
    await expect(page.getByText('3 demandes classées')).toBeVisible();
    // le modèle version 2 : deux critères avec échelle et direction
    await expect(page.getByText('Modèle de scoring · version 2')).toBeVisible();
    const model = page.getByRole('grid', { name: /Critères du modèle de scoring, version 2/ });
    await expect(model.getByRole('row')).toHaveCount(3);
    await expect(model.getByText('Valeur métier')).toBeVisible();
    await expect(model.getByText('0 à 10')).toBeVisible();
    // le classement : rang, demande en lien, score, complétude, état
    const grid = page.getByRole('grid', {
      name: /Classement des demandes du portefeuille Observation, version 2/,
    });
    await expect(grid.getByRole('row')).toHaveCount(4);
    await expect(grid.getByRole('link', { name: 'SAT1-DEM-0003' })).toHaveAttribute(
      'href',
      '/v2/p/SAT1/a/SAT1-DEM-0003',
    );
    await expect(grid.getByText('86.67')).toBeVisible();
    await expect(grid.getByText('non notée')).toBeVisible();
    await expect(grid.getByText('incomplète')).toBeVisible();
    await expect(grid.getByText(/convertie · décidée en 12 j/)).toBeVisible();
    // l’histogramme SVG maison des demandes notées
    await expect(page.getByRole('img', { name: /Scores des demandes notées/ })).toBeVisible();

    // `?version=1` dans l’adresse → relecture avec version=1
    await page.getByRole('button', { name: 'Version du modèle', exact: false }).click();
    await page.getByRole('option', { name: 'Version 1' }).click();
    await expect(page).toHaveURL(/\?version=1$/);
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/ranking?version=1');
    await expect(page.getByText('Modèle de scoring · version 1')).toBeVisible();

    // « Noter une demande » : POST …/scores consigné
    await page.getByRole('button', { name: 'Noter une demande' }).click();
    const score = page.getByRole('dialog', { name: 'Noter une demande' });
    await score.getByLabel('Demande').fill('SAT1-DEM-0003');
    await score.getByRole('button', { name: 'Critère', exact: false }).click();
    await page.getByRole('option', { name: /Valeur métier/ }).click();
    await score.getByLabel('Valeur', { exact: true }).fill('8');
    await score.getByRole('button', { name: 'Enregistrer la note' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/portfolios/obs/scores');
    await expect(page.getByText('Note enregistrée.')).toBeVisible();

    // « Publier une nouvelle version » : POST …/scoring-model consigné
    await page.getByRole('button', { name: 'Publier une nouvelle version' }).click();
    const publish = page.getByRole('dialog', { name: 'Publier une nouvelle version du modèle' });
    await publish
      .getByLabel(/Une ligne par critère/)
      .fill('valeur;Valeur métier;3;0;10;higher\nrisque;Risque;2;0;5;lower');
    await publish.getByRole('button', { name: 'Publier la version' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/portfolios/obs/scoring-model');
    await expect(page.getByText('Nouvelle version du modèle publiée.')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Scénarios liste et évalue en lecture seule (`?id=`) — lecture consignée', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubPrioritization(page);
    await page.goto(`${PAGE}/scenarios`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/scenarios');
    await expect(page.getByText('2 scénarios')).toBeVisible();
    const grid = page.getByRole('grid', { name: /Scénarios du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(3);
    await expect(grid.getByText('Fournisseur crypto en retard')).toBeVisible();

    // évaluation dans l’adresse : ?id= → GET …/scenarios/:id/evaluate
    await grid.getByRole('button', { name: 'Évaluer' }).first().click();
    await expect(page).toHaveURL(new RegExp(`\\?id=${SCENARIO_ID}$`));
    await expect
      .poll(() => sim.gets)
      .toContain(`GET /v1/portfolios/obs/scenarios/${SCENARIO_ID}/evaluate`);
    await expect(page.getByText('Évaluation de « Fournisseur crypto en retard »')).toBeVisible();
    await expect(page.getByText('glisser CRY1-REQ-0002 de 10 j')).toBeVisible();
    await expect(page.getByText(/Scénario calculé en lecture seule/)).toBeVisible();
    const impacts = page.getByRole('grid', { name: /Impacts du glissement de CRY1-REQ-0002/ });
    await expect(impacts.getByRole('row')).toHaveCount(2);
    await expect(impacts.getByRole('link', { name: 'SOL1-REQ-0004' })).toHaveAttribute(
      'href',
      '/v2/p/SOL1/a/SOL1-REQ-0004',
    );
    await expect(page.getByText(/bord → CRY1, 2027-01 : 83 % → 94 %/)).toBeVisible();
    await expect(page.getByText(/CRY1 : écart .* → .* \(/)).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Valeur acquise rend le tableau et le nuage CPI × SPI — lecture consignée', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubPrioritization(page);
    await page.goto(`${PAGE}/valeur-acquise`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/earned-value');
    await expect(page.getByText('4 projets en exécution')).toBeVisible();
    const grid = page.getByRole('grid', { name: /Valeur acquise du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(5); // en-tête + 4 projets
    await expect(grid.getByRole('link', { name: 'SAT1' })).toHaveAttribute('href', '/v2/p/SAT1');
    await expect(grid.getByText('1.07')).toBeVisible(); // CPI de SAT1
    await expect(grid.getByText('dans les temps, sous le budget')).toBeVisible();
    await expect(grid.getByText('en retard, au-dessus du budget')).toBeVisible();
    await expect(grid.getByText('en retard, sous le budget')).toBeVisible();
    await expect(grid.getByText('indéterminée')).toBeVisible();
    // le nuage CPI × SPI (SVG maison) : 3 points nommés (BSP1 sans CPI exclu)
    const chart = page.getByRole('img', { name: /Nuage CPI/ });
    await expect(chart.locator('text').filter({ hasText: 'SAT1' })).toHaveCount(1);
    await expect(chart.locator('text').filter({ hasText: 'CRY1' })).toHaveCount(1);
    await expect(chart.locator('text').filter({ hasText: 'BSP1' })).toHaveCount(0);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('un rôle finance seul ne lit que la valeur acquise : notes « réservées » ailleurs, zéro appel ; un rôle pm ne lit pas la valeur acquise', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubPrioritization(page);
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          csrf: 'csrf-simule',
          user: {
            id: 'u8',
            username: 'finance.dev',
            name: 'Finance Dev',
            email: null,
            roles: ['athena-finance'],
            groups: [],
          },
        }),
      }),
    );
    for (const section of ['dependances', 'objectifs', 'scoring', 'scenarios']) {
      await page.goto(`${PAGE}/${section}`);
      await expectStart(page);
      await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    }
    // la valeur acquise est lisible par la finance seule
    await page.goto(`${PAGE}/valeur-acquise`);
    await expectStart(page);
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/earned-value');
    await expect(page.getByText('4 projets en exécution')).toBeVisible();
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/dependencies');
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/objectives');
    expect(sim.gets.some((g) => g.startsWith('GET /v1/portfolios/obs/ranking'))).toBe(false);
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/scenarios');
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Portefeuille — Dépendances, Objectifs, Scoring, Scénarios, Valeur acquise : API réelle (L57)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  const KEY = 'l57-e2e';

  // Nettoyage de l’amorçage quoi qu’il arrive : le portefeuille est supprimé (ses objectifs et scénarios avec).
  test.afterEach(async ({ page }) => {
    if (STUB) return;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
  });

  test('les cinq sections sont lues contre la vraie pile et comparées aux réponses de l’API ; un objectif est créé et rattaché, un modèle publié, une propagation calculée par l’interface', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Amorçage par l’API (admin.dev) : module ppm.demand allumé, portefeuille créé, projet ARI rattaché,
    // un ticket créé dans ARI pour la propagation.
    const feat = await page.request.put('/v1/admin/features/ppm.demand', {
      data: { enabled: true },
      headers,
    });
    expect(feat.ok(), `PUT feature ppm.demand : ${feat.status()}`).toBeTruthy();
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    const created = await page.request.post('/v1/portfolios', {
      data: { key: KEY, name: 'L57 e2e' },
      headers,
    });
    expect([200, 201, 409], `POST /v1/portfolios : ${created.status()}`).toContain(
      created.status(),
    );
    const set = await page.request.put(`/v1/portfolios/${KEY}/projects/ARI`, {
      data: {},
      headers,
    });
    expect(set.ok(), `PUT …/projects/ARI : ${set.status()} ${await set.text()}`).toBeTruthy();
    const made = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
      data: { values: { title: 'Ticket L57 e2e', severity: 'mineure' } },
      headers,
    });
    expect(made.ok(), `POST artifacts : ${made.status()} ${await made.text()}`).toBeTruthy();
    const ticket = ((await made.json()) as { key: string }).key;

    // Les références de l’API réelle
    const deps = (await (
      await page.request.get(`/v1/portfolios/${KEY}/dependencies`, { headers })
    ).json()) as { projects: string[]; links: unknown[] };
    const flow = (await (
      await page.request.get(`/v1/portfolios/${KEY}/objectives`, { headers })
    ).json()) as { objectives: unknown[]; links: unknown[]; unlinked: string[] };
    const ranking = (await (
      await page.request.get(`/v1/portfolios/${KEY}/ranking`, { headers })
    ).json()) as { model: { version: number; criteria: unknown[] } | null; requests: unknown[] };
    const scenarios = (await (
      await page.request.get(`/v1/portfolios/${KEY}/scenarios`, { headers })
    ).json()) as unknown[];
    const ev = (await (
      await page.request.get(`/v1/portfolios/${KEY}/earned-value`, { headers })
    ).json()) as { rows: { project: string; quadrant: string }[] };

    // section Dépendances : le graphe de l’API (vide au départ) puis propagation calculée par l’interface
    await page.goto(`${BASE}portefeuilles/${KEY}/dependances`);
    await expectStart(page);
    await expect(
      page.getByText(`${deps.links.length} lien${deps.links.length === 1 ? '' : 's'} · 0 critique`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Propager un retard' }).click();
    const prop = page.getByRole('dialog', { name: 'Propager un retard' });
    await prop.getByLabel('Ticket d’origine').fill(ticket);
    await prop.getByLabel('Glissement (jours ouvrés)').fill('3');
    await prop.getByRole('button', { name: 'Calculer la propagation' }).click();
    await expect(prop.getByText(/Si .* glisse de 3 j/)).toBeVisible();
    await expect(prop.getByText('Aucun impact')).toBeVisible(); // aucun lien de dépendance

    // section Objectifs : le flux de l’API (ARI sans objectif), puis création + rattachement par l’interface
    await page.goto(`${BASE}portefeuilles/${KEY}/objectifs`);
    await expectStart(page);
    await expect(
      page.getByText(
        `${flow.objectives.length} objectif${flow.objectives.length === 1 ? '' : 's'} · ${flow.links.length} projet${flow.links.length === 1 ? '' : 's'} rattaché${flow.links.length === 1 ? '' : 's'} · ${flow.unlinked.length} sans objectif`,
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Créer un objectif' }).click();
    const create = page.getByRole('dialog', { name: 'Créer un objectif' });
    await create.getByLabel('Clé').fill('e2e-l57');
    await create.getByLabel('Nom').fill('Objectif e2e L57');
    await create.getByRole('button', { name: 'Créer l’objectif' }).click();
    await expect(page.getByText('Objectif créé.')).toBeVisible();
    await page.getByRole('button', { name: 'Rattacher un projet' }).click();
    const link = page.getByRole('dialog', { name: 'Rattacher un projet à un objectif' });
    await link.getByRole('button', { name: 'Objectif', exact: false }).click();
    await page.getByRole('option', { name: /e2e-l57/ }).click();
    await link.getByRole('button', { name: 'Projet', exact: false }).click();
    await page.getByRole('option', { name: /ARI/ }).click();
    await link.getByRole('button', { name: 'Rattacher' }).click();
    await expect(page.getByText('Projet rattaché à l’objectif.')).toBeVisible();
    // vérifié à l’API : le lien existe
    await expect
      .poll(async () => {
        const f = (await (
          await page.request.get(`/v1/portfolios/${KEY}/objectives`, { headers })
        ).json()) as { links: { objective: string; project: string }[] };
        return f.links.some((l) => l.objective === 'e2e-l57' && l.project === 'ARI');
      })
      .toBe(true);

    // section Scoring : pas de modèle au départ, puis publication d’une version par l’interface
    await page.goto(`${BASE}portefeuilles/${KEY}/scoring`);
    await expectStart(page);
    if (ranking.model === null)
      await expect(page.getByText(/Aucun modèle de scoring/)).toBeVisible();
    await page.getByRole('button', { name: 'Publier une nouvelle version' }).click();
    const publish = page.getByRole('dialog', { name: 'Publier une nouvelle version du modèle' });
    await publish.getByLabel(/Une ligne par critère/).fill('valeur;Valeur métier;3;0;10;higher');
    await publish.getByRole('button', { name: 'Publier la version' }).click();
    await expect(page.getByText('Nouvelle version du modèle publiée.')).toBeVisible();
    await expect(page.getByText('Modèle de scoring · version 1')).toBeVisible();
    // vérifié à l’API : le modèle version 1 existe avec son critère
    await expect
      .poll(async () => {
        const r = (await (
          await page.request.get(`/v1/portfolios/${KEY}/ranking`, { headers })
        ).json()) as { model: { version: number; criteria: { key: string }[] } | null };
        return r.model?.criteria.some((c) => c.key === 'valeur') ?? false;
      })
      .toBe(true);

    // section Scénarios : la liste de l’API (vide au départ)
    await page.goto(`${BASE}portefeuilles/${KEY}/scenarios`);
    await expectStart(page);
    if (scenarios.length === 0)
      await expect(page.getByText('Aucun scénario pour le moment.')).toBeVisible();
    else await expect(page.getByText(/scénarios$/)).toBeVisible();

    // section Valeur acquise : les lignes de l’API (ARI), quadrants nommés
    await page.goto(`${BASE}portefeuilles/${KEY}/valeur-acquise`);
    await expectStart(page);
    const grid = page.getByRole('grid', {
      name: new RegExp(`Valeur acquise du portefeuille L57 e2e`),
    });
    await expect(grid.getByRole('row')).toHaveCount(ev.rows.length + 1);
    for (const r of ev.rows) {
      await expect(grid.getByRole('link', { name: r.project })).toHaveAttribute(
        'href',
        `/v2/p/${r.project}`,
      );
      await expect(grid.getByText(r.project, { exact: true })).toBeVisible();
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
