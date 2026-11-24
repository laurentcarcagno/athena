/**
 * Géométrie des liaisons du mini-graphe de liens : des fonctions pures, qui reçoivent les rectangles mesurés dans la page (par
 * rapport au conteneur) et rendent le tracé de chaque liaison. Aucune dimension n'est écrite ici : les nœuds sont mis en page par la
 * feuille de style (jetons), la mesure donne les positions.
 */

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type LinkSide = 'upstream' | 'downstream';

export interface EdgeInput {
  id: string;
  rect: Rect;
  /** `upstream` : en amont, la liaison va de ce ticket vers le ticket central (la flèche arrive au centre). `downstream` : en aval, elle va du centre vers ce ticket. */
  side: LinkSide;
  suspect: boolean;
}

export interface Edge {
  id: string;
  /** Tracé SVG : une courbe de Bézier du ticket source vers le ticket cible. */
  d: string;
  suspect: boolean;
  side: LinkSide;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Tracé des liaisons entre le ticket central et chaque voisin.
 *
 * Une liaison n'est dessinée que si le voisin est entièrement à gauche ou à droite du centre : le tracé part du bord du voisin qui
 * fait face au centre et arrive sur le bord du centre, à des hauteurs réparties (les liaisons d'un même côté ne se confondent pas).
 * Quand la page est étroite et que les groupes passent l'un sous l'autre, aucune liaison n'est tracée : le nom de la relation écrit sur
 * chaque nœud et les titres de groupe portent seuls le sens.
 */
export function edgePaths(center: Rect, nodes: readonly EdgeInput[]): Edge[] {
  if (center.width <= 0 || center.height <= 0) return [];
  const centerRight = center.left + center.width;
  const left: EdgeInput[] = [];
  const right: EdgeInput[] = [];
  for (const node of nodes) {
    if (node.rect.width <= 0 || node.rect.height <= 0) continue;
    if (node.rect.left + node.rect.width <= center.left) left.push(node);
    else if (node.rect.left >= centerRight) right.push(node);
  }

  const centerY = (index: number, count: number) =>
    center.top + (center.height * (index + 1)) / (count + 1);
  const middle = (rect: Rect) => rect.top + rect.height / 2;

  const edges: Edge[] = [];
  const connect = (group: EdgeInput[], facing: 'left' | 'right') => {
    const sorted = [...group].sort((a, b) => middle(a.rect) - middle(b.rect));
    sorted.forEach((node, index) => {
      const nodeX = facing === 'left' ? node.rect.left + node.rect.width : node.rect.left;
      const nodeY = middle(node.rect);
      const centerX = facing === 'left' ? center.left : centerRight;
      const y = centerY(index, sorted.length);
      const [x1, y1, x2, y2] =
        node.side === 'upstream' ? [nodeX, nodeY, centerX, y] : [centerX, y, nodeX, nodeY];
      const half = (x1 + x2) / 2;
      edges.push({
        id: node.id,
        d: `M ${round(x1)} ${round(y1)} C ${round(half)} ${round(y1)}, ${round(half)} ${round(y2)}, ${round(x2)} ${round(y2)}`,
        suspect: node.suspect,
        side: node.side,
      });
    });
  };
  connect(left, 'left');
  connect(right, 'right');
  return edges;
}

/** Sépare les liens d'un côté en liens affichés et en nombre masqué. */
export function limitLinks<T>(links: readonly T[], max: number): { shown: T[]; hidden: number } {
  const limit = Math.max(0, Math.floor(max));
  return { shown: links.slice(0, limit), hidden: Math.max(0, links.length - limit) };
}
