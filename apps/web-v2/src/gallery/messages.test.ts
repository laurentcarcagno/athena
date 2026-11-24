import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Typographie française des textes de la galerie (reprise L15c) : l'espace entre un guillemet français et le mot qu'il entoure est
 * insécable, sinon un texte étroit (390 px) se coupe entre « Annuler » et le guillemet fermant. Le test lit le source de
 * `messages.ts` : un guillemet suivi ou précédé d'une espace ordinaire, ou collé au mot, est refusé.
 */
const NBSP = String.fromCharCode(0xa0);
const source = readFileSync(join(import.meta.dirname, 'messages.ts'), 'utf8');

describe('guillemets français des textes de la galerie', () => {
  it('une espace insécable suit « et précède », jamais une espace ordinaire ni rien', () => {
    const lines = source.split('\n');
    const bad: string[] = [];
    lines.forEach((line, i) => {
      // Les commentaires de code ne sont pas des textes affichés.
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const m of line.matchAll(/«(.?)/g))
        if (m[1] !== NBSP) bad.push(`l. ${i + 1} : « mal espacé`);
      for (const m of line.matchAll(/(.?)»/g))
        if (m[1] !== NBSP) bad.push(`l. ${i + 1} : » mal espacé`);
    });
    expect(bad).toEqual([]);
  });

  it('le test voit une espace ordinaire (contrôle du détecteur)', () => {
    const sample = '« Annuler »';
    const found = [...sample.matchAll(/«(.?)/g)].filter((m) => m[1] !== NBSP);
    expect(found).toHaveLength(1);
  });
});
