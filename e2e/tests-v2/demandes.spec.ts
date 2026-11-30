import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubDemandes,
  stubPortfolio,
  stubPortfolios,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuille — Demandes et journal d'usage (L58, maquette « Portefeuille » de `design/`, motif M-Synthèse) :
 * la section `/portefeuilles/:clé/demandes` (derrière le module `ppm.demand`, réservée à admin et pmo) liste les
 * demandes du classement `GET …/ranking` (dernière version du modèle) et offre sur les demandes ouvertes
 * « Convertir en projet » (`POST /v1/requests/:ticket/convert` : clé, nom, gabarit facultatif — la demande reste
 * liée au projet créé) et « Refuser » (`POST /v1/requests/:ticket/refuse`, motif obligatoire) ; et sur la page
 * Portefeuilles l'onglet `/portefeuilles?onglet=journal-usage` (réservé à admin et pmo) rend le journal d'usage
 * `GET /v1/portfolios/usage?days=…` — synthèse par route, graphique SVG maison des accès par jour (D-43) et
 * tableau détaillé, avec la fenêtre dans l'adresse (`?jours=7|30|90|365`).
 *
 * En mode `stub`, l'API est simulée (`stubPortfolio` + `stubDemandes`, lectures et écritures consignées) ; en
 * mode `live`, la section est lue et pilotée contre la vraie pile (amorçage API : module `ppm.demand` allumé,
 * portefeuille créé, projet avec un tracker de demandes rattaché, deux demandes créées, l'une convertie et
 * l'autre refusée par l'interface, chaque écriture revérifiée à l'API ; journal d'usage comparé à l'API).
 */

const PAGE = `${BASE}portefeuilles/obs`;

test.describe('Portefeuille — Demandes et journal d’usage : API simulée (L58)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('la section Demandes liste, convertit en projet et refuse — lectures et écritures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubDemandes(page);
    await page.goto(`${PAGE}/demandes`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/ranking');
    await expect(page.getByText('3 demandes · 1 ouverte · 1 convertie · 1 refusée')).toBeVisible();
    const grid = page.getByRole('grid', { name: /Demandes du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(4); // en-tête + 3 demandes
    await expect(grid.getByRole('link', { name: 'SAT1-DEM-0003' })).toHaveAttribute(
      'href',
      '/v2/p/SAT1/a/SAT1-DEM-0003',
    );
    await expect(grid.getByText('ouverte')).toBeVisible();
    await expect(grid.getByText(/convertie · décidée en 12 j/)).toBeVisible();
    await expect(grid.getByText(/refusée · décidée en 30 j/)).toBeVisible();
    // seules les demandes ouvertes offrent les actions
    await expect(grid.getByRole('button', { name: 'Convertir en projet' })).toHaveCount(1);
    await expect(grid.getByRole('button', { name: 'Refuser' })).toHaveCount(1);

    // « Convertir en projet » : clé en minuscules acceptée (mise en capitales), POST consigné
    await grid.getByRole('button', { name: 'Convertir en projet' }).click();
    const convert = page.getByRole('dialog', { name: 'Convertir la demande en projet' });
    await convert.getByLabel('Clé du projet').fill('nova2');
    await convert.getByLabel('Nom du projet').fill('Nouveau segment');
    await convert.getByLabel('Gabarit (facultatif)').fill('spatial-project');
    await convert.getByRole('button', { name: 'Convertir en projet' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/requests/SAT1-DEM-0003/convert');
    await expect(page.getByText('Demande convertie en projet NOVA2.')).toBeVisible();

    // « Refuser » : motif obligatoire, POST consigné
    const grid2 = page.getByRole('grid', { name: /Demandes du portefeuille Observation/ });
    await grid2.getByRole('button', { name: 'Refuser' }).click();
    const refuse = page.getByRole('dialog', { name: 'Refuser la demande' });
    await refuse.getByLabel('Motif du refus').fill('Hors périmètre 2027');
    await refuse.getByRole('button', { name: 'Refuser la demande' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/requests/SAT1-DEM-0003/refuse');
    await expect(page.getByText('Demande refusée.')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('une conversion déjà décidée (409) dit l’échec dans la modale, sans fermer', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubDemandes(page);
    await page.goto(`${PAGE}/demandes`);
    await expectStart(page);
    const grid = page.getByRole('grid', { name: /Demandes du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(4);
    await grid.getByRole('button', { name: 'Convertir en projet' }).click();
    const convert = page.getByRole('dialog', { name: 'Convertir la demande en projet' });
    await convert.getByLabel('Clé du projet').fill('DEJA');
    await convert.getByLabel('Nom du projet').fill('Déjà pris');
    await convert.getByRole('button', { name: 'Convertir en projet' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/requests/SAT1-DEM-0003/convert');
    await expect(convert.getByText(/déjà convertie/)).toBeVisible();
    await expect(convert).toBeVisible(); // la modale reste ouverte
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('un rôle pm ne lit pas la section Demandes : « réservé », zéro appel', async ({ page }) => {
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubDemandes(page);
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          csrf: 'csrf-simule',
          user: {
            id: 'u9',
            username: 'pm.dev',
            name: 'Pierre',
            email: null,
            roles: ['athena-pm', 'athena-team-member'],
            groups: [],
          },
        }),
      }),
    );
    await page.goto(`${PAGE}/demandes`);
    await expectStart(page);
    await expect(page.getByText('Réservé à admin et pmo.')).toBeVisible();
    expect(sim.gets.some((g) => g.includes('/ranking'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('module `ppm.demand` inactif : la note du module, zéro appel', async ({ page }) => {
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubDemandes(page);
    // interrupteur éteint (la dernière route posée gagne)
    await page.route('**/v1/features', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ 'ppm.demand': false }),
      }),
    );
    await page.goto(`${PAGE}/demandes`);
    await expectStart(page);
    await expect(page.getByText(/Le module Demandes est inactif/)).toBeVisible();
    expect(sim.gets.some((g) => g.includes('/ranking'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('`/portefeuilles?onglet=journal-usage` rend le journal d’usage : onglets, synthèse, SVG par jour, tableau, `?jours=` — lectures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const portfolios = await stubPortfolios(page);
    const sim = await stubDemandes(page);
    await page.goto(`${BASE}portefeuilles?onglet=journal-usage`);
    await expectStart(page);

    // deux onglets, l’actif dans l’adresse ; la liste n’est pas lue sur cet onglet
    const tabs = page.getByRole('tablist', { name: 'Onglets de la page Portefeuilles' });
    await expect(tabs.getByRole('tab', { name: 'Portefeuilles' })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: 'Journal d’usage' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/usage?days=30');
    expect(portfolios.gets).not.toContain('GET /v1/portfolios/summary');
    await expect(page.getByText('16 accès journalisés sur les 30 derniers jours')).toBeVisible();
    // synthèse par route nommée (le libellé apparaît aussi dans le tableau)
    await expect(page.getByText('Accès par route')).toBeVisible();
    await expect(page.getByText('Santé du portefeuille').first()).toBeVisible();
    // graphique SVG maison : une barre par jour avec accès (3 jours)
    const chart = page.getByRole('img', { name: /Accès journalisés par jour/ });
    await expect(chart.locator('rect')).toHaveCount(3);
    // tableau détaillé : 6 lignes + en-tête
    const grid = page.getByRole('grid', { name: 'Journal d’usage des 30 derniers jours' });
    await expect(grid.getByRole('row')).toHaveCount(7);
    await expect(grid.getByText('PMO').first()).toBeVisible(); // deux lignes pmo
    await expect(grid.getByText('Export CSV de la santé')).toBeVisible();
    await expect(page.getByText(/Compteurs agrégés par jour, rôle et route/)).toBeVisible();

    // `?jours=90` dans l’adresse → relecture avec days=90
    await page.getByRole('button', { name: 'Fenêtre', exact: false }).click();
    await page.getByRole('option', { name: '90 jours' }).click();
    await expect(page).toHaveURL(/\?onglet=journal-usage&jours=90$/);
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/usage?days=90');
    await expect(
      page.getByRole('grid', { name: 'Journal d’usage des 90 derniers jours' }),
    ).toBeVisible();

    // retour à l’onglet Portefeuilles : la liste est lue, le journal ne l’est plus
    await tabs.getByRole('tab', { name: 'Portefeuilles' }).click();
    await expect(page).toHaveURL(/\/v2\/portefeuilles$/);
    await expect.poll(() => portfolios.gets).toContain('GET /v1/portfolios/summary');
    await expect(page.getByRole('table', { name: 'Portefeuilles' })).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('journal d’usage : un rôle pm voit « réservé », zéro appel', async ({ page }) => {
    const unexpected = await stubApi(page);
    const sim = await stubDemandes(page);
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          csrf: 'csrf-simule',
          user: {
            id: 'u9',
            username: 'pm.dev',
            name: 'Pierre',
            email: null,
            roles: ['athena-pm', 'athena-team-member'],
            groups: [],
          },
        }),
      }),
    );
    await page.goto(`${BASE}portefeuilles?onglet=journal-usage`);
    await expectStart(page);
    await expect(page.getByText('Réservé à admin et pmo.')).toBeVisible();
    expect(sim.gets.some((g) => g.includes('/usage'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Portefeuille — Demandes et journal d’usage : API réelle (L58)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  const KEY = 'l58-e2e';
  // Projets à clé aléatoire par exécution : rien ne supprime un projet côté API, un amorçage relancé ne doit pas
  // retomber sur un 409 (tracker ou projet déjà là d'une exécution précédente).
  const PROJ = `L58${Math.floor(Math.random() * 90 + 10)}`;
  const NEWPROJ = `P58${Math.floor(Math.random() * 90 + 10)}`;

  // Nettoyage de l’amorçage quoi qu’il arrive : le portefeuille est supprimé (ses demandes restent sans portefeuille).
  test.afterEach(async ({ page }) => {
    if (STUB) return;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
  });

  test('la section Demandes est lue contre la vraie pile ; une demande est convertie et une refusée par l’interface, revérifiées à l’API ; le journal d’usage est comparé à l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Amorçage par l’API (admin.dev) : module ppm.demand allumé, portefeuille créé, projet avec un tracker
    // de type « request » créé, deux demandes saisies, projet rattaché au portefeuille.
    const feat = await page.request.put('/v1/admin/features/ppm.demand', {
      data: { enabled: true },
      headers,
    });
    expect(feat.ok(), `PUT feature ppm.demand : ${feat.status()}`).toBeTruthy();
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    const created = await page.request.post('/v1/portfolios', {
      data: { key: KEY, name: 'L58 e2e' },
      headers,
    });
    expect([200, 201, 409], `POST /v1/portfolios : ${created.status()}`).toContain(
      created.status(),
    );
    const proj = await page.request.post('/v1/projects', {
      data: { key: PROJ, name: 'L58 e2e demandes' },
      headers,
    });
    expect([200, 201, 409], `POST /v1/projects : ${proj.status()} ${await proj.text()}`).toContain(
      proj.status(),
    );
    const tracker = await page.request.post(`/v1/projects/${PROJ}/trackers`, {
      data: {
        key: 'DEM',
        name: 'Demandes',
        typeKey: 'request',
        fields: [
          { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
        ],
        statuses: [{ key: 'new', name: 'Nouvelle', category: 'todo' }],
        transitions: [{ name: 'Ouvrir', from: null, to: 'new' }],
      },
      headers,
    });
    expect(
      tracker.ok(),
      `POST trackers : ${tracker.status()} ${await tracker.text()}`,
    ).toBeTruthy();
    const d1 = await page.request.post(`/v1/projects/${PROJ}/trackers/DEM/artifacts`, {
      data: { values: { title: 'Demande convertie L58' } },
      headers,
    });
    expect(d1.ok(), `POST artifacts 1 : ${d1.status()} ${await d1.text()}`).toBeTruthy();
    const d2 = await page.request.post(`/v1/projects/${PROJ}/trackers/DEM/artifacts`, {
      data: { values: { title: 'Demande refusée L58' } },
      headers,
    });
    expect(d2.ok(), `POST artifacts 2 : ${d2.status()} ${await d2.text()}`).toBeTruthy();
    const key1 = ((await d1.json()) as { key: string }).key;
    const key2 = ((await d2.json()) as { key: string }).key;
    const set = await page.request.put(`/v1/portfolios/${KEY}/projects/${PROJ}`, {
      data: {},
      headers,
    });
    expect(set.ok(), `PUT …/projects/${PROJ} : ${set.status()} ${await set.text()}`).toBeTruthy();
    // Le classement ne rend les demandes que si un modèle de scoring est publié (sinon `requests: []`)
    const model = await page.request.post(`/v1/portfolios/${KEY}/scoring-model`, {
      data: {
        criteria: [
          {
            key: 'valeur',
            label: 'Valeur métier',
            weight: 3,
            scaleMin: 0,
            scaleMax: 10,
            direction: 'higher',
          },
        ],
      },
      headers,
    });
    expect(
      model.ok(),
      `POST …/scoring-model : ${model.status()} ${await model.text()}`,
    ).toBeTruthy();

    // La référence de l’API : le classement contient les deux demandes, ouvertes
    const ranking = (await (
      await page.request.get(`/v1/portfolios/${KEY}/ranking`, { headers })
    ).json()) as {
      requests: { key: string; project: string; converted: string | null }[];
    };
    expect(ranking.requests.map((r) => r.key).sort()).toEqual([key1, key2].sort());
    expect(ranking.requests.every((r) => r.converted === null)).toBe(true);

    // Section Demandes : la liste de l’API rendue
    await page.goto(`${BASE}portefeuilles/${KEY}/demandes`);
    await expectStart(page);
    await expect(
      page.getByText('2 demandes · 2 ouvertes · 0 converties · 0 refusées'),
    ).toBeVisible();
    const grid = page.getByRole('grid', { name: /Demandes du portefeuille L58 e2e/ });
    await expect(grid.getByRole('row')).toHaveCount(3); // en-tête + 2 demandes
    await expect(grid.getByRole('link', { name: key1 })).toHaveAttribute(
      'href',
      `/v2/p/${PROJ}/a/${key1}`,
    );

    // Conversion de la première demande par l’interface
    await grid
      .getByRole('row', { name: new RegExp(key1) })
      .getByRole('button', { name: 'Convertir en projet' })
      .click();
    const convert = page.getByRole('dialog', { name: 'Convertir la demande en projet' });
    await convert.getByLabel('Clé du projet').fill(NEWPROJ.toLowerCase()); // mise en capitales par le formulaire
    await convert.getByLabel('Nom du projet').fill('Projet issu de la demande L58');
    await convert.getByRole('button', { name: 'Convertir en projet' }).click();
    await expect(page.getByText(`Demande convertie en projet ${NEWPROJ}.`)).toBeVisible();
    // revérifié à l’API : la demande est convertie, le projet existe
    await expect
      .poll(async () => {
        const r = (await (
          await page.request.get(`/v1/portfolios/${KEY}/ranking`, { headers })
        ).json()) as { requests: { key: string; converted: string | null }[] };
        return r.requests.find((x) => x.key === key1)?.converted;
      })
      .toBe('converted');
    const newProj = await page.request.get('/v1/projects', { headers });
    expect(
      ((await newProj.json()) as { key: string }[]).some((p) => p.key === NEWPROJ),
      'projet créé par la conversion',
    ).toBe(true);

    // Refus de la seconde demande par l’interface, avec motif
    const grid2 = page.getByRole('grid', { name: /Demandes du portefeuille L58 e2e/ });
    await grid2
      .getByRole('row', { name: new RegExp(key2) })
      .getByRole('button', { name: 'Refuser' })
      .click();
    const refuse = page.getByRole('dialog', { name: 'Refuser la demande' });
    await refuse.getByLabel('Motif du refus').fill('Hors périmètre 2027 — refus L58 e2e');
    await refuse.getByRole('button', { name: 'Refuser la demande' }).click();
    await expect(page.getByText('Demande refusée.')).toBeVisible();
    // revérifié à l’API : la demande est refusée
    await expect
      .poll(async () => {
        const r = (await (
          await page.request.get(`/v1/portfolios/${KEY}/ranking`, { headers })
        ).json()) as { requests: { key: string; converted: string | null }[] };
        return r.requests.find((x) => x.key === key2)?.converted;
      })
      .toBe('refused');

    // Journal d’usage : lu contre la vraie pile (les accès de ce parcours sont journalisés) et comparé à l’API
    await page.goto(`${BASE}portefeuilles?onglet=journal-usage`);
    await expectStart(page);
    await expect
      .poll(async () => {
        const r = (await (
          await page.request.get('/v1/portfolios/usage?days=30', { headers })
        ).json()) as { rows: unknown[] };
        return r.rows.length;
      })
      .toBeGreaterThan(0);
    const rows = (
      (await (await page.request.get('/v1/portfolios/usage?days=30', { headers })).json()) as {
        rows: unknown[];
      }
    ).rows;
    const journal = page.getByRole('grid', { name: 'Journal d’usage des 30 derniers jours' });
    await expect(journal.getByRole('row')).toHaveCount(rows.length + 1);
    await expect(page.getByRole('img', { name: /Accès journalisés par jour/ })).toBeVisible();
    // `?jours=7` dans l’adresse
    await page.getByRole('button', { name: 'Fenêtre', exact: false }).click();
    await page.getByRole('option', { name: '7 jours' }).click();
    await expect(page).toHaveURL(/\?onglet=journal-usage&jours=7$/);
    await expect(
      page.getByRole('grid', { name: 'Journal d’usage des 7 derniers jours' }),
    ).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
