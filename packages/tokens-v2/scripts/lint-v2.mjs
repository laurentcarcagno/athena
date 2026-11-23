// lint-v2 : aucun littéral de couleur, de taille ou de durée hors des jetons ; aucun `style` hors propriétés
// personnalisées ; aucune primitive lue par un composant. Règles et exemples : README.md, « lint-v2 ».
// Usage : node scripts/lint-v2.mjs <dossier ou fichier>…   (sortie 1 au moindre constat)
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvedTable } from './lib/emit.mjs';
import { RULES, contextOf, lintPaths } from './lib/lint-v2.mjs';
import { compile, loadSources } from './lib/model.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(root, '../..');

/**
 * @param {string[]} paths
 * @param {string} [from] dossier pour les chemins affichés
 */
export function lint(paths, from = process.cwd()) {
  const model = compile(loadSources(join(root, 'tokens')));
  const ctx = contextOf(model, resolvedTable(model));
  return lintPaths(paths, ctx, from);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const given = process.argv.slice(2).map((p) => resolve(p));
  const targets =
    given.length > 0
      ? given
      : ['apps/web-v2/src', 'packages/ui-v2/src'].map((p) => join(repo, p)).filter(existsSync);
  const missing = targets.filter((p) => !existsSync(p));
  if (missing.length > 0) {
    console.error(`lint-v2 : introuvable : ${missing.join(', ')}`);
    process.exit(2);
  }
  const { files, findings } = lint(targets);
  for (const f of findings)
    console.error(`${f.file}:${f.line}:${f.column}  ${f.rule}  ${f.message}`);
  if (findings.length > 0) {
    const rules = [...new Set(findings.map((f) => f.rule))];
    console.error(
      `lint-v2 : ${findings.length} constat(s) dans ${new Set(findings.map((f) => f.file)).size} fichier(s) sur ${files}.\n${rules.map((r) => `  ${r} : ${RULES[/** @type {keyof typeof RULES} */ (r)]}`).join('\n')}`,
    );
    process.exit(1);
  }
  console.log(`lint-v2 : ${files} fichier(s), aucun constat`);
}
