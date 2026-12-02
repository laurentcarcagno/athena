import { expect, test } from '@playwright/test';
import { BASE, STUB, expectStart, login } from './support';

/**
 * Mesure du flux temps réel (`GET /v1/me/events`) sur un compte sans activité : délai entre l'ouverture de la connexion et le premier
 * message réel. Le gestionnaire de `@athena/web-core` n'émet `resync` qu'à ce premier message (revue L07) : ce délai est celui d'une
 * reprise sur flux calme. L'API n'envoie rien à l'ouverture : le premier message est le battement, toutes les 25 s au plus
 * (`event-stream.ts`, `heartbeatMs`), relevé à chaque passage de la boucle de lecture (3 s).
 *
 * La mesure est consignée dans le rapport (annotation) ; le test échoue si elle dépasse 25 s + un passage de lecture + une marge.
 */
test.skip(STUB, 'Mode stub : pas d’API.');

test('flux calme : délai du premier message après l’ouverture', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, BASE);
  await expectStart(page);
  const measure = await page.evaluate(
    () =>
      new Promise<{ openMs: number; firstMessageMs: number; type: string }>((resolve, reject) => {
        const start = performance.now();
        const source = new EventSource('/v1/me/events');
        let openMs = -1;
        source.onopen = () => (openMs = performance.now() - start);
        source.onerror = () => {
          if (source.readyState === EventSource.CLOSED) {
            source.close();
            reject(new Error('flux refusé'));
          }
        };
        for (const type of ['heartbeat', 'notification', 'unread', 'ticket'])
          source.addEventListener(type, () => {
            source.close();
            resolve({ openMs, firstMessageMs: performance.now() - start, type });
          });
      }),
  );
  test.info().annotations.push({
    type: 'resync',
    description: `ouverture ${Math.round(measure.openMs)} ms, premier message (${measure.type}) ${Math.round(measure.firstMessageMs)} ms`,
  });
  console.log(`flux calme : ouverture ${Math.round(measure.openMs)} ms, premier message (${measure.type}) ${Math.round(measure.firstMessageMs)} ms`);
  expect(measure.openMs).toBeGreaterThanOrEqual(0);
  expect(measure.openMs).toBeLessThan(2_000);
  expect(measure.firstMessageMs).toBeLessThan(30_000);
});
