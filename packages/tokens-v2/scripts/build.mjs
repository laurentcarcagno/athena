// Construit dist/ : tokens.css, fonts.css et fonts/*.woff2, index.js et index.d.ts, timing.js et timing.d.ts.
// Usage : node scripts/build.mjs [dossier de sortie]
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emitCss, emitModule, emitTiming } from './lib/emit.mjs';
import { compile, loadSources } from './lib/model.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, '..');

/** Fichiers de police livrés : jeu `latin` (français et anglais), graisses employées par les planches. */
export const FONTS = [
  { package: '@fontsource/inter', slug: 'inter', family: 'Inter', weights: [400, 500, 600, 700] },
  {
    package: '@fontsource/jetbrains-mono',
    slug: 'jetbrains-mono',
    family: 'JetBrains Mono',
    weights: [400, 500],
  },
];

/**
 * Copie les polices et renvoie la feuille @font-face.
 * @param {string} outDir
 * @returns {string}
 */
export function buildFonts(outDir) {
  const require = createRequire(import.meta.url);
  mkdirSync(join(outDir, 'fonts'), { recursive: true });
  const faces = [];
  for (const font of FONTS) {
    const root = dirname(require.resolve(`${font.package}/package.json`));
    const range = JSON.parse(readFileSync(join(root, 'unicode.json'), 'utf8')).latin;
    for (const weight of font.weights) {
      const file = `${font.slug}-latin-${weight}-normal.woff2`;
      copyFileSync(join(root, 'files', file), join(outDir, 'fonts', file));
      faces.push(
        `@font-face {\n  font-family: '${font.family}';\n  font-style: normal;\n  font-weight: ${weight};\n  font-display: swap;\n  unicode-range: ${range};\n  src: url('./fonts/${file}') format('woff2');\n}`,
      );
    }
    // OFL-1.1 : la licence accompagne les fichiers redistribués.
    copyFileSync(join(root, 'LICENSE'), join(outDir, 'fonts', `LICENSE-${font.slug}.txt`));
  }
  return `/* Généré par scripts/build.mjs : ne pas modifier. Polices locales (OFL-1.1), aucune requête externe. */\n${faces.join('\n')}\n`;
}

/**
 * @param {string} [outDir]
 */
export function build(outDir = join(packageRoot, 'dist')) {
  const model = compile(loadSources(join(packageRoot, 'tokens')));
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'tokens.css'), emitCss(model));
  writeFileSync(join(outDir, 'fonts.css'), buildFonts(outDir));
  const { js, dts } = emitModule(model);
  writeFileSync(join(outDir, 'index.js'), js);
  writeFileSync(join(outDir, 'index.d.ts'), dts);
  const timing = emitTiming(model);
  writeFileSync(join(outDir, 'timing.js'), timing.js);
  writeFileSync(join(outDir, 'timing.d.ts'), timing.dts);
  return outDir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = build(process.argv[2] ? resolve(process.argv[2]) : undefined);
  const size = readFileSync(join(target, 'tokens.css')).length;
  console.log(`tokens-v2 : ${target} (tokens.css ${Math.round(size / 1024)} Ko)`);
}
