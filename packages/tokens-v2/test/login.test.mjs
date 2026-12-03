// Page de connexion Keycloak (T-0139, R5 du plan de refonte) : la feuille servie est générée par scripts/build-login.mjs
// depuis les jetons v2, et ses règles sources n'emploient que ces jetons. Test repris de packages/ui (supprimé).
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolvedTable } from '../scripts/lib/emit.mjs';
import { contextOf, lintPaths } from '../scripts/lib/lint-v2.mjs';
import { compile, loadSources } from '../scripts/lib/model.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = join(
  root,
  '..',
  '..',
  'deploy',
  'dev',
  'keycloak',
  'themes',
  'athena',
  'login',
  'resources',
  'css',
);
const model = compile(loadSources(join(root, 'tokens')));
const ctx = contextOf(model, resolvedTable(model));

describe('page de connexion Keycloak', () => {
  it('règles sources sur les jetons v2 seulement (lint-v2)', () => {
    // Seule la largeur maximale du conteneur Keycloak (440px) reste en dur : deploy/ est hors des cibles de lint-v2.
    const { findings } = lintPaths([join(css, 'login.source.css')], ctx);
    expect(findings.map((f) => f.rule).filter((r) => r !== 'no-size-literal')).toEqual([]);
  });

  it('feuille générée par build-login.mjs, avec les jetons clair et sombre, puis les règles sources', () => {
    const sheet = readFileSync(join(css, 'login.css'), 'utf8');
    const source = readFileSync(join(css, 'login.source.css'), 'utf8');
    expect(sheet).toMatch(/^\/\* Généré par packages\/tokens-v2\/scripts\/build-login\.mjs/);
    expect(sheet).toMatch(/:root \{\n {2}color-scheme: light;\n/);
    expect(sheet).toContain('@media (prefers-color-scheme: dark)');
    expect(sheet).toMatch(/:root \{\n {4}color-scheme: dark;\n/);
    expect(sheet).toContain(source.trim().split('\n').at(-1));
  });
});
