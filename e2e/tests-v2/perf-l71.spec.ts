import { expect, test } from '@playwright/test';

import {
  BASE,
  STUB,
  expectStart,
  stubApi,
  stubGantt,
  stubSearch,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Mesures de performance du lot L71 (prompt § 10), en mode `stub` (API simulée dans le navigateur, aucun service,
 * port 3100) :
 * - recherche p95 < 500 ms (le p95 est affiché en pied de l'écran Recherche, mesuré côté client sur les 50 derniers appels) ;
 * - mise à jour d'un ticket p95 < 300 ms perçu : l'édition en place est optimiste (la valeur s'affiche tout de suite,
 *   le `PATCH` part aussitôt) — on mesure la saisie jusqu'à l'envoi de l'écriture ;
 * - Gantt fluide à 500 lignes : fenêtre virtualisée bornée et défilement jusqu'à la dernière ligne ;
 * - le chunk ECharts est chargé à la demande : test unitaire `chart-bundle.test.ts` (le paquet d'entrée ne contient
 *   aucun marqueur d'ECharts), rejoué avec la suite web-v2.
 *
 * La liste de 10 000 tickets en moins d'1 s est mesurée à part, dans Chromium, par
 * `pnpm --filter @athena/web-v2 perf:table` (galerie, mode développement de React) : voir `docs/refonte-ihm/perf-L71.md`.
 *
 * En mode `live`, les mêmes critères sont exercés contre la vraie pile par `recherche.spec.ts` (p95 < 500 ms) et
 * `gantt.spec.ts` (500 lignes) ; cette spec y est ignorée.
 */

test.skip(
  !STUB,
  'Mode live : p95 et Gantt mesurés contre la vraie pile dans recherche.spec.ts / gantt.spec.ts.',
);

test.describe('mesures de performance (L71)', () => {
  test('recherche : p95 affiché < 500 ms sur 5 appels (critère § 10)', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubSearch(page);
    await page.goto(`${BASE}recherche`);
    await expectStart(page);
    const box = page.getByRole('textbox', { name: 'Recherche en texte libre' });
    const run = page.locator('main#content').getByRole('button', { name: 'Rechercher' });
    const queries = ['crash', 'watchdog', 'ARI-BUG', 'démarrage', 'régression'];
    for (const [i, q] of queries.entries()) {
      await box.fill(q);
      await run.click();
      // la requête est partie (consignée) et l'URL porte la requête encodée
      await expect.poll(() => sim.queries.length).toBeGreaterThanOrEqual(i + 2); // +1 : la recherche à vide du chargement
      await expect(page).toHaveURL(/\/v2\/recherche\?q=/);
    }
    // 5 requêtes consignées, p95 affiché en pied
    expect(sim.queries.length).toBeGreaterThanOrEqual(6);
    const p95text = await page.getByText(/p95 \d+(\.\d+)? ms/).textContent();
    const p95 = Number(/p95 ([\d.]+) ms/.exec(p95text ?? '')?.[1]);
    console.log(
      `L71 perf recherche : p95 affiché = ${p95} ms (dernier appel et p95 sur ${sim.queries.length} requêtes stub)`,
    );
    expect(p95, `p95 recherche ${p95} ms >= 500 ms`).toBeLessThan(500);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('fiche ticket : saisie → PATCH envoyé en < 300 ms (édition optimiste, perçu < 300 ms)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    await stubTicketMeta(page);
    // définition du tracker (champ titre éditable) et fiche du ticket ; l'écriture part aussitôt (204 simulé)
    await page.route(/\/v1\/projects\/ARI\/trackers\/BUG$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          key: 'BUG',
          name: 'Anomalies',
          typeKey: 'bug',
          category: 'development',
          fields: [
            {
              id: '1',
              key: 'title',
              label: 'Titre',
              type: 'text',
              config: {},
              required: true,
              semanticRole: 'title',
            },
          ],
          statuses: [{ id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' }],
          transitions: [],
        }),
      }),
    );
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-BUG-0001$/, (route) => {
      if (route.request().method() === 'PATCH') return route.fulfill({ status: 204 });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'a1',
          key: 'ARI-BUG-0001',
          trackerKey: 'BUG',
          status: 'open',
          version: 3,
          values: { title: 'Crash au démarrage' },
        }),
      });
    });
    await page.goto(`${BASE}p/ARI/a/ARI-BUG-0001`);
    await expectStart(page);
    // le titre se modifie sur place : clic sur le titre, champ « Titre », Entrée enregistre
    const titleButton = page.getByRole('button', { name: 'Crash au démarrage' });
    await expect(titleButton).toBeVisible();
    await titleButton.click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await expect(input).toBeVisible();
    const t0 = Date.now();
    const sent = page.waitForRequest(
      (r) => r.method() === 'PATCH' && /\/v1\/projects\/ARI\/artifacts\/ARI-BUG-0001/.test(r.url()),
    );
    await input.fill('Crash au démarrage (mesuré L71)');
    await input.press('Enter');
    await sent;
    const dt = Date.now() - t0;
    console.log(
      `L71 perf édition ticket : saisie → PATCH envoyé en ${dt} ms (optimiste, perçu < 300 ms)`,
    );
    expect(dt, `édition perçue ${dt} ms >= 300 ms`).toBeLessThan(300);
    expect(csp).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Gantt 500 lignes : fenêtre bornée et défilement jusqu’à la dernière ligne', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    await stubTicketMeta(page);
    const tasks = Array.from({ length: 500 }, (_, i) => {
      const start = new Date(Date.UTC(2026, 10, 2 + i * 4)).toISOString().slice(0, 10);
      const end = new Date(Date.UTC(2026, 10, 4 + i * 4)).toISOString().slice(0, 10);
      return {
        key: `ARI-TASK-${String(1000 + i)}`,
        title: `Tâche ${i}`,
        parent: null,
        summary: false,
        milestone: false,
        scheduled: true,
        start,
        end,
        plannedStart: start,
        plannedEnd: end,
        duration: 3,
        moved: false,
        slack: i % 5,
        critical: i % 7 === 0,
        progress: null,
        remaining: null,
        tracker: 'TASK',
        version: 1,
        status: { key: 'open', name: 'Ouvert', category: 'todo', color: null },
        assignee: null,
        baselineStart: null,
        baselineEnd: null,
        variance: null,
      };
    });
    await stubGantt(page, 'ARI', { tasks });
    const t0 = Date.now();
    await page.goto(`${BASE}p/ARI/planning`);
    await expectStart(page);
    const section = page.getByRole('region', { name: 'Diagramme de Gantt' });
    await expect(section).toBeVisible();
    const rows = section.locator('.ath-gantt__row');
    await expect(rows.first()).toBeVisible();
    const rendered = await rows.count();
    const tRender = Date.now() - t0;
    // fenêtre virtualisée : bien moins de 500 lignes montées
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(120);
    // défilement fluide jusqu'à la dernière ligne
    const t1 = Date.now();
    await page.mouse.wheel(0, 40000);
    await expect(
      page.getByRole('list', { name: 'Tâches du planning' }).getByText('ARI-TASK-1499'),
    ).toBeVisible();
    const tScroll = Date.now() - t1;
    console.log(
      `L71 perf Gantt : rendu initial ${tRender} ms, ${rendered} lignes montées sur 500, défilement jusqu'à la fin en ${tScroll} ms`,
    );
    expect(tScroll, `défilement Gantt ${tScroll} ms`).toBeLessThan(5000);
    expect(csp).toEqual([]);
    expect(errors).toEqual([]);
  });
});

// La preuve « chunk ECharts hors du paquet initial » est le test unitaire `apps/web-v2/src/chart-bundle.test.ts`,
// rejoué avec la suite web-v2 (voir `docs/refonte-ihm/perf-L71.md`).
