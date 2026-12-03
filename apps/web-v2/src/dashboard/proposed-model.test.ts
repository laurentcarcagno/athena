import { describe, expect, it } from 'vitest';
import {
  canAdd,
  cardsOf,
  readApplyResult,
  readProposed,
  tabAfterApply,
  type ProposedTemplate,
} from './proposed-model';

const TPL: ProposedTemplate = {
  key: 'chef',
  name: 'Pilotage du chef',
  description: '',
  tabs: [
    { name: 'Principal', cards: 4 },
    { name: 'Suivi', cards: 2 },
  ],
};

describe('gabarits proposés (L82)', () => {
  it('lit les gabarits proposés : onglets et nombre de cartes ; forme illisible : null', () => {
    expect(
      readProposed({
        templates: [
          {
            key: 'chef',
            name: 'Pilotage du chef',
            tabs: [
              { name: 'Principal', widgets: [{}, {}, {}, {}] },
              { name: 'Suivi', widgets: [{}, {}] },
            ],
          },
          { name: 'sans clé' },
        ],
      }),
    ).toEqual([TPL]);
    expect(readProposed([])).toBeNull();
    expect(cardsOf(TPL)).toBe(6);
  });

  it('ajouter est refusé au-delà de 8 onglets nommés', () => {
    expect(canAdd(TPL, 6)).toBe(true);
    expect(canAdd(TPL, 7)).toBe(false);
  });

  it('lit le résultat et choisit l’onglet à ouvrir', () => {
    const added = readApplyResult({
      mode: 'add',
      tabs: [
        { id: 'principal-2', title: 'Principal (2)' },
        { id: 'suivi', title: 'Suivi' },
      ],
      truncated: 1,
    })!;
    expect(added.truncated).toBe(1);
    expect(tabAfterApply(added)).toBe('principal-2');
    expect(
      tabAfterApply({ mode: 'replace', tabs: [{ id: '', title: 'Principal' }], truncated: 0 }),
    ).toBe('');
    expect(readApplyResult({ mode: 'x', tabs: [] })).toBeNull();
  });
});
