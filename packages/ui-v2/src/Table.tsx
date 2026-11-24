import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useMove } from 'react-aria';
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnSizingState,
} from '@tanstack/react-table';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { Checkbox } from './Choice';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import {
  arrange,
  clampWidth,
  columnTemplate,
  compareValues,
  extendSelection,
  nextSort,
  visibleRowIds,
  type ColumnWidth,
  type DisplayItem,
  type GroupItem,
  type SortState,
} from './table-model';

export type { ColumnWidth, SortDirection, SortState } from './table-model';

/** Une cellule dont on peut changer la valeur sur place : `F2` ou double clic ouvrent un champ, `Entrée` valide, `Échap` annule. */
export interface CellEdit<T> {
  /** Nom du champ de saisie (« Titre de SAT1-REQ-0042 »). */
  label: (row: T) => string;
  /** Message d'erreur si la valeur est refusée, sinon `null`. Le champ reste ouvert avec le message écrit sous la cellule. */
  validate?: (value: string, row: T) => string | null;
  /** Reçoit la valeur validée et changée. L'appelant met ses données à jour : le tableau ne garde aucune copie des lignes. */
  onCommit: (row: T, value: string) => void;
}

export interface TableColumn<T> {
  /** Identifiant stable : il nomme la colonne pour le tri, la largeur et l'édition. */
  id: string;
  /** Texte de l'en-tête : c'est le nom de la colonne, toujours écrit. */
  header: string;
  /** Valeur de la cellule : elle sert au tri, à l'édition et au texte affiché quand `cell` est absent. */
  accessor: (row: T) => string | number | null | undefined;
  /** Rendu de la cellule (pastille, avatar, jauge). Sans lui, la valeur est écrite telle quelle. */
  cell?: (row: T) => ReactNode;
  /** Cran de largeur (jeton `table.col-*`). `grow` prend la place restante. `md` par défaut. */
  width?: ColumnWidth;
  /** `key` : identifiant en police à chasse fixe. `number` : chiffres tabulaires alignés à droite. */
  kind?: 'text' | 'key' | 'number';
  /** Faux : l'en-tête ne trie pas. Vrai par défaut. */
  sortable?: boolean;
  /** Faux : la largeur est fixe. Vrai par défaut. */
  resizable?: boolean;
  /**
   * Texte entier d'une cellule composée (`cell`) : quand elle est coupée, il s'affiche au survol et au focus de la cellule. Sans lui,
   * une cellule composée coupée n'a pas de texte entier à montrer ; une cellule de texte simple montre sa valeur.
   */
  fullText?: (row: T) => string;
  edit?: CellEdit<T>;
}

/** Les textes du tableau : le composant n'en écrit aucun, l'appelant les donne dans la langue de l'interface. */
export interface TableMessages {
  /** Nom de la case d'en-tête (« Sélectionner toutes les lignes »). */
  selectAll: string;
  /** Nom de la case d'une ligne (« Sélectionner SAT1-REQ-0042 »). */
  selectRow: (rowLabel: string) => string;
  /** Nom de la poignée de largeur d'une colonne (« Largeur de la colonne Titre »). */
  resizeColumn: (header: string) => string;
  /** Nom d'un groupe (« 3.2 Modes et reprise, 4 lignes »). */
  group: (label: string, count: number) => string;
  /** Annonce du nombre de lignes sélectionnées (« 3 lignes sélectionnées », « Aucune ligne sélectionnée »). */
  selectedCount: (count: number) => string;
  /** Description du tableau, lue avec son nom : touches de déplacement, de sélection et d'édition. */
  hint: string;
}

export interface TableProps<T> {
  /** Nom du tableau (« Exigences »). */
  label: string;
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  getRowId: (row: T) => string;
  /** Nom d'une ligne pour sa case de sélection : la clé du ticket. */
  getRowLabel: (row: T) => string;
  messages: TableMessages;
  /** Ajoute la colonne de cases. `X` et `Espace` basculent la ligne, `Maj` étend la plage, `Ctrl+A` prend tout. */
  selectable?: boolean;
  selectedIds?: ReadonlySet<string>;
  defaultSelectedIds?: ReadonlySet<string>;
  onSelectedIdsChange?: (ids: ReadonlySet<string>) => void;
  /** Ligne ouverte ailleurs (tiroir de détail) : repère et fond de sélection, sans cocher la case. */
  activeRowId?: string | null;
  /** Clic ou `Entrée` sur une ligne. Un clic avec `Maj` ou `Ctrl` sélectionne au lieu d'ouvrir. */
  onRowOpen?: (row: T) => void;
  /**
   * Regroupe les lignes : clé du groupe (son libellé, sauf `label`). Les groupes se replient. `id` nomme le critère (« module ») :
   * le regroupement est refait quand il change, pas à chaque rendu, donc `key` peut être écrite à la volée.
   */
  groupBy?: { id: string; key: (row: T) => string; label?: (key: string) => string };
  collapsedGroups?: ReadonlySet<string>;
  defaultCollapsedGroups?: ReadonlySet<string>;
  onCollapsedGroupsChange?: (keys: ReadonlySet<string>) => void;
  /** Tri courant (une colonne). Sans lui, le tableau garde son propre tri, absent au départ. */
  sort?: SortState | null;
  defaultSort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  /** Largeurs choisies par la personne, en pixels, par colonne : l'appelant les garde pour les rétablir. */
  defaultColumnSizes?: Readonly<Record<string, number>>;
  onColumnSizesChange?: (sizes: Readonly<Record<string, number>>) => void;
  /** `rich` : ligne haute (`table.row-height-rich`, Portefeuille) pour des cellules de deux lignes ou de jauge. */
  variant?: 'standard' | 'rich';
  /** Sous le tableau : résumé et rappel des touches. */
  footer?: ReactNode;
  /** Affiché sous l'en-tête quand il n'y a aucune ligne. */
  empty?: ReactNode;
  className?: string;
}

/** Lignes tenues hors de l'écran de chaque côté : le défilement rapide ne montre pas de blanc. */
const OVERSCAN = 8;
const EMPTY: ReadonlySet<string> = new Set();

interface Metrics {
  row: number;
  group: number;
  head: number;
}

/** Hauteurs vraies d'une ligne, d'un groupe et de l'en-tête : celles que la feuille de style donne (densité, pointeur grossier). */
function useMetrics(probe: HTMLElement | null): Metrics {
  const [metrics, setMetrics] = useState<Metrics>({ row: 0, group: 0, head: 0 });
  useLayoutEffect(() => {
    if (!probe) return undefined;
    const parts = ['row', 'group', 'head'].map(
      (name) => probe.querySelector<HTMLElement>(`[data-probe="${name}"]`)!,
    );
    const measure = () => {
      const [row, group, head] = parts.map((p) => p.getBoundingClientRect().height) as [
        number,
        number,
        number,
      ];
      setMetrics((prev) =>
        prev.row === row && prev.group === group && prev.head === head
          ? prev
          : { row, group, head },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const part of parts) observer.observe(part);
    return () => observer.disconnect();
  }, [probe]);
  return metrics;
}

/** Valeur en pixels d'un jeton, lue sur l'élément : la largeur minimale et le pas ne sont écrits nulle part ici. */
const tokenPx = (el: Element, name: string) =>
  Number.parseFloat(getComputedStyle(el).getPropertyValue(name));

const pointOf = (row: number, col: number) => `${row}:${col}`;

/** Une longueur de style (`12.5px`) en nombre ; vide ou absente : 0. */
const px = (value: string) => Number.parseFloat(value) || 0;

/**
 * Le texte est-il coupé ? Deux mesures : le défilement (entier, arrondi) et, pour un texte qui dépasse de moins d'un pixel (le
 * défilement arrondit : 168 contre 168), la largeur non arrondie du texte (`Range`) contre celle du contenu de l'élément. Un nœud
 * qui porte du texte et dont le texte est plus large que sa boîte est coupé.
 */
function isCut(root: Element | null): boolean {
  if (!root) return false;
  return [root, ...root.querySelectorAll('*')].some((node) => {
    if (node.scrollWidth > node.clientWidth) return true;
    if (![...node.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent?.trim()))
      return false;
    const range = document.createRange();
    if (typeof range.getBoundingClientRect !== 'function') return false;
    range.selectNodeContents(node);
    const style = getComputedStyle(node);
    const box =
      node.getBoundingClientRect().width -
      px(style.paddingLeft) -
      px(style.paddingRight) -
      px(style.borderLeftWidth) -
      px(style.borderRightWidth);
    return range.getBoundingClientRect().width > box + 0.01;
  });
}

interface Bounds {
  min: number;
  max: number;
  step: number;
}

/** Bornes et pas du redimensionnement, lus sur le tableau : `table.col-min`, `table.col-max`, `table.resize-step`. */
function useBounds(grid: HTMLElement | null): Bounds | null {
  const [bounds, setBounds] = useState<Bounds | null>(null);
  useLayoutEffect(() => {
    if (!grid) return;
    const next = {
      min: tokenPx(grid, '--ath-table-col-min'),
      max: tokenPx(grid, '--ath-table-col-max'),
      step: tokenPx(grid, '--ath-table-resize-step'),
    };
    setBounds(Object.values(next).every(Number.isFinite) ? next : null);
  }, [grid]);
  return bounds;
}

interface HandleProps {
  label: string;
  bounds: Bounds | null;
  /** Largeur choisie en pixels, sinon celle que la colonne a pris (mesurée sur l'en-tête). */
  width: number | undefined;
  onResize: (px: number) => void;
}

/**
 * Poignée de largeur, au bord droit de l'en-tête : au pointeur, ou au clavier après un clic (`←` et `→` d'un pas, `Début` et `Fin`
 * aux bornes). Hors du tableau des cellules (`tabIndex` -1) : au clavier, `Alt+←` et `Alt+→` sur l'en-tête font la même chose.
 */
function ResizeHandle({ label, bounds, width, onResize }: HandleProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  const start = useRef(0);
  const travelled = useRef(0);
  const measure = () => {
    const cell = ref.current?.parentElement;
    if (cell) setMeasured(Math.round(cell.getBoundingClientRect().width));
  };
  useLayoutEffect(measure, [width]);
  const { moveProps } = useMove({
    onMoveStart() {
      start.current = ref.current?.parentElement?.getBoundingClientRect().width ?? 0;
      travelled.current = 0;
    },
    onMove(event) {
      if (!bounds) return;
      travelled.current += event.deltaX * (event.pointerType === 'keyboard' ? bounds.step : 1);
      onResize(clampWidth(start.current + travelled.current, bounds.min, bounds.max));
    },
  });
  const now = width ?? measured;
  return (
    <div
      {...moveProps}
      ref={ref}
      onKeyDown={(event) => {
        moveProps.onKeyDown?.(event);
        if (!bounds || (event.key !== 'Home' && event.key !== 'End')) return;
        onResize(event.key === 'Home' ? bounds.min : bounds.max);
        event.preventDefault();
      }}
      onFocus={measure}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      {...(now !== undefined ? { 'aria-valuenow': now } : {})}
      {...(bounds ? { 'aria-valuemin': bounds.min, 'aria-valuemax': bounds.max } : {})}
      tabIndex={-1}
      className="ath-table__handle"
    />
  );
}

interface EditorProps<T> {
  row: T;
  value: string;
  edit: CellEdit<T>;
  onDone: (committed: boolean) => void;
}

/** Champ d'édition de cellule. `Entrée` valide, `Échap` annule, la sortie du champ valide (sauf valeur refusée : elle est annulée). */
function CellEditor<T>({ row, value, edit, onDone }: EditorProps<T>) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const finished = useRef(false);
  const errorId = useId();
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const finish = (committed: boolean) => {
    if (finished.current) return;
    finished.current = true;
    onDone(committed);
  };
  const commit = (): boolean => {
    const next = input.current?.value ?? value;
    if (next === value) return true;
    const problem = edit.validate?.(next, row) ?? null;
    if (problem) {
      setError(problem);
      return false;
    }
    edit.onCommit(row, next);
    return true;
  };
  return (
    <>
      <input
        ref={input}
        type="text"
        data-ath-editor=""
        defaultValue={value}
        aria-label={edit.label(row)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="ath-input ath-table__input"
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (commit()) finish(true);
          } else if (event.key === 'Escape') {
            // Le champ garde son `Échap` : une modale ou un tiroir qui contient le tableau ne le reçoit pas (`useOverlay` ignore
            // `defaultPrevented`).
            event.preventDefault();
            event.stopPropagation();
            finish(false);
          }
        }}
        onBlur={() => finish(commit())}
        onChange={() => setError(null)}
      />
      {error ? (
        <span id={errorId} role="alert" className="ath-table__edit-error">
          {error}
        </span>
      ) : null}
    </>
  );
}

/**
 * Tableau de lignes virtualisé : seules les lignes visibles existent dans la page, 10 000 lignes ne pèsent pas plus que 30
 * (`@tanstack/react-virtual`). Les colonnes, le tri et les largeurs passent par `@tanstack/react-table`. C'est une grille ARIA
 * (`role="grid"`, ou `treegrid` quand les lignes sont groupées : les groupes se replient) à un seul arrêt de `Tab` : `↑ ↓ ← →` (et `J K`) déplacent le focus de cellule en cellule, `Début` et `Fin` vont aux
 * bords, `X` ou `Espace` basculent la ligne, `Maj` étend la plage, `Entrée` ouvre la ligne ou trie l'en-tête, `F2` modifie la
 * cellule. Les raccourcis à une seule touche n'agissent que sur le tableau qui a le focus (WCAG 2.1.4). Aucune hauteur n'est écrite
 * ici : la hauteur du tableau est celle de son conteneur, la ligne celle du jeton de densité.
 */
export function Table<T>({
  label,
  columns,
  rows,
  getRowId,
  getRowLabel,
  messages,
  selectable = false,
  selectedIds,
  defaultSelectedIds,
  onSelectedIdsChange,
  activeRowId = null,
  onRowOpen,
  groupBy,
  collapsedGroups,
  defaultCollapsedGroups,
  onCollapsedGroupsChange,
  sort,
  defaultSort = null,
  onSortChange,
  defaultColumnSizes,
  onColumnSizesChange,
  variant = 'standard',
  footer,
  empty,
  className,
}: TableProps<T>) {
  const hintId = useId();
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const [probe, setProbe] = useState<HTMLDivElement | null>(null);
  const metrics = useMetrics(probe);
  const bounds = useBounds(grid);
  const colCount = columns.length + (selectable ? 1 : 0);

  // État contrôlé ou propre : sélection, groupes repliés, tri.
  const [ownSelected, setOwnSelected] = useState<ReadonlySet<string>>(defaultSelectedIds ?? EMPTY);
  const selected = selectedIds ?? ownSelected;
  const [ownCollapsed, setOwnCollapsed] = useState<ReadonlySet<string>>(
    defaultCollapsedGroups ?? EMPTY,
  );
  const collapsed = collapsedGroups ?? ownCollapsed;
  const [ownSort, setOwnSort] = useState<SortState | null>(defaultSort);
  const sorting = sort === undefined ? ownSort : sort;

  const lang = typeof document === 'undefined' ? '' : document.documentElement.lang;
  const columnDefs = useMemo<ColumnDef<T>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        header: c.header,
        accessorFn: (row: T) => c.accessor(row) ?? undefined,
        enableSorting: c.sortable !== false,
        enableResizing: c.resizable !== false,
        sortUndefined: 'last' as const,
        sortingFn: (a, b, id) => compareValues(a.getValue(id), b.getValue(id), lang),
      })),
    [columns, lang],
  );
  // Le tri entre dans le calcul des lignes triées : un tableau neuf à chaque rendu les recalculerait toutes à chaque rendu.
  const sortId = sorting?.id;
  const sortDirection = sorting?.direction;
  const sortingState = useMemo(
    () => (sortId ? [{ id: sortId, desc: sortDirection === 'desc' }] : []),
    [sortId, sortDirection],
  );
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({ ...defaultColumnSizes });
  const table = useReactTable<T>({
    data: rows as T[],
    columns: columnDefs,
    getRowId: (row) => getRowId(row),
    state: { sorting: sortingState, columnSizing },
    onColumnSizingChange: setColumnSizing,
    enableSortingRemoval: true,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const sortedRows = table.getRowModel().rows;
  const coreRows = table.getCoreRowModel().rows;
  // `groupBy.key` est lue au moment du calcul : seul `groupBy.id` dit que le critère a changé (la fonction peut être écrite à la volée).
  const groupKey = useRef(groupBy?.key);
  groupKey.current = groupBy?.key;
  const groupId = groupBy?.id;
  const items = useMemo<DisplayItem<T>[]>(
    () =>
      arrange(
        coreRows.map((r) => ({ id: r.id, row: r.original })),
        sortedRows.map((r) => ({ id: r.id, row: r.original })),
        groupId === undefined ? undefined : groupKey.current,
        collapsed,
      ),
    [coreRows, sortedRows, groupId, collapsed],
  );
  const order = useMemo(() => visibleRowIds(items), [items]);

  // Sélection : `anchor` est la ligne où la plage commence, `base` la sélection d'avant la plage (reculer la raccourcit).
  const anchor = useRef<string | null>(null);
  const base = useRef<ReadonlySet<string>>(selected);
  const lastWritten = useRef<ReadonlySet<string>>(selected);
  if (selected !== lastWritten.current) {
    lastWritten.current = selected;
    base.current = selected;
    anchor.current = null;
  }
  const writeSelection = (next: ReadonlySet<string>) => {
    lastWritten.current = next;
    if (selectedIds === undefined) setOwnSelected(next);
    onSelectedIdsChange?.(next);
  };
  const toggleRow = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    anchor.current = id;
    base.current = next;
    writeSelection(next);
  };
  const extendTo = (id: string, from: string) => {
    if (anchor.current === null) {
      anchor.current = from;
      base.current = selected;
    }
    writeSelection(extendSelection(base.current, order, anchor.current, id));
  };
  const setAll = (on: boolean) => {
    const next = on ? new Set(order) : new Set<string>();
    anchor.current = null;
    base.current = next;
    writeSelection(next);
  };

  const toggleGroup = (key: string) => {
    const next = new Set(collapsed);
    if (!next.delete(key)) next.add(key);
    if (collapsedGroups === undefined) setOwnCollapsed(next);
    onCollapsedGroupsChange?.(next);
  };
  const setGroup = (key: string, isCollapsed: boolean) => {
    if (collapsed.has(key) !== isCollapsed) toggleGroup(key);
  };
  const changeSort = (id: string) => {
    const next = nextSort(sorting, id);
    if (sort === undefined) setOwnSort(next);
    onSortChange?.(next);
  };
  const resizeTo = (id: string, px: number) => {
    const next = { ...columnSizing, [id]: px };
    table.setColumnSizing(next);
    onColumnSizesChange?.(next);
  };

  // Focus de cellule : une seule cellule est dans l'ordre de `Tab`. Ligne 0 : l'en-tête, ligne `i + 1` : l'élément `i`.
  const [pos, setPos] = useState({ row: 1, col: 0 });
  const colMemory = useRef(0);
  const pendingFocus = useRef(false);
  const lastRow = items.length;
  const row = Math.min(pos.row, lastRow);
  const focusedItem = row > 0 ? items[row - 1] : undefined;
  const col = focusedItem?.kind === 'group' ? 0 : Math.min(pos.col, Math.max(0, colCount - 1));

  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      const pinned = row - 1;
      if (pinned < 0 || pinned >= range.count || indexes.includes(pinned)) return indexes;
      return [...indexes, pinned].sort((a, b) => a - b);
    },
    [row],
  );
  // La hauteur d'un rang dépend du genre de l'élément qui l'occupe (ligne ou groupe), et la densité change les hauteurs. Le
  // virtualiseur ne refait ses mesures que si `getItemKey` change : cette fonction change donc avec la liste et les hauteurs.
  const itemKey = useCallback(
    (index: number) => items[index]?.id ?? index,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `metrics` n'est pas lue : sa seule présence renouvelle la fonction.
    [items, metrics],
  );
  // Tant que les hauteurs ne sont pas lues (premier rendu), aucune ligne : des hauteurs nulles les feraient toutes entrer dans la fenêtre.
  const ready = metrics.row > 0;
  const virtualizer = useVirtualizer({
    count: ready ? items.length : 0,
    getScrollElement: () => grid,
    estimateSize: (index) => (items[index]?.kind === 'group' ? metrics.group : metrics.row),
    getItemKey: itemKey,
    overscan: OVERSCAN,
    rangeExtractor,
    scrollPaddingStart: metrics.head,
  });

  const go = (nextRow: number, nextCol: number) => {
    const target = Math.min(Math.max(nextRow, 0), lastRow);
    const targetItem = target > 0 ? items[target - 1] : undefined;
    const c = Math.min(Math.max(nextCol, 0), Math.max(0, colCount - 1));
    colMemory.current = c;
    setPos({ row: target, col: targetItem?.kind === 'group' ? 0 : c });
    pendingFocus.current = true;
    if (target > 0) virtualizer.scrollToIndex(target - 1, { align: 'auto' });
    else if (grid) grid.scrollTop = 0;
  };
  // Le focus suit `pos` après le rendu qui a monté la ligne visée. Une seule tentative : une cellule absente ne le volera pas plus tard.
  useEffect(() => {
    if (!pendingFocus.current || !grid) return;
    pendingFocus.current = false;
    grid
      .querySelector<HTMLElement>(`[data-ath-pos="${pointOf(row, col)}"]`)
      ?.focus({ preventScroll: true });
  });

  // Texte entier d'une cellule coupée, au survol et au focus : une seule bulle à la fois, dans la cellule (le pointeur peut s'y poser).
  const [tip, setTip] = useState<{
    id: string;
    column: string;
    text: string;
    placement: 'below' | 'above';
  } | null>(null);
  const showTip = (
    cell: HTMLElement,
    id: string,
    column: TableColumn<T>,
    rowValue: T,
    text: string,
  ) => {
    const full = column.fullText ? column.fullText(rowValue) : column.cell ? null : text;
    if (!full || !isCut(cell.querySelector('.ath-table__text'))) return;
    // Sous la cellule, au-dessus quand la place manque en bas : la bulle ne recouvre jamais la cellule, dont l'anneau de focus reste vu.
    const room = (grid?.getBoundingClientRect().bottom ?? 0) - cell.getBoundingClientRect().bottom;
    const placement = room >= metrics.row ? 'below' : 'above';
    setTip((prev) =>
      prev?.id === id && prev.column === column.id && prev.text === full
        ? prev
        : { id, column: column.id, text: full, placement },
    );
  };
  const hideTip = () => setTip(null);
  // `Échap` ferme la bulle où que soit le focus : une bulle ouverte au survol se ferme sans bouger le pointeur (WCAG 1.4.13). L'écoute
  // est en capture et arrête l'événement : ce premier `Échap` ne ferme que la bulle, pas la modale ou le tiroir qui contient le tableau.
  useEffect(() => {
    if (!tip) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setTip(null);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [tip]);
  // Une colonne élargie (ou une valeur changée) qui ne coupe plus le texte retire la bulle.
  useLayoutEffect(() => {
    if (!tip || !grid) return;
    const host = grid.querySelector('[data-ath-tip-host] .ath-table__text');
    if (!host || !isCut(host)) setTip(null);
  }, [tip, grid, columnSizing, metrics]);

  const [editing, setEditing] = useState<{ id: string; column: string } | null>(null);
  const startEdit = (item: DisplayItem<T>, columnIndex: number) => {
    const column = columns[columnIndex - (selectable ? 1 : 0)];
    if (item.kind === 'row' && column?.edit) setEditing({ id: item.id, column: column.id });
  };
  const endEdit = () => {
    setEditing(null);
    pendingFocus.current = true;
  };

  const pageRows = () =>
    Math.max(1, Math.floor(((grid?.clientHeight ?? 0) - metrics.head) / (metrics.row || 1)));
  const rowIdAt = (index: number) => {
    const item = items[index - 1];
    return item?.kind === 'row' ? item.id : undefined;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    // Le champ d'édition et les poignées gèrent leurs touches ; hors d'une cellule, rien à faire.
    if (target.closest('[data-ath-editor], [role="separator"]')) return;
    if (!target.closest('[data-ath-pos]')) return;
    const { key, shiftKey, altKey } = event;
    const mod = event.ctrlKey || event.metaKey;
    const plain = !mod && !altKey;
    const isInput = target instanceof HTMLInputElement;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    const item = focusedItem;
    const act = (fn: () => void) => {
      event.preventDefault();
      fn();
    };
    const vertical = (delta: number) => {
      const next = Math.min(Math.max(row + delta, 0), lastRow);
      const from = rowIdAt(row);
      const id = rowIdAt(next);
      if (selectable && shiftKey && from && id) extendTo(id, from);
      go(next, colMemory.current);
    };

    switch (lower) {
      case 'ArrowDown':
        return act(() => vertical(1));
      case 'ArrowUp':
        return act(() => vertical(-1));
      case 'PageDown':
        return act(() => vertical(pageRows()));
      case 'PageUp':
        return act(() => vertical(-pageRows()));
      case 'ArrowRight':
      case 'ArrowLeft': {
        const dir = lower === 'ArrowRight' ? 1 : -1;
        if (row === 0 && altKey) return act(() => resizeBy(col, dir));
        if (item?.kind === 'group') return act(() => setGroup(item.key, dir === -1));
        return act(() => go(row, col + dir));
      }
      case 'Home':
        return act(() => (mod ? go(0, 0) : go(row, 0)));
      case 'End':
        return act(() => (mod ? go(lastRow, colCount - 1) : go(row, colCount - 1)));
      case 'Escape':
        // Ce que le tableau tient (la bulle, la sélection) se rend d'abord, sans que la modale ou le tiroir qui le contient s'en
        // ferme ; sans rien à rendre, l'événement remonte et ferme la couche.
        if (tip || selected.size > 0) {
          event.stopPropagation();
          return act(() => (tip ? hideTip() : setAll(false)));
        }
        return;
      case 'F2':
        if (item) return act(() => startEdit(item, col));
        return;
      case 'a':
        if (mod && selectable) return act(() => setAll(true));
        return;
      // `J` et `K` suivent `↓` et `↑` ; `X` bascule la ligne, avec `Maj` il étend la plage jusqu'à elle.
      case 'j':
      case 'k':
        if (plain && !shiftKey) return act(() => vertical(lower === 'j' ? 1 : -1));
        return;
      case 'x':
        if (plain && selectable && item?.kind === 'row')
          return act(() => (shiftKey ? extendTo(item.id, item.id) : toggleRow(item.id)));
        return;
      case ' ':
      case 'Enter':
        // Sur une case, `Espace` est celui de la case : elle bascule seule.
        if (!plain || isInput) return;
        if (item?.kind === 'group') return act(() => toggleGroup(item.key));
        if (row === 0) return act(() => headerAction(col));
        if (item?.kind === 'row') {
          if (lower === 'Enter') return act(() => onRowOpen?.(item.row));
          if (selectable) return act(() => toggleRow(item.id));
        }
        return;
      default:
    }
  };

  /** `Alt` et `←` ou `→` sur un en-tête : la colonne perd ou gagne un pas. */
  const resizeBy = (c: number, dir: 1 | -1) => {
    const column = columns[c - (selectable ? 1 : 0)];
    const cell = grid?.querySelector<HTMLElement>(`[data-ath-pos="${pointOf(0, c)}"]`);
    if (!column || column.resizable === false || !cell || !bounds) return;
    resizeTo(
      column.id,
      clampWidth(cell.getBoundingClientRect().width + dir * bounds.step, bounds.min, bounds.max),
    );
  };

  /** Activer un en-tête : la case d'en-tête bascule tout, une colonne triable change de tri. */
  const headerAction = (c: number) => {
    if (selectable && c === 0) return setAll(selected.size < order.length);
    const column = columns[c - (selectable ? 1 : 0)];
    if (column && column.sortable !== false) changeSort(column.id);
  };

  const shiftOnClick = useRef(false);
  const onRowClick = (event: MouseEvent, item: DisplayItem<T>) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-ath-editor], .ath-choice')) return;
    if (item.kind === 'group') return toggleGroup(item.key);
    if (selectable && event.shiftKey) {
      const from = rowIdAt(row) ?? item.id;
      return extendTo(item.id, from);
    }
    if (selectable && (event.ctrlKey || event.metaKey)) return toggleRow(item.id);
    onRowOpen?.(item.row);
  };

  const { template, min } = useMemo(
    () =>
      columnTemplate(
        columns.map((c) => ({ id: c.id, width: c.width ?? 'md' })),
        columnSizing,
        selectable,
      ),
    [columns, columnSizing, selectable],
  );
  const allSelected = order.length > 0 && order.every((id) => selected.has(id));
  const virtualItems = virtualizer.getVirtualItems();
  const labelOf = (item: GroupItem) => groupBy?.label?.(item.key) ?? item.key;

  return (
    <div className={cx('ath-table-wrap', variant === 'rich' && 'ath-table-wrap--rich', className)}>
      <div
        ref={setGrid}
        role={groupId === undefined ? 'grid' : 'treegrid'}
        aria-label={label}
        aria-describedby={hintId}
        aria-rowcount={items.length + 1}
        aria-colcount={colCount}
        aria-multiselectable={selectable ? true : undefined}
        data-empty={items.length === 0 ? '' : undefined}
        className="ath-table"
        style={{ '--table-cols': template, '--table-min': min } as CSSProperties}
        onKeyDown={onKeyDown}
        onFocus={(event) => {
          const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-ath-pos]');
          const at = cell?.dataset['athPos']?.split(':').map(Number);
          if (!at || at.length !== 2) return;
          const [r, c] = at as [number, number];
          if (r !== row || c !== col) {
            colMemory.current = c;
            setPos({ row: r, col: c });
          }
        }}
      >
        <div role="rowgroup" className="ath-table__head">
          <div role="row" aria-rowindex={1} className="ath-table__row ath-table__row--head">
            {selectable ? (
              <div
                role="columnheader"
                aria-colindex={1}
                data-ath-pos={pointOf(0, 0)}
                tabIndex={row === 0 && col === 0 ? 0 : -1}
                className="ath-table__cell ath-table__cell--head ath-table__cell--select"
              >
                <Checkbox
                  aria-label={messages.selectAll}
                  excludeFromTabOrder
                  isSelected={allSelected}
                  isIndeterminate={selected.size > 0 && !allSelected}
                  onChange={(on) => setAll(on)}
                />
              </div>
            ) : null}
            {columns.map((column, index) => {
              const c = index + (selectable ? 1 : 0);
              const direction = sorting?.id === column.id ? sorting.direction : null;
              const sortable = column.sortable !== false;
              return (
                <div
                  key={column.id}
                  role="columnheader"
                  aria-colindex={c + 1}
                  aria-label={column.header}
                  aria-sort={
                    direction === 'asc'
                      ? 'ascending'
                      : direction === 'desc'
                        ? 'descending'
                        : undefined
                  }
                  data-ath-pos={pointOf(0, c)}
                  data-sortable={sortable ? '' : undefined}
                  data-sorted={direction ?? undefined}
                  tabIndex={row === 0 && col === c ? 0 : -1}
                  className={cx(
                    'ath-table__cell ath-table__cell--head',
                    column.kind === 'number' && 'ath-table__cell--number',
                  )}
                  onClick={(event) => {
                    // La poignée de largeur est dans l'en-tête : son clic (fin d'un glisser compris) ne trie pas.
                    if ((event.target as HTMLElement).closest('[role="separator"]')) return;
                    if (sortable) changeSort(column.id);
                  }}
                >
                  <span className="ath-table__head-label">{column.header}</span>
                  {direction ? (
                    <Icon name={direction === 'asc' ? 'arrow-up' : 'arrow-down'} size="sm" />
                  ) : null}
                  {column.resizable !== false ? (
                    <ResizeHandle
                      label={messages.resizeColumn(column.header)}
                      bounds={bounds}
                      width={columnSizing[column.id]}
                      onResize={(px) => resizeTo(column.id, px)}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
        <div
          role="rowgroup"
          className="ath-table__body"
          style={{ '--table-total': `${virtualizer.getTotalSize()}px` } as CSSProperties}
        >
          {virtualItems.map((virtual) => {
            const item = items[virtual.index];
            if (!item) return null;
            const r = virtual.index + 1;
            if (item.kind === 'group') {
              const text = labelOf(item);
              return (
                <div
                  key={item.id}
                  role="row"
                  aria-rowindex={r + 1}
                  aria-expanded={!item.collapsed}
                  aria-level={1}
                  aria-label={messages.group(text, item.count)}
                  className="ath-table__row ath-table__row--group"
                  style={{ '--table-y': `${virtual.start}px` } as CSSProperties}
                  onClick={(event) => onRowClick(event, item)}
                >
                  <div
                    role="gridcell"
                    aria-colspan={colCount}
                    data-ath-pos={pointOf(r, 0)}
                    tabIndex={row === r ? 0 : -1}
                    className="ath-table__cell ath-table__cell--group"
                  >
                    <Icon name={item.collapsed ? 'chevron-right' : 'chevron-down'} size="sm" />
                    <span className="ath-table__group-label">{text}</span>
                    <span className="ath-table__group-count">{item.count}</span>
                  </div>
                </div>
              );
            }
            const isSelected = selected.has(item.id);
            const isActive = activeRowId === item.id;
            const rowLabel = getRowLabel(item.row);
            return (
              <div
                key={item.id}
                role="row"
                aria-rowindex={r + 1}
                aria-level={groupId === undefined ? undefined : 2}
                aria-selected={selectable ? isSelected : undefined}
                aria-current={isActive ? 'true' : undefined}
                data-selected={isSelected ? '' : undefined}
                data-active={isActive ? '' : undefined}
                data-tip={tip?.id === item.id ? '' : undefined}
                className="ath-table__row"
                style={{ '--table-y': `${virtual.start}px` } as CSSProperties}
                onClick={(event) => onRowClick(event, item)}
              >
                {selectable ? (
                  <div
                    role="gridcell"
                    aria-colindex={1}
                    data-ath-pos={pointOf(r, 0)}
                    tabIndex={row === r && col === 0 ? 0 : -1}
                    className="ath-table__cell ath-table__cell--select"
                    onClickCapture={(event) => {
                      shiftOnClick.current = event.shiftKey;
                    }}
                  >
                    <Checkbox
                      aria-label={messages.selectRow(rowLabel)}
                      excludeFromTabOrder
                      isSelected={isSelected}
                      onChange={() => {
                        if (shiftOnClick.current) extendTo(item.id, rowIdAt(row) ?? item.id);
                        else toggleRow(item.id);
                      }}
                    />
                  </div>
                ) : null}
                {columns.map((column, index) => {
                  const c = index + (selectable ? 1 : 0);
                  const value = column.accessor(item.row);
                  const text = value === null || value === undefined ? '' : String(value);
                  const isEditing = editing?.id === item.id && editing.column === column.id;
                  return (
                    <div
                      key={column.id}
                      role="gridcell"
                      aria-colindex={c + 1}
                      data-ath-pos={pointOf(r, c)}
                      data-editable={column.edit ? '' : undefined}
                      tabIndex={row === r && col === c ? 0 : -1}
                      className={cx(
                        'ath-table__cell',
                        column.kind === 'key' && 'ath-table__cell--key',
                        column.kind === 'number' && 'ath-table__cell--number',
                        isEditing && 'ath-table__cell--editing',
                      )}
                      onMouseDown={(event) => {
                        if (event.shiftKey) event.preventDefault();
                      }}
                      data-ath-tip-host={
                        tip?.id === item.id && tip.column === column.id ? '' : undefined
                      }
                      onDoubleClick={() => startEdit(item, c)}
                      onMouseEnter={(event) =>
                        showTip(event.currentTarget, item.id, column, item.row, text)
                      }
                      onMouseLeave={hideTip}
                      onFocus={(event) => {
                        if (event.target === event.currentTarget)
                          showTip(event.currentTarget, item.id, column, item.row, text);
                      }}
                      onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                          hideTip();
                      }}
                    >
                      {isEditing && column.edit ? (
                        <CellEditor
                          row={item.row}
                          value={text}
                          edit={column.edit}
                          onDone={endEdit}
                        />
                      ) : (
                        <span
                          className="ath-table__text"
                          {...(column.kind === 'key' ? { translate: 'no' as const } : {})}
                        >
                          {column.cell ? column.cell(item.row) : text}
                        </span>
                      )}
                      {tip?.id === item.id && tip.column === column.id ? (
                        <span
                          className="ath-table__tip"
                          data-placement={tip.placement}
                          aria-hidden="true"
                        >
                          {tip.text}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {items.length === 0 && empty ? <div className="ath-table__empty">{empty}</div> : null}
      {footer ? <div className="ath-table__footer">{footer}</div> : null}
      <div id={hintId} className="ath-visually-hidden">
        {messages.hint}
      </div>
      <div className="ath-visually-hidden" role="status" aria-live="polite">
        {selectable ? messages.selectedCount(selected.size) : ''}
      </div>
      <div ref={setProbe} className="ath-table__probe" aria-hidden="true">
        <span data-probe="row" />
        <span data-probe="group" />
        <span data-probe="head" />
      </div>
    </div>
  );
}
