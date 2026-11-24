/**
 * Logique pure du tableau : tri, groupes, plages de sélection, gabarit de colonnes. Rien ici ne touche au DOM ni à React : tout se
 * teste seul. Aucune dimension n'est écrite : une colonne choisit un cran de largeur (`ColumnWidth`), que la feuille de style
 * résout par le jeton `table.col-*`.
 */

/** Crans de largeur d'une colonne : jetons `table.col-xs` à `table.col-xl` ; `grow` prend la place restante (le titre). */
export type ColumnWidth = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'grow';
export const COLUMN_WIDTHS: readonly ColumnWidth[] = ['xs', 'sm', 'md', 'lg', 'xl', 'grow'];

export type SortDirection = 'asc' | 'desc';
export interface SortState {
  id: string;
  direction: SortDirection;
}

/** Cycle du tri au clic sur un en-tête : croissant, décroissant, puis retour à l'ordre des données. */
export function nextSort(current: SortState | null, id: string): SortState | null {
  if (current?.id !== id) return { id, direction: 'asc' };
  return current.direction === 'asc' ? { id, direction: 'desc' } : null;
}

let collator: { lang: string; value: Intl.Collator } | null = null;

/** Comparateur de la langue de la page : chiffres comparés comme des nombres (`REQ-9` avant `REQ-10`), accents et casse ignorés. */
function collatorFor(lang: string): Intl.Collator {
  if (collator?.lang !== lang)
    collator = {
      lang,
      value: new Intl.Collator(lang || undefined, { numeric: true, sensitivity: 'base' }),
    };
  return collator.value;
}

/** Compare deux valeurs de cellule : nombres entre eux, sinon texte. Une valeur absente se classe en dernier (voir `sortUndefined`). */
export function compareValues(a: unknown, b: unknown, lang = ''): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collatorFor(lang).compare(String(a), String(b));
}

/** Identifiants des lignes d'une plage, bornes comprises, dans l'ordre de l'affichage. Une borne absente laisse l'autre seule. */
export function rangeIds(order: readonly string[], from: string, to: string): string[] {
  const i = order.indexOf(from);
  const j = order.indexOf(to);
  if (i < 0 || j < 0) return j >= 0 ? [to] : i >= 0 ? [from] : [];
  return order.slice(Math.min(i, j), Math.max(i, j) + 1);
}

export interface RowItem<T> {
  kind: 'row';
  id: string;
  row: T;
}
export interface GroupItem {
  kind: 'group';
  /** Clé du groupe, telle que l'appelant la donne : c'est elle que l'ensemble des groupes repliés contient. */
  key: string;
  id: string;
  count: number;
  collapsed: boolean;
}
export type DisplayItem<T> = RowItem<T> | GroupItem;

export interface Entry<T> {
  id: string;
  row: T;
}

/**
 * Liste affichée : sans regroupement, les lignes dans l'ordre trié. Avec regroupement, un en-tête de groupe puis ses lignes
 * (absentes si le groupe est replié). Les groupes gardent l'ordre où ils paraissent dans les données (`original`) : trier une
 * colonne réordonne les lignes d'un groupe, jamais les groupes entre eux.
 */
export function arrange<T>(
  original: readonly Entry<T>[],
  sorted: readonly Entry<T>[],
  groupKey: ((row: T) => string) | undefined,
  collapsed: ReadonlySet<string>,
): DisplayItem<T>[] {
  if (!groupKey) return sorted.map((e): RowItem<T> => ({ kind: 'row', id: e.id, row: e.row }));
  const buckets = new Map<string, Entry<T>[]>();
  for (const e of original) {
    const key = groupKey(e.row);
    if (!buckets.has(key)) buckets.set(key, []);
  }
  for (const e of sorted) buckets.get(groupKey(e.row))!.push(e);
  const out: DisplayItem<T>[] = [];
  for (const [key, entries] of buckets) {
    const isCollapsed = collapsed.has(key);
    out.push({
      kind: 'group',
      key,
      id: `group:${key}`,
      count: entries.length,
      collapsed: isCollapsed,
    });
    if (!isCollapsed) for (const e of entries) out.push({ kind: 'row', id: e.id, row: e.row });
  }
  return out;
}

/** Identifiants des lignes visibles, dans l'ordre : les lignes d'un groupe replié n'y sont pas (une plage ne les traverse pas). */
export function visibleRowIds<T>(items: readonly DisplayItem<T>[]): string[] {
  return items.flatMap((item) => (item.kind === 'row' ? [item.id] : []));
}

/** Largeur d'une colonne : un cran de jeton, ou des pixels une fois la colonne redimensionnée. */
export interface TrackColumn {
  id: string;
  width: ColumnWidth;
}

/**
 * Gabarit des colonnes (`grid-template-columns`) et largeur minimale de la ligne, écrits avec les variables des jetons. La colonne
 * qui prend la place restante reste souple (`1fr`) tant que la personne ne l'a pas redimensionnée. `select` est la largeur de la
 * colonne de cases, que la feuille de style porte à `size.target-min` au doigt.
 */
export function columnTemplate(
  columns: readonly TrackColumn[],
  sizes: Readonly<Record<string, number>>,
  selectable: boolean,
): { template: string; min: string } {
  const tracks: { track: string; min: string }[] = [];
  if (selectable) tracks.push({ track: 'var(--table-select-w)', min: 'var(--table-select-w)' });
  for (const column of columns) {
    const px = sizes[column.id];
    if (px !== undefined) tracks.push({ track: `${px}px`, min: `${px}px` });
    else if (column.width === 'grow')
      tracks.push({
        track: 'minmax(var(--ath-table-col-grow), 1fr)',
        min: 'var(--ath-table-col-grow)',
      });
    else {
      const token = `var(--ath-table-col-${column.width})`;
      tracks.push({ track: token, min: token });
    }
  }
  const gaps = Math.max(0, tracks.length - 1);
  return {
    template: tracks.map((t) => t.track).join(' '),
    min: `calc(${tracks.map((t) => t.min).join(' + ')} + ${gaps} * var(--ath-table-cell-gap) + 2 * var(--ath-table-row-padding-x))`,
  };
}

/** Largeur redimensionnée, ramenée entre les bornes et arrondie au pixel. */
export function clampWidth(px: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, px)));
}

/** Ensemble de départ d'une extension de plage : la sélection d'avant la plage, plus les lignes de la plage. */
export function extendSelection(
  base: ReadonlySet<string>,
  order: readonly string[],
  anchor: string,
  to: string,
): Set<string> {
  return new Set([...base, ...rangeIds(order, anchor, to)]);
}
