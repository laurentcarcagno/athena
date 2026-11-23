import { describe, expect, it } from 'vitest';
import { isFieldVisible, visibleWhenOf } from './visibility';

describe('visibilité conditionnelle des champs', () => {
  it('lit la condition de la configuration, ou rien', () => {
    expect(visibleWhenOf({ visibleWhen: { field: 'severity', in: ['majeure', 2] } })).toEqual({
      field: 'severity',
      in: ['majeure', '2'],
    });
    expect(visibleWhenOf(undefined)).toBeNull();
    expect(visibleWhenOf(null)).toBeNull();
    expect(visibleWhenOf({})).toBeNull();
    expect(visibleWhenOf({ visibleWhen: { field: 3, in: [] } })).toBeNull();
    expect(visibleWhenOf({ visibleWhen: { field: 'a', in: 'b' } })).toBeNull();
  });

  it('un champ sans condition est toujours visible', () => {
    expect(isFieldVisible({}, {})).toBe(true);
    expect(isFieldVisible({ config: null }, {})).toBe(true);
  });

  it('un champ conditionné suit la valeur du champ pilote', () => {
    const field = { config: { visibleWhen: { field: 'type', in: ['bug', 'incident'] } } };
    expect(isFieldVisible(field, { type: 'bug' })).toBe(true);
    expect(isFieldVisible(field, { type: 'idée' })).toBe(false);
    expect(isFieldVisible(field, {})).toBe(false);
    expect(isFieldVisible(field, { type: null })).toBe(false);
  });

  it('un pilote à valeurs multiples suffit s’il en porte une', () => {
    const field = { config: { visibleWhen: { field: 'tags', in: ['sécurité'] } } };
    expect(isFieldVisible(field, { tags: ['ui', 'sécurité'] })).toBe(true);
    expect(isFieldVisible(field, { tags: ['ui'] })).toBe(false);
    expect(isFieldVisible(field, { tags: [] })).toBe(false);
  });

  it('compare en texte : un nombre pilote égale sa forme écrite', () => {
    const field = { config: { visibleWhen: { field: 'niveau', in: ['2'] } } };
    expect(isFieldVisible(field, { niveau: 2 })).toBe(true);
    expect(isFieldVisible(field, { niveau: 3 })).toBe(false);
  });
});
