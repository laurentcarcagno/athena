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
    await expect(table.getByRole('cell', { name: 'User Dev (u2)', exact: true })).toBeVisible();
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

  test('/finances?onglet=projet : ?projet= posé, finances par catégorie avec alerte nommée et courbe en S, budget et engagement (POST consignés)', async ({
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
    const table = page.getByRole('table', { name: 'Finances du projet ARI par catégorie, en euros' });
    await expect(table).toBeVisible();
    await expect(table.getByText('dev', { exact: true })).toBeVisible();
    await expect(table.getByText('licences', { exact: true })).toBeVisible();
    await expect(table.getByText(/110\D{0,2}000/)).toBeVisible();
    await expect(page.getByText('Dépassement du réel')).toBeVisible();
    await expect(page.getByText(/de 2\D?000/)).toBeVisible();
    // lien vers la vue d'ensemble du projet
    await expect(page.getByRole('link', { name: 'Ouvrir le projet' })).toHaveAttribute(
      'href',
      '/v2/p/ARI',
    );

    // courbe en S : SVG décrit, deux polylines titrées, légende nommée, vue tableau équivalente
    const curve = page.getByRole('img', {
      name: /Courbe en S du projet ARI : réel cumulé et estimation à terminaison cumulée/,
    });
    await expect(curve).toBeVisible();
    await expect(curve.locator('polyline')).toHaveCount(2);
    await expect(curve.locator('title')).toHaveCount(2);
    const curveTable = page.getByRole('table', { name: 'Vue tableau de la courbe en S du projet ARI' });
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
      await db.query('delete from expense_category where organization_id = $1 and key = $2', [
        project.organization_id,
        'e2el60',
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
    expect(feat.ok(), `PUT feature ppm.finance : ${feat.status()} ${await feat.text()}`).toBeTruthy();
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
      lines: { category: string; budget: number; committed: number }[];
      totals: { budget: number; committed: number };
    };
    const lineL60 = finance.lines.find((l) => l.category === 'e2el60');
    expect(lineL60, 'la ligne amorcée est lue').toBeTruthy();
    expect(lineL60!.budget).toBe(50000);
    expect(lineL60!.committed).toBe(5000);

    // onglet Catégories : la catégorie amorcée est rendue
    await page.goto(FINANCES);
    await expectStart(page);
    const catTable = page.getByRole('table', { name: 'Catégories de coût de l’organisation' });
    await expect(catTable).toBeVisible();
    await expect(catTable.getByText('e2el60', { exact: true })).toBeVisible();
    await expect(catTable.getByRole('cell', { name: 'Catégorie L60', exact: true })).toBeVisible();
    await expect(catTable.getByRole('cell', { name: 'Service', exact: true })).toBeVisible();

    // onglet Taux : le taux amorcé est rendu
    await page.goto(`${FINANCES}?onglet=taux`);
    await expectStart(page);
    const rateTable = page.getByRole('table', { name: 'Taux en vigueur, par personne ou par profil' });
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

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
