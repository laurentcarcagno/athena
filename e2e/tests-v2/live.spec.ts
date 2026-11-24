import { expect, test } from '@playwright/test';
import { BASE, ORIGIN, STUB, expectStart, login, watchCsp, watchErrors, watchOrigins } from './support';

/**
 * Parcours réels de la v2 : Keycloak, API et base de développement (voir `playwright.v2.config.ts`, mode `live`).
 * Ils couvrent ce que le mode `stub` ne peut pas montrer : le BFF qui renvoie sur `/v2/...` après la connexion, le cookie de session
 * et le proxy de `vite preview`, sous les mêmes en-têtes de production.
 */
test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

test.describe('connexion réelle', () => {
  test('connexion, retour sur /v2/ et écran de démarrage sans violation de CSP', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    await expectStart(page);
    expect(new URL(page.url()).pathname).toBe(BASE);
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toContainText('Admin');
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('une adresse profonde est retrouvée après la connexion, préfixe compris', async ({ page }) => {
    const csp = await watchCsp(page);
    await login(page, `${BASE}p/ARI?vue=board`);
    await expectStart(page);
    const url = new URL(page.url());
    expect(url.pathname + url.search).toBe('/v2/p/ARI?vue=board');
    expect(csp).toEqual([]);
  });

  test('après la connexion, toute requête reste sur l’origine de l’application', async ({ page }) => {
    await login(page, BASE);
    const origins = watchOrigins(page);
    await page.reload();
    await expectStart(page);
    await page.goto(`${BASE}p/ARI/trackers`);
    await expectStart(page);
    expect([...origins]).toEqual([ORIGIN]);
  });

  test('le thème et la densité enregistrés par le compte sont appliqués sans rechargement', async ({ page }) => {
    await login(page, BASE);
    await expectStart(page);
    // les préférences du compte sont lues (200) : la racine porte un thème de la v2 et une densité connue
    await expect(page.locator('html')).toHaveAttribute('data-theme', /^encre(-contraste)?$/);
    await expect(page.locator('html')).toHaveAttribute('data-density', /^(normal|compact)$/);
  });
});

test.describe('barre haute réelle (L18)', () => {
  test('la cloche lit les notifications, le flux en direct s’ouvre, la palette s’ouvre par Ctrl K, sans violation de CSP', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const events = page.waitForResponse((r) => new URL(r.url()).pathname === '/v1/me/events');
    await login(page, BASE);
    await expectStart(page);
    const bar = page.locator('header.ath-shell__bar');
    await expect(bar.getByRole('button', { name: /^Notifications/ })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Menu du profil de Admin' })).toBeVisible();
    expect((await events).status()).toBe(200);
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toBeVisible();
    await page.keyboard.press('Escape');
    await bar.getByRole('button', { name: /^Notifications/ }).click();
    await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
