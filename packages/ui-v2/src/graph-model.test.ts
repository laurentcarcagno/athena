import { describe, expect, it } from 'vitest';
import { edgePaths, limitLinks, type EdgeInput, type Rect } from './graph-model';

const rect = (left: number, top: number, width: number, height: number): Rect => ({
  left,
  top,
  width,
  height,
});

/** Les nombres d'un tracé `M x1 y1 C xa ya, xb yb, x2 y2`. */
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

const center = rect(200, 40, 100, 60);

describe('edgePaths', () => {
  it('relie un voisin de gauche au centre : du bord droit du voisin au bord gauche du centre', () => {
    const input: EdgeInput = {
      id: 'a',
      rect: rect(0, 40, 100, 60),
      side: 'upstream',
      suspect: false,
    };
    const [edge] = edgePaths(center, [input]);
    // Départ à droite du voisin (100, 70), arrivée à gauche du centre (200, 70).
    expect(numbers(edge!.d)).toEqual([100, 70, 150, 70, 150, 70, 200, 70]);
    expect(edge).toMatchObject({ id: 'a', suspect: false, side: 'upstream' });
  });

  it('un voisin de droite, en aval : la flèche part du bord droit du centre', () => {
    const [edge] = edgePaths(center, [
      { id: 'b', rect: rect(400, 0, 100, 60), side: 'downstream', suspect: true },
    ]);
    // Départ à droite du centre (300, 70), arrivée à gauche du voisin (400, 30).
    expect(numbers(edge!.d)).toEqual([300, 70, 350, 70, 350, 30, 400, 30]);
    expect(edge?.suspect).toBe(true);
  });

  it('le sens suit l’amont ou l’aval, pas la position : un voisin en aval placé à gauche reçoit une flèche qui part du centre', () => {
    const [edge] = edgePaths(center, [
      { id: 'c', rect: rect(0, 40, 100, 60), side: 'downstream', suspect: false },
    ]);
    expect(numbers(edge!.d).slice(0, 2)).toEqual([200, 70]);
    expect(numbers(edge!.d).slice(-2)).toEqual([100, 70]);
  });

  it('répartit les arrivées sur la hauteur du centre, dans l’ordre de lecture du haut vers le bas', () => {
    const edges = edgePaths(center, [
      { id: 'bas', rect: rect(0, 120, 100, 40), side: 'upstream', suspect: false },
      { id: 'haut', rect: rect(0, 0, 100, 40), side: 'upstream', suspect: false },
      { id: 'milieu', rect: rect(0, 60, 100, 40), side: 'upstream', suspect: false },
    ]);
    const arrivals = Object.fromEntries(edges.map((e) => [e.id, numbers(e.d).at(-1)]));
    // Centre : top 40, hauteur 60, trois liaisons : 55, 70 et 85.
    expect(arrivals).toEqual({ haut: 55, milieu: 70, bas: 85 });
  });

  it('ne trace rien pour un voisin dont la colonne chevauche celle du centre (groupes l’un sous l’autre)', () => {
    expect(
      edgePaths(center, [
        { id: 'd', rect: rect(150, 120, 200, 40), side: 'upstream', suspect: false },
      ]),
    ).toEqual([]);
  });

  it('ne trace rien tant que rien n’est mesuré', () => {
    const nodes: EdgeInput[] = [
      { id: 'e', rect: rect(0, 0, 0, 0), side: 'upstream', suspect: false },
    ];
    expect(edgePaths(rect(0, 0, 0, 0), nodes)).toEqual([]);
    expect(edgePaths(center, nodes)).toEqual([]);
  });

  it('un voisin tout contre le centre (bords confondus) est encore à gauche', () => {
    expect(
      edgePaths(center, [
        { id: 'f', rect: rect(100, 40, 100, 60), side: 'upstream', suspect: false },
      ]),
    ).toHaveLength(1);
  });
});

describe('limitLinks', () => {
  it('garde les premiers et compte les autres', () => {
    expect(limitLinks([1, 2, 3, 4], 3)).toEqual({ shown: [1, 2, 3], hidden: 1 });
    expect(limitLinks([1, 2], 5)).toEqual({ shown: [1, 2], hidden: 0 });
    expect(limitLinks([1, 2], 0)).toEqual({ shown: [], hidden: 2 });
  });
});
