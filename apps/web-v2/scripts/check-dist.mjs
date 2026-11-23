#!/usr/bin/env node
/**
 * Contrôle de `dist/` après `vite build`, avec les règles de la CSP de production (`deploy/docker/headers.inc`) :
 *   script-src 'self', style-src 'self', font-src 'self', img-src 'self' data:.
 *
 * Échoue (code 1) si :
 *  - `index.html` porte un script ou un style en ligne, un attribut `style`, ou un gestionnaire `on…=` ;
 *  - une feuille de style contient une police intégrée en `data:` (font-src ne l'autorise pas) ;
 *  - `theme-boot.js` n'est pas servi comme fichier ;
 *  - le code de la galerie (réservée au développement) ou un nom de jeton de galerie se trouve dans un paquet ;
 *  - une adresse externe (`http://` ou `https://` hors espaces de noms XML) est écrite dans un fichier du paquet.
 *
 * Usage : node scripts/check-dist.mjs [dossier]   (par défaut : ./dist)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(process.argv[2] ?? join(ROOT, 'dist'));

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else yield full;
  }
}

/** Espaces de noms et adresses de documentation citées dans les bibliothèques (erreurs de React et de React Router), jamais appelées. */
const ALLOWED =
  /^https?:\/\/(www\.w3\.org|reactjs\.org|react\.dev|reactrouter\.com|localhost$|github\.com\/facebook\/react)/;

const problems = [];
const fail = (message) => problems.push(message);

if (!existsSync(DIST)) {
  console.error(`Dossier absent : ${DIST} (lancer vite build d'abord).`);
  process.exit(1);
}

const html = join(DIST, 'index.html');
if (!existsSync(html)) fail('index.html absent');
else {
  const text = readFileSync(html, 'utf8');
  for (const m of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(m[1]) || m[2].trim() !== '') fail('index.html : script en ligne');
  }
  if (/<style\b/i.test(text)) fail('index.html : balise <style>');
  if (/\sstyle\s*=/i.test(text)) fail('index.html : attribut style');
  if (/\son[a-z]+\s*=/i.test(text)) fail('index.html : gestionnaire d’événement en ligne');
  if (!/<script\b[^>]*\bsrc="[^"]*theme-boot\.js"/.test(text))
    fail('index.html : theme-boot.js n’est pas chargé comme fichier');
}
if (!existsSync(join(DIST, 'theme-boot.js'))) fail('theme-boot.js absent de dist');

for (const file of files(DIST)) {
  const rel = relative(DIST, file).split('\\').join('/');
  if (/\.(woff2?|png|svg|ico|map)$/.test(rel)) continue;
  const text = readFileSync(file, 'utf8');
  if (/\.css$/.test(rel) && /url\(\s*["']?data:(font|application\/(font|x-font|octet))/i.test(text))
    fail(`${rel} : police intégrée en data: (font-src 'self')`);
  if (/\.(js|css|html)$/.test(rel)) {
    if (/gallery|_galerie|gal__/.test(text))
      fail(`${rel} : code ou nom de la galerie (développement seulement)`);
    for (const m of text.matchAll(/https?:\/\/[^\s"'`)<>]+/g)) {
      if (ALLOWED.test(m[0])) continue;
      fail(`${rel} : adresse externe ${m[0]}`);
    }
  }
}

if (problems.length) {
  console.error('dist/ ne respecte pas la CSP de production :');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`dist/ conforme à la CSP de production (${[...files(DIST)].length} fichiers).`);
