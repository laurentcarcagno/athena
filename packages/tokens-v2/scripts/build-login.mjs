// Génère la feuille du thème de connexion Keycloak (T-0139, R5 du plan de refonte) depuis tokens-v2 : le thème encre,
// clair par défaut et sombre selon le système (`prefers-color-scheme`, Keycloak sert une feuille statique sans attribut
// data-mode), densité normale, suivis des règles de login.source.css, qui n'emploient que ces jetons.
// Usage : node scripts/build-login.mjs [--theme <id>]  (thème par défaut : le premier du modèle, « encre »).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { themeVariables } from './lib/emit.mjs';
import { MODE_FILES, compile, loadSources } from './lib/model.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, '..');
const root = resolve(packageRoot, '..', '..');
const cssDir = join(
  root,
  'deploy',
  'dev',
  'keycloak',
  'themes',
  'athena',
  'login',
  'resources',
  'css',
);

const model = compile(loadSources(join(packageRoot, 'tokens')));
const themeIds = Object.keys(model.themes);
const flag = process.argv.indexOf('--theme');
const themeId = flag > 0 ? process.argv[flag + 1] : themeIds[0];
if (!themeId || !themeIds.includes(themeId)) {
  console.error(`thème inconnu : ${themeId} (thèmes : ${themeIds.join(', ')})`);
  process.exit(1);
}

const v = themeVariables(model, themeId);
/**
 * @param {import('./lib/emit.mjs').Variable[]} vars
 * @param {string} indent
 */
const decl = (vars, indent = '  ') => vars.map((x) => `${indent}${x.name}: ${x.css};`).join('\n');
const light = MODE_FILES[0];
const dark = MODE_FILES[1];
// `compile` garantit au moins une densité par thème : le repli n'est jamais `undefined`.
const density = v.densities['normal']
  ? 'normal'
  : /** @type {string} */ (Object.keys(v.densities)[0]);

const blocks = [
  `/* Généré par packages/tokens-v2/scripts/build-login.mjs depuis tokens/ et login.source.css. Ne pas modifier. */`,
  `:root {\n  color-scheme: ${light};\n${decl([...v.base, ...v.components, ...(v.modes[light] ?? []), ...(v.densities[density] ?? [])])}\n}`,
];
if (v.modes[dark])
  blocks.push(
    `@media (prefers-color-scheme: ${dark}) {\n  :root {\n    color-scheme: ${dark};\n${decl(v.modes[dark], '    ')}\n  }\n}`,
  );
if (v.reduced.length)
  blocks.push(
    `@media (prefers-reduced-motion: reduce) {\n  :root {\n${decl(v.reduced, '    ')}\n  }\n}`,
  );

const rules = readFileSync(join(cssDir, 'login.source.css'), 'utf8');
writeFileSync(join(cssDir, 'login.css'), `${blocks.join('\n\n')}\n\n${rules}`);
console.log(`login.css généré (thème ${themeId}, clair/sombre selon le système)`);
