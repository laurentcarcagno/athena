#!/usr/bin/env node
/**
 * Mesure du tableau virtualisé dans Chromium (lot L13a, critère : 10 000 lignes affichées en moins d'1 s).
 *
 * Le script démarre le serveur de développement de Vite (la galerie n'existe qu'en développement), ouvre la galerie avec
 * Playwright, puis, dans la section « Tableau virtualisé », appuie sur « Afficher 10 000 lignes » et mesure, avec l'horloge de la
 * page, le temps écoulé entre l'appui et le moment où la première rangée du grand jeu est à l'écran (deux images après sa
 * présence dans le DOM, pour compter le calcul de la mise en page et la peinture). Il mesure aussi le défilement jusqu'à la fin
 * de la liste et un tri de la colonne « Titre » sur les 10 000 lignes, à titre d'information.
 *
 * Il échoue (sortie 1) si une des mesures d'affichage dépasse le budget, si la page monte plus de lignes que la fenêtre ne
 * l'exige (la virtualisation ne tient plus), ou si la page lève une erreur ou une requête hors du serveur local. L'affichage est
 * mesuré dans le mode développement de React, plus lent que la production : le budget tient donc a fortiori en production.
 *
 * Usage : node scripts/perf-table.mjs [--budget 1000] [--runs 3] [--lang fr] [--cpu 1]
 *   --budget  millisecondes admises pour l'affichage (défaut 1000, le critère du plan)
 *   --runs    nombre de mesures, chacune dans une page neuve (défaut 3) : c'est la pire qui compte
 *   --cpu     ralentissement du processeur simulé (défaut 1 : aucun)
 * Navigateur : Chromium de Playwright, sinon le plus récent installé ; CHROMIUM_PATH impose un exécutable.
 */
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(APP, '..', '..');
// Playwright n'est déclaré que dans `e2e` (D-02) : on le résout depuis ce paquet.
const { chromium } = createRequire(join(ROOT, 'e2e', 'package.json'))('@playwright/test');

/** Les textes que la galerie écrit : le script les lit au lieu de les recopier, pour suivre une retouche de libellé. */
const TEXTS = {
  fr: {
    section: 'Tableau virtualisé',
    many: 'Afficher 10 000 lignes',
    grid: 'Exigences logicielles',
    title: 'Titre',
  },
  en: {
    section: 'Virtualized table',
    many: 'Show 10,000 rows',
    grid: 'Software requirements',
    title: 'Title',
  },
};

function options(argv) {
  const out = { budget: '1000', runs: '3', lang: 'fr', cpu: '1' };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '');
    if (!key || !(key in out) || argv[i + 1] === undefined)
      throw new Error(`Option inconnue ou sans valeur : ${argv[i]}`);
    out[key] = argv[i + 1];
  }
  const parsed = {
    budget: Number(out.budget),
    runs: Number(out.runs),
    lang: out.lang,
    cpu: Number(out.cpu),
  };
  if (!(parsed.budget > 0) || !(parsed.runs >= 1) || !(parsed.cpu >= 1) || !(parsed.lang in TEXTS))
    throw new Error(`Options invalides : ${JSON.stringify(out)}`);
  return parsed;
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

/** Une mesure, dans la page : l'horloge est celle de la page, les attentes se font par images, jamais par délai fixe. */
async function measure(page, texts) {
  return page.evaluate(
    async ({ texts: t }) => {
      const frames = (n) =>
        new Promise((done) => {
          const step = (left) =>
            left === 0 ? done() : requestAnimationFrame(() => step(left - 1));
          step(n);
        });
      const until = (test, what, limit = 20000) =>
        new Promise((done, fail) => {
          const start = performance.now();
          const poll = () => {
            const found = test();
            if (found) return done(found);
            if (performance.now() - start > limit)
              return fail(new Error(`Délai dépassé : ${what}`));
            return requestAnimationFrame(poll);
          };
          poll();
        });
      const section = [...document.querySelectorAll('section')].find(
        (s) => s.querySelector('h2')?.textContent === t.section,
      );
      if (!section) throw new Error(`Section introuvable : ${t.section}`);
      const grid = section.querySelector(`[role="treegrid"][aria-label="${t.grid}"]`);
      if (!grid) throw new Error(`Tableau introuvable : ${t.grid}`);
      const scroller = grid.closest('.ath-table') ?? grid;
      const mountedRows = () => grid.querySelectorAll('[role="row"]').length;
      // Le premier et le dernier de la liste de 10 000 lignes portent des clés à cinq chiffres, absentes du petit jeu.
      const hasKey = (key) =>
        [...grid.querySelectorAll('[role="gridcell"]')].some((c) => c.textContent === key);

      const button = [...section.querySelectorAll('button')].find((b) => b.textContent === t.many);
      if (!button) throw new Error(`Bouton introuvable : ${t.many}`);
      const t0 = performance.now();
      button.click();
      await until(() => hasKey('SAT1-REQ-00001'), 'première ligne du grand jeu');
      await frames(2);
      const display = performance.now() - t0;
      const mountedAfterDisplay = mountedRows();

      const t1 = performance.now();
      scroller.scrollTop = scroller.scrollHeight;
      await until(() => hasKey('SAT1-REQ-10000'), 'dernière ligne du grand jeu');
      await frames(2);
      const scrollEnd = performance.now() - t1;
      const mountedAtEnd = mountedRows();

      scroller.scrollTop = 0;
      await until(() => hasKey('SAT1-REQ-00001'), 'retour en haut');
      const head = [...grid.querySelectorAll('[role="columnheader"]')].find((h) =>
        h.textContent?.includes(t.title),
      );
      let sort = null;
      if (head) {
        const t2 = performance.now();
        head.click();
        await until(
          () => head.getAttribute('aria-sort') !== 'none' && head.hasAttribute('aria-sort'),
          'tri',
        );
        await frames(2);
        sort = performance.now() - t2;
      }
      return { display, scrollEnd, sort, mountedAfterDisplay, mountedAtEnd };
    },
    { texts },
  );
}

async function main() {
  const o = options(process.argv.slice(2));
  const texts = TEXTS[o.lang];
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
  const runs = [];
  try {
    const version = browser.version();
    for (let run = 1; run <= o.runs; run++) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 940 },
        deviceScaleFactor: 1,
        locale: o.lang === 'en' ? 'en-US' : 'fr-FR',
        reducedMotion: 'reduce',
      });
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
        problems.push(`mesure ${run} : requête externe ${url}`);
        return route.abort();
      });
      page.on('pageerror', (e) => problems.push(`mesure ${run} : erreur de page : ${e.message}`));
      page.on(
        'console',
        (m) => m.type() === 'error' && problems.push(`mesure ${run} : console : ${m.text()}`),
      );
      await page.goto(`${origin}${base}/_galerie`, { waitUntil: 'load' });
      await page.waitForSelector('h1');
      await page.evaluate(() => document.fonts.ready);
      // Le grand jeu se mesure tableau en vue : le défilement de la page ne compte pas dans le temps d'affichage.
      await page
        .locator('section', { has: page.getByRole('heading', { level: 2, name: texts.section }) })
        .scrollIntoViewIfNeeded();
      if (o.cpu > 1) {
        const session = await context.newCDPSession(page);
        await session.send('Emulation.setCPUThrottlingRate', { rate: o.cpu });
      }
      const result = await measure(page, texts);
      runs.push(result);
      console.log(
        `mesure ${run} : affichage ${result.display.toFixed(0)} ms, fin de liste ${result.scrollEnd.toFixed(0)} ms, ` +
          `tri ${result.sort === null ? 'non mesuré' : `${result.sort.toFixed(0)} ms`}, ` +
          `lignes montées ${result.mountedAfterDisplay} puis ${result.mountedAtEnd}`,
      );
      await context.close();
    }
    const worst = Math.max(...runs.map((r) => r.display));
    const worstEnd = Math.max(...runs.map((r) => r.scrollEnd));
    const mounted = Math.max(...runs.flatMap((r) => [r.mountedAfterDisplay, r.mountedAtEnd]));
    console.log(
      `Chromium ${version}, ${o.runs} mesure(s), processeur ralenti ${o.cpu} fois : pire affichage ${worst.toFixed(0)} ms ` +
        `(budget ${o.budget} ms), pire fin de liste ${worstEnd.toFixed(0)} ms, au plus ${mounted} lignes montées.`,
    );
    if (worst > o.budget)
      problems.push(`affichage de 10 000 lignes en ${worst.toFixed(0)} ms, budget ${o.budget} ms`);
    if (worstEnd > o.budget)
      problems.push(`fin de liste en ${worstEnd.toFixed(0)} ms, budget ${o.budget} ms`);
    // Une fenêtre de 940 px montre au plus une trentaine de lignes de 32 px ; au-delà de 100, la virtualisation ne tient plus.
    if (mounted > 100) problems.push(`${mounted} lignes montées : la virtualisation ne tient plus`);
  } finally {
    await browser.close();
    await server.close();
  }
  if (problems.length) {
    console.error('Mesure en échec :');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
