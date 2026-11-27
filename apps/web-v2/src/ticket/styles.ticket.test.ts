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
    // la colonne garde sa largeur (`size.aside`) et se tient à droite sur toute la hauteur, à côté du contenu et des onglets
    expect(inside).toMatch(/grid-template-columns: minmax\(0, 1fr\) var\(--ath-size-aside\)/);
    expect(inside).toMatch(
      /\.ath-ticket__aside \{[^}]*grid-column: 2;[^}]*grid-row: 1 \/ span 2;[^}]*border-inline-start/,
    );
  });

  it('le bouton « Acquitter » du bandeau se tient à droite, à 26 px, et prend sa teinte de survol dans la teinte suspect', () => {
    // la rangée prend toute la largeur, sinon `margin-inline-start: auto` n'a rien à pousser
    expect(css).toMatch(/\.ath-citation__row \{[^}]*inline-size: 100%/);
    expect(css).toMatch(/\.ath-citation__row > \.ath-btn \{[^}]*margin-inline-start: auto/);
    expect(css).toMatch(
      /\.ath-citation \{[^}]*--ath-button-height-sm: var\(--ath-ticket-action-height\)/,
    );
    expect(css).toMatch(
      /\.ath-citation \{[^}]*--ath-button-primary-bg-hover: var\(--ath-citation-action-bg-hover\)/,
    );
  });

  it('la description a sa largeur de lecture (jeton size.prose, ~580 px de la planche), pas celle d’un message d’état', () => {
    expect(css).toMatch(/max-inline-size: var\(--ath-size-prose\)/);
    expect(css).not.toContain('size-state-message');
  });
});
