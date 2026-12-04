import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubFinance,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Finances, première partie (L60, phase I, motif M-Temps et R9) : `/finances` (module `ppm.finance`, garde de
 * route existante : rôles admin, pm, pmo, director, finance) a trois onglets dans l'adresse — `?onglet=categories`
 * (défaut : `GET /v1/finance/categories`, création/modification par `PUT`), `?onglet=taux` (`GET /v1/finance/rates`,
 * définition d'un taux par `POST`, par personne ou par profil) et `?onglet=projet` (`?projet=` posé sur le premier
 * projet de `GET /v1/projects`, `GET /v1/finance/projects/:p` rendu comme le rapport Charge L52 — tableau par
 * catégorie avec totaux, alertes nommées, courbe en S SVG maison et sa vue tableau —, `POST …/budget` et
 * `POST …/commitments`). Les sections sont réservées à admin, pmo et finance (`urls.md`) : un autre rôle voit
 * « réservé » sans aucun appel.
 *
 * Deuxième partie (L61) sur l'onglet Projet : réels (saisie `POST /v1/finance/actuals` et import CSV idempotent
 * `POST /v1/finance/actuals/import` avec compte rendu des lignes retenues et refusées), prévisions
 * (`PUT /v1/finance/forecasts`) et coût du temps passé (`GET /v1/finance/projects/:p/time-cost`, rendu comme
 * le rapport Charge L52).
 *
 * En mode `stub`, l'API est simulée (`stubFinance`, lectures et écritures consignées) ; en mode `live`, le module
 * `ppm.finance` est d'abord constaté éteint (état « module désactivé »), puis allumé par amorçage, et les pages
 * sont lues contre la vraie pile et comparées aux réponses de l'API.
 */

const FINANCES = `${BASE}finances`;

test.describe('Finances : API simulée (L60)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('/finances (onglet Catégories par défaut) : liste des catégories, création (PUT consigné) — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubFinance(page);
    await page.goto(FINANCES);
    await expectStart(page);

    // entrée de rail Finances, titre de l'écran, onglet par défaut hors de l'adresse
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link', { name: 'Finances' })).toHaveCount(1);
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Finances' }),
    ).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
    await expect.poll(() => sim.gets).toContain('GET /v1/finance/categories');

    // table des catégories : clés, noms, sortes nommées
    const table = page.getByRole('table', { name: 'Catégories de coût de l’organisation' });
    await expect(table).toBeVisible();
    await expect(table.getByText('dev', { exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Développement', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Licences', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Interne', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Licence', exact: true })).toBeVisible();

    // création d'une catégorie : PUT /v1/finance/categories consigné, clé en minuscules
    await page.getByRole('button', { name: 'Créer une catégorie' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Clé').fill('Nouvelle-Cat');
    await dialog.getByLabel('Nom').fill('Nouvelle catégorie');
    await dialog.getByRole('button', { name: 'Créer' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.startsWith('PUT /v1/finance/categories')))
      .toBe(true);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('/finances?onglet=taux : taux en vigueur en €/h et définition par profil (POST consigné)', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubFinance(page);
    await page.goto(`${FINANCES}?onglet=taux`);
    await expectStart(page);
    await expect.poll(() => sim.gets).toContain('GET /v1/finance/rates');

    const table = page.getByRole('table', { name: 'Taux en vigueur, par personne ou par profil' });
    await expect(table).toBeVisible();
    // nom et identifiant de connexion, jamais l'identifiant de compte (L86)
    await expect(
      table.getByRole('cell', { name: 'User Dev (user.dev)', exact: true }),
    ).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Développeur', exact: true })).toBeVisible();
    await expect(table.getByText(/75\D€\/h/)).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Personne', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Profil', exact: true })).toBeVisible();

    // définir un taux par profil : POST /v1/finance/rates consigné (roleLabel seul)
    await page.getByRole('button', { name: 'Définir un taux' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Sorte de taux/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'Par profil' }).click();
    await dialog.getByRole('textbox', { name: 'Profil', exact: true }).fill('Dev senior');
    await dialog.getByLabel('Taux horaire (€)').fill('80');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.startsWith('POST /v1/finance/rates')))
      .toBe(true);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('/finances?onglet=projet : ?projet= posé, finances par catégorie avec alerte nommée et courbe en S, budget et engagement (POST consignés), réel, prévision, import CSV et coût du temps (L61)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubFinance(page);
    await page.goto(`${FINANCES}?onglet=projet`);
    await expectStart(page);

    // le premier projet de GET /v1/projects est posé dans l'adresse et ses finances lues
    await expect(page).toHaveURL(new RegExp('\\?onglet=projet&projet=ARI$'));
    await expect.poll(() => sim.gets).toContain('GET /v1/finance/projects/ARI');

    // tableau par catégorie avec totaux et alerte de dépassement nommée
    const table = page.getByRole('table', {
      name: 'Finances du projet ARI par catégorie, en euros',
    });
    await expect(table).toBeVisible();
    await expect(table.getByText('dev', { exact: true })).toBeVisible();
    await expect(table.getByText('licences', { exact: true })).toBeVisible();
    await expect(table.getByText(/110\D{0,2}000/)).toBeVisible();
    await expect(page.getByText('Dépassement du réel')).toBeVisible();
    await expect(page.getByText(/de 2\D?000/)).toBeVisible();
    // lien vers la vue d'ensemble du projet
    await expect(page.getByRole('link', { name: 'Ouvrir le projet' })).toHaveAttribute(
      'href',
      '/p/ARI',
    );

    // courbe en S : SVG décrit, deux polylines titrées, légende nommée, vue tableau équivalente
    const curve = page.getByRole('img', {
      name: /Courbe en S du projet ARI : réel cumulé et estimation à terminaison cumulée/,
    });
    await expect(curve).toBeVisible();
    await expect(curve.locator('polyline')).toHaveCount(2);
    await expect(curve.locator('title')).toHaveCount(2);
    const curveTable = page.getByRole('table', {
      name: 'Vue tableau de la courbe en S du projet ARI',
    });
    await expect(curveTable).toBeVisible();
    await expect(curveTable.getByText(/57\D?000/)).toBeVisible();
    await expect(curveTable.getByText(/87\D?000/)).toBeVisible();

    // saisir le budget : POST /v1/finance/budget consigné
    await page.getByRole('button', { name: 'Saisir le budget' }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Catégorie/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'Développement (dev)' }).click();
    await dialog.getByLabel('Montant (€)').fill('50000');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.startsWith('POST /v1/finance/budget')))
      .toBe(true);

    // ajouter un engagement : POST /v1/finance/commitments consigné
    await page.getByRole('button', { name: 'Ajouter un engagement' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Catégorie/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'Licences (licences)' }).click();
    await dialog.getByLabel('Montant (€)').fill('8000');
    await dialog.getByLabel('Référence (facultatif)').fill('BC-42');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.startsWith('POST /v1/finance/commitments')))
      .toBe(true);

    // L61 : coût du temps passé lu et rendu (5 100 min = 85:00, dont 480 min = 8:00 non valorisées)
    await expect.poll(() => sim.gets).toContain('GET /v1/finance/projects/ARI/time-cost');
    const tcTable = page.getByRole('table', { name: 'Coût du temps passé du projet ARI' });
    await expect(tcTable).toBeVisible();
    await expect(tcTable.getByText(/6\D?375/)).toBeVisible();
    await expect(tcTable.getByText('85:00')).toBeVisible();
    await expect(tcTable.getByText('8:00')).toBeVisible();

    // L61 — ajouter un réel : POST /v1/finance/actuals consigné
    await page.getByRole('button', { name: 'Ajouter un réel' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Catégorie/ }).click();
    await expect(page.getByRole('listbox')).toHaveCount(1);
    await page.getByRole('listbox').getByRole('option', { name: 'Développement (dev)' }).click();
    await dialog.getByLabel('Période').fill('2026-11');
    await dialog.getByLabel('Montant (€)').fill('1200');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.startsWith('POST /v1/finance/actuals')))
      .toBe(true);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // L61 — saisir la prévision : PUT /v1/finance/forecasts consigné
    await page.getByRole('button', { name: 'Saisir la prévision' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Catégorie/ }).click();
    await expect(page.getByRole('listbox')).toHaveCount(1);
    await page.getByRole('listbox').getByRole('option', { name: 'Licences (licences)' }).click();
    await dialog.getByLabel('Période').fill('2026-12');
    await dialog.getByLabel('Montant (€)').fill('3000');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.startsWith('PUT /v1/finance/forecasts')))
      .toBe(true);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // L61 — importer des réels (CSV) : POST /v1/finance/actuals/import consigné, compte rendu rendu
    await page.getByRole('button', { name: 'Importer des réels (CSV)' }).click();
    dialog = page.getByRole('dialog');
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'reels.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'projet;catégorie;période;montant\nARI;dev;2026-11;100\nARI;inconnu;2026-11;50\n',
      ),
    });
    await expect(dialog.getByText(/reels\.csv/)).toBeVisible();
    await expect(dialog.getByText(/2 lignes de données/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Importer' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.startsWith('POST /v1/finance/actuals/import')))
      .toBe(true);
    await expect(dialog.getByText('2 lignes lues : 1 retenue, 1 refusée.')).toBeVisible();
    const reportTable = dialog.getByRole('table', { name: 'Compte rendu de l’import reels.csv' });
    await expect(reportTable).toBeVisible();
    await expect(reportTable.getByText('catégorie inconnue : inconnu')).toBeVisible();
    await dialog.getByRole('button', { name: 'Fermer' }).last().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('/finances : un rôle hors des sections (pm) voit « réservé », sans aucun appel aux finances', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          csrf: 'csrf-simule',
          user: {
            id: 'u8',
            username: 'pm.dev',
            name: 'Pm Dev',
            email: null,
            roles: ['athena-pm', 'athena-team-member'],
            groups: [],
          },
        }),
      }),
    );
    await page.goto(FINANCES);
    await expectStart(page);
    await expect(
      page.getByText('Cette section est réservée à la finance.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Finance', { exact: true })).toBeVisible();
    await expect(page.getByText('PMO', { exact: true })).toBeVisible();
    await expect(page.getByText('Administrateur', { exact: true })).toBeVisible();
    expect(unexpected.some((u) => u.includes('/v1/finance'))).toBe(false);
  });

  test('/finances : module ppm.finance inactif dit « module désactivé », sans appel', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await page.route('**/v1/features', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ 'ppm.finance': false }),
      }),
    );
    await page.goto(FINANCES);
    await expectStart(page);
    await expect(page.getByText('Le module Finances est désactivé')).toBeVisible();
    expect(unexpected.some((u) => u.includes('/v1/finance'))).toBe(false);
  });
});

test.describe('Finances : API réelle (L60)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  // Nettoyage de l'amorçage quoi qu'il arrive : catégorie, budget, engagement et taux du lot.
  test.afterEach(async () => {
    if (STUB) return;
    const require = createRequire(resolve('../apps/api/package.json'));
    const { Client } = require('pg') as typeof import('pg');
    const devEnv = readFileSync('../deploy/dev/.env', 'utf8');
    const password = /^POSTGRES_PASSWORD=(.+)$/m.exec(devEnv)![1]!.trim();
    const db = new Client({
      connectionString: `postgres://athena:${encodeURIComponent(password)}@127.0.0.1:5432/athena_e2e`,
    });
    await db.connect();
    try {
      const project = (await db.query("select id, organization_id from project where key = 'ARI'"))
        .rows[0] as { id: string; organization_id: string };
      await db.query('delete from commitment where project_id = $1 and category = $2', [
        project.id,
        'e2el60',
      ]);
      await db.query('delete from budget_line where project_id = $1 and category = $2', [
        project.id,
        'e2el60',
      ]);
      // L61 : réels (saisie et import), prévisions et lots d'import de la catégorie e2el61
      await db.query('delete from actual_cost where project_id = $1 and category = $2', [
        project.id,
        'e2el61',
      ]);
      await db.query('delete from forecast where project_id = $1 and category = $2', [
        project.id,
        'e2el61',
      ]);
      await db.query("delete from import_batch where file_name like 'e2el61%'");
      await db.query('delete from expense_category where organization_id = $1 and key = $2', [
        project.organization_id,
        'e2el60',
      ]);
      await db.query('delete from expense_category where organization_id = $1 and key = $2', [
        project.organization_id,
        'e2el61',
      ]);
      await db.query("delete from resource_rate where role_label = 'Profil L60'");
    } finally {
      await db.end();
    }
  });

  test('module éteint par défaut, puis allumé par amorçage : les pages sont lues contre la vraie pile et comparées aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as {
      csrf: string;
      user: { id: string };
    };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const today = new Date().toISOString().slice(0, 10);

    // ppm.finance éteint (état par défaut en live ARI, posé explicitement pour un rejeu idempotent) :
    // la route dit « module désactivé », sans appel
    const off = await page.request.put('/v1/admin/features/ppm.finance', {
      data: { enabled: false },
      headers,
    });
    expect(off.ok(), `PUT feature off : ${off.status()} ${await off.text()}`).toBeTruthy();
    await page.goto(FINANCES);
    await expectStart(page);
    await expect(page.getByText('Le module Finances est désactivé')).toBeVisible();

    // Amorçage par l'API (admin.dev) : module allumé, une catégorie, un budget, un engagement, un taux.
    const feat = await page.request.put('/v1/admin/features/ppm.finance', {
      data: { enabled: true },
      headers,
    });
    expect(
      feat.ok(),
      `PUT feature ppm.finance : ${feat.status()} ${await feat.text()}`,
    ).toBeTruthy();
    const cat = await page.request.put('/v1/finance/categories', {
      data: { key: 'e2el60', name: 'Catégorie L60', kind: 'service' },
      headers,
    });
    expect(cat.ok(), `PUT catégorie : ${cat.status()} ${await cat.text()}`).toBeTruthy();
    const budget = await page.request.post('/v1/finance/budget', {
      data: {
        project: 'ARI',
        category: 'e2el60',
        kind: 'initial',
        amount: 50000,
        reason: 'amorçage L60',
      },
      headers,
    });
    expect(budget.ok(), `POST budget : ${budget.status()} ${await budget.text()}`).toBeTruthy();
    const commitment = await page.request.post('/v1/finance/commitments', {
      data: {
        project: 'ARI',
        category: 'e2el60',
        amount: 5000,
        reference: 'BC-L60',
        committedOn: today,
      },
      headers,
    });
    expect(
      commitment.ok(),
      `POST engagement : ${commitment.status()} ${await commitment.text()}`,
    ).toBeTruthy();
    const rate = await page.request.post('/v1/finance/rates', {
      data: { roleLabel: 'Profil L60', hourlyRate: 65, validFrom: today },
      headers,
    });
    expect(rate.ok(), `POST taux : ${rate.status()} ${await rate.text()}`).toBeTruthy();

    // Amorçage L61 : une catégorie, un réel saisi, une prévision et un import CSV (réimporté ensuite)
    const cat61 = await page.request.put('/v1/finance/categories', {
      data: { key: 'e2el61', name: 'Catégorie L61', kind: 'service' },
      headers,
    });
    expect(cat61.ok(), `PUT catégorie L61 : ${cat61.status()} ${await cat61.text()}`).toBeTruthy();
    const actual = await page.request.post('/v1/finance/actuals', {
      data: { project: 'ARI', category: 'e2el61', period: '2026-01', amount: 4321 },
      headers,
    });
    expect(actual.ok(), `POST réel : ${actual.status()} ${await actual.text()}`).toBeTruthy();
    const forecast = await page.request.put('/v1/finance/forecasts', {
      data: { project: 'ARI', category: 'e2el61', period: '2027-12', amount: 999 },
      headers,
    });
    expect(
      forecast.ok(),
      `PUT prévision : ${forecast.status()} ${await forecast.text()}`,
    ).toBeTruthy();
    const csv61 =
      'projet;catégorie;période;montant\nARI;e2el61;2026-02;777\nARI;e2el61;2026-02;888\n';
    const import1 = await page.request.post('/v1/finance/actuals/import', {
      data: { fileName: 'e2el61.csv', content: csv61 },
      headers,
    });
    const report1 = (await import1.json()) as {
      rows: number;
      imported: number;
      alreadyImported: boolean;
    };
    expect(import1.ok(), `POST import : ${import1.status()} ${await import1.text()}`).toBeTruthy();
    expect(report1).toMatchObject({ rows: 2, imported: 2, alreadyImported: false });
    // import idempotent : même empreinte, aucune ligne réimportée
    const import2 = await page.request.post('/v1/finance/actuals/import', {
      data: { fileName: 'e2el61.csv', content: csv61 },
      headers,
    });
    const report2 = (await import2.json()) as { imported: number; alreadyImported: boolean };
    expect(import2.ok()).toBeTruthy();
    expect(report2.alreadyImported).toBe(true);
    expect(report2.imported).toBe(2);

    // les références de l'API réelle
    const categories = (await (
      await page.request.get('/v1/finance/categories', { headers })
    ).json()) as { key: string; name: string; kind: string }[];
    expect(categories.some((c) => c.key === 'e2el60')).toBe(true);
    const rates = (await (await page.request.get('/v1/finance/rates', { headers })).json()) as {
      subject: string | null;
      roleLabel: string | null;
      hourlyRate: number;
    }[];
    const rateL60 = rates.find((r) => r.roleLabel === 'Profil L60');
    expect(rateL60, 'le taux amorcé est lu').toBeTruthy();
    const finance = (await (
      await page.request.get('/v1/finance/projects/ARI', { headers })
    ).json()) as {
      lines: {
        category: string;
        budget: number;
        committed: number;
        actual: number;
        forecast: number;
        eac: number;
      }[];
      totals: { budget: number; committed: number };
    };
    const lineL60 = finance.lines.find((l) => l.category === 'e2el60');
    expect(lineL60, 'la ligne amorcée est lue').toBeTruthy();
    expect(lineL60!.budget).toBe(50000);
    expect(lineL60!.committed).toBe(5000);
    // L61 : réel saisi + import CSV (4 321 + 777 + 888 = 5 986), prévision et EAC de la ligne e2el61
    const lineL61 = finance.lines.find((l) => l.category === 'e2el61');
    expect(lineL61, 'la ligne L61 est lue').toBeTruthy();
    expect(lineL61!.actual).toBe(5986);
    expect(lineL61!.forecast).toBe(999);
    expect(lineL61!.eac).toBe(6985);
    const timeCostRef = (await (
      await page.request.get('/v1/finance/projects/ARI/time-cost', { headers })
    ).json()) as { cost: number; minutes: number; unpricedMinutes: number };
    expect(timeCostRef.minutes).toBeGreaterThanOrEqual(0);

    // onglet Catégories : la catégorie amorcée est rendue
    await page.goto(FINANCES);
    await expectStart(page);
    const catTable = page.getByRole('table', { name: 'Catégories de coût de l’organisation' });
    await expect(catTable).toBeVisible();
    await expect(catTable.getByText('e2el60', { exact: true })).toBeVisible();
    await expect(catTable.getByRole('cell', { name: 'Catégorie L60', exact: true })).toBeVisible();
    // L61 : la catégorie e2el61 amorcée est rendue elle aussi
    const catRowL61 = catTable.getByRole('row').filter({ hasText: 'e2el61' });
    await expect(catRowL61.getByRole('cell', { name: 'Catégorie L61', exact: true })).toBeVisible();
    await expect(catRowL61.getByRole('cell', { name: 'Service', exact: true })).toBeVisible();

    // onglet Taux : le taux amorcé est rendu
    await page.goto(`${FINANCES}?onglet=taux`);
    await expectStart(page);
    const rateTable = page.getByRole('table', {
      name: 'Taux en vigueur, par personne ou par profil',
    });
    await expect(rateTable).toBeVisible();
    await expect(rateTable.getByRole('cell', { name: 'Profil L60', exact: true })).toBeVisible();
    await expect(rateTable.getByText(/65\D€\/h/)).toBeVisible();

    // onglet Projet : finances du projet ARI comparées à l'API (ligne amorcée, totaux)
    await page.goto(`${FINANCES}?onglet=projet`);
    await expectStart(page);
    await expect(page).toHaveURL(new RegExp('\\?onglet=projet&projet=ARI$'));
    const finTable = page.getByRole('table', {
      name: 'Finances du projet ARI par catégorie, en euros',
    });
    await expect(finTable).toBeVisible();
    // la ligne amorcée : budget 50 000 €, engagé 5 000 € (cellules de la ligne e2el60)
    const rowL60 = finTable.getByRole('row').filter({ hasText: 'e2el60' });
    await expect(rowL60).toHaveCount(1);
    await expect(rowL60.locator('td').nth(1)).toContainText(/50\D?000/);
    await expect(rowL60.locator('td').nth(2)).toContainText(/5\D?000/);
    const totalRow = finTable.locator('tfoot tr');
    await expect(totalRow).toContainText(/\d/);

    // L61 : la ligne e2el61 est rendue comme l'API (réel, prévision, EAC)
    const re = (n: number) => new RegExp(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\\D?'));
    const rowL61 = finTable.getByRole('row').filter({ hasText: 'e2el61' });
    await expect(rowL61).toHaveCount(1);
    await expect(rowL61.locator('td').nth(3)).toContainText(re(lineL61!.actual));
    await expect(rowL61.locator('td').nth(4)).toContainText(re(lineL61!.forecast));
    await expect(rowL61.locator('td').nth(5)).toContainText(re(lineL61!.eac));

    // L61 : coût du temps passé rendu comme l'API
    const tcTable = page.getByRole('table', { name: 'Coût du temps passé du projet ARI' });
    await expect(tcTable).toBeVisible();
    const tcRow = tcTable.locator('tbody tr');
    await expect(tcRow.locator('td').nth(0)).toContainText(re(timeCostRef.cost));
    const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    await expect(tcRow.locator('td').nth(1)).toHaveText(hm(timeCostRef.minutes));
    await expect(tcRow.locator('td').nth(2)).toHaveText(hm(timeCostRef.unpricedMinutes));

    // L61 : réimporter le même CSV depuis la page dit « déjà importé » (import idempotent)
    await page.getByRole('button', { name: 'Importer des réels (CSV)' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'e2el61.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv61),
    });
    await dialog.getByRole('button', { name: 'Importer' }).click();
    await expect(
      dialog.getByText('Fichier déjà importé (empreinte identique) : aucune ligne réimportée.'),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Fermer' }).last().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
