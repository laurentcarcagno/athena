import { expect, test } from '@playwright/test';
import { BASE, ORIGIN, expectStart, productionCsp, stubApi, stubTrackerView, watchCsp, watchErrors, watchOrigins } from './support';

/**
 * Smoke de la v2 servie comme en production : `vite preview` sous `/v2/`, avec les en-têtes de `deploy/docker/headers.inc`.
 * Ces specs ne demandent aucun service : l'API est simulée dans le navigateur (mode `stub` de la CI ou mode `live`, au choix).
 * Toute violation de CSP les fait échouer.
 */
test.describe('v2 sous les en-têtes de production', () => {
  test('la page est envoyée avec la CSP de production', async ({ page }) => {
    await stubApi(page);
    const response = await page.goto(BASE);
    const headers = response!.headers();
    expect(headers['content-security-policy']).toBe(productionCsp());
    expect(headers['content-security-policy']).not.toMatch(/unsafe-inline|unsafe-eval/);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    await expectStart(page); // la page est allée au bout de son chargement : plus aucune requête en attente à la fin du test
  });

  test('écran de démarrage : aucune violation de CSP, aucune erreur, aucune requête hors de l’origine', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const origins = watchOrigins(page);
    const unexpected = await stubApi(page);
    await page.goto(BASE);
    await expectStart(page);
    // le thème est posé avant le premier rendu par `theme-boot.js`, servi comme un fichier (script-src 'self')
    await expect(page.locator('html')).toHaveAttribute('data-mode', /light|dark/);
    // les polices viennent de l'origine (font-src 'self') et sont chargées
    await expect.poll(() => page.evaluate(() => document.fonts.check('400 13px Inter'))).toBe(true);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect([...origins]).toEqual([ORIGIN]);
  });

  test('une adresse profonde retombe sur l’index de la v2, même rechargée', async ({ page }) => {
    const csp = await watchCsp(page);
    await stubApi(page);
    await stubTrackerView(page, { tracker: 'BUG' });
    await page.goto(`${BASE}p/ARI/trackers/BUG`);
    await expectStart(page);
    await page.reload();
    await expectStart(page);
    expect(csp).toEqual([]);
  });

  test('sans session, l’identification est demandée avec l’adresse de retour, préfixe compris', async ({ page }) => {
    await stubApi(page, { authenticated: false });
    await page.route((url) => url.pathname === '/auth/login', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Identification</title>' }),
    );
    const asked = page.waitForRequest((request) => new URL(request.url()).pathname === '/auth/login');
    await page.goto(`${BASE}p/ARI?vue=board`);
    const login = new URL((await asked).url());
    expect(login.searchParams.get('returnTo')).toBe('/v2/p/ARI?vue=board');
    await expect(page).toHaveTitle('Identification'); // la page simulée est affichée : plus aucune requête en attente à la fin du test
  });

  test('preuve : une violation de CSP est bien détectée', async ({ page }) => {
    const csp = await watchCsp(page);
    await stubApi(page);
    await page.goto(BASE);
    await expectStart(page);
    await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'window.__injecte = true';
      document.body.append(script);
      const style = document.createElement('style');
      style.textContent = 'body { outline: 1px solid; }';
      document.head.append(style);
      document.body.setAttribute('style', 'outline: 1px solid');
    });
    await expect.poll(() => csp.length).toBeGreaterThanOrEqual(3);
    expect(csp.join(' | ')).toMatch(/script-src/);
    expect(csp.join(' | ')).toMatch(/style-src-elem/);
    expect(csp.join(' | ')).toMatch(/style-src-attr/);
    expect(await page.evaluate(() => (window as unknown as { __injecte?: boolean }).__injecte)).toBeUndefined();
  });
});
