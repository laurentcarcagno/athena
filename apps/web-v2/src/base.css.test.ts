import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Règles de base (D-15) : l'anneau de focus et les cibles de 44 px au doigt. Le CSS est lu comme du texte : un jeton remplacé par
 * une valeur, ou un bloc retiré, fait échouer le test (le lint-v2 vérifie de son côté que chaque variable existe).
 */
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** Corps du bloc (accolades équilibrées) qui commence à la première occurrence de `opening`. */
function blockAfter(text: string, opening: string): string {
  const start = text.indexOf(opening);
  expect(start, `« ${opening} » absent`).toBeGreaterThanOrEqual(0);
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error(`« ${opening} » : accolade fermante absente`);
}

describe('base.css : focus', () => {
  const focus = blockAfter(css, ':focus-visible');

  it('trace l’anneau avec les jetons de focus, sans valeur écrite', () => {
    expect(focus).toMatch(/outline:\s*var\(--ath-focus-width\)\s+solid\s+var\(--ath-focus-color\)/);
    expect(focus).toMatch(/outline-offset:\s*var\(--ath-focus-offset\)/);
  });

  it('couvre les liens, boutons, champs, résumés et éléments focalisables à la main', () => {
    const selector = css.slice(0, css.indexOf(':focus-visible'));
    for (const target of ['a', 'button', 'input', 'select', 'textarea', 'summary', '[tabindex]'])
      expect(selector, target).toContain(target);
  });
});

describe('base.css : cibles au doigt', () => {
  const coarse = blockAfter(css, '@media (pointer: coarse)');
  const selector = coarse.slice(0, coarse.indexOf('{'));
  const rule = coarse.slice(coarse.indexOf('{') + 1);

  it('n’agit que sur un pointeur grossier', () => {
    expect(css.replace(coarse, ''), 'cible tactile hors du bloc').not.toContain(
      '--ath-size-target-min',
    );
    expect(coarse).toContain('--ath-size-target-min');
  });

  it('impose size.target-min en hauteur et en largeur', () => {
    expect(rule).toMatch(/min-block-size:\s*var\(--ath-size-target-min\)/);
    expect(rule).toMatch(/min-inline-size:\s*var\(--ath-size-target-min\)/);
  });

  it('vise les contrôles natifs et ceux de rôle équivalent, sans les cases et les radios natives', () => {
    for (const target of [
      'button',
      "[role='button']",
      "[role='tab']",
      "[role='menuitem']",
      "[role='switch']",
      'summary',
      'select',
      'textarea',
      "input:not([type='checkbox'], [type='radio'])",
    ])
      expect(selector, target).toContain(target);
  });

  it('est à poids nul (`:where`), pour qu’un composant puisse la préciser', () => {
    expect(selector.trim().startsWith(':where(')).toBe(true);
  });
});
