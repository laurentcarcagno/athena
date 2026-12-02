import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import {
  BASE,
  STUB,
  expectStart,
  stubApi,
  stubBacklog,
  stubBoard,
  stubDashboard,
  stubGantt,
  stubInbox,
  stubOverview,
  stubPortfolios,
  stubReports,
  stubSearch,
  stubTicketMeta,
  stubTrackerView,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Nouvelles références visuelles de la v2 (lot L71) : à la place des 96 captures de la v1
 * (`e2e/tests/visuel.spec.ts`, 13 écrans × 2 modes × 4 largeurs), 96 captures de la v2 :
 *
 *   12 écrans principaux × 4 contextes (encre clair, encre sombre, contraste élevé clair, contraste élevé sombre —
 *   les « 3 thèmes × 2 modes » du plan, Q5) × 2 largeurs (1440×940 bureau, 390×844 téléphone).
 *
 * Lancé seulement à la demande (la suite ordinaire l'ignore), depuis `e2e/` en mode `stub` (API simulée dans le
 * navigateur, aucun service, port 3100) :
 *
 *   VISUEL_V2=1 E2E_V2_MODE=stub E2E_V2_PORT=3100 playwright test -c playwright.v2.stub.config.ts visuel-v2 --max-workers=1
 *
 * Les captures vont dans `docs/refonte-ihm/captures/L71/` (versionnées, relues par l'utilisateur à l'arrêt de fin
 * de lot). Le thème et le mode sont posés comme pour une vraie personne (`localStorage` avant le chargement,
 * `theme-boot.js` avant le premier rendu) ; `data-theme`/`data-mode` sont contrôlés. Masquage des éléments
 * temporels (`time`, repère « aujourd'hui » du Gantt, pied de performance de la Recherche
 * `.ath-recherche__perf` — `last`/`p95` mesurés à chaque run), animations désactivées, caret caché.
 */

test.skip(
  !process.env['VISUEL_V2'],
  'captures visuelles v2 : VISUEL_V2=1 (voir l’en-tête de la spec)',
);
test.skip(!STUB, 'captures v2 produites en mode stub (aucun service requis)');

const OUT = join(process.cwd(), '..', 'docs', 'refonte-ihm', 'captures', 'L71');

const STORAGE_KEY = 'athena.v2.preferences';

const CONTEXTS = [
  { label: 'encre-clair', family: 'encre', mode: 'light' },
  { label: 'encre-sombre', family: 'encre', mode: 'dark' },
  { label: 'contraste-clair', family: 'encre-contraste', mode: 'light' },
  { label: 'contraste-sombre', family: 'encre-contraste', mode: 'dark' },
] as const;

const WIDTHS = [
  { width: 1440, height: 940 },
  { width: 390, height: 844 },
] as const;

/** 12 écrans principaux (urls.md) et le stub de leurs lectures. */
const SCREENS: { name: string; path: string; stub?: (page: Page) => Promise<unknown> }[] = [
  {
    name: 'mon-travail',
    path: `${BASE}`,
    stub: async (p) => (await stubTicketMeta(p), await stubDashboard(p)),
  },
  { name: 'recherche', path: `${BASE}recherche`, stub: (p) => stubSearch(p) },
  { name: 'notifications', path: `${BASE}notifications`, stub: (p) => stubInbox(p) },
  { name: 'portefeuilles', path: `${BASE}portefeuilles`, stub: (p) => stubPortfolios(p) },
  { name: 'admin', path: `${BASE}admin` },
  { name: 'vue-ensemble', path: `${BASE}p/ARI`, stub: (p) => stubOverview(p) },
  {
    name: 'tracker-tableau',
    path: `${BASE}p/ARI/t/BUG/tableau`,
    stub: async (p) => (await stubTicketMeta(p), await stubTrackerView(p, { tracker: 'BUG' })),
  },
  { name: 'fiche', path: `${BASE}p/ARI/a/ARI-BUG-0001`, stub: (p) => stubTicketMeta(p) },
  {
    name: 'board',
    path: `${BASE}p/ARI/board`,
    stub: async (p) => (await stubTicketMeta(p), await stubBoard(p)),
  },
  {
    name: 'backlog',
    path: `${BASE}p/ARI/backlog`,
    stub: async (p) => (await stubTicketMeta(p), await stubBacklog(p)),
  },
  { name: 'planning', path: `${BASE}p/ARI/planning`, stub: (p) => stubGantt(p) },
  { name: 'rapports', path: `${BASE}p/ARI/rapports/avancement`, stub: (p) => stubReports(p) },
];

for (const { label, family, mode } of CONTEXTS) {
  test(`références visuelles v2 : ${label}`, async ({ page }) => {
    test.setTimeout(420_000);
    mkdirSync(OUT, { recursive: true });
    await page.context().addInitScript(
      ([key, value]) => {
        try {
          window.localStorage.setItem(key, value);
        } catch {
          /* stockage bloqué : le contrôle data-theme échouera */
        }
      },
      [STORAGE_KEY, JSON.stringify({ family, mode, density: 'normal', locale: 'fr' })],
    );
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page); // posé en premier : les stubs d'écran posés ensuite gagnent
    // préférences du compte : la famille et le mode du contexte (le compte l'emporte sur le réglage local une fois chargé)
    const posePreferences = () =>
      page.route('**/v1/me/preferences', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ family, theme: mode, density: 'normal', locale: 'fr' }),
        }),
      );
    await posePreferences();
    for (const screen of SCREENS) {
      await test.step(`${screen.name}`, async () => {
        if (screen.stub) await screen.stub(page);
        // reposé après le stub de l'écran : stubL70Profile pose ses propres préférences, la dernière route posée gagne
        await posePreferences();
        await page.setViewportSize({ ...WIDTHS[0] });
        await page.goto(screen.path);
        await expectStart(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', family);
        await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
        await page.evaluate(() => document.fonts.ready);
        for (const { width, height } of WIDTHS) {
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(200); // le redimensionnement recalcule (ResizeObserver)
          await page.screenshot({
            path: join(OUT, `${label}-${width}-${screen.name}.png`),
            fullPage: true,
            animations: 'disabled',
            caret: 'hide',
            mask: [
              page.locator('time'),
              page.locator('.ath-gantt-today'),
              page.locator('.ath-recherche__perf'),
            ],
          });
        }
      });
    }
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
}
