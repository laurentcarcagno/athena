import { describe, expect, it } from 'vitest';
import { chooseHidden, type CrumbWidth } from './fit';

/** Fil « Projets › SAT1 › Exigences logicielles › Board » : largeurs naturelles et minimales (séparateur de 24 px compris). */
const WIDTHS: CrumbWidth[] = [
  { full: 50, min: 30 },
  { full: 24 + 35 + 32, min: 24 + 35 + 32 },
  { full: 24 + 130 + 32, min: 24 + 30 + 32 },
  { full: 24 + 45, min: 24 + 45 },
];
const SEP = 24;
const GAP = 8;
const choose = (available: number, hasRoot = true) =>
  chooseHidden(WIDTHS, SEP, GAP, available, hasRoot);

describe('fil d’Ariane : ce qui s’efface quand la place manque', () => {
  it('tout tient : rien ne s’efface', () => {
    expect(choose(1000)).toBe(0);
  });

  it('la racine s’efface avant tout raccourcissement, et seule', () => {
    // plein : 50 + 91 + 186 + 69 + 3×8 = 420 ; sans la racine : 420 - 50 - 8 - 24 = 338
    expect(choose(420)).toBe(0);
    expect(choose(419)).toBe(1);
    expect(choose(338)).toBe(1);
  });

  it('puis les parents se raccourcissent (jusqu’à leur largeur minimale) avant que d’autres segments s’effacent', () => {
    // sans la racine, au plus étroit : 67 + 86 + 69 + 2×8 = 238
    expect(choose(337)).toBe(1);
    expect(choose(238)).toBe(1);
  });

  it('enfin les segments de tête s’effacent un à un ; le segment courant reste toujours', () => {
    expect(choose(237)).toBe(2);
    // sans le projet : (86 - 24) + 69 + 8 = 139
    expect(choose(139)).toBe(2);
    expect(choose(138)).toBe(3);
    expect(choose(0)).toBe(3);
  });

  it('sans racine, le premier segment affiché n’est jamais effacé pour une raison de « racine »', () => {
    expect(choose(1000, false)).toBe(0);
    expect(chooseHidden(WIDTHS.slice(1), SEP, GAP, 339, false)).toBe(0);
  });

  it('un fil d’un seul segment n’efface rien', () => {
    expect(chooseHidden([{ full: 80, min: 80 }], SEP, GAP, 10, false)).toBe(0);
  });
});

describe('fil d’Ariane : la racine se juge sur la place du conteneur, sans ce que le champ cède', () => {
  it('assez de place avec la part du champ mais pas sans elle : la racine s’efface (elle ne se coupe pas)', () => {
    // plein : 420 ; le conteneur a 400, le champ peut encore céder 40
    expect(chooseHidden(WIDTHS, SEP, GAP, 440, true, 400)).toBe(1);
    // la même place sans la part du champ : même résultat qu'avant
    expect(chooseHidden(WIDTHS, SEP, GAP, 400, true)).toBe(1);
  });

  it('le reste du jugement (parents, segments de tête) garde la place avec la part du champ', () => {
    expect(chooseHidden(WIDTHS, SEP, GAP, 300, true, 260)).toBe(1);
    expect(chooseHidden(WIDTHS, SEP, GAP, 237, true, 200)).toBe(2);
  });

  it('la racine entière reste affichée quand le conteneur seul suffit', () => {
    expect(chooseHidden(WIDTHS, SEP, GAP, 460, true, 420)).toBe(0);
  });
});
