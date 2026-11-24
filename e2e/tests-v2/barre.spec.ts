import { expect, test, type Page } from '@playwright/test';
import { BASE, STUB, expectStart, stubApi, watchCsp, watchErrors } from './support';

/**
 * Barre haute de la v2 (L18), sous les en-têtes de production, API simulée : le champ qui ouvre la palette, Ctrl K, la cloche et ses
 * non lues, le chronomètre et son enregistrement, le menu du profil. Les lectures sur les comptes réels sont dans `roles.spec.ts`.
 */
test.skip(!STUB, 'Mode stub seulement : l’API est simulée dans le navigateur.');

const NOTES = {
  unread: 2,
  items: [
    { id: 'n1', event: 'comment', project: 'ARI', key: 'ARI-1', actor: 'bob', actorName: 'Bob', read: false, createdAt: new Date(Date.now() - 12 * 60_000).toISOString() },
    { id: 'n2', event: 'mention', project: 'ARI', key: 'ARI-2', actor: 'cy', actorName: 'Cy', read: false, createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString() },
  ],
};

/** Notifications simulées ; les écritures sont consignées. */
async function stubNotes(page: Page): Promise<unknown[]> {
  const writes: unknown[] = [];
  await page.route(/\/v1\/me\/notifications(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTES) }),
  );
  await page.route('**/v1/me/notifications/read', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"updated":2}' });
  });
  return writes;
}

test.describe('barre haute', () => {
  test('est complète, sans violation de CSP, erreur de console ni appel imprévu', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubNotes(page);
    await page.goto(`${BASE}p/ARI/backlog`);
    await expectStart(page);
    const bar = page.locator('header.ath-shell__bar');
    await expect(bar.getByRole('navigation', { name: 'Fil d’Ariane' })).toContainText('ARI');
    await expect(bar.getByRole('button', { name: /Rechercher ou agir/ })).toBeVisible();
    await expect(bar.getByRole('button', { name: /Créer/ })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Notifications, 2 non lues' })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Menu du profil de Admin Dev' })).toBeVisible();
    // le chronomètre n'existe que s'il a été démarré
    await expect(bar.getByRole('button', { name: /Chronomètre/ })).toHaveCount(0);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('le champ et Ctrl K ouvrent la palette ; Échap la ferme et rend le focus', async ({ page }) => {
    await stubApi(page);
    await page.goto(BASE);
    const field = page.getByRole('button', { name: /Rechercher ou agir/ });
    await field.click();
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toBeVisible();
    await expect(page.getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(field).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toBeVisible();
  });

  test('la cloche montre les non lues, « Tout marquer comme lu » écrit sur l’API', async ({ page }) => {
    await stubApi(page);
    const writes = await stubNotes(page);
    await page.goto(BASE);
    await page.getByRole('button', { name: 'Notifications, 2 non lues' }).click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await expect(panel.getByText('Bob a commenté ARI-1')).toBeVisible();
    await panel.getByRole('button', { name: 'Tout marquer comme lu' }).click();
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
    expect(writes).toEqual([{ all: true, read: true }]);
  });

  test('Créer annonce que la création arrive ; le menu du profil offre la déconnexion', async ({ page }) => {
    await stubApi(page);
    await page.goto(BASE);
    await page.getByRole('button', { name: /Créer/ }).click();
    await expect(page.getByText(/Créer un ticket arrive bientôt/)).toBeVisible();
    await page.getByRole('button', { name: 'Menu du profil de Admin Dev' }).click();
    await expect(page.getByRole('menuitem', { name: 'Se déconnecter' })).toBeVisible();
  });

  test('un chronomètre démarré est montré, se met en pause, et « Terminer » enregistre le temps puis le retire', async ({ page }) => {
    await stubApi(page);
    const posts: unknown[] = [];
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-1\/worklog$/, (route) => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"w1"}' });
    });
    await page.addInitScript(() => {
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (!localStorage.getItem('athena.v2.timer.admin.dev'))
        localStorage.setItem(
          'athena.v2.timer.admin.dev',
          JSON.stringify({ project: 'ARI', ticket: 'ARI-1', day, elapsedMs: 0, startedAt: Date.now() - 95 * 60_000 }),
        );
    });
    await page.goto(BASE);
    const pill = page.getByRole('button', { name: 'Chronomètre en cours sur ARI-1, mettre en pause' });
    await expect(pill).toBeVisible();
    await pill.click();
    await expect(page.getByRole('button', { name: 'Chronomètre en pause sur ARI-1, reprendre' })).toBeVisible();
    await page.getByRole('button', { name: 'Terminer le chronomètre' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer le temps passé' });
    await expect(dialog.getByRole('textbox', { name: 'Durée' })).toHaveValue(/^1 h 3[5-6]$/);
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText(/enregistré sur ARI-1/)).toBeVisible();
    expect(posts).toHaveLength(1);
    expect((posts[0] as { minutes: number }).minutes).toBeGreaterThanOrEqual(95);
    await expect(page.getByRole('button', { name: /Chronomètre/ })).toHaveCount(0);
  });

  test('sous 820 px, la barre tient dans la fenêtre : la loupe et « + » gardent leur nom, aucun défilement horizontal', async ({ page }) => {
    await stubApi(page);
    await stubNotes(page);
    // avec un chronomètre en cours : c'est le cas où la barre manque le plus de place
    await page.addInitScript(() => {
      localStorage.setItem(
        'athena.v2.timer.admin.dev',
        JSON.stringify({ project: 'ARI', ticket: 'ARI-1', day: '2026-11-24', elapsedMs: 0, startedAt: Date.now() - 60_000 }),
      );
    });
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${BASE}p/ARI/backlog`);
    // sous 1024 px le rail est en superposition : `expectStart` (qui attend le rail) ne s'applique pas
    await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /Rechercher ou agir/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Créer/ })).toBeVisible();
    // la page courante se lit toujours : le fil d'Ariane a sa rangée sous les contrôles
    const crumbs = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    await expect(crumbs).toBeVisible();
    await expect(crumbs).toContainText('Backlog');
    await expect(page.getByRole('button', { name: /Chronomètre en cours/ })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const bar = await page.locator('header.ath-shell__bar').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(bar).toBeLessThanOrEqual(0);
  });
});
