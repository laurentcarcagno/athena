import { parseLinks, type LinkRow } from '../ticket/links-model';

/**
 * Le modèle de la vue Arbre du tracker (`/p/:p/t/:tracker/arbre`, planche Tracker, motif M-Liste) : lecture sans rendu
 * des réponses de l'API (`GET …/trackers/:t/tree[?parent=…]`, `GET …/link-types`), aplati des niveaux chargés en lignes
 * visibles (numérotation de chapitres 1, 1.1, 1.2… comme la v1), choix du type de lien hiérarchique pour le
 * rattachement, et règles d'un dépôt (un nœud ne peut pas être déposé sur lui-même ni sur un de ses descendants).
 * Fonctions pures, sans rendu ni appel d'API.
 */

/** Un nœud de l'arbre, tel que `GET …/trackers/:t/tree` le rend (un niveau par appel). */
export interface TreeNode {
  key: string;
  title: string;
  status: string;
  statusName: string;
  /** Teinte nommée du statut, nulle : celle de la catégorie. */
  statusColor: string | null;
  category: string;
  /** Enfants directs dans ce tracker : le triangle de dépliage s'affiche sans les charger. */
  childCount: number;
  /** Le ticket a un lien suspect, à l'une ou l'autre extrémité. */
  suspect: boolean;
}

export interface TreePage {
  items: TreeNode[];
  total: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value !== '' ? value : fallback;

/** Lit une page de l'arbre sans rien supposer : un item illisible est ignoré, jamais une panne de l'écran. */
export function parseTreePage(raw: unknown): TreePage {
  if (!isRecord(raw) || !Array.isArray(raw['items'])) return { items: [], total: 0 };
  const items: TreeNode[] = [];
  for (const item of raw['items']) {
    if (!isRecord(item) || typeof item['key'] !== 'string' || item['key'] === '') continue;
    items.push({
      key: item['key'],
      title: text(item['title'], item['key']),
      status: text(item['status']),
      statusName: text(item['statusName']),
      statusColor: typeof item['statusColor'] === 'string' ? item['statusColor'] : null,
      category: text(item['category']),
      childCount:
        typeof item['childCount'] === 'number' && item['childCount'] > 0
          ? Math.trunc(item['childCount'])
          : 0,
      suspect: item['suspect'] === true,
    });
  }
  return { items, total: typeof raw['total'] === 'number' ? raw['total'] : items.length };
}

/** Une ligne aplatie de l'arbre visible : un item à plusieurs parents apparaît sous chacun, avec un numéro propre. */
export interface TreeRow {
  /** Identifiant unique de la place : `<parentId>/<clé>` (`/<clé>` à la racine). */
  id: string;
  node: TreeNode;
  /** Numérotation de chapitres : `1`, `1.1`, `1.2`, `2`… */
  chapter: string;
  level: number;
  parentId: string | null;
  posinset: number;
  setsize: number;
}

/**
 * Les lignes visibles : les racines, puis récursivement les enfants des nœuds dépliés dont le niveau est chargé.
 * Un nœud déplié dont le niveau n'est pas encore arrivé n'a pas de lignes dessous (le chargement est en cours).
 */
export function rowsOf(
  roots: readonly TreeNode[],
  children: Readonly<Record<string, readonly TreeNode[]>>,
  expanded: ReadonlySet<string>,
): TreeRow[] {
  const out: TreeRow[] = [];
  const walk = (
    nodes: readonly TreeNode[],
    parentId: string | null,
    prefix: string,
    level: number,
  ) => {
    nodes.forEach((node, i) => {
      const id = `${parentId ?? ''}/${node.key}`;
      const chapter = prefix ? `${prefix}.${i + 1}` : String(i + 1);
      out.push({ id, node, chapter, level, parentId, posinset: i + 1, setsize: nodes.length });
      if (expanded.has(id)) {
        const kids = children[node.key];
        if (kids) walk(kids, id, chapter, level + 1);
      }
    });
  };
  walk(roots, null, '', 1);
  return out;
}

/** Un type de lien du projet (`GET …/link-types`) : les siens, puis ceux de l'organisation. */
export interface LinkTypeRow {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
  hierarchical: boolean;
  ordered: boolean;
  scope: 'project' | 'organization';
}

export function parseLinkTypes(raw: unknown): LinkTypeRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: LinkTypeRow[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item['key'] !== 'string' || item['key'] === '') continue;
    rows.push({
      key: item['key'],
      outwardLabel: text(item['outwardLabel'], item['key']),
      inwardLabel: text(item['inwardLabel'], item['key']),
      hierarchical: item['hierarchical'] === true,
      ordered: item['ordered'] === true,
      scope: item['scope'] === 'project' ? 'project' : 'organization',
    });
  }
  return rows;
}

/**
 * Le type retenu pour un rattachement dans l'arbre : un type hiérarchique (le lien va de l'enfant vers le parent) ;
 * « raffine » s'il est proposé, sinon le premier hiérarchique. `null` : aucun, le rattachement est indisponible.
 */
export function hierarchicalTypeOf(types: readonly LinkTypeRow[]): LinkTypeRow | null {
  const hierarchical = types.filter((t) => t.hierarchical);
  return hierarchical.find((t) => t.key === 'refines') ?? hierarchical[0] ?? null;
}

/**
 * Le lien parent sortant d'un ticket : le lien hiérarchique dont ce ticket est l'origine (l'autre extrémité est le
 * parent). C'est celui qu'un rattachement remplace. `exceptKey` exclut un parent (le nouveau) : lu avant la création.
 */
export function parentLinkOf(links: readonly LinkRow[], exceptKey?: string): LinkRow | null {
  return (
    links.find(
      (l) =>
        l.hierarchical && l.direction === 'outward' && l.other !== null && l.other !== exceptKey,
    ) ?? null
  );
}

/** Parse `GET …/artifacts/:key/links` (forme partagée avec la fiche). */
export const linksOf = parseLinks;

/** Vrai si la place `rowId` est strictement sous la place `ancestorId` dans les lignes aplaties. */
export function isDescendantId(
  rows: readonly TreeRow[],
  ancestorId: string,
  rowId: string,
): boolean {
  return rowId.startsWith(`${ancestorId}/`);
}

/**
 * Un dépôt est possible : les deux nœuds sont chargés, la cible n'est pas le nœud déplacé ni l'une de ses places
 * descendantes (le serveur refuserait le cycle, 409), et le nœud déplacé n'est pas déjà enfant de la cible (sinon le
 * dépôt ne changerait rien). `rows` : les lignes visibles ; un nœud à plusieurs parents a plusieurs lignes.
 */
export function canAttach(
  rows: readonly TreeRow[],
  draggedKey: string,
  targetKey: string,
): boolean {
  if (draggedKey === targetKey) return false;
  const draggedRows = rows.filter((r) => r.node.key === draggedKey);
  const targetRows = rows.filter((r) => r.node.key === targetKey);
  if (draggedRows.length === 0 || targetRows.length === 0) return false;
  // la cible ne doit pas être sous une place du nœud déplacé (cycle) ; le nœud déplacé ne doit pas déjà être
  // sous une place de la cible (dépôt sans effet)
  return targetRows.every(
    (t) =>
      !draggedRows.some((d) => isDescendantId(rows, d.id, t.id)) &&
      !draggedRows.some((d) => d.parentId === t.id),
  );
}
