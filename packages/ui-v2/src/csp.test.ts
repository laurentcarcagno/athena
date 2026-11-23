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
  });
});
