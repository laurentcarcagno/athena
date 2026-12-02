import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Garde d'indépendance : la logique partagée de la v2 ne dépend ni de l'ancienne interface (`apps/web`), ni de ses composants
 * (`packages/ui*`), ni de son moteur de thèmes, ni du routeur. Elle n'en importe rien et ne le déclare pas en dépendance.
 */
const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(PACKAGE, '../..');
const SRC = join(PACKAGE, 'src');
/** Ce fichier cite des imports interdits dans ses exemples : il est le seul fichier du paquet que le contrôle ne lit pas. */
const SELF = 'guard.test.ts';

const FORBIDDEN_PACKAGES = [
  /^@athena\/ui(-v2)?(\/|$)/,
  /^@athena\/web(\/|$)/,
  /^@athena\/web-v2(\/|$)/,
  /^@nuance\//,
  /^react-router(-dom)?(\/|$)/,
];
/** Dossiers que nul fichier du paquet n'atteint par un chemin relatif. */
const FORBIDDEN_DIRS = [
  'apps/web',
  'apps/web-v2',
  'packages/ui',
  'packages/ui-v2',
  'packages/theming',
  'packages/themes',
].map((d) => join(ROOT, ...d.split('/')));

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* sources(full);
    else if (/\.(ts|tsx)$/.test(name) && name !== SELF) yield full;
  }
}

/** Chaînes d'import et d'export d'un fichier : `from '…'`, `import '…'`, `import('…')`, `require('…')`. */
const specifiersOf = (text: string): string[] =>
  [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])([^'"`\n$]+)\1/g)].map(
    (m) => m[2]!,
  );

/**
 * Appels dynamiques dont l'argument n'est pas une chaîne fixe (gabarit avec `${…}`, variable, concaténation) : on ne sait pas ce qu'ils
 * chargent, ils sont refusés.
 */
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
      if (!(target === SRC || target.startsWith(SRC + sep)))
        out.push(`${relative(PACKAGE, file)} : ${spec} sort du paquet`);
      if (FORBIDDEN_DIRS.some((d) => target === d || target.startsWith(d + sep)))
        out.push(`${relative(PACKAGE, file)} : ${spec}`);
    }
  }
  return out;
}

describe('indépendance de la logique partagée', () => {
  const files = [...sources(SRC)];

  it('a des fichiers à contrôler', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(existsSync(join(ROOT, 'apps', 'web-v2', 'src'))).toBe(true); // le contrôle vise bien un dossier qui existe
  });

  it('aucun fichier n’importe l’ancienne interface, ses composants, son moteur de thèmes ou le routeur', () => {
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
      "import { Btn } from '@athena/ui';",
      "import '@athena/ui-v2/styles.css';",
      "export { x } from '@nuance/theming';",
      "const m = await import('react-router-dom');",
      "const r = require('@athena/web');",
      'const m = await import(`@athena/ui`);',
      'const m = await import(`./${name}`);',
      "const m = await import('./' + name);",
      'const m = await import(name);',
      "import { api } from '../../../apps/web/src/api';",
      "import { y } from '../../ui/src/index';",
      "import { z } from '../../../packages/themes/src/index';",
    ];
    for (const line of bad) expect(problemsOf(file, line), line).not.toEqual([]);
    for (const line of [
      "import { useEffect } from 'react';",
      "import { api } from './api';",
      "import type { Place } from './place';",
      "export * from './origin';",
      "const m = await import('./origin');",
      'const m = await import(`./origin`);',
    ])
      expect(problemsOf(file, line), line).toEqual([]);
  });
});
