import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import {
  BASE,
  STUB,
  expectStart,
  stubApi,
  stubBacklog,
  stubBoard,
  stubCapacity,
  stubCharge,
  stubDashboard,
  stubDocs,
  stubFinance,
  stubGantt,
  stubInbox,
  stubL67Admin,
  stubL68Admin,
  stubL69Admin,
  stubL70Profile,
  stubOverview,
  stubPortfolios,
  stubReports,
  stubRisques,
  stubSearch,
  stubSettings,
  stubTicketMeta,
  stubTrackerView,
  watchCsp,
} from './support';

/**
 * Audit axe du lot L71 (prompt § 10 : « audit axe en navigateur sur tous les thèmes × 2 modes × écrans principaux,
 * sans violation ») : les « 3 thèmes » du plan sont clair, sombre et contraste élevé (Q5), couverts par les deux
 * familles de jetons `encre` et `encre-contraste` en deux modes — 4 contextes :
 *
 *   encre × clair, encre × sombre, encre-contraste × clair, encre-contraste × sombre.
 *
 * Chaque contexte parcourt les écrans principaux de `docs/ui-v2/urls.md` (API simulée dans le navigateur, mode `stub`,
 * aucun service) et passe axe-core 4.10 (WCAG 2.0 à 2.2, A et AA, contrastes compris) : **zéro violation attendue**.
 * Le thème et le mode sont posés comme pour une vraie personne : `localStorage` avant le chargement, appliqué par
 * `theme-boot.js` avant le premier rendu ; le test vérifie `data-theme`/`data-mode` sur la racine.
 *
 * En mode `live` cette spec est ignorée (les parcours live des écrans sont dans les specs dédiées) ; elle tourne en
 * CI en mode `stub` (`pnpm test:v2:stub`, port 3100 libre).
 */

const STORAGE_KEY = 'athena.v2.preferences';

const CONTEXTS = [
  { family: 'encre', mode: 'light' },
  { family: 'encre', mode: 'dark' },
  { family: 'encre-contraste', mode: 'light' },
  { family: 'encre-contraste', mode: 'dark' },
] as const;

/** Écrans principaux (urls.md) et le stub de leurs lectures. */
const SCREENS: { name: string; path: string; stub?: (page: Page) => Promise<unknown> }[] = [
  {
    name: 'mon-travail',
    path: `${BASE}`,
    stub: async (p) => (await stubTicketMeta(p), await stubDashboard(p)),
  },
  { name: 'notifications', path: `${BASE}notifications`, stub: (p) => stubInbox(p) },
  { name: 'recherche', path: `${BASE}recherche`, stub: (p) => stubSearch(p) },
  { name: 'portefeuilles', path: `${BASE}portefeuilles`, stub: (p) => stubPortfolios(p) },
  {
    name: 'charge',
    path: `${BASE}charge`,
    stub: async (p) => (await stubCapacity(p), await stubCharge(p)),
  },
  { name: 'capacite', path: `${BASE}capacite`, stub: (p) => stubCapacity(p) },
  { name: 'finances', path: `${BASE}finances`, stub: (p) => stubFinance(p) },
  {
    name: 'admin',
    path: `${BASE}admin`,
    stub: async (p) => (await stubL67Admin(p), await stubL68Admin(p), await stubL69Admin(p)),
  },
  { name: 'vue-ensemble', path: `${BASE}p/ARI`, stub: (p) => stubOverview(p) },
  {
    name: 'backlog',
    path: `${BASE}p/ARI/backlog`,
    stub: async (p) => (await stubTicketMeta(p), await stubBacklog(p)),
  },
  {
    name: 'board',
    path: `${BASE}p/ARI/board`,
    stub: async (p) => (await stubTicketMeta(p), await stubBoard(p)),
  },
  { name: 'planning', path: `${BASE}p/ARI/planning`, stub: (p) => stubGantt(p) },
  {
    name: 'tracker-tableau',
    path: `${BASE}p/ARI/t/BUG/tableau`,
    stub: async (p) => (await stubTicketMeta(p), await stubTrackerView(p, { tracker: 'BUG' })),
  },
  { name: 'documents', path: `${BASE}p/ARI/documents`, stub: (p) => stubDocs(p) },
  {
    name: 'rapports-avancement',
    path: `${BASE}p/ARI/rapports/avancement`,
    stub: (p) => stubReports(p),
  },
  { name: 'rapports-risques', path: `${BASE}p/ARI/rapports/risques`, stub: (p) => stubRisques(p) },
  { name: 'parametres', path: `${BASE}p/ARI/parametres/membres`, stub: (p) => stubSettings(p) },
  { name: 'fiche', path: `${BASE}p/ARI/a/ARI-BUG-0001`, stub: (p) => stubTicketMeta(p) },
  { name: 'profil', path: `${BASE}profil`, stub: (p) => stubL70Profile(p) },
  { name: 'aide', path: `${BASE}help` },
];

const axeSource = readFileSync(join(process.cwd(), 'node_modules/axe-core/axe.min.js'), 'utf8');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

async function violations(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async (tags) => {
    const result = await (
      window as unknown as {
        axe: {
          run: (
            c: Document,
            o: unknown,
          ) => Promise<{
            violations: Array<{
              id: string;
              nodes: Array<{ target: string[]; failureSummary?: string }>;
            }>;
          }>;
        };
      }
    ).axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return result.violations.map(
      (v) =>
        `${v.id} : ${v.nodes
          .slice(0, 3)
          .map(
            (n) =>
              `${n.target.join(' ')} (${(n.failureSummary ?? '').split('\n').slice(1, 2).join('').trim()})`,
          )
          .join(' ; ')}`,
    );
  }, TAGS);
}

test.skip(
  !STUB,
  'Mode live : les parcours de ces écrans sont joués contre la vraie pile dans leurs specs dédiées.',
);

for (const { family, mode } of CONTEXTS) {
  test(`axe sans violation : ${family} × ${mode} × écrans principaux`, async ({ page }) => {
    test.setTimeout(420_000);
    // thème et mode posés comme pour une vraie personne, avant le premier rendu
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
    await stubApi(page); // posé en premier : les stubs d'écran posés ensuite gagnent (dernière route posée)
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
    const found: string[] = [];
    for (const screen of SCREENS) {
      await test.step(`${screen.name}`, async () => {
        if (screen.stub) await screen.stub(page);
        // reposé après le stub de l'écran : stubL70Profile pose ses propres préférences, la dernière route posée gagne
        await posePreferences();
        await page.goto(screen.path);
        await expectStart(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', family);
        await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
        await page.evaluate(() => document.fonts.ready);
        const v = await violations(page);
        if (v.length) found.push(`${screen.name} : ${v.join(' | ')}`);
      });
    }
    console.log(
      `L71 axe ${family} × ${mode} : ${SCREENS.length} écrans, ${found.length} écran(s) avec violation`,
    );
    expect(found, `violations axe (${family} × ${mode}) : ${found.join(' || ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
  });
}
