#!/usr/bin/env node
/**
 * Licences des dépendances de production de la v2 (plan L16 : « licences passées à `check-licenses` »).
 *
 * Le SBOM complet (cdxgen) est produit par la CI (`sbom-licences`) ; ce script fait le même contrôle, hors ligne, sur les quatre
 * paquets de la v2 : `pnpm licenses list --prod` donne chaque dépendance et sa licence, elles sont rangées dans la forme d'un SBOM
 * CycloneDX minimal et passées à `check()` de `tools/check-licenses.mjs` (mêmes licences autorisées, mêmes exceptions).
 * Les dépendances de développement (outils de construction et de test) ne sont pas livrées : elles ne sont pas comptées.
 *
 * Usage : node tools/ui-v2/check-licenses-v2.mjs [--table]
 *   --table : écrit le tableau (paquet, version, licence) en Markdown, pour `docs/ui-v2/decisions.md`.
 * Échec (code 1) si une licence n'est pas autorisée.
 */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../check-licenses.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PACKAGES = ['@athena/tokens-v2', '@athena/web-core', '@athena/ui-v2', '@athena/web-v2'];

/** `pnpm licenses list --json` : `{ licence: [{ name, versions, … }] }` devient un SBOM CycloneDX minimal. */
export function toSbom(byLicense) {
  const components = [];
  for (const [license, entries] of Object.entries(byLicense))
    for (const entry of entries)
      for (const version of entry.versions)
        components.push({ name: entry.name, version, licenses: [{ expression: license }] });
  components.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return { bomFormat: 'CycloneDX', specVersion: '1.5', components };
}

function listLicenses() {
  const filters = PACKAGES.flatMap((name) => ['--filter', name]);
  const run = spawnSync('pnpm', ['licenses', 'list', '--json', '--prod', ...filters], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) throw new Error(`pnpm licenses a échoué : ${run.stderr || run.stdout}`);
  return JSON.parse(run.stdout);
}

if (process.argv[1] && process.argv[1].endsWith('check-licenses-v2.mjs')) {
  const sbom = toSbom(listLicenses());
  const problems = check(sbom);
  if (process.argv.includes('--table')) {
    console.log('| Dépendance | Version | Licence |\n| --- | --- | --- |');
    for (const c of sbom.components) console.log(`| \`${c.name}\` | ${c.version} | ${c.licenses[0].expression} |`);
  } else {
    const counts = new Map();
    for (const c of sbom.components) {
      const id = c.licenses[0].expression;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    console.log(
      `${sbom.components.length} dépendances de production : ${[...counts].map(([id, n]) => `${id} ${n}`).join(', ')}.`,
    );
  }
  if (problems.length) {
    console.error(`${problems.length} composant(s) à examiner :\n${problems.join('\n')}`);
    process.exit(1);
  }
  if (!process.argv.includes('--table')) console.log('Licences conformes.');
}
