// Contrôle des contrastes de toutes les paires déclarées, pour chaque thème et chaque mode.
// Usage : node scripts/check-contrast.mjs [--pairs fichier.json] [--verbose]
// Sortie 1 si une paire est sous son seuil, si un jeton de couleur n'est ni dans une paire ni exempté, ou si le fichier est incohérent.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkContrast, colorTokenPaths } from './lib/contrast-check.mjs';
import { resolvedTable } from './lib/emit.mjs';
import { compile, loadSources } from './lib/model.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {{ pairsFile?: string; tokensDir?: string }} [options]
 */
export function run(options = {}) {
  const model = compile(loadSources(options.tokensDir ?? join(root, 'tokens')));
  const file = JSON.parse(
    readFileSync(options.pairsFile ?? join(root, 'contrast/pairs.json'), 'utf8'),
  );
  return {
    model,
    ...checkContrast(resolvedTable(model), file, colorTokenPaths(model)),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--pairs');
  const verbose = args.includes('--verbose');
  const { results, failures, problems, uncovered } = run(
    at >= 0 && args[at + 1] ? { pairsFile: resolve(args[at + 1] ?? '') } : {},
  );
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const r of results)
    counts.set(`${r.theme}/${r.mode}`, (counts.get(`${r.theme}/${r.mode}`) ?? 0) + 1);
  for (const [context, n] of counts) console.log(`contrastes ${context} : ${n} paires`);
  if (verbose) {
    for (const r of results)
      console.log(
        `  ${r.theme}/${r.mode} ${r.kind} ${r.fg} ${r.fgValue} sur ${r.on} ${r.onValue} : ${r.ratio.toFixed(2)}${r.min === null ? ' (non exigé)' : ` (min ${r.min})`}`,
      );
  }
  for (const r of failures)
    console.error(
      `ÉCHEC ${r.theme}/${r.mode} ${r.fg} ${r.fgValue} sur ${r.on} ${r.onValue} : ${r.ratio.toFixed(2)}:1, ${r.min}:1 exigé (${r.kind})`,
    );
  for (const p of problems) console.error(`ERREUR ${p}`);
  for (const p of uncovered) console.error(`NON COUVERT ${p} : ni dans une paire ni exempté`);
  const bad = failures.length + problems.length + uncovered.length;
  if (bad > 0) {
    console.error(
      `contrastes : ${failures.length} échec(s), ${problems.length} erreur(s), ${uncovered.length} jeton(s) non couvert(s)`,
    );
    process.exit(1);
  }
  console.log(`contrastes : ${results.length} mesures, aucun échec`);
}
