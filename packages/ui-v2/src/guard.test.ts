import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Garde d'indépendance de `@athena/ui-v2` : il ne dépend ni de l'ancienne interface (`apps/web`), ni de ses composants
 * (`packages/ui`), ni de son moteur de thèmes (`@nuance/*`), ni de la logique de l'application (`@athena/web-core`,
 * `@athena/web-v2`) : un composant ne sait rien de l'API ni de la session. Il ne lit que des jetons, par le CSS généré.
 */
const PACKAGE = resolve(import.meta.dirname, '..');
const ROOT = resolve(PACKAGE, '../..');
const SRC = join(PACKAGE, 'src');
/** Ce fichier cite des imports interdits dans ses exemples : le seul que le contrôle ne lit pas. */
const SELF = 'guard.test.ts';

const FORBIDDEN_PACKAGES = [
  /^@athena\/ui(\/|$)/,
  /^@athena\/web(-v2|-core)?(\/|$)/,
  /^@athena\/(sdk|api)(\/|$)/,
  /^@nuance\//,
];
/** Dossiers qu'aucun fichier du paquet n'atteint par un chemin relatif. `packages/ui`, `theming` et `themes` sont
 *  supprimés depuis la fin de la refonte : ils restent listés pour ne pas revenir sous ces noms.
 *  `packages/ui` n'est pas `packages/ui-v2`. */
const FORBIDDEN_DIRS = [
  'apps',
  'packages/ui',
  'packages/theming',
  'packages/themes',
  'packages/web-core',
].map((d) => join(ROOT, ...d.split('/')));

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* sources(full);
    else if (/\.(ts|tsx|css)$/.test(name) && name !== SELF) yield full;
  }
}

/** Chaînes d'import d'un fichier : `from '…'`, `import '…'`, `import('…')`, `require('…')`, `@import '…'`. */
const specifiersOf = (text: string): string[] =>
  [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])([^'"`\n$]+)\1/g)].map(
    (m) => m[2]!,
  );

const dynamicLoadsOf = (text: string): string[] =>
  [...text.matchAll(/\b(?:import|require)\s*\(\s*([^)]*)\)/g)]
    .map((m) => m[1]!.trim())
    .filter((arg) => !/^(['"`])[^'"`\n$]*\1$/.test(arg));

function problemsOf(file: string, text: string): string[] {
  const out = dynamicLoadsOf(text).map(
    (arg) => `${relative(PACKAGE, file)} : chargement dynamique non littéral (${arg})`,
  );
  for (const spec of specifiersOf(text)) {
    if (FORBIDDEN_PACKAGES.some((re) => re.test(spec)))
      out.push(`${relative(PACKAGE, file)} : ${spec}`);
    if (spec.startsWith('.')) {
      const target = resolve(dirname(file), spec);
      if (FORBIDDEN_DIRS.some((d) => target === d || target.startsWith(d + sep)))
        out.push(`${relative(PACKAGE, file)} : ${spec}`);
      else if (!target.startsWith(PACKAGE + sep))
        out.push(`${relative(PACKAGE, file)} : ${spec} sort du paquet`);
    }
  }
  return out;
}

describe('indépendance de @athena/ui-v2', () => {
  const files = [...sources(SRC)];

  it('a des fichiers à contrôler, et les dossiers interdits existent', () => {
    expect(files.length).toBeGreaterThan(15);
    expect(existsSync(join(ROOT, 'apps', 'web-v2', 'src'))).toBe(true);
  });

  it('aucun fichier n’importe l’ancienne interface, la logique de l’application ni un autre paquet de composants', () => {
    expect(files.flatMap((file) => problemsOf(file, readFileSync(file, 'utf8')))).toEqual([]);
  });

  it('aucun fichier de production ne lit la table `resolved` : seul `@athena/tokens-v2/timing` est importé', () => {
    // La racine du paquet de jetons embarque la table des valeurs de tous les thèmes (plusieurs centaines de Ko) : les tests la
    // lisent, un composant n'en a pas besoin. Ses délais viennent de l'export ciblé.
    // Les aides de test (`test-utils.ts`, `test-setup.ts`) lisent `resolved` pour poser les jetons : elles ne sont pas livrées.
    const production = files.filter((file) => !/\.test\.tsx?$|test-[a-z-]+\.tsx?$/.test(file));
    const roots = production.filter((file) =>
      specifiersOf(readFileSync(file, 'utf8')).some((spec) => spec === '@athena/tokens-v2'),
    );
    expect(roots.map((file) => relative(PACKAGE, file))).toEqual([]);
    expect(
      production.some((file) =>
        specifiersOf(readFileSync(file, 'utf8')).includes('@athena/tokens-v2/timing'),
      ),
    ).toBe(true);
  });

  it('`react-aria` est exactement la version dont dépend `react-aria-components` (une seule copie dans le paquet)', () => {
    const require = createRequire(import.meta.url);
    const own = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const components = JSON.parse(
      readFileSync(require.resolve('react-aria-components/package.json'), 'utf8'),
    ) as { version: string; dependencies: Record<string, string> };
    expect(own.dependencies['react-aria-components']).toBe(components.version);
    expect(own.dependencies['react-aria']).toBe(components.dependencies['react-aria']);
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
    // `react-aria` : la modale et le tiroir (`Layer.tsx`) en emploient les briques, sans passer par `Modal` de React Aria Components.
    // TanStack Table et Virtual (tableau, L13a) : versions exactes, 8.x pour la table (la 9 change d'interface, voir D-23).
    // @internationalized/date (sélecteur de dates, L14b) : version exacte, celle de React Aria Components (une seule copie).
    // cmdk (palette de commandes, L14a) : version exacte, ses deux défauts connus sont contournés (voir D-25).
    // echarts (graphique, L15b) : version exacte, chargé à la demande par chart-engine.ts seulement (voir D-28).
    expect(manifest['dependencies']).toEqual({
      '@internationalized/date': '3.12.4',
      '@tanstack/react-table': '8.21.3',
      '@tanstack/react-virtual': '3.13.12',
      cmdk: '1.1.1',
      echarts: '5.6.0',
      'react-aria': expect.any(String),
      'react-aria-components': expect.any(String),
    });
  });

  it('ECharts n’est importé que par `chart-engine.ts`, que seul `Chart.tsx` atteint, et seulement à la demande', () => {
    // Le moteur pèse environ 500 Ko : un import statique le mettrait dans le paquet d'entrée (critère du lot L15b).
    const production = files.filter((file) => !/\.test\.tsx?$/.test(file));
    const name = (file: string) => relative(PACKAGE, file).split(sep).join('/');
    const importers = production.filter((file) =>
      specifiersOf(readFileSync(file, 'utf8')).some((spec) =>
        /^(echarts|zrender)(\/|$)/.test(spec),
      ),
    );
    expect(importers.map(name)).toEqual(['src/chart-engine.ts']);
    const reachers = production.filter(
      (file) =>
        name(file) !== 'src/chart-engine.ts' &&
        specifiersOf(readFileSync(file, 'utf8')).includes('./chart-engine'),
    );
    expect(reachers.map(name)).toEqual(['src/Chart.tsx']);
    const lines = readFileSync(join(SRC, 'Chart.tsx'), 'utf8').split('\n');
    const loads = lines.filter((line) => line.includes("'./chart-engine'"));
    // Le type du moteur s'importe sans l'embarquer ; le moteur lui-même par `import()`.
    for (const line of loads)
      expect(/^import type\b|import\(\s*'\.\/chart-engine'\s*\)/.test(line.trim()), line).toBe(
        true,
      );
    expect(loads.some((line) => line.includes("import('./chart-engine')"))).toBe(true);
  });

  it('le contrôle voit chaque forme d’import interdite', () => {
    const file = join(SRC, 'exemple.ts');
    const bad = [
      "import { Button } from '@athena/ui';",
      "import '@athena/ui/styles.css';",
      "import { api } from '@athena/web-core';",
      "import { App } from '@athena/web-v2';",
      "export { x } from '@nuance/theming';",
      "const m = await import('@athena/web');",
      "const r = require('@nuance/themes');",
      'const m = await import(`./${name}`);',
      'const m = await import(name);',
      "import { api } from '../../web/src/api';",
      "import { y } from '../../../packages/ui/src/index';",
      "import { z } from '../../web-core/src/index';",
      "import { z } from '../../../apps/web-v2/src/App';",
      "import { z } from '../../shared/x';",
    ];
    for (const line of bad) expect(problemsOf(file, line), line).not.toEqual([]);
    for (const line of [
      "import { useEffect } from 'react';",
      "import { Button } from 'react-aria-components';",
      "import { Icon } from './icons/Icon';",
      "@import './styles/base.css';",
    ])
      expect(problemsOf(file, line), line).toEqual([]);
  });
});
