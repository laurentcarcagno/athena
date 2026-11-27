import { describe, expect, it } from 'vitest';
import type { Field } from '@athena/web-core';
import { fieldTypeReader, plainReading, registerFieldType } from './field-types';
import {
  BUILTIN_TYPES,
  choicesOf,
  isEditableType,
  isPluginType,
  mergeLists,
  pickedOf,
  restrictionOf,
  shownKeys,
  toggled,
  visibilityChanges,
} from './model';
import { peopleOf } from './use-project-people';

const field = (key: string, extra: Partial<Field> = {}): Field => ({
  id: `f-${key}`,
  key,
  label: key,
  type: 'text',
  config: {},
  required: false,
  semanticRole: null,
  ...extra,
});

describe('types de champ', () => {
  it('les huit types de l’API sont modifiables, tout autre nom est un type de plugin', () => {
    expect([...BUILTIN_TYPES].sort()).toEqual(
      ['checkbox', 'date', 'multiselect', 'number', 'richtext', 'select', 'text', 'user'].sort(),
    );
    for (const type of BUILTIN_TYPES) {
      expect(isEditableType(type)).toBe(true);
      expect(isPluginType(type)).toBe(false);
    }
    expect(isPluginType('hex-color')).toBe(true);
    expect(isEditableType('hex-color')).toBe(false);
  });
});

describe('choix multiple', () => {
  const tags = field('tags', { type: 'multiselect', config: { options: ['a', 'b', 'c'] } });

  it('les choix sont ceux de la définition, puis les valeurs gardées qui n’y sont plus', () => {
    expect(choicesOf(tags, ['b', 'z', 'z'])).toEqual([
      { id: 'a', stale: false },
      { id: 'b', stale: false },
      { id: 'c', stale: false },
      { id: 'z', stale: true },
    ]);
    expect(choicesOf(field('x'), undefined)).toEqual([]);
  });

  it('une valeur qui n’est pas une liste de textes se lit comme aucune', () => {
    expect(pickedOf(undefined)).toEqual([]);
    expect(pickedOf('a')).toEqual([]);
    expect(pickedOf(['a', 3, 'b'])).toEqual(['a', 'b']);
  });

  it('cocher ou décocher garde l’ordre des choix, sans doublon, et `null` quand plus rien n’est coché', () => {
    const choices = choicesOf(tags, []);
    expect(toggled(choices, ['c'], 'a', true)).toEqual(['a', 'c']);
    expect(toggled(choices, ['a', 'c'], 'a', true)).toEqual(['a', 'c']);
    expect(toggled(choices, ['a', 'c'], 'a', false)).toEqual(['c']);
    expect(toggled(choices, ['a'], 'a', false)).toBeNull();
  });

  it('une valeur retirée de la liste se décoche et ne revient pas', () => {
    const choices = choicesOf(tags, ['a', 'z']);
    expect(toggled(choices, ['a', 'z'], 'z', false)).toEqual(['a']);
  });
});

describe('droits par champ', () => {
  const pm = field('p', { writeRoles: ['athena-pm'] });

  it('un rôle qui écrit le ticket sans pouvoir écrire le champ en reçoit les rôles', () => {
    expect(restrictionOf(pm, ['athena-team-member'])).toEqual(['athena-pm']);
  });

  it('aucune restriction à dire : champ libre, rôle autorisé, administration, ou ticket en lecture seule', () => {
    expect(restrictionOf(field('x'), ['athena-team-member'])).toBeNull();
    expect(restrictionOf(pm, ['athena-team-member', 'athena-pm'])).toBeNull();
    expect(restrictionOf(pm, ['athena-admin'])).toBeNull();
    // un directeur lit tout le ticket : le champ n'a rien de particulier
    expect(restrictionOf(pm, ['athena-director'])).toBeNull();
  });
});

describe('règles de visibilité', () => {
  const definition = { fields: [field('a', { label: 'Alpha' }), field('b', { label: 'Bêta' })] };

  it('dit les champs qui apparaissent et ceux qui disparaissent, par leur libellé', () => {
    expect(visibilityChanges(['a'], ['a', 'b'], definition)).toEqual({
      appeared: ['Bêta'],
      gone: [],
    });
    expect(visibilityChanges(['a', 'b'], ['b'], definition)).toEqual({
      appeared: [],
      gone: ['Alpha'],
    });
    expect(visibilityChanges(['a'], ['a'], definition)).toEqual({ appeared: [], gone: [] });
  });

  it('une clé que la définition ne connaît pas se dit par sa clé', () => {
    expect(visibilityChanges([], ['zz'], null).appeared).toEqual(['zz']);
  });

  it('les clés montrées sont celles du corps puis des sections', () => {
    expect(
      shownKeys({
        content: [field('d')],
        sections: [
          { title: 'S1', fields: [field('a'), field('b')] },
          { title: 'S2', fields: [field('c')] },
        ],
      }),
    ).toEqual(['d', 'a', 'b', 'c']);
  });
});

describe('emplacement des types de plugins', () => {
  it('est vide au départ, se remplit par `registerFieldType` et se vide en retirant', () => {
    expect(fieldTypeReader('hex-color')).toBeUndefined();
    const read = () => 'x';
    const off = registerFieldType('hex-color', read);
    expect(fieldTypeReader('hex-color')).toBe(read);
    off();
    expect(fieldTypeReader('hex-color')).toBeUndefined();
  });

  it('retirer une lecture déjà remplacée ne retire pas la nouvelle', () => {
    const off = registerFieldType('t', () => 'un');
    const second = () => 'deux';
    const offSecond = registerFieldType('t', second);
    off();
    expect(fieldTypeReader('t')).toBe(second);
    offSecond();
  });

  it('la lecture par défaut écrit texte, nombre, booléen, liste et objet', () => {
    const words = { yes: 'Oui', no: 'Non' };
    expect(plainReading('#fff', words)).toBe('#fff');
    expect(plainReading(3.5, words)).toBe('3.5');
    expect(plainReading(true, words)).toBe('Oui');
    expect(plainReading(false, words)).toBe('Non');
    expect(plainReading(['a', 2, false], words)).toBe('a, 2, Non');
    expect(plainReading({ r: 1 }, words)).toBe('{"r":1}');
    expect(plainReading(null, words)).toBe('');
    expect(plainReading(undefined, words)).toBe('');
  });
});

describe('personnes du projet', () => {
  it('une ligne de l’API devient une personne ; sans nom, l’identifiant de connexion ; sans compte, écartée', () => {
    expect(
      peopleOf([
        { subject: 'u-1', username: 'laurent', displayName: 'Laurent C.' },
        { subject: 'u-2', username: 'chloe', displayName: '' },
        { subject: 'u-3' },
        { username: 'sans-compte' },
        null,
      ]),
    ).toEqual([
      { id: 'u-1', name: 'Laurent C.', handle: 'laurent' },
      { id: 'u-2', name: 'chloe', handle: 'chloe' },
      { id: 'u-3', name: 'u-3', handle: 'u-3' },
    ]);
    expect(peopleOf('panne')).toEqual([]);
  });
});

describe('fusion d’une liste après un conflit', () => {
  it('applique les cases touchées sur la liste du serveur : une valeur ajoutée entre-temps reste', () => {
    expect(mergeLists(['a', 'b'], ['a', 'b', 'c'], ['b'])).toEqual(['b', 'c']);
    expect(mergeLists(['a'], ['a', 'c'], ['a', 'b'])).toEqual(['a', 'c', 'b']);
  });

  it('une valeur déjà retirée ou déjà ajoutée par l’autre personne ne change rien', () => {
    expect(mergeLists(['a', 'b'], ['b'], ['b'])).toEqual(['b']);
    expect(mergeLists(['a'], ['a', 'b'], ['a', 'b'])).toEqual(['a', 'b']);
  });

  it('plus rien de coché : `null` (le champ est retiré) ; base ou serveur sans liste se lisent comme vides', () => {
    expect(mergeLists(['a'], ['a'], null)).toBeNull();
    expect(mergeLists(undefined, undefined, ['a'])).toEqual(['a']);
  });
});
