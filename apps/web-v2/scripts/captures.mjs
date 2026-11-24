#!/usr/bin/env node
/**
 * Captures de la galerie des jetons : thème × mode × largeur, dans `docs/refonte-ihm/captures/<lot>/` (plan, règle 8 des lots).
 *
 * Le script démarre le serveur de développement de Vite (la galerie n'existe qu'en développement), ouvre la galerie avec Playwright
 * et prend une capture pleine page par combinaison. Le thème et le mode passent par le même chemin que pour une vraie personne :
 * le dernier réglage connu est posé dans `localStorage` avant le chargement, `theme-boot.js` l'applique avant le premier rendu.
 * Aucun accès au réseau : toute requête hors du serveur local est interrompue et signalée (sortie 1), ainsi que toute erreur de console.
 *
 * Usage : node scripts/captures.mjs [--lot L08] [--themes encre,encre-contraste] [--modes light,dark] [--widths 1440,390]
 *                                   [--density normal] [--lang fr] [--path /_galerie] [--out dossier]
 *                                   [--selector '#gal-components'] [--name composants] [--click 'Ouvrir le menu']
 * Avec `--selector`, la capture est celle de l'élément (et non de la page entière) ; `--name` préfixe le fichier (défaut `galerie`).
 * Navigateur : Chromium de Playwright, sinon le plus récent installé ; CHROMIUM_PATH impose un exécutable.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(APP, '..', '..');
// Playwright n'est déclaré que dans `e2e` (D-02) : on le résout depuis ce paquet.
const { chromium } = createRequire(join(ROOT, 'e2e', 'package.json'))('@playwright/test');

const STORAGE_KEY = 'athena.v2.preferences';
/** Hauteurs de fenêtre : 1440x940 au bureau (plan, règle 8), 390x844 au téléphone. */
const HEIGHTS = { 1440: 940, 390: 844 };

function options(argv) {
  const out = {
    lot: 'L08',
    themes: 'encre,encre-contraste',
    modes: 'light,dark',
    widths: '1440,390',
    density: 'normal',
    lang: 'fr',
    path: '/_galerie',
    selector: '',
    click: '',
    name: 'galerie',
    out: '',
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '');
    if (!key || !(key in out) || argv[i + 1] === undefined)
      throw new Error(`Option inconnue ou sans valeur : ${argv[i]}`);
    out[key] = argv[i + 1];
  }
  out.out ||= join(ROOT, 'docs', 'refonte-ihm', 'captures', out.lot);
  return out;
}

async function launch() {
  if (process.env.CHROMIUM_PATH)
    return chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    return await chromium.launch();
  } catch (error) {
    const base =
      process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), 'AppData', 'Local', 'ms-playwright');
    const exe = existsSync(base)
      ? readdirSync(base)
          .filter((d) => /^chromium-\d+$/.test(d))
          .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
          .flatMap((d) =>
            [
              'chrome-win/chrome.exe',
              'chrome-win64/chrome.exe',
              'chrome-linux/chrome',
              'chrome-linux64/chrome',
              'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
            ].map((p) => join(base, d, p)),
          )
          .find(existsSync)
      : undefined;
    if (!exe) throw error;
    console.warn(`Chromium de Playwright absent, repli sur ${exe}`);
    return chromium.launch({ executablePath: exe });
  }
}

async function main() {
  const o = options(process.argv.slice(2));
  const themes = o.themes.split(',');
  const modes = o.modes.split(',');
  const widths = o.widths.split(',').map(Number);
  mkdirSync(o.out, { recursive: true });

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
  let count = 0;
  try {
    for (const theme of themes)
      for (const mode of modes)
        for (const width of widths) {
          const height = HEIGHTS[width] ?? 844;
          const context = await browser.newContext({
            viewport: { width, height },
            deviceScaleFactor: 1,
            locale: o.lang === 'en' ? 'en-US' : 'fr-FR',
            reducedMotion: 'reduce',
          });
          await context.addInitScript(
            ([key, value]) => {
              try {
                window.localStorage.setItem(key, value);
              } catch {
                /* stockage bloqué : la capture montrera le thème par défaut, le contrôle ci-dessous échouera */
              }
            },
            [
              STORAGE_KEY,
              JSON.stringify({ family: theme, mode, density: o.density, locale: o.lang }),
            ],
          );
          const page = await context.newPage();
          const label = `${theme}-${mode}-${width}`;
          await page.route('**/*', (route) => {
            const url = route.request().url();
            if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) {
              // Pas d'API en développement de la galerie : la session répond « anonyme », sans bruit de proxy.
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
          await page.goto(`${origin}${base}${o.path}`, { waitUntil: 'load' });
          await page.waitForSelector('h1');
          // `--click` : le nom d'un bouton à presser avant la capture (le rail en superposition s'ouvre par « Ouvrir le menu »).
          if (o.click) {
            await page.getByRole('button', { name: o.click, exact: true }).click();
            // La fenêtre ouverte (rail en superposition, palette, panneau) : on l'attend visible, sans délai fixe.
            await page
              .locator('[role="dialog"]')
              .first()
              .waitFor({ state: 'visible', timeout: 5000 });
          }
          await page.evaluate(() => document.fonts.ready);
          const applied = await page.evaluate(() => ({
            theme: document.documentElement.dataset.theme,
            mode: document.documentElement.dataset.mode,
            density: document.documentElement.dataset.density,
            inter: document.fonts.check('400 13px Inter'),
            mono: document.fonts.check('400 12px "JetBrains Mono"'),
          }));
          if (applied.theme !== theme || applied.mode !== mode || applied.density !== o.density)
            problems.push(`${label} : contexte posé ${JSON.stringify(applied)}`);
          if (!applied.inter || !applied.mono)
            problems.push(`${label} : polices locales non chargées`);
          const file = join(o.out, `${o.name}-${label}.png`);
          if (o.selector) await page.locator(o.selector).screenshot({ path: file });
          else await page.screenshot({ path: file, fullPage: true });
          console.log(
            `${o.name}-${label}.png (${width}x${height}, ${o.selector || 'pleine page'})`,
          );
          count++;
          await context.close();
        }
  } finally {
    await browser.close();
    await server.close();
  }
  if (problems.length) {
    console.error('Problèmes relevés pendant les captures :');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`${count} capture(s) dans ${o.out}, aucune requête externe ni erreur de console.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
