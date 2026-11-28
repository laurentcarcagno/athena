import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  Button,
  ErrorState,
  Icon,
  IconButton,
  KeyChip,
  Kbd,
  Modal,
  Skeleton,
  StatePill,
  StatusPill,
  TextField,
} from '@athena/ui-v2';
import { ApiError, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { useTicketSearch } from '../shell/bar/palette-data';
import { projectOf } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { notify } from '../shell/toasts';
import { toneOf } from '../ticket/model';
import {
  canAttach,
  hierarchicalTypeOf,
  rowsOf,
  type LinkTypeRow,
  type TreeRow,
} from './tree-model';
import { attachChild, useLinkTypes, useTree } from './use-tree';

/** Une clé de ticket entière : `PROJET-TRACKER-0042` (comme la fenêtre « Lier » de la fiche). */
const FULL_KEY = /^[A-Za-z][A-Za-z0-9]{1,9}-[A-Za-z][A-Za-z0-9]{1,9}-\d+$/;

/**
 * La vue Arbre du tracker (`/p/:p/t/:tracker/arbre`, planche Tracker, motif M-Liste) : la hiérarchie parent/enfant du
 * tracker, chargée niveau par niveau (`GET …/trackers/:t/tree[?parent=…]`), avec numérotation de chapitres, dépliage,
 * navigation clavier complète (flèches, Début/Fin, Entrée ouvre le tiroir) et mise à jour en direct (SSE).
 *
 * **Rattachement** par glisser-déposer (`dnd-kit`, D-42 : souris sur toute la ligne, clavier sur la poignée nommée
 * Espace/flèches/Espace/Échap, annonces lecteur d'écran) et au clavier (bouton « Rattacher à… » 100 % clavier) : déposer
 * un nœud sur une ligne le rattache sous cette ligne. L'écriture passe par l'API existante — `POST
 * …/artifacts/:clé/links` (type hiérarchique, lien de l'enfant vers le parent) puis `DELETE …/links/:id` de l'ancien
 * parent du tracker — un cycle (409) ou un verrou d'autrui (423, D-39) est refusé et nommé, jamais contourné.
 * L'ordre des frères n'est pas modifiable : l'API de l'arbre ordonne par numéro de création, sans endpoint de
 * réordonnancement (écart noté dans PROGRESS.md).
 */
export function TreePage({
  project,
  trackerKey,
  openKey,
  onOpen,
}: {
  project: string;
  trackerKey: string;
  /** Le ticket ouvert dans le tiroir (`?ticket=`), pour `aria-selected`. */
  openKey: string | null;
  onOpen: (key: string) => void;
}) {
  const dict = useT();
  const t = dict.tracker.tree;
  const { state, children, loadChildren, reload } = useTree(project, trackerKey);
  const { types } = useLinkTypes(project);
  const hierType = useMemo(() => (types === null ? null : hierarchicalTypeOf(types)), [types]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [focusId, setFocusId] = useState<string | null>(null);
  /** La clé du nœud saisi (glisser-déposer), `null` sinon. */
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [attachKey, setAttachKey] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const pendingFocus = useRef<string | null>(null);

  const rows = useMemo(
    () => (state.status === 'ready' ? rowsOf(state.roots, children, expanded) : []),
    [state, children, expanded],
  );
  // La séquence du tiroir (J/K) suit l'arbre aplati, sans doublon (un item à plusieurs parents a plusieurs places).
  useTicketSequence(useMemo(() => [...new Set(rows.map((r) => r.node.key))], [rows]));

  // Le focus revient sur la ligne demandée une fois le rendu fait (flèches, dépliage).
  useEffect(() => {
    if (pendingFocus.current) {
      refs.current.get(pendingFocus.current)?.focus();
      pendingFocus.current = null;
    }
  });

  const go = useCallback((id: string) => {
    pendingFocus.current = id;
    setFocusId(id);
  }, []);

  const toggle = useCallback(
    (row: TreeRow, open: boolean) => {
      if (row.node.childCount === 0) return;
      if (open) loadChildren(row.node.key);
      setExpanded((set) => {
        const next = new Set(set);
        if (open) next.add(row.id);
        else next.delete(row.id);
        return next;
      });
    },
    [loadChildren],
  );

  // — rattachement —
  const doAttach = useCallback(
    async (childKey: string, parentKey: string | null) => {
      if (parentKey !== null && !hierType) {
        notify({ message: t.noType });
        return;
      }
      try {
        await attachChild(project, trackerKey, childKey, parentKey, hierType?.key ?? '');
        notify({
          message:
            parentKey === null ? t.dialog.detached(childKey) : t.dialog.added(childKey, parentKey),
        });
      } catch (error) {
        const message =
          error instanceof ApiError && error.status === 423 && error.lock
            ? t.dialog.lockedBy(error.lock.holderName ?? error.lock.holder)
            : error instanceof ApiError
              ? error.readable
              : errorMessage(error);
        notify({ message: t.dialog.failed(message) });
      } finally {
        reload();
      }
    },
    [project, trackerKey, hierType, reload, t],
  );

  // — glisser-déposer (dnd-kit) : souris sur toute la ligne, clavier sur la poignée —
  // Au clavier, flèche bas/haut passe à la ligne suivante/précédente lue dans le DOM (les lignes sont aplaties).
  const keyboardRows = useMemo<KeyboardCoordinateGetter>(
    () =>
      (event, { currentCoordinates, context }) => {
        if (event.code !== 'ArrowDown' && event.code !== 'ArrowUp') return undefined;
        const entries = [...context.droppableRects.entries()]
          .map(([id, rect]) => ({ id, rect }))
          .filter((e) => String(e.id).startsWith('drop:'))
          .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
        if (entries.length === 0) return undefined;
        const current = currentCoordinates ?? {
          x: entries[0]!.rect.left + 1,
          y: entries[0]!.rect.top + 1,
        };
        let index = entries.findIndex((e) => current.y >= e.rect.top && current.y <= e.rect.bottom);
        if (index < 0) index = 0;
        const next =
          event.code === 'ArrowDown'
            ? Math.min(index + 1, entries.length - 1)
            : Math.max(index - 1, 0);
        const rect = entries[next]!.rect;
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      },
    [],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardRows }),
  );
  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart: ({ active }) => t.dnd.lift(String(active.id)),
      onDragOver: ({ active, over }) => {
        const target = (over?.data.current as { key?: string } | undefined)?.key;
        return target ? t.dnd.move(String(active.id), target) : t.dnd.dropNone(String(active.id));
      },
      onDragEnd: ({ active, over }) => {
        const target = (over?.data.current as { key?: string } | undefined)?.key;
        return target ? t.dnd.drop(String(active.id), target) : t.dnd.dropNone(String(active.id));
      },
      onDragCancel: ({ active }) => t.dnd.cancel(String(active.id)),
    }),
    [t.dnd],
  );
  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      const dragged = (event.active.data.current as { key?: string } | undefined)?.key;
      const target = (event.over?.data.current as { key?: string } | undefined)?.key;
      setDraggingKey(null);
      if (!dragged || !target) return;
      if (!canAttach(rows, dragged, target)) return;
      void doAttach(dragged, target);
    },
    [rows, doAttach],
  );

  // — clavier de l'arbre (roving tabindex, motif ARIA tree) —
  const onKeyDown = useCallback(
    (event: KeyboardEvent, row: TreeRow, index: number) => {
      if (draggingKey !== null) return; // la saisie en cours est gérée par le capteur clavier de dnd-kit
      const open = expanded.has(row.id);
      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          if (rows[index + 1]) go(rows[index + 1]!.id);
          break;
        case 'ArrowUp':
          event.preventDefault();
          if (rows[index - 1]) go(rows[index - 1]!.id);
          break;
        case 'Home':
          event.preventDefault();
          if (rows[0]) go(rows[0].id);
          break;
        case 'End':
          event.preventDefault();
          if (rows.length > 0) go(rows[rows.length - 1]!.id);
          break;
        case 'ArrowRight':
          event.preventDefault();
          if (row.node.childCount > 0 && !open) toggle(row, true);
          else if (open && rows[index + 1]?.parentId === row.id) go(rows[index + 1]!.id);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          if (open) toggle(row, false);
          else if (row.parentId) go(row.parentId);
          break;
        case 'Enter':
        case ' ':
          // Entrée/Espace sur la ligne elle-même ouvre le ticket ; sur un contrôle interne, ce contrôle garde la main.
          if (event.target === event.currentTarget) {
            event.preventDefault();
            onOpen(row.node.key);
          }
          break;
        default:
      }
    },
    [draggingKey, expanded, rows, go, toggle, onOpen],
  );

  const tabbable =
    focusId !== null && rows.some((r) => r.id === focusId) ? focusId : (rows[0]?.id ?? null);

  return (
    <div className="ath-tracker__body">
      {state.status === 'loading' ? (
        <Skeleton label={t.loading} lines={8} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={dict.tracker.loadError.title}
          retry={{ label: dict.tracker.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      ) : rows.length === 0 ? (
        <div className="ath-tracker__table-frame">
          <p className="ath-tracker__empty">{t.empty}</p>
        </div>
      ) : (
        <>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            accessibility={{
              announcements,
              screenReaderInstructions: { draggable: t.dnd.instructions },
            }}
            onDragStart={({ active }) =>
              setDraggingKey((active.data.current as { key?: string } | undefined)?.key ?? null)
            }
            onDragCancel={() => setDraggingKey(null)}
            onDragEnd={onDragEnd}
          >
            <div role="tree" aria-label={t.label} className="ath-tracker__tree">
              {rows.map((row, index) => (
                <TreeRowView
                  key={row.id}
                  row={row}
                  index={index}
                  expanded={expanded.has(row.id)}
                  tabbable={tabbable === row.id}
                  selected={openKey === row.node.key}
                  canAttachHere={(target) =>
                    draggingKey !== null && canAttach(rows, draggingKey, target)
                  }
                  hierType={hierType}
                  onToggle={toggle}
                  onOpen={onOpen}
                  onKeyDown={onKeyDown}
                  onAttachMenu={hierType ? () => setAttachKey(row.node.key) : null}
                  registerRef={(el) => {
                    if (el) refs.current.set(row.id, el);
                    else refs.current.delete(row.id);
                  }}
                  onFocus={() => setFocusId(row.id)}
                />
              ))}
            </div>
          </DndContext>
          <div className="ath-tracker__footer">
            <span>{t.count(rows.length)}</span>
            <span className="ath-tracker__keys">
              <Kbd>↑</Kbd> <Kbd>↓</Kbd> · <Kbd>{dict.tracker.table.keyEnter}</Kbd>
            </span>
          </div>
        </>
      )}

      {attachKey !== null ? (
        <ReattachDialog
          isOpen={attachKey !== null}
          onOpenChange={(open) => {
            if (!open) setAttachKey(null);
          }}
          project={project}
          trackerKey={trackerKey}
          childKey={attachKey}
          hierType={hierType}
          onDone={reload}
        />
      ) : null}
    </div>
  );
}

/** Une ligne de l'arbre : triangle de dépliage, chapitre, clé, titre (ouvre le tiroir), état, poignée de glisser et bouton « Rattacher à… ». */
function TreeRowView({
  row,
  index,
  expanded,
  tabbable,
  selected,
  canAttachHere,
  hierType,
  onToggle,
  onOpen,
  onKeyDown,
  onAttachMenu,
  registerRef,
  onFocus,
}: {
  row: TreeRow;
  index: number;
  expanded: boolean;
  tabbable: boolean;
  selected: boolean;
  canAttachHere: (target: string) => boolean;
  hierType: LinkTypeRow | null;
  onToggle: (row: TreeRow, open: boolean) => void;
  onOpen: (key: string) => void;
  onKeyDown: (event: KeyboardEvent, row: TreeRow, index: number) => void;
  onAttachMenu: (() => void) | null;
  registerRef: (el: HTMLDivElement | null) => void;
  onFocus: () => void;
}) {
  const t = useT().tracker.tree;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: row.id,
    data: { key: row.node.key },
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop:${row.id}`,
    data: { key: row.node.key },
  });
  const dropAllowed = isOver && canAttachHere(row.node.key);
  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        setDropRef(el);
        registerRef(el);
      }}
      {...listeners}
      role="treeitem"
      aria-level={row.level}
      aria-posinset={row.posinset}
      aria-setsize={row.setsize}
      aria-expanded={row.node.childCount > 0 ? expanded : undefined}
      aria-selected={selected || undefined}
      tabIndex={tabbable ? 0 : -1}
      className={`ath-tracker__tree-row${isDragging ? ' ath-tracker__tree-row--drag' : ''}${dropAllowed ? ' ath-tracker__tree-row--drop' : ''}`}
      style={
        {
          '--tree-level': Math.min(row.level, 8) - 1,
          '--dnd-transform': transform ? CSS.Transform.toString(transform) : undefined,
        } as CSSProperties
      }
      onFocus={onFocus}
      onKeyDown={(event) => onKeyDown(event, row, index)}
    >
      {row.node.childCount > 0 ? (
        <button
          type="button"
          className="ath-tracker__tree-toggle"
          aria-label={expanded ? t.toggleClose(row.node.key) : t.toggleOpen(row.node.key)}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(row, !expanded);
          }}
        >
          <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size="sm" aria-hidden="true" />
        </button>
      ) : (
        <span
          className="ath-tracker__tree-toggle ath-tracker__tree-toggle--leaf"
          aria-hidden="true"
        />
      )}
      <span className="ath-tracker__tree-chapter" aria-hidden="true">
        {row.chapter}
      </span>
      <KeyChip variant="plain" quiet size="sm">
        {row.node.key}
      </KeyChip>
      <Button
        variant="ghost"
        size="sm"
        className="ath-tracker__tree-title"
        onPress={() => onOpen(row.node.key)}
        aria-label={t.open(row.node.key)}
      >
        {row.node.title}
      </Button>
      <StatusPill
        tone={toneOf(row.node.statusColor)}
        label={row.node.statusName || row.node.status}
      />
      {row.node.suspect ? <StatePill state="suspect" label={t.suspect} /> : null}
      <span className="ath-tracker__tree-actions">
        <button
          type="button"
          className="ath-tracker__tree-handle"
          aria-label={t.dnd.handle(row.node.key)}
          {...attributes}
          {...listeners}
        >
          <Icon name="grip" size="sm" aria-hidden="true" />
        </button>
        {onAttachMenu ? (
          <IconButton
            icon="link"
            variant="ghost"
            size="sm"
            className="ath-tracker__tree-attach"
            label={t.attachLabel(row.node.key)}
            tooltip={false}
            onPress={onAttachMenu}
          />
        ) : null}
      </span>
    </div>
  );
}

/**
 * « Rattacher à… » (alternative 100 % clavier au glisser-déposer) : choisit le nouveau parent dans ce tracker (clé ou
 * mot du titre, comme la fenêtre « Lier » de la fiche) ou la racine (aucun parent), puis écrit par l'API existante.
 * Les refus du serveur (cycle 409, paire interdite 422, verrou d'autrui 423 nommé, D-39) s'affichent dans la fenêtre,
 * qui reste ouverte.
 */
function ReattachDialog({
  isOpen,
  onOpenChange,
  project,
  trackerKey,
  childKey,
  hierType,
  onDone,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  project: string;
  trackerKey: string;
  childKey: string;
  hierType: LinkTypeRow | null;
  onDone: () => void;
}) {
  const t = useT().tracker.tree;
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [rootChosen, setRootChosen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const targetBox = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setChosen(null);
    setRootChosen(false);
    setFailure(null);
    setPending(false);
    sending.current = false;
  }, [isOpen]);

  const search = useTicketSearch(isOpen, query, chosen === null && !rootChosen);
  const candidates = search.hits
    .filter(
      (hit) =>
        hit.key !== childKey &&
        hit.tracker === trackerKey &&
        (hit.project ?? projectOf(hit.key)) === project,
    )
    .slice(0, 6);
  const typed = FULL_KEY.test(query.trim()) ? query.trim().toUpperCase() : null;
  const target = chosen ?? (typed !== null && typed !== childKey ? typed : null);

  const submit = async () => {
    if (sending.current) return;
    const parent = rootChosen ? null : target;
    if (!rootChosen && !parent) return;
    if (parent !== null && !hierType) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    try {
      await attachChild(project, trackerKey, childKey, parent, hierType?.key ?? '');
      notify({
        message: parent === null ? t.dialog.detached(childKey) : t.dialog.added(childKey, parent),
      });
      onDone();
      onOpenChange(false);
    } catch (error) {
      setFailure(
        t.dialog.failed(
          error instanceof ApiError && error.status === 423 && error.lock
            ? t.dialog.lockedBy(error.lock.holderName ?? error.lock.holder)
            : error instanceof ApiError
              ? error.readable
              : errorMessage(error),
        ),
      );
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="sm"
      title={t.dialog.title(childKey)}
      description={t.dialog.description}
      closeLabel={t.dialog.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {t.dialog.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!rootChosen && !target}
            onPress={() => void submit()}
          >
            {pending ? t.dialog.adding : t.dialog.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-tracker__tree-form">
        {!hierType ? (
          <p role="alert" className="ath-tracker__invalid">
            {t.noType}
          </p>
        ) : null}
        <Button
          variant={rootChosen ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={rootChosen}
          className="ath-tracker__tree-root"
          onPress={() => {
            setRootChosen((v) => !v);
            setChosen(null);
          }}
        >
          {t.dialog.root}
        </Button>
        <div ref={targetBox}>
          <TextField
            label={t.dialog.target}
            hint={t.dialog.hint}
            value={chosen ?? query}
            onChange={(next) => {
              setChosen(null);
              setRootChosen(false);
              setQuery(next);
            }}
            mono
          />
        </div>
        {chosen === null && !rootChosen && query.trim() !== '' ? (
          <ul className="ath-tracker__tree-candidates" aria-label={t.dialog.results}>
            {candidates.map((hit) => (
              <li key={hit.key}>
                <button
                  type="button"
                  className="ath-tracker__tree-candidate"
                  onClick={() => {
                    setChosen(hit.key);
                    setRootChosen(false);
                    // La liste disparaît avec le choix : le focus revient au champ, qui montre le ticket choisi.
                    requestAnimationFrame(() => targetBox.current?.querySelector('input')?.focus());
                  }}
                >
                  <span translate="no" className="ath-tracker__tree-candidate-key">
                    {hit.key}
                  </span>
                  <span>{hit.title ?? hit.statusName}</span>
                </button>
              </li>
            ))}
            {candidates.length === 0 && !search.busy ? (
              <li className="ath-tracker__tree-empty">
                {search.failed ? t.dialog.searchFailed : t.dialog.none}
              </li>
            ) : null}
          </ul>
        ) : null}
        {rootChosen ? (
          <p className="ath-tracker__tree-preview" role="status">
            {t.dialog.rootChosen}
          </p>
        ) : hierType && target ? (
          <p className="ath-tracker__tree-preview" role="status">
            {t.dialog.preview(childKey, hierType.outwardLabel, target)}
          </p>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-tracker__invalid">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
