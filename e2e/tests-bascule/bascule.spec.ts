import { expect, test, type Page } from '@playwright/test';
import { login, ORIGIN } from '../tests-v2/support';

/**
 * Bascule entre l'ancienne et la nouvelle interface (lot L22, B-01), sur la vraie pile : API, Keycloak et base de développement, les
 * deux interfaces servies sur la même origine (`playwright.bascule.config.ts`).
 *
 * Une clé d'organisation, `ui.v2`, inactive par défaut : active, l'ancienne interface renvoie vers `/v2/` + la même adresse ; la
 * nouvelle propose « Revenir à l'ancienne interface » (administration seule quand la clé est active, tout le monde sinon).
 */

const MENU = /^Menu du profil/;
const ENTRY = 'Revenir à l’ancienne interface';

/** Quelle interface est chargée : les fichiers de la v2 sont sous `/v2/assets/`, ceux de la v1 sous `/assets/`. */
async function interfaceOf(page: Page): Promise<'v1' | 'v2'> {
  const scripts = await page.evaluate(() => [...document.scripts].map((s) => new URL(s.src, location.href).pathname));
  if (scripts.some((s) => s.startsWith('/v2/assets/'))) return 'v2';
  if (scripts.some((s) => s.startsWith('/assets/'))) return 'v1';
  throw new Error(`interface inconnue : ${scripts.join(', ')}`);
}

/** L'interrupteur `ui.v2` de l'organisation, lu et écrit comme le fait le navigateur (cookie de session, jeton CSRF). */
async function uiV2(page: Page, enabled?: boolean): Promise<boolean> {
  const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
  if (enabled !== undefined) {
    const put = await page.request.put('/v1/admin/features/ui.v2', {
      data: { enabled },
      headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
    });
    expect(put.ok(), `PUT ui.v2 : ${put.status()}`).toBe(true);
  }
  const features = (await (await page.request.get('/v1/features')).json()) as Record<string, boolean>;
  return features['ui.v2'] === true;
}

/** La coque de la v2 est affichée. */
async function expectV2(page: Page): Promise<void> {
  await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
  expect(await interfaceOf(page)).toBe('v2');
}

/** L'ancienne interface est chargée, et le reste (aucun renvoi tardif vers la v2). */
async function expectV1(page: Page): Promise<void> {
  await expect(page.locator('#root')).not.toBeEmpty();
  await expect.poll(() => interfaceOf(page)).toBe('v1');
  await page.waitForTimeout(1500);
  expect(new URL(page.url()).pathname.startsWith('/v2')).toBe(false);
  expect(await interfaceOf(page)).toBe('v1');
}

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  // État de départ : l'organisation est sur l'ancienne interface (valeur par défaut de la clé).
  await login(page, '/');
  await uiV2(page, false);
});

test.afterEach(async ({ page }) => {
  // L'organisation de test rend l'ancienne interface : les autres suites ne sont pas renvoyées vers la v2.
  await page.goto('/v2/').catch(() => undefined);
  await uiV2(page, false).catch(() => undefined);
});

test.describe('de l’ancienne vers la nouvelle interface', () => {
  test('clé inactive (défaut) : l’ancienne interface reste, à la racine comme sur une adresse profonde', async ({ page }) => {
    expect(await uiV2(page)).toBe(false);
    await page.goto('/');
    await expectV1(page);
    await page.goto('/p/ARI');
    await expectV1(page);
    expect(new URL(page.url()).pathname).toBe('/p/ARI');
  });

  test('clé active : l’adresse est renvoyée sous /v2/, chemin et requête gardés', async ({ page }) => {
    await uiV2(page, true);
    await page.goto('/p/ARI?vue=board');
    await page.waitForURL(/\/v2\/p\/ARI/);
    await expectV2(page);
    const url = new URL(page.url());
    expect(url.pathname).toBe('/v2/p/ARI');
    expect(url.searchParams.get('vue')).toBe('board');
  });

  test('clé active : la racine est renvoyée vers /v2/', async ({ page }) => {
    await uiV2(page, true);
    await page.goto('/');
    await page.waitForURL(/\/v2\/$/);
    await expectV2(page);
  });

  test('l’administration active la bascule depuis les réglages de l’ancienne interface : confirmation, puis arrivée sur l’accueil de la v2', async ({ page }) => {
    await page.goto('/admin');
    await expectV1(page);
    await page.getByRole('tab', { name: 'PPM' }).click();
    const box = page.getByRole('checkbox', { name: /^Nouvelle interface/ });
    await expect(box).not.toBeChecked();
    // annuler la confirmation : rien n'est écrit, la case reste décochée, on reste dans l'ancienne interface
    await box.click();
    const dialog = page.getByRole('dialog', { name: /Passer toute l’organisation à la nouvelle interface/ });
    await expect(dialog).toContainText('chaque personne de l’organisation');
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    await expect(dialog).toBeHidden();
    await expect(box).not.toBeChecked();
    expect(await uiV2(page)).toBe(false);
    await expectV1(page);
    // confirmer : la clé est écrite et l'administration arrive sur l'accueil de la v2 (pas /v2/admin, non livré)
    // `click` et non `check` : la page quitte l'ancienne interface dès que la clé est écrite
    await box.click();
    await page.getByRole('dialog', { name: /Passer toute l’organisation à la nouvelle interface/ }).getByRole('button', { name: 'Passer à la nouvelle interface' }).click();
    await page.waitForURL((url) => url.pathname === '/v2/');
    await expectV2(page);
    expect(await uiV2(page)).toBe(true);
  });

  test('sortie de secours : clé active, /admin reste dans l’ancienne interface ; une autre page de l’ancienne est renvoyée vers la v2', async ({ page }) => {
    await uiV2(page, true);
    await page.goto('/admin');
    await expectV1(page);
    expect(new URL(page.url()).pathname).toBe('/admin');
    // la case est décochable depuis cette page
    await page.getByRole('tab', { name: 'PPM' }).click();
    const box = page.getByRole('checkbox', { name: /^Nouvelle interface/ });
    await expect(box).toBeChecked();
    // quitter l'administration par le menu : la v2 prend le relais, à la même adresse
    await page.getByRole('navigation').getByRole('button', { name: /^Mon travail/ }).first().click();
    await page.waitForURL(/\/v2\//);
    await expectV2(page);
    // décochée depuis l'administration, la clé est rendue sans renvoi
    await page.goto('/admin');
    await expectV1(page);
    await page.getByRole('tab', { name: 'PPM' }).click();
    await page.getByRole('checkbox', { name: /^Nouvelle interface/ }).click();
    await expect.poll(() => uiV2(page)).toBe(false);
    await expectV1(page);
    expect(new URL(page.url()).pathname).toBe('/admin');
  });
});

test.describe('de la nouvelle vers l’ancienne interface', () => {
  test('clé active, administration : « Revenir à l’ancienne interface » demande confirmation, rend la clé inactive et ouvre l’ancienne interface, qui reste', async ({ page }) => {
    await uiV2(page, true);
    await page.goto('/v2/');
    await expectV2(page);
    await page.getByRole('button', { name: MENU }).click();
    await page.getByRole('menuitem', { name: ENTRY }).click();
    const dialog = page.getByRole('dialog', { name: `${ENTRY} ?` });
    await expect(dialog).toContainText('toute l’organisation');
    // « Rester ici » ne change rien
    await dialog.getByRole('button', { name: 'Rester ici' }).click();
    await expect(dialog).toBeHidden();
    expect(await uiV2(page)).toBe(true);
    expect(await interfaceOf(page)).toBe('v2');
    // confirmer
    await page.getByRole('button', { name: MENU }).click();
    await page.getByRole('menuitem', { name: ENTRY }).click();
    await page.getByRole('dialog', { name: `${ENTRY} ?` }).getByRole('button', { name: ENTRY }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await expectV1(page);
    expect(await uiV2(page)).toBe(false);
  });

  test('clé active, administration : le retour confirmé garde le chemin équivalent de la page de la v2', async ({ page }) => {
    await uiV2(page, true);
    await page.goto('/v2/p/ARI?vue=board');
    await expectV2(page);
    await page.getByRole('button', { name: MENU }).click();
    await page.getByRole('menuitem', { name: ENTRY }).click();
    await page.getByRole('dialog', { name: `${ENTRY} ?` }).getByRole('button', { name: ENTRY }).click();
    await page.waitForURL((url) => url.pathname === '/p/ARI');
    await expectV1(page);
    expect(new URL(page.url()).searchParams.get('vue')).toBe('board');
    expect(await uiV2(page)).toBe(false);
  });

  test('clé inactive, v2 ouverte par son adresse : l’entrée ouvre l’ancienne interface sur le chemin équivalent, sans rien écrire', async ({ page }) => {
    await page.goto('/v2/p/ARI');
    await expectV2(page);
    await page.getByRole('button', { name: MENU }).click();
    await page.getByRole('menuitem', { name: ENTRY }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForURL((url) => url.pathname === '/p/ARI');
    await expectV1(page);
    expect(await uiV2(page)).toBe(false);
  });

  test('aller et retour : v1, v2 par la clé, retour à la v1 depuis la v2, puis v2 de nouveau par la clé, sans boucle', async ({ page }) => {
    await page.goto('/');
    await expectV1(page);
    await uiV2(page, true);
    await page.goto('/');
    await page.waitForURL(/\/v2\/$/);
    await expectV2(page);
    await page.getByRole('button', { name: MENU }).click();
    await page.getByRole('menuitem', { name: ENTRY }).click();
    await page.getByRole('dialog', { name: `${ENTRY} ?` }).getByRole('button', { name: ENTRY }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await expectV1(page);
    await uiV2(page, true);
    await page.goto('/p/ARI');
    await page.waitForURL(/\/v2\/p\/ARI$/);
    await expectV2(page);
  });
});

test.describe('hors administration', () => {
  test('clé active : un chef de projet est renvoyé vers la v2 et n’y voit pas d’entrée de retour (elle le ramènerait ici)', async ({ page, browser }) => {
    await uiV2(page, true);
    const context = await browser.newContext();
    const other = await context.newPage();
    try {
      // les interrupteurs lus par la v2 (et non ceux que l'ancienne interface a lus avant de renvoyer) : sans eux le menu n'offre rien
      const featuresRead = other.waitForResponse(
        (r) => r.url().endsWith('/v1/features') && (r.request().headers()['referer'] ?? '').includes('/v2/'),
      );
      await login(other, '/', 'pm.dev', 'dev-only-pm');
      await other.waitForURL(/\/v2\//);
      await expectV2(other);
      await featuresRead;
      await other.getByRole('button', { name: MENU }).click();
      await expect(other.getByRole('menuitem', { name: 'Se déconnecter' })).toBeVisible();
      await expect(other.getByRole('menuitem', { name: ENTRY })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('clé inactive : un chef de projet qui ouvre la v2 par son adresse peut revenir à l’ancienne interface', async ({ page, browser }) => {
    expect(await uiV2(page)).toBe(false);
    const context = await browser.newContext();
    const other = await context.newPage();
    try {
      await login(other, '/v2/', 'pm.dev', 'dev-only-pm');
      await expectV2(other);
      await other.getByRole('button', { name: MENU }).click();
      await other.getByRole('menuitem', { name: ENTRY }).click();
      await other.waitForURL((url) => url.pathname === '/');
      await expectV1(other);
    } finally {
      await context.close();
    }
  });
});
