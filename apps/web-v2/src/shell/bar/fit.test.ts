import { describe, expect, it } from 'vitest';
import { mayShowRoot, mustHideRoot } from './fit';

describe('fil d’Ariane : la racine s’efface avant qu’un segment soit raccourci', () => {
  it('elle s’efface dès que le fil naturel dépasse la place', () => {
    expect(mustHideRoot(400, 400)).toBe(false);
    expect(mustHideRoot(400.4, 400)).toBe(false);
    expect(mustHideRoot(401, 400)).toBe(true);
  });

  it('elle revient quand le fil sans elle, plus sa largeur et l’écart, tient', () => {
    expect(mayShowRoot(340, 50, 8, 398)).toBe(true);
    expect(mayShowRoot(340, 50, 8, 397)).toBe(false);
    expect(mayShowRoot(340, 50, 8, 300)).toBe(false);
  });

  it('pas d’oscillation : au seuil exact où elle s’efface, elle ne revient pas', () => {
    const natural = 420;
    const available = 400;
    const root = 50;
    const gap = 8;
    expect(mustHideRoot(natural, available)).toBe(true);
    expect(mayShowRoot(natural - root - gap, root, gap, available)).toBe(false);
  });
});
