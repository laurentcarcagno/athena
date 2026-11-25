import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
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

/**
 * L'ordre du flux réel : le serveur envoie `notification` (une nouvelle, sans contenu) puis `unread` (le nombre exact). La cloche
 * annonce l'arrivée à ce second message (`notifications.ts`) : si l'API changeait cet ordre, l'annonce porterait un nombre faux. La
 * notification est écrite dans la base de test pour la personne connectée, comme le ferait un commentaire d'un autre compte.
 */
test.describe('flux de notifications réel (L18)', () => {
  test('`unread` suit `notification`, et la cloche annonce l’arrivée avec le nombre exact', async ({ page }) => {
    test.setTimeout(60_000);
    await login(page, BASE);
    await expectStart(page);
    const bar = page.locator('header.ath-shell__bar');
    await expect(bar.getByRole('button', { name: /^Notifications/ })).toBeVisible();
    const subject = await page.evaluate(async () => {
      const session = (await (await fetch('/auth/session')).json()) as { user: { id?: string; username: string } };
      return session.user.id ?? session.user.username;
    });
    // un second flux, pour observer l'ordre des messages que le serveur envoie (la limite est de trois par personne)
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __flux: string[] }).__flux = seen;
      const source = new EventSource('/v1/me/events');
      for (const type of ['notification', 'unread']) source.addEventListener(type, () => seen.push(type));
    });
    await page.waitForTimeout(1500);
    const before = await bar.getByRole('button', { name: /^Notifications/ }).getAttribute('aria-label');

    const require = createRequire(resolve('../apps/api/package.json'));
    const { Client } = require('pg') as typeof import('pg');
    const env = readFileSync('../deploy/dev/.env', 'utf8');
    const password = /^POSTGRES_PASSWORD=(.+)$/m.exec(env)![1]!.trim();
    const withDb = async <T>(run: (db: import('pg').Client) => Promise<T>): Promise<T> => {
      const db = new Client({ connectionString: `postgres://athena:${encodeURIComponent(password)}@127.0.0.1:5432/athena_e2e` });
      await db.connect();
      try {
        return await run(db);
      } finally {
        await db.end();
      }
    };
    const id = await withDb(async (db) => {
      const project = (await db.query("select id, organization_id from project where key = 'ARI'")).rows[0] as { id: string; organization_id: string };
      const row = await db.query(
        "insert into notification (organization_id, recipient, event, project_id, actor) values ($1, $2, 'comment', $3, 'pm.dev') returning id",
        [project.organization_id, subject, project.id],
      );
      return (row.rows[0] as { id: string }).id;
    });
    try {
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { __flux: string[] }).__flux), { timeout: 20_000 })
        .toContain('unread');
      const flux = await page.evaluate(() => (window as unknown as { __flux: string[] }).__flux);
      expect(flux.indexOf('notification'), `ordre reçu : ${flux.join(', ')}`).toBeGreaterThanOrEqual(0);
      expect(flux.indexOf('notification')).toBeLessThan(flux.indexOf('unread'));
      // la cloche et la région d'annonce de la coque ont reçu la même arrivée, avec le nombre exact
      await expect(bar.getByRole('button', { name: /^Notifications, \d+ non lue/ })).toBeVisible();
      await expect(bar.getByRole('status').filter({ hasText: /Nouvelle notification\. \d+ non lue/ })).toHaveCount(1);
      expect(before).not.toBe(await bar.getByRole('button', { name: /^Notifications/ }).getAttribute('aria-label'));
    } finally {
      // la notification d'essai est retirée : la base de test ne garde rien de ce parcours
      await withDb((db) => db.query('delete from notification where id = $1', [id]));
    }
  });
});
