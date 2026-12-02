import { expect, test } from '@playwright/test';
import {
  BASE,
  STUB,
  expectStart,
  login,
  stubApi,
  stubL68Admin,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Administration, deuxième partie (L68, phase J) : les cinq sections de `/admin/:s` — modules
 * (`/admin/modules`), calendrier ouvré (`/admin/calendrier`), apparence : thèmes de la v2, thème par
 * défaut, thèmes autorisés et icône de marque (`/admin/apparence`), cycle de vie (`/admin/cycle-de-vie`),
 * réglages PPM (`/admin/reglages-ppm`) — avec aperçu d'impact avant « Valider » (règle de la phase J,
 * calculé côté client, B-24).
 *
 * En mode `stub`, l'API est simulée (`stubL68Admin`) et les écritures consignées ; en mode `live`, les listes
 * sont lues contre la vraie pile, la journée ouvrée est modifiée par l'interface puis rétablie par l'API, et
 * une icône de marque est envoyée puis retirée par l'interface.
 */

const MODULES = `${BASE}admin/modules`;
const CALENDRIER = `${BASE}admin/calendrier`;
const APPARENCE = `${BASE}admin/apparence`;
const CYCLE = `${BASE}admin/cycle-de-vie`;
const PPM = `${BASE}admin/reglages-ppm`;

// PNG 1×1 valide pour le téléversement de l'icône de marque.
const PNG_1PX = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c626001000000ffff03000006000557bfabd40000000049454e44ae426082',
  'hex',
);

test.describe('Administration L68 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('modules : liste, bascule avec aperçu d’impact avant Valider (PUT consigné) — CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL68Admin(page);
    await page.goto(MODULES);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Sections de l’administration' });
    await expect(nav.getByRole('link', { name: 'Modules', current: 'page' })).toBeVisible();
    const table = page.getByRole('grid', { name: 'Modules de l’organisation' });
    await expect(table).toBeVisible();
    await expect(table.getByText('ppm.finance', { exact: true })).toBeVisible();
    await expect(table.getByText('ppm.portfolios', { exact: true })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/features');

    // activer Finances : aperçu des adresses qui apparaissent avant le bouton Valider
    const row = table.getByRole('row', { name: /ppm\.finance/ });
    await row.getByRole('switch', { name: 'Activer le module Finances' }).click({ force: true });
    const dialog = page.getByRole('alertdialog', { name: 'Activer le module Finances ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(
      dialog.getByText(/Apparaissent : Finances, Rapport Finances du projet/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Activer' }).click();
    await expect(page.getByText('Le module Finances est activé.')).toBeVisible();
    const put = calls.writes.find(
      (w) => w.method === 'PUT' && w.url === '/v1/admin/features/ppm.finance',
    );
    expect(put?.body).toEqual({ enabled: true });

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('calendrier : semaine ouvrée et jours fériés, aperçu avant Valider (PUT consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL68Admin(page);
    await page.goto(CALENDRIER);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Calendrier' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Lundi', exact: true })).toBeChecked();
    await expect(page.getByText('2026-05-01')).toBeVisible();
    expect(calls.gets).toContain('GET /v1/calendar');

    await page.getByRole('checkbox', { name: 'Samedi', exact: true }).check({ force: true });
    await page.getByLabel('Date').fill('2026-07-14');
    await page.getByLabel('Libellé').fill('Fête nationale');
    await page.getByRole('button', { name: 'Ajouter' }).click();
    await expect(page.getByText('Fête nationale')).toBeVisible();

    await page.getByRole('button', { name: 'Enregistrer le calendrier' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer le calendrier ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog.getByText(/Jours ouvrés ajoutés : Samedi/)).toBeVisible();
    await expect(dialog.getByText(/Jour férié ajouté : 2026-07-14 — Fête nationale/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('Calendrier enregistré.')).toBeVisible();
    const put = calls.writes.find((w) => w.method === 'PUT' && w.url === '/v1/admin/calendar');
    expect(put?.body).toMatchObject({
      workDays: [1, 2, 3, 4, 5, 6],
      holidays: [
        { day: '2026-05-01', label: 'Fête du travail' },
        { day: '2026-07-14', label: 'Fête nationale' },
      ],
    });

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('apparence : thèmes de la v2, thème par défaut et thèmes autorisés, aperçu avant Valider (PUT consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL68Admin(page);
    await page.goto(APPARENCE);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Apparence' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Encre', exact: true })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Encre contraste', exact: true })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/appearance');

    await page.getByRole('radio', { name: 'Encre contraste', exact: true }).check({ force: true });
    await page
      .getByRole('checkbox', { name: 'Proposer Encre', exact: true })
      .uncheck({ force: true });
    await page.getByRole('button', { name: 'Enregistrer l’apparence' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer l’apparence ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(
      dialog.getByText(/Thème par défaut : Encre devient Encre contraste/),
    ).toBeVisible();
    await expect(dialog.getByText(/Thèmes retirés de la liste : Encre/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('Apparence enregistrée.')).toBeVisible();
    const put = calls.writes.find((w) => w.method === 'PUT' && w.url === '/v1/admin/appearance');
    expect(put?.body).toEqual({
      defaultTheme: 'encre-contraste',
      allowedThemes: ['encre-contraste'],
    });

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('icône de marque : envoi avec aperçu avant Valider (PUT octets consignés), retrait (DELETE consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL68Admin(page);
    await page.goto(APPARENCE);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Icône de marque' })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/brand');
    // aperçu de l'image de « tous les thèmes » servie par l'API simulée
    await expect(page.locator('.ath-admin__brand-preview img').first()).toHaveAttribute(
      'src',
      /\/v1\/brand\/\*\/mark\?v=/,
    );

    // envoi d'une image pour tous les thèmes : aperçu (remplace) avant « Envoyer »
    await page
      .getByRole('button', { name: 'Envoyer une image pour Tous les thèmes' })
      .first()
      .click();
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'mark.png', mimeType: 'image/png', buffer: PNG_1PX });
    const dialog = page.getByRole('alertdialog', {
      name: 'Envoyer mark.png pour Tous les thèmes ?',
    });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog.getByText(/remplace l’image actuelle/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Envoyer' }).click();
    await expect(page.getByText('Image de marque envoyée.')).toBeVisible();
    expect(
      calls.writes.some((w) => w.method === 'PUT' && w.url.startsWith('/v1/admin/brand/*/mark')),
    ).toBe(true);

    // retrait de l'image de « tous les thèmes » : fenêtre alertdialog avec aperçu, puis DELETE
    await page.getByRole('button', { name: 'Retirer l’image de Tous les thèmes' }).first().click();
    const confirm = page.getByRole('alertdialog', { name: 'Retirer l’image de Tous les thèmes ?' });
    await expect(confirm.getByText('Aperçu d’impact')).toBeVisible();
    await confirm.getByRole('button', { name: 'Retirer' }).click();
    await expect(
      page.getByText('Image de marque retirée : la marque du thème revient.'),
    ).toBeVisible();
    expect(
      calls.writes.some((w) => w.method === 'DELETE' && w.url.startsWith('/v1/admin/brand/*/mark')),
    ).toBe(true);

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('cycle de vie : renomme un état, ajoute une transition, aperçu avant Valider (PUT consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL68Admin(page);
    await page.goto(CYCLE);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Cycle de vie' })).toBeVisible();
    const states = page.getByRole('grid', { name: 'États du cycle de vie' });
    await expect(states).toBeVisible();
    await expect(states.getByText('idea', { exact: true })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/lifecycle');

    // renommer « En cours »
    const name = page.getByRole('textbox', { name: 'Nom in_progress' });
    await name.fill('En développement');

    // ajouter une transition En développement → Terminé
    await page.getByRole('button', { name: 'Depuis', exact: true }).click();
    await page.getByRole('option', { name: 'En développement' }).click();
    await page.getByRole('button', { name: 'Vers', exact: true }).click();
    await page.getByRole('option', { name: 'Terminé' }).click();
    await page.getByRole('button', { name: 'Ajouter une transition' }).click();

    await page.getByRole('button', { name: 'Valider la configuration' }).click();
    const dialog = page.getByRole('dialog', { name: 'Valider la configuration du cycle de vie ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog.getByText(/« En cours » est renommé « En développement »/)).toBeVisible();
    await expect(
      dialog.getByText(/1 transition ajoutée : En développement → Terminé/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('Cycle de vie enregistré.')).toBeVisible();
    const put = calls.writes.find((w) => w.method === 'PUT' && w.url === '/v1/admin/lifecycle');
    const body = put?.body as { states: { key: string; name: string }[]; transitions: unknown[] };
    expect(body.states.some((s) => s.key === 'in_progress' && s.name === 'En développement')).toBe(
      true,
    );
    expect(body.transitions).toContainEqual({
      from: 'in_progress',
      to: 'completed',
      roles: ['pmo'],
    });

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('réglages PPM : journée ouvrée modifiée, aperçu avant Valider (correctif partiel consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL68Admin(page);
    await page.goto(PPM);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Réglages PPM' })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/ppm-settings');
    await expect(page.getByText(/Soit 7 h 48/)).toBeVisible();

    await page.getByLabel(/Durée de la journée ouvrée/).fill('480');
    await page.getByRole('button', { name: 'Enregistrer les réglages' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer les réglages PPM ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog.getByText(/Journée ouvrée : 7 h 48 devient 8 h 00/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('Réglages PPM enregistrés.')).toBeVisible();
    const put = calls.writes.find((w) => w.method === 'PUT' && w.url === '/v1/admin/ppm-settings');
    expect(put?.body).toEqual({ workdayMinutes: 480 });

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });
});

test.describe('Administration L68 : live', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('les cinq sections se lisent contre la vraie pile ; journée ouvrée modifiée par l’interface puis rétablie ; icône envoyée puis retirée', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, MODULES);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();

    // les cinq sections livrées répondent et se lisent contre l'API
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf };
    for (const [address, title, api] of [
      [MODULES, 'Modules', '/v1/features'],
      [CALENDRIER, 'Calendrier', '/v1/calendar'],
      [APPARENCE, 'Apparence', '/v1/appearance'],
      [CYCLE, 'Cycle de vie', '/v1/lifecycle'],
      [PPM, 'Réglages PPM', '/v1/ppm-settings'],
    ] as const) {
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
      const body = await page.request.get(api, { headers });
      expect(body.ok(), `${api} répond`).toBe(true);
    }

    // réglages PPM : la journée ouvrée est modifiée par l'interface (aperçu avant Valider), relue par l'API
    await page.goto(PPM);
    await expect(page.getByRole('heading', { level: 2, name: 'Réglages PPM' })).toBeVisible();
    const before = (await (await page.request.get('/v1/ppm-settings', { headers })).json()) as {
      workdayMinutes: number;
    };
    const workday = page.getByLabel(/Durée de la journée ouvrée/);
    await workday.fill('480');
    await page.getByRole('button', { name: 'Enregistrer les réglages' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer les réglages PPM ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByText('Réglages PPM enregistrés.')).toBeVisible();
    const after = (await (await page.request.get('/v1/ppm-settings', { headers })).json()) as {
      workdayMinutes: number;
    };
    expect(after.workdayMinutes).toBe(480);
    // rétablissement par l'API (nettoyage)
    await page.request.put('/v1/admin/ppm-settings', {
      headers,
      data: { workdayMinutes: before.workdayMinutes },
    });

    // icône de marque : envoi d'un PNG par l'interface (aperçu avant « Envoyer »), relu par l'API, puis retiré
    await page.goto(APPARENCE);
    await expect(page.getByRole('heading', { level: 2, name: 'Apparence' })).toBeVisible();
    await page
      .getByRole('button', { name: 'Envoyer une image pour Tous les thèmes' })
      .first()
      .click();
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'mark-e2e-l68.png', mimeType: 'image/png', buffer: PNG_1PX });
    const upload = page.getByRole('alertdialog', {
      name: 'Envoyer mark-e2e-l68.png pour Tous les thèmes ?',
    });
    await expect(upload.getByText('Aperçu d’impact')).toBeVisible();
    await upload.getByRole('button', { name: 'Envoyer' }).click();
    await expect(page.getByText('Image de marque envoyée.')).toBeVisible();
    const brand = (await (await page.request.get('/v1/brand', { headers })).json()) as {
      theme: string;
      kind: string;
    }[];
    expect(brand.some((b) => b.theme === '*' && b.kind === 'mark')).toBe(true);
    await page.getByRole('button', { name: 'Retirer l’image de Tous les thèmes' }).first().click();
    const confirm = page.getByRole('alertdialog', { name: 'Retirer l’image de Tous les thèmes ?' });
    await confirm.getByRole('button', { name: 'Retirer' }).click();
    await expect(
      page.getByText('Image de marque retirée : la marque du thème revient.'),
    ).toBeVisible();
    const brandAfter = (await (await page.request.get('/v1/brand', { headers })).json()) as {
      theme: string;
      kind: string;
    }[];
    expect(brandAfter.some((b) => b.theme === '*' && b.kind === 'mark')).toBe(false);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
