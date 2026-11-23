import { describe, expect, it } from 'vitest';
import { GALLERY_MESSAGES } from '../gallery/messages';
import { entries } from './entries';
import { DICTIONARIES } from './index';

/**
 * Vocabulaire de l'interface (ADR-0003, prompt § 3.1), appliqué à la v2 :
 *  - l'élément de travail s'appelle Ticket : ni « item » ni « artefact » (ni « work item », « artifact ») ;
 *  - quatre verbes : Créer (nouvel objet), Ajouter (rattacher l'existant), Retirer (détacher), Supprimer (détruire, avec
 *    confirmation). Leurs synonymes ne servent pas : effacer, enlever, détruire, rajouter, insérer (erase, destroy, insert).
 * L'API, l'ATQL et les adresses gardent leurs noms techniques : seul le texte de l'interface est contrôlé.
 */
const FORBIDDEN: { rule: string; pattern: RegExp }[] = [
  { rule: 'item ou artefact au lieu de Ticket', pattern: /\b(items?|artefacts?|artifacts?)\b/i },
  {
    rule: 'synonyme d’un des quatre verbes (français)',
    pattern:
      /\b(effac(?:er|e|ez)|enlev(?:er|e|ez)|détruire|détruisez|rajout(?:er|e|ez)|insérer|insérez)\b/i,
  },
  {
    rule: 'synonyme d’un des quatre verbes (anglais)',
    pattern: /\b(erase|destroy|insert|discard)\b/i,
  },
];

function problemsOf(values: readonly [string, string][]): string[] {
  return values.flatMap(([key, value]) =>
    FORBIDDEN.filter((f) => f.pattern.test(value)).map((f) => `${key} : « ${value} » (${f.rule})`),
  );
}

describe('vocabulaire de la v2', () => {
  it('le contrôle voit chaque forme interdite', () => {
    for (const bad of [
      'Nouvel item',
      'Artefacts liés',
      'Work Item',
      'Effacer le ticket',
      'Enlever un membre',
      'Rajouter un tracker',
      'Insérer une ligne',
      'Erase the ticket',
      'Destroy project',
    ])
      expect(problemsOf([['x', bad]]), bad).not.toEqual([]);
    for (const good of [
      'Créer un ticket',
      'Ajouter un membre',
      'Retirer du sprint',
      'Supprimer le projet',
      'Nouveau ticket',
      'Delete the ticket',
      'Remove from sprint',
    ])
      expect(problemsOf([['x', good]]), good).toEqual([]);
  });

  for (const locale of ['fr', 'en'] as const) {
    it(`le dictionnaire ${locale} de l’application respecte le vocabulaire`, () => {
      expect(problemsOf(entries(DICTIONARIES[locale]))).toEqual([]);
    });
    it(`les textes ${locale} de la galerie respectent le vocabulaire`, () => {
      expect(problemsOf(entries(GALLERY_MESSAGES[locale]))).toEqual([]);
    });
  }
});
