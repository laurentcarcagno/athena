#!/usr/bin/env node
/**
 * Revue de la galerie dans Chromium (lot L16) : axe-core dans un vrai navigateur (contrastes compris, ce que jsdom ne mesure pas) et
 * captures, pour chaque combinaison thème × mode × densité (2 thèmes × 2 modes × 2 densités = 8 contextes), dans chaque langue.
 *
 * Le contexte se pose comme pour une vraie personne : le dernier réglage connu est écrit dans `localStorage` avant le chargement,
 * `theme-boot.js` l'applique avant le premier rendu (comme `captures.mjs`). Toute requête hors du serveur local est interrompue et
 * signalée, ainsi que toute erreur de console. Règles axe : WCAG 2.0, 2.1 et 2.2 de niveau A et AA.
 *
 * Usage : node scripts/review-gallery.mjs [--lot L16] [--lang fr,en] [--themes encre,encre-contraste] [--modes light,dark]
 *                                         [--densities normal,compact] [--width 1440] [--shots non|bandes] [--band 2400] [--bands 1]
 *                                         [--sections gal-components-table,gal-components-chart]
 * Avec `--shots bandes`, la page est coupée en bandes de `--band` pixels de haut (`galerie-<thème>-<mode>-<densité>-<langue>-<n>.png`) :
 * une page entière dépasse la hauteur qu'une capture admet. Sortie 1 s'il reste une violation, une requête externe ou une erreur.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(APP, '..', '..');
const { chromium } = createRequire(join(ROOT, 'e2e', 'package.json'))('@playwright/test');
// axe-core est une dépendance de test de `ui-v2` (D-17) : on le résout depuis ce paquet.
const axeSource = createRequire(join(ROOT, 'packages', 'ui-v2', 'package.json'))('axe-core').source;

const STORAGE_KEY = 'athena.v2.preferences';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function options(argv) {
  const out = {
    lot: 'L16',
    lang: 'fr,en',
    themes: 'encre,encre-contraste',
    modes: 'light,dark',
    densities: 'normal,compact',
    width: '1440',
    shots: 'non',
    band: '2400',
    bands: '1',
    sections: '',
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '');
    if (!key || !Object.hasOwn(out, key) || argv[i + 1] === undefined)
      throw new Error(`Option inconnue ou sans valeur : ${argv[i]}`);
    out[key] = argv[i + 1];
  }
  // Chaque option est contrôlée ici, avant tout démarrage de serveur ou écriture de capture : `--lot` nomme un dossier sous
  // `captures/`, `--sections` des identifiants de la galerie, les autres des valeurs d'une liste fermée ou des entiers.
  if (!/^[A-Za-z0-9_-]+$/.test(out.lot)) throw new Error(`--lot invalide : ${out.lot}`);
  const lists = {
    lang: ['fr', 'en'],
    themes: ['encre', 'encre-contraste'],
    modes: ['light', 'dark'],
    densities: ['normal', 'compact'],
  };
  for (const [key, allowed] of Object.entries(lists))
    for (const value of out[key].split(','))
      if (!allowed.includes(value))
        throw new Error(`--${key} invalide : ${value} (attendu : ${allowed.join(', ')})`);
  if (!['non', 'bandes'].includes(out.shots)) throw new Error(`--shots invalide : ${out.shots}`);
  // Un entier de 1 à 99 999 : `0` ne donnerait ni fenêtre ni bande.
  for (const key of ['width', 'band', 'bands'])
    if (!/^[1-9]\d{0,4}$/.test(out[key])) throw new Error(`--${key} invalide : ${out[key]}`);
  for (const id of out.sections.split(',').filter(Boolean))
    if (!/^gal(-[a-z0-9]+)+$/.test(id)) throw new Error(`--sections invalide : ${id}`);
  return out;
}

async function launch() {
  if (process.env.CHROMIUM_PATH)
    return chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    return await chromium.launch();
  } catch (error) {
    // Repli : le Chromium le plus récent déjà installé par Playwright (comme `captures.mjs`).
    const base =
      process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), 'AppData', 'Local', 'ms-playwright');
    const exe = existsSync(base)
      ? readdirSync(base)
          .filter((d) => /^chromium-\d+$/.test(d))
          .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
          .flatMap((d) =>
            ['chrome-win/chrome.exe', 'chrome-win64/chrome.exe', 'chrome-linux/chrome'].map((p) =>
              join(base, d, p),
            ),
          )
          .find(existsSync)
      : undefined;
    if (!exe) throw error;
    return chromium.launch({ executablePath: exe });
  }
}

async function main() {
  const o = options(process.argv.slice(2));
  const width = Number(o.width);
  const out = join(ROOT, 'docs', 'refonte-ihm', 'captures', o.lot);
  if (o.shots !== 'non') mkdirSync(out, { recursive: true });

  const server = await createServer({
    root: APP,
    server: { port: 0, strictPort: false, host: '127.0.0.1' },
    logLevel: 'error',
  });
  await server.listen();
  const origin = new URL(
    server.resolvedUrls?.local[0] ?? `http://127.0.0.1:${server.config.server.port}/`,
  ).origin;
  const base = server.config.base.replace(/\/$/, '');
  const browser = await launch();
  const problems = [];
  let runs = 0;
  try {
    for (const lang of o.lang.split(','))
      for (const theme of o.themes.split(','))
        for (const mode of o.modes.split(','))
          for (const density of o.densities.split(',')) {
            const label = `${lang} ${theme} ${mode} ${density}`;
            const context = await browser.newContext({
              viewport: { width, height: 940 },
              deviceScaleFactor: 1,
              locale: lang === 'en' ? 'en-US' : 'fr-FR',
              reducedMotion: 'reduce',
            });
            await context.addInitScript(
              ([key, value]) => {
                try {
                  window.localStorage.setItem(key, value);
                } catch {
                  /* stockage bloqué : le contrôle du contexte posé échouera */
                }
              },
              [STORAGE_KEY, JSON.stringify({ family: theme, mode, density, locale: lang })],
            );
            const page = await context.newPage();
            await page.route('**/*', (route) => {
              const url = route.request().url();
              if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) {
                if (new URL(url).pathname === '/auth/session')
                  return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ authenticated: false }),
                  });
                return route.continue();
              }
              problems.push(`${label} : requête externe ${url}`);
              return route.abort();
            });
            page.on('pageerror', (e) => problems.push(`${label} : erreur de page : ${e.message}`));
            page.on(
              'console',
              (m) => m.type() === 'error' && problems.push(`${label} : console : ${m.text()}`),
            );
            await page.goto(`${origin}${base}/_galerie`, { waitUntil: 'load' });
            await page.waitForSelector('h1');
            await page.evaluate(() => document.fonts.ready);
            const applied = await page.evaluate(() => ({
              theme: document.documentElement.dataset.theme,
              mode: document.documentElement.dataset.mode,
              density: document.documentElement.dataset.density,
              lang: document.documentElement.lang,
            }));
            if (
              applied.theme !== theme ||
              applied.mode !== mode ||
              applied.density !== density ||
              !applied.lang.startsWith(lang)
            )
              problems.push(`${label} : contexte posé ${JSON.stringify(applied)}`);
            // Le graphique charge son moteur à la demande : attendre qu'il soit tracé avant de mesurer (les états de chargement montrés
            // par la galerie gardent `aria-busy`, ce n'est pas une attente).
            await page
              .waitForSelector('figure.ath-chart:not([aria-busy]) svg', { timeout: 15000 })
              .catch(() => problems.push(`${label} : le graphique n'est pas tracé`));
            await page.addScriptTag({ content: axeSource });
            // La règle `color-contrast` est écartée sur le seul exemple du texte désactivé (WCAG 1.4.3 exempte un composant inactif) :
            // les autres règles s'y appliquent, et le contraste de tout le reste.
            const result = await page.evaluate(async (tags) => {
              const raw = await axe.run(document, { runOnly: { type: 'tag', values: tags } });
              const inactive = (node) =>
                node.target.length === 1 &&
                Boolean(document.querySelector(node.target[0])?.closest('[data-inactive-sample]'));
              const violations = raw.violations
                .map((v) => ({
                  ...v,
                  nodes: v.id === 'color-contrast' ? v.nodes.filter((n) => !inactive(n)) : v.nodes,
                }))
                .filter((v) => v.nodes.length > 0);
              return { violations, passes: raw.passes };
            }, TAGS);
            runs++;
            for (const v of result.violations) {
              problems.push(
                `${label} : axe ${v.id} (${v.impact}) sur ${v.nodes.length} élément(s) : ${v.nodes
                  .slice(0, 3)
                  .map((n) => `${n.target.join(' ')} ${(n.any[0]?.message ?? '').slice(0, 120)}`)
                  .join(' ; ')}`,
              );
            }
            if (o.shots !== 'non') {
              const total = await page.evaluate(() => document.documentElement.scrollHeight);
              const band = Number(o.band);
              // Une page entière dépasse la hauteur qu'une capture admet : les premières bandes (les jetons), et les sections demandées.
              for (let y = 0, n = 1; y < total && n <= Number(o.bands); y += band, n++) {
                const file = `galerie-${theme}-${mode}-${density}-${lang}-${String(n).padStart(2, '0')}.png`;
                await page.screenshot({
                  path: join(out, file),
                  fullPage: true,
                  clip: { x: 0, y, width, height: Math.min(band, total - y) },
                });
              }
              for (const id of o.sections.split(',').filter(Boolean))
                await page
                  .locator(`section[aria-labelledby="${id}"]`)
                  .or(page.locator(`div#${id}`))
                  .first()
                  .screenshot({ path: join(out, `${id}-${theme}-${mode}-${density}-${lang}.png`) });
            }
            console.log(
              `${label} : ${result.violations.length} violation(s), ${result.passes.length} règles passées`,
            );
            await context.close();
          }
  } finally {
    await browser.close();
    await server.close();
  }
  if (problems.length) {
    console.error('Problèmes relevés :');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(
    `${runs} contexte(s) : aucune violation axe, aucune requête externe, aucune erreur de console.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
