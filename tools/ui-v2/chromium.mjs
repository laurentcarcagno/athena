/**
 * Recherche d'un Chromium déjà installé par Playwright (repli de `render-maquettes.mjs` quand celui que Playwright attend est absent).
 * Module sans dépendance : il se teste seul (`apps/api/src/testing/isolated.test.ts`).
 */
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Sous-chemins de l'exécutable, selon le système et l'architecture. */
export const EXECUTABLES = [
  'chrome-win/chrome.exe',
  'chrome-win64/chrome.exe',
  'chrome-linux/chrome',
  'chrome-linux64/chrome',
  'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium',
];

/** Dossier où Playwright installe ses navigateurs, selon le système. */
export function browsersBase() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'ms-playwright');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'ms-playwright');
  return join(homedir(), '.cache', 'ms-playwright');
}

/** Exécutable du plus récent Chromium (`chromium-<révision>`) installé dans `base`, ou `undefined`. */
export function newestChromium(base) {
  if (!existsSync(base)) return undefined;
  return readdirSync(base)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((x, y) => Number(y.split('-')[1]) - Number(x.split('-')[1]))
    .flatMap((d) => EXECUTABLES.map((p) => join(base, d, p)))
    .find(existsSync);
}
