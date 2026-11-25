import { expect, test } from '@playwright/test';
import { BASE, STUB, expectStart, login, watchErrors } from './support';

/**
 * Le réseau, sur la vraie pile (lot L22, reprise des puces de L21) : un navigateur qui perd le réseau plus de 15 s, puis le retrouve.
 *  - le bandeau « hors ligne » parle seul pendant la coupure ;
 *  - au retour, aucun bandeau « perdue » ne traîne et le toast poli arrive.
 *
 * Limite : l'émulation de coupure de Chromium (`setOffline`) laisse ouvert le flux déjà établi, il n'y a donc pas de réouverture à
 * observer ici ; la réouverture immédiate (`EventStream.retryNow`) est couverte par `event-stream.test.ts` et `network.test.tsx`.
 *
 * Le serveur envoie son premier battement jusqu'à 25 s après l'ouverture (B-08) : le flux n'est « confirmé » qu'alors, et seul un flux
 * confirmé peut être dit perdu. Le test attend donc ce premier battement pour se placer dans le cas qui compte.
 */
test.skip(STUB, 'Mode stub : ni Keycloak ni API.');
test.setTimeout(120_000);

const LOST = 'La connexion à Athena est perdue.';
const BACK = 'Connexion rétablie.';

test('coupure de plus de 15 s puis retour : « hors ligne » pendant, rien qui traîne après, toast de retour',async ({ page, context }) => {
  const errors = watchErrors(page);
  const streams: number[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/v1/me/events')) streams.push(Date.now());
  });
  await login(page, BASE);
  await expectStart(page);
  // le premier battement du serveur confirme le flux (jusqu'à 25 s)
  await expect.poll(() => streams.length, { message: 'le flux en direct est ouvert' }).toBeGreaterThan(0);
  await page.waitForTimeout(28_000);
  const live = page.locator('.ath-shell__live');
  await expect(live).toHaveText('');

  await context.setOffline(true);
  await expect(live).toContainText('hors ligne');
  // plus de 15 s hors ligne : le délai de « perdue » aurait expiré si le bandeau « hors ligne » ne parlait pas seul
  await page.waitForTimeout(17_000);
  await expect(live).toContainText('hors ligne');
  await expect(live).not.toContainText(LOST);

  await context.setOffline(false);
  // le bandeau s'efface et le toast poli le dit
  await expect(live).toHaveText('', { timeout: 5_000 });
  await expect(page.getByText(BACK)).toBeVisible({ timeout: 5_000 });
  // et rien ne vient dire « perdue » ensuite, même après le délai de 15 s
  await page.waitForTimeout(16_000);
  await expect(live).not.toContainText(LOST);
  await expect(live).toHaveText('');
  expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
});
