#!/usr/bin/env node
/**
 * Rend les 10 planches de `design/` en PNG dans `docs/refonte-ihm/maquettes/`, sans aucun accès réseau.
 *
 * Les planches (`*.dc.html`) chargent Inter et JetBrains Mono depuis Google Fonts. Le script :
 *  - sert `design/` par un petit serveur local (les planches ne s'ouvrent pas depuis `file://`) ;
 *  - intercepte toute requête qui ne va pas vers ce serveur : la feuille de style des polices est remplacée par une
 *    feuille locale, les fichiers de polices viennent de `@fontsource/inter` et `@fontsource/jetbrains-mono` ;
 *  - interrompt toute autre requête externe et la signale (code de sortie 1 : la planche n'est pas hors réseau).
 *
 * Usage : pnpm maquettes [Planche ...]   (sans argument : les 10 planches de canvas.json)
 *         ou node tools/ui-v2/render-maquettes.mjs [Planche ...]
 * Variable : CHROMIUM_PATH pour imposer un navigateur ; sinon Chromium de Playwright ; sinon, seulement si ce Chromium n'est pas
 * installé, le plus récent des Chromium déjà présents dans le dossier des navigateurs de Playwright (Windows, macOS ou Linux).
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DESIGN = join(ROOT, 'design');
const OUT = join(ROOT, 'docs', 'refonte-ihm', 'maquettes');
const FONT_HOST = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

const requireRoot = createRequire(join(ROOT, 'package.json'));
// Playwright n'est déclaré que dans `e2e` : on le résout depuis ce paquet.
const { chromium } = createRequire(join(ROOT, 'e2e', 'package.json'))('@playwright/test');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };

/** Fichiers de police locaux : famille, graisse, jeu de caractères `latin`. */
const FONTS = [
  { family: 'Inter', pkg: '@fontsource/inter', stem: 'inter', weights: [400, 500, 600, 700] },
  { family: 'JetBrains Mono', pkg: '@fontsource/jetbrains-mono', stem: 'jetbrains-mono', weights: [400, 500] },
];

/** Une spécification `document.fonts.load` par graisse et par famille. */
const FONT_SPECS = FONTS.flatMap((f) => f.weights.map((w) => `${w} 13px "${f.family}"`));

function fontFile(f, weight) {
  const dir = dirname(requireRoot.resolve(`${f.pkg}/package.json`));
  const file = join(dir, 'files', `${f.stem}-latin-${weight}-normal.woff2`);
  if (!existsSync(file)) throw new Error(`Police absente : ${file}`);
  return file;
}

/** Feuille @font-face locale qui remplace celle de Google Fonts. */
function fontCss() {
  return FONTS.flatMap((f) => f.weights.map((w) =>
    `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${w};font-display:block;src:url(https://fonts.gstatic.com/local/${f.stem}-${w}.woff2) format('woff2')}`)).join('\n');
}

function fontBytes(url) {
  const m = /\/local\/([a-z-]+)-(\d+)\.woff2$/.exec(url);
  const f = m && FONTS.find((x) => x.stem === m[1]);
  return f && f.weights.includes(Number(m[2])) ? readFileSync(fontFile(f, Number(m[2]))) : null;
}

/** Serveur statique de `design/`, limité à ce dossier. */
function serveDesign() {
  const server = createServer((req, res) => {
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; } // pourcentage mal formé
    const file = normalize(join(DESIGN, path));
    if (!file.startsWith(DESIGN + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

/** Dossier où Playwright installe ses navigateurs, selon le système. */
function browsersBase() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'ms-playwright');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'ms-playwright');
  return join(homedir(), '.cache', 'ms-playwright');
}

/** Exécutable du plus récent Chromium installé dans `base`, ou `undefined`. */
function newestChromium(base) {
  if (!existsSync(base)) return undefined;
  return readdirSync(base).filter((d) => /^chromium-d+$/.test(d))
    .sort((x, y) => Number(y.split('-')[1]) - Number(x.split('-')[1]))
    .flatMap((d) => ['chrome-win/chrome.exe', 'chrome-win64/chrome.exe', 'chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium'].map((p) => join(base, d, p)))
    .find(existsSync);
}

/** Chromium de Playwright ; à défaut (navigateur absent seulement), le plus récent des navigateurs déjà installés. */
async function launch() {
  if (process.env.CHROMIUM_PATH) return chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try { return await chromium.launch(); } catch (err) {
    // Toute autre panne (bibliothèques système manquantes, droits) est une vraie erreur : elle n'est pas masquée par un repli.
    if (!/Executable doesn't exist/.test(String(err?.message))) throw err;
    const exe = newestChromium(browsersBase());
    if (!exe) throw err;
    console.warn(`Chromium de Playwright absent, repli sur ${exe}`);
    return chromium.launch({ executablePath: exe });
  }
}

async function main() {
  const canvas = JSON.parse(readFileSync(join(DESIGN, 'canvas.json'), 'utf8'));
  const wanted = process.argv.slice(2).map((a) => a.replace(/\.dc\.html$/, ''));
  const boards = canvas.artboards.filter((b) => !wanted.length || wanted.includes(b.file.replace(/\.dc\.html$/, '')));
  if (!boards.length) throw new Error('Aucune planche à rendre.');
  mkdirSync(OUT, { recursive: true });

  const server = await serveDesign();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await launch();
  const blocked = [];
  let failed = false;
  try {
    for (const b of boards) {
      const name = b.file.replace(/\.dc\.html$/, '');
      const page = await browser.newPage({ viewport: { width: b.w, height: b.h }, deviceScaleFactor: 1, locale: 'fr-FR' });
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
        if (/^https:\/\/fonts\.googleapis\.com\//.test(url)) return route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: fontCss() });
        if (FONT_HOST.test(url)) {
          const bytes = fontBytes(url);
          if (bytes) return route.fulfill({ status: 200, contentType: 'font/woff2', body: bytes, headers: { 'access-control-allow-origin': '*' } });
        }
        blocked.push(`${name} : ${url}`);
        return route.abort();
      });
      page.on('pageerror', (e) => console.warn(`${name} : erreur de page : ${e.message}`));
      await page.goto(`${origin}/${b.file}`, { waitUntil: 'load' });
      // Les planches sont composées par un script : on attend que le contenu soit en place.
      await page.waitForFunction(() => document.body.innerText.trim().length > 50, null, { timeout: 15000 });
      // Les polices ne sont demandées qu'une fois le texte posé : `fonts.ready` seul peut répondre avant leur demande. On les charge
      // explicitement, puis on attend la fin des chargements.
      await page.evaluate(async (specs) => { await Promise.all(specs.map((spec) => document.fonts.load(spec))); await document.fonts.ready; }, FONT_SPECS);
      const loaded = await page.evaluate((specs) => specs.every((spec) => document.fonts.check(spec)), FONT_SPECS);
      if (!loaded) { console.error(`${name} : polices locales non chargées`); failed = true; }
      await page.screenshot({ path: join(OUT, `${name}.png`), clip: { x: 0, y: 0, width: b.w, height: b.h } });
      console.log(`${name}.png (${b.w}x${b.h})`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (blocked.length) {
    console.error('Requêtes externes interrompues (la planche n\'est pas hors réseau) :');
    for (const l of blocked) console.error(`  ${l}`);
    failed = true;
  }
  if (failed) process.exit(1);
  console.log(`${boards.length} planche(s) rendue(s) dans ${resolve(OUT)}, aucune requête externe.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
