import { expect, test } from '@playwright/test';
import {
  BASE,
  STUB,
  expectStart,
  login,
  stubApi,
  stubL70Profile,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Profil et préférences (L70, phase K) : l'écran `/profil` et ses quatre onglets dans l'adresse —
 * « Préférences » (`?onglet=preferences`, défaut : thème, mode, densité, langue, accueil, ordre des favoris),
 * « Notifications » (`?onglet=notifications` : par événement + résumé par courriel), « Jetons d'accès »
 * (`?onglet=jetons` : créer, révoquer) et « Mes données » (`?onglet=donnees` : export par lien brut vers l'API).
 *
 * En mode `stub`, l'API est simulée (`stubL70Profile`) et les écritures consignées ; en mode `live`,
 * l'écran est lu contre la vraie pile.
 */

const PROFIL = `${BASE}profil`;

const FAV_A = '11111111-1111-4111-8111-111111111111';
const FAV_B = '22222222-2222-4222-8222-222222222222';

test.describe('Profil L70 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('onglets dans l’adresse : ?onglet= est posé, l’onglet par défaut n’est pas écrit — CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubL70Profile(page);
    await page.goto(PROFIL);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible();
    expect(page.url()).toContain('/v2/profil');
    await page.getByRole('tab', { name: 'Notifications' }).click();
    expect(page.url()).toContain('onglet=notifications');
    await page.getByRole('tab', { name: 'Jetons d’accès' }).click();
    expect(page.url()).toContain('onglet=jetons');
    await page.getByRole('tab', { name: 'Mes données' }).click();
    expect(page.url()).toContain('onglet=donnees');
    await page.getByRole('tab', { name: 'Préférences' }).click();
    expect(page.url()).not.toContain('onglet=');
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('préférences : mode et densité enregistrés sur le compte (PUT /v1/me/preferences), favoris réordonnés (PUT /v1/me/pins/order)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL70Profile(page);
    await page.goto(PROFIL);
    await expectStart(page);
    // mode « Sombre » : PUT consignée
    await page.getByRole('button', { name: /Mode/ }).click();
    await page.getByRole('option', { name: 'Sombre' }).click();
    await expect
      .poll(() => calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/me/preferences'))
      .toBe(true);
    expect(
      calls.writes.find((w) => w.method === 'PUT' && w.url === '/v1/me/preferences')?.body,
    ).toEqual({ theme: 'dark' });
    // densité « Compacte » : PUT consignée
    await page.getByRole('button', { name: /Densité/ }).click();
    await page.getByRole('option', { name: 'Compacte' }).click();
    await expect
      .poll(() =>
        calls.writes.some(
          (w) => w.url === '/v1/me/preferences' && (w.body as { density?: string }).density,
        ),
      )
      .toBe(true);
    // favoris : « Descendre le favori » de la première ligne échange l’ordre, PUT …/order consigné
    await expect(page.getByRole('link', { name: 'Projet ARI', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Descendre le favori' }).first().click();
    await expect
      .poll(() => calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/me/pins/order'))
      .toBe(true);
    expect(calls.writes.find((w) => w.url === '/v1/me/pins/order')?.body).toEqual({
      ids: [FAV_B, FAV_A],
    });
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('notifications : bascule par événement (PUT …/{event}) et résumé par courriel (PUT digest)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL70Profile(page);
    await page.goto(`${PROFIL}?onglet=notifications`);
    await expectStart(page);
    // « Mention » est à false en lecture : la bascule est décochée, un clic la coche et consigne le PUT
    const mention = page.getByRole('switch', { name: 'Notifications « Mention »' });
    await expect(mention).toBeVisible();
    await mention.focus();
    await page.keyboard.press('Space');
    await expect
      .poll(() =>
        calls.writes.some(
          (w) => w.method === 'PUT' && w.url === '/v1/me/notification-prefs/mention',
        ),
      )
      .toBe(true);
    expect(calls.writes.find((w) => w.url === '/v1/me/notification-prefs/mention')?.body).toEqual({
      enabled: true,
    });
    // résumé : heure 18 h puis « Enregistrer le résumé »
    await page.getByRole('button', { name: /Heure d’envoi/ }).click();
    await page.getByRole('option', { name: '18 h' }).click();
    await page.getByRole('button', { name: 'Enregistrer le résumé' }).click();
    await expect
      .poll(() =>
        calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/me/notification-digest'),
      )
      .toBe(true);
    expect(calls.writes.find((w) => w.url === '/v1/me/notification-digest')?.body).toEqual({
      enabled: true,
      hour: 18,
      timezone: 'UTC',
      locale: 'fr',
    });
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('jetons : liste, création (jeton affiché une seule fois, POST consigné) et révocation (DELETE consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL70Profile(page);
    await page.goto(`${PROFIL}?onglet=jetons`);
    await expectStart(page);
    const table = page.getByRole('table', { name: 'Vos jetons d’accès personnels' });
    await expect(table).toBeVisible();
    await expect(table.getByText('CI nocturne')).toBeVisible();
    await expect(table.getByText('athp_abc12345')).toBeVisible();
    // création
    await page.getByRole('button', { name: 'Créer un jeton' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un jeton' });
    await dialog.getByRole('textbox', { name: 'Nom du jeton' }).fill('CI de test');
    await dialog.getByRole('radio', { name: 'Lecture et écriture' }).check({ force: true });
    await dialog.getByRole('button', { name: 'Créer' }).click();
    await expect
      .poll(() => calls.writes.some((w) => w.method === 'POST' && w.url === '/v1/me/tokens'))
      .toBe(true);
    expect(
      calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/me/tokens')?.body,
    ).toEqual({
      name: 'CI de test',
      scope: 'write',
      expiresInDays: 90,
    });
    const created = page.getByRole('dialog', { name: 'Jeton créé' });
    await expect(created.getByText('athp_secretsecretsecret')).toBeVisible();
    await created.getByRole('button', { name: 'Fermer' }).last().click();
    // révocation avec confirmation
    await table.getByRole('button', { name: 'Révoquer' }).first().click();
    const confirm = page.getByRole('dialog', { name: 'Révoquer le jeton' });
    await confirm.getByRole('button', { name: 'Révoquer' }).click();
    await expect
      .poll(() =>
        calls.writes.some((w) => w.method === 'DELETE' && w.url.startsWith('/v1/me/tokens/')),
      )
      .toBe(true);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('mes données : lien de téléchargement brut vers l’API (jamais un lien de routeur préfixé)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubL70Profile(page);
    await page.goto(`${PROFIL}?onglet=donnees`);
    await expectStart(page);
    const link = page.getByRole('link', { name: 'Exporter mes données' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /\/v1\/me\/data-export$/);
    await expect(link).toHaveAttribute('download', 'athena-mes-donnees.json');
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Profil L70 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('l’écran /profil est servi et les lectures personnelles répondent', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, PROFIL);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Préférences' })).toBeVisible();

    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf };
    for (const api of [
      '/v1/me/preferences',
      '/v1/me/notification-prefs',
      '/v1/me/notification-digest',
      '/v1/me/tokens',
      '/v1/me/pins',
    ]) {
      const body = await page.request.get(api, { headers });
      expect(body.ok(), `${api} répond`).toBe(true);
    }
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
