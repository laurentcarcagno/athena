import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Garde d'indépendance de l'application : elle n'importe jamais les anciens paquets de l'interface retirée en L72
 * (`apps/web` supprimé, `packages/ui`), ni l'ancien moteur de thèmes (`@nuance/*`, `packages/theming*`, `packages/themes`), ni leurs
 * styles. Elle ne les déclare pas non plus en dépendance. Les composants viennent de `@athena/ui-v2`, qui n'est donc pas interdit ici.
 */
const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(PACKAGE, '../..');
const SRC = join(PACKAGE, 'src');
/** Ce fichier cite des imports interdits dans ses exemples : il est le seul que le contrôle ne lit pas. */
const SELF = 'guard.test.ts';

const FORBIDDEN_PACKAGES = [/^@athena\/ui(\/|$)/, /^@athena\/web(\/|$)/, /^@nuance\//];
/** Dossiers qu'aucun fichier du paquet n'atteint par un chemin relatif (`apps/web` n'existe plus depuis L72).
 *  `packages/ui` n'est pas `packages/ui-v2`. */
const FORBIDDEN_DIRS = ['packages/ui', 'packages/theming', 'packages/themes'].map((d) =>
  join(ROOT, ...d.split('/')),
);
/** Fichiers de code lus : les sources, les scripts et les deux configurations. */
const ROOTS = [SRC, join(PACKAGE, 'scripts')];
const LOOSE = ['vite.config.ts', 'vitest.config.ts'].map((f) => join(PACKAGE, f));

function* sources(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* sources(full);
    else if (/\.(ts|tsx|mjs|js)$/.test(name) && name !== SELF) yield full;
  }
}

/** Chaînes d'import et d'export d'un fichier : `from '…'`, `import '…'`, `import('…')`, `require('…')`. */
const specifiersOf = (text: string): string[] =>
  [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])([^'"`\n$]+)\1/g)].map(
    (m) => m[2]!,
  );

/** Appels dynamiques dont l'argument n'est pas une chaîne fixe : on ne sait pas ce qu'ils chargent, ils sont refusés. */
const dynamicLoadsOf = (text: string): string[] =>
  [...text.matchAll(/\b(?:import|require)\s*\(\s*([^)]*)\)/g)]
    .map((m) => m[1]!.trim())
    .filter((arg) => !/^(['"`])[^'"`\n$]*\1$/.test(arg));

/** Problèmes d'un fichier : une ligne par import interdit. */
function problemsOf(file: string, text: string): string[] {
  const out: string[] = dynamicLoadsOf(text).map(
    (arg) => `${relative(PACKAGE, file)} : chargement dynamique non littéral (${arg})`,
  );
  for (const spec of specifiersOf(text)) {
    if (FORBIDDEN_PACKAGES.some((re) => re.test(spec)))
      out.push(`${relative(PACKAGE, file)} : ${spec}`);
    if (spec.startsWith('.')) {
      const target = resolve(dirname(file), spec);
      if (FORBIDDEN_DIRS.some((d) => target === d || target.startsWith(d + sep)))
        out.push(`${relative(PACKAGE, file)} : ${spec}`);
      if (!target.startsWith(PACKAGE + sep))
        out.push(`${relative(PACKAGE, file)} : ${spec} sort du paquet`);
    }
  }
  return out;
}

describe('indépendance de l’application v2', () => {
  const files = [...ROOTS.flatMap((dir) => [...sources(dir)]), ...LOOSE.filter(existsSync)];

  it('a des fichiers à contrôler, et les dossiers interdits existent', () => {
    expect(files.length).toBeGreaterThan(30);
    expect(existsSync(join(ROOT, 'packages', 'ui'))).toBe(true);
    expect(existsSync(join(ROOT, 'packages', 'theming'))).toBe(true);
    expect(existsSync(join(ROOT, 'packages', 'themes'))).toBe(true);
  });

  it('aucun fichier n’importe l’ancienne interface, ses composants ni son moteur de thèmes', () => {
    const problems = files.flatMap((file) => problemsOf(file, readFileSync(file, 'utf8')));
    expect(problems).toEqual([]);
  });

  it('le paquet ne déclare aucune de ces dépendances', () => {
    const manifest = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as Record<
      string,
      Record<string, string> | undefined
    >;
    const declared = [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ].flatMap((k) => Object.keys(manifest[k] ?? {}));
    expect(declared.filter((name) => FORBIDDEN_PACKAGES.some((re) => re.test(name)))).toEqual([]);
  });

  it('le contrôle voit chaque forme d’import interdite', () => {
    const file = join(SRC, 'exemple.ts');
    const bad = [
      "import { Button } from '@athena/ui';",
      "import '@athena/ui/styles.css';",
      "export { x } from '@nuance/theming';",
      "const m = await import('@athena/web');",
      "const r = require('@nuance/themes');",
      'const m = await import(`@athena/ui`);',
      'const m = await import(`./${name}`);',
      "const m = await import('./' + name);",
      'const m = await import(name);',
      "import { api } from '../../web/src/api';",
      "import { y } from '../../../packages/ui/src/index';",
      "import { z } from '../../../packages/themes/src/index';",
      "import { t } from '../../../packages/theming/src/index';",
      "import { z } from '../../shared/x';",
    ];
    for (const line of bad) expect(problemsOf(file, line), line).not.toEqual([]);
    for (const line of [
      "import { useEffect } from 'react';",
      "import { loadSession } from '@athena/web-core';",
      "import { Button } from '@athena/ui-v2';",
      "import '@athena/tokens-v2/tokens.css';",
      "import { api } from './api';",
      "const m = await import('./gallery/Gallery');",
    ])
      expect(problemsOf(file, line), line).toEqual([]);
  });
});
