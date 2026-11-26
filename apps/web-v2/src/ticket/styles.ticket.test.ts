import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** La feuille de la fiche : ce que la mise en page promet, lu dans le CSS (jsdom ne calcule pas de mise en page). */
const css = readFileSync(join(import.meta.dirname, 'ticket.css'), 'utf8');

describe('feuille de la fiche ticket', () => {
  it('une valeur modifiable est une cible de 44 px au doigt (le `min-block-size` de la valeur ne doit pas l’emporter)', () => {
    const coarse =
      /@media \(pointer: coarse\) \{\s*\.ath-ticket__value \{\s*min-block-size: var\(--ath-size-target-min\);/.exec(
        css,
      );
    expect(coarse).not.toBeNull();
    // la règle pour pointeur grossier vient après la règle de base de la valeur : à spécificité égale, elle l'emporte
    expect(css.indexOf('@media (pointer: coarse)')).toBeGreaterThan(
      css.indexOf('.ath-ticket__value {'),
    );
  });

  it('le filet et le retrait de la colonne des champs n’existent que lorsqu’elle est à côté du corps', () => {
    const outside = css.slice(0, css.indexOf('@container'));
    expect(outside).not.toMatch(/\.ath-ticket__aside[^}]*border-inline-start/);
    const inside = css.slice(css.indexOf('@container'));
    expect(inside).toMatch(
      /\.ath-ticket__aside \{[^}]*flex: 0 0 var\(--ath-size-aside\);[^}]*border-inline-start/,
    );
    expect(inside).toMatch(/margin-inline-start: auto/);
  });

  it('la description a sa largeur de lecture (jeton size.prose, ~580 px de la planche), pas celle d’un message d’état', () => {
    expect(css).toMatch(/max-inline-size: var\(--ath-size-prose\)/);
    expect(css).not.toContain('size-state-message');
  });
});
