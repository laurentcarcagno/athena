import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimInjectedStyles, PRESSABLE_STYLE_ID } from './csp';
import './index';

const base = readFileSync(join(import.meta.dirname, 'styles', 'base.css'), 'utf8');

describe('réservation des styles injectés par React Aria', () => {
  beforeEach(() => document.getElementById(PRESSABLE_STYLE_ID)?.remove());

  it('est faite à l’import du paquet : un élément porte l’identifiant, et ce n’est pas un <style>', async () => {
    document.getElementById(PRESSABLE_STYLE_ID)?.remove();
    expect(document.getElementById(PRESSABLE_STYLE_ID)).toBeNull();
    // Sans appeler claimInjectedStyles : c'est l'effet de bord de l'entrée du paquet que l'on contrôle.
    vi.resetModules();
    await import('./index');
    const claimed = document.getElementById(PRESSABLE_STYLE_ID);
    expect(claimed).not.toBeNull();
    expect(claimed?.tagName).not.toBe('STYLE');
  });

  it('est idempotente', () => {
    claimInjectedStyles();
    claimInjectedStyles();
    expect(document.querySelectorAll(`#${PRESSABLE_STYLE_ID}`)).toHaveLength(1);
  });

  it('la règle que React Aria aurait injectée est dans la feuille de style, sans spécificité (:where)', () => {
    expect(base).toMatch(
      /:where\(\[data-react-aria-pressable\]\)\s*\{[^}]*touch-action:\s*pan-x pan-y pinch-zoom/,
    );
  });

  it('l’identifiant est bien celui que lit la version installée de React Aria', () => {
    const file = join(reactAriaDir(), 'dist', 'private', 'interactions', 'usePress.mjs');
    const text = readFileSync(file, 'utf8');
    expect(text).toContain(`'${PRESSABLE_STYLE_ID}'`);
    expect(text).toContain('getElementById');
  });
});

/** Dossier du paquet `react-aria`, voisin de `react-aria-components` dans l'arbre de pnpm. */
function reactAriaDir(): string {
  const require = createRequire(import.meta.url);
  const components = dirname(realpathSync(require.resolve('react-aria-components/package.json')));
  const sibling = join(dirname(components), 'react-aria');
  expect(existsSync(sibling), sibling).toBe(true);
  return sibling;
}

function* modules(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* modules(full);
    else if (name.endsWith('.mjs')) yield full;
  }
}

describe('aucune autre injection de <style> dans React Aria', () => {
  /** Injections connues, une à une : `usePress` (réservée ci-dessus), `usePreventScroll` (iOS, voir `csp.ts`), `TokenField` (non employé). */
  const KNOWN = [
    'react-aria/dist/private/interactions/usePress.mjs',
    'react-aria/dist/private/overlays/usePreventScroll.mjs',
    'react-aria-components/dist/private/TokenField.mjs',
  ];

  it('les seules créations de <style> sont celles qui sont connues, réservées ou documentées', () => {
    const require = createRequire(import.meta.url);
    const components = dirname(realpathSync(require.resolve('react-aria-components/package.json')));
    const roots = [components, reactAriaDir()];
    const found: string[] = [];
    for (const root of roots)
      for (const file of modules(join(root, 'dist')))
        if (
          /createElement\(\s*['"]style['"]\s*\)|insertRule|adoptedStyleSheets/.test(
            readFileSync(file, 'utf8'),
          )
        )
          found.push(relative(dirname(root), file).split('\\').join('/'));
    expect(found.sort()).toEqual([...KNOWN].sort());
    // Le parcours lit les sources de React Aria : plus de 5 s quand le disque est chargé (le délai par défaut échouait au hasard).
  }, 60_000);
});

/** Fichiers de production du paquet (ni tests ni remplaçant du Dialog de Radix, qui nomme `Command.Dialog` pour le refuser). */
function* production(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* production(full);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) && name !== 'radix-dialog-stub.ts')
      yield full;
  }
}

describe('composants modaux sans blocage de défilement de React Aria', () => {
  /** `Modal`, `ModalOverlay` et `useModalOverlay` appellent `usePreventScroll` : sur iOS, il injecte un `<style>` que la CSP refuse. */
  const FORBIDDEN = /\b(usePreventScroll|useModalOverlay|ModalOverlay)\b/;
  const FORBIDDEN_IMPORT = /import\s*\{[^}]*\bModal\b[^}]*\}\s*from\s*'react-aria-components'/;

  it('aucun composant du paquet n’emploie les briques modales de React Aria qui bloquent le défilement', () => {
    const offenders: string[] = [];
    for (const file of production(import.meta.dirname)) {
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      if (FORBIDDEN.test(code) || FORBIDDEN_IMPORT.test(code))
        offenders.push(relative(import.meta.dirname, file));
    }
    expect(offenders).toEqual([]);
  });

  it('la modale et le tiroir passent par Layer, qui masque le reste de la page sans balise <style> ni inert', () => {
    const layer = readFileSync(join(import.meta.dirname, 'Layer.tsx'), 'utf8');
    expect(layer).toContain('ariaHideOutside(');
    expect(layer).not.toMatch(/shouldUseInert|createElement\(\s*'style'/);
    expect(layer).toContain('data-ath-scroll-locked');
    for (const name of ['Modal.tsx', 'Drawer.tsx'])
      expect(readFileSync(join(import.meta.dirname, name), 'utf8'), name).toContain(
        "from './Layer'",
      );
  });
});

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('cmdk (palette de commandes) et la CSP', () => {
  const require = createRequire(import.meta.url);
  const dist = dirname(require.resolve('cmdk'));
  const store = join(dist, '..', '..');
  /** Les pièces de Radix que cmdk emploie pour la palette (hors `Dialog`, voir `radix-dialog-stub.ts`). */
  const USED = ['react-id', 'react-primitive', 'react-compose-refs'];
  /** `react-slot` n'est pas voisin de cmdk : c'est la dépendance de `react-primitive`, voisine de lui dans l'arbre de pnpm. */
  const slotDir = (): string =>
    join(dirname(realpathSync(join(store, '@radix-ui', 'react-primitive'))), 'react-slot', 'dist');

  it('cmdk est à la version que le paquet fige', () => {
    const own = JSON.parse(
      readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as {
      dependencies: Record<string, string>;
    };
    const installed = JSON.parse(readFileSync(join(dist, '..', 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(installed.version).toBe(own.dependencies['cmdk']);
  });

  it('ni cmdk ni les pièces de Radix qu’il emploie ne créent de balise <style> ni de feuille de style', () => {
    const found: string[] = [];
    const roots = [dist, ...USED.map((name) => join(store, '@radix-ui', name, 'dist')), slotDir()];
    for (const root of roots) {
      expect(existsSync(root), root).toBe(true);
      for (const file of modules(root))
        if (
          /createElement\(\s*["']style["']\s*\)|insertRule|adoptedStyleSheets|<style/.test(
            readFileSync(file, 'utf8'),
          )
        )
          found.push(relative(store, file).split('\\').join('/'));
    }
    expect(found).toEqual([]);
  });

  it('seule `Command.Dialog` importe le Dialog de Radix, et la production d’Athena ne l’emploie pas', () => {
    const entry = readFileSync(join(dist, 'index.mjs'), 'utf8');
    expect(entry).toContain('@radix-ui/react-dialog');
    const offenders: string[] = [];
    for (const file of production(import.meta.dirname)) {
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      if (/CommandDialog|Command\.Dialog|@radix-ui\/react-dialog/.test(code))
        offenders.push(relative(import.meta.dirname, file));
    }
    expect(offenders).toEqual([]);
  });

  it('le remplaçant du Dialog refuse de se monter, pour les quatre pièces que cmdk lit', async () => {
    const stub = await import('./radix-dialog-stub');
    for (const name of ['Root', 'Portal', 'Overlay', 'Content'] as const)
      expect(() => stub[name](), name).toThrow(/CommandPalette/);
  });

  it('le remplaçant exporte exactement les noms que cmdk lit dans le Dialog de Radix (une montée de version qui en lirait un autre échoue ici)', async () => {
    const read = new Set<string>();
    for (const file of readdirSync(dist).filter((f) => f.endsWith('.mjs'))) {
      const code = readFileSync(join(dist, file), 'utf8');
      // `import * as w from "@radix-ui/react-dialog"` : chaque `w.Nom` du fichier est une pièce lue.
      for (const m of code.matchAll(
        /import\s*\*\s*as\s+([\w$]+)\s*from\s*["']@radix-ui\/react-dialog["']/g,
      ))
        for (const use of code.matchAll(
          new RegExp(String.raw`(?<![\w$.])${escapeRegExp(m[1]!)}\.([A-Za-z_$][\w$]*)`, 'g'),
        ))
          read.add(use[1]!);
      // `import { Root } from "@radix-ui/react-dialog"` : les noms importés.
      for (const m of code.matchAll(
        /import\s*\{([^}]*)\}\s*from\s*["']@radix-ui\/react-dialog["']/g,
      ))
        for (const name of m[1]!.split(',')) read.add(name.trim().split(/\s+as\s+/)[0]!);
    }
    expect([...read].sort()).toEqual(['Content', 'Overlay', 'Portal', 'Root']);
    const stub = await import('./radix-dialog-stub');
    expect(Object.keys(stub).sort()).toEqual([...read].sort());
  });
});
