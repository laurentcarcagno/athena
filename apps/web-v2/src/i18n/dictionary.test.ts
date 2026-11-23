import { describe, expect, it } from 'vitest';
import { GALLERY_MESSAGES } from '../gallery/messages';
import { entries } from './entries';
import { DICTIONARIES } from './index';

const SETS = {
  'dictionnaire de l’application': DICTIONARIES,
  'textes de la galerie': GALLERY_MESSAGES,
};

describe.each(Object.entries(SETS))('%s', (_name, set) => {
  it('a les mêmes clés en français et en anglais (le typage l’impose, le test le vérifie)', () => {
    const fr = entries(set.fr).map(([k]) => k);
    const en = entries(set.en).map(([k]) => k);
    expect(en).toEqual(fr);
  });

  it('n’a aucune valeur vide', () => {
    const en = new Map(entries(set.en));
    for (const [key, fr] of entries(set.fr)) {
      expect(fr.trim(), `fr.${key}`).not.toBe('');
      expect(en.get(key)?.trim(), `en.${key}`).not.toBe('');
    }
  });

  it('écrit les apostrophes en typographie, jamais droites, dans le texte français', () => {
    for (const [key, fr] of entries(set.fr)) expect(fr, `fr.${key}`).not.toContain("'");
  });
});

describe('noms de thème', () => {
  it('chaque famille de thème a son nom dans les deux langues', () => {
    for (const locale of ['fr', 'en'] as const)
      expect(Object.keys(DICTIONARIES[locale].appearance.themes).sort()).toEqual([
        'encre',
        'encre-contraste',
      ]);
  });
});
