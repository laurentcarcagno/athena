import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
  AddFilterChip,
  Avatar,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  FilterChip,
  Icon,
  KeyChip,
  MenuButton,
  Popover,
  Select,
  Skeleton,
  StatePill,
  type MenuEntry,
} from '@athena/ui-v2';
import { ApiError, api, type BoardView, type TrackerDefinition } from '@athena/web-core';
import { useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith, ticketOf } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { useShortcut } from '../shell/keys/registry';
import { notify } from '../shell/toasts';
import { pipelineOutcome, type PipelineOutcome } from '../ticket/code-model';
import { toneOf } from '../ticket/model';
import { MassBar } from '../tracker/MassBar';
import type { MassKind } from '../tracker/mass-model';
import {
  allVisibleKeysOf,
  filterOf,
  laneNameOf,
  laneOf,
  lanesOf,
  massItemOf,
  searchWithBlocked,
  searchWithLane,
  searchWithMine,
  searchWithQ,
  visibleCardsOf,
  type BoardCard,
  type BoardColumn,
  type Lane,
} from './board-model';
import { useBoard, useBoardDefs } from './use-board';
import './board.css';

const enc = encodeURIComponent;

/** La colonne visée par un dépôt : lue dans les données de la cible de dépôt (son nom de colonne). */
function columnOfOver(over: DragEndEvent['over']): string | null {
  return ((over?.data.current as { column?: string } | undefined)?.column ?? null) as string | null;
}

/**
 * La page d'un board (`/p/:p/board/:board`, planche Board) : colonnes par statut avec limite de travail en cours,
 * couloirs (`?couloir=`), filtres dans l'adresse (`?q=`, `?moi=1`, `?bloques=1`), cartes enrichies (merge request,
 * pipeline, lien suspect, bloquant) et sélection pour la barre de masse (L30). Déplacer une carte — glisser-déposer
 * (`dnd-kit`, souris et clavier, annonces au lecteur d'écran) ou menu « Déplacer vers » — appelle
 * `POST …/boards/:board/cards/:key/move`, qui applique la transition de workflow qui mène à la colonne (et respecte
 * la limite WIP). La vue se relit en direct (SSE).
 *
 * `header` : l'en-tête (titre du board) n'est rendu que sur la page dédiée ; la vue `board` d'un tracker
 * (`/p/:p/t/:tracker/board`) l'intègre sous sa propre barre de vues, sans doubler le titre.
 */
export function BoardPage({
  project,
  boardKey,
  header = true,
  defs: defsProp,
}: {
  project: string;
  boardKey: string;
  header?: boolean;
  /** Les définitions des trackers, quand l'appelant les a déjà (vue board d'un tracker). */
  defs?: ReadonlyMap<string, TrackerDefinition>;
}) {
  const t = useT();
  const { state, reload } = useBoard(project, boardKey);
  if (state.status === 'loading')
    return (
      <div className="ath-page">
        {header ? <h1 className="ath-page__title">{t.shell.screens.board}</h1> : null}
        <Skeleton label={t.board.loading} lines={6} />
      </div>
    );
  if (state.status === 'notFound')
    return (
      <div className="ath-page">
        {header ? <h1 className="ath-page__title">{t.shell.screens.board}</h1> : null}
        <EmptyState
          icon="search"
          title={t.board.notFound.title}
          message={t.board.notFound.message(boardKey, project)}
          action={{ label: t.board.notFound.back, href: `/p/${enc(project)}/board` }}
          headingLevel={2}
        />
      </div>
    );
  if (state.status === 'error')
    return (
      <div className="ath-page">
        {header ? <h1 className="ath-page__title">{t.shell.screens.board}</h1> : null}
        <ErrorState
          title={t.board.loadError.title}
          retry={{ label: t.board.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      </div>
    );
  return (
    <BoardReady
      key={`${project}/${boardKey}`}
      project={project}
      boardKey={boardKey}
      view={state.view}
      reload={reload}
      header={header}
      defsProp={defsProp}
    />
  );
}

function BoardReady({
  project,
  boardKey,
  view,
  reload,
  header,
  defsProp,
}: {
  project: string;
  boardKey: string;
  view: BoardView;
  reload: () => void;
  header: boolean;
  defsProp: ReadonlyMap<string, TrackerDefinition> | undefined;
}) {
  const t = useT();
  const B = t.board;
  const navigate = useNavigate();
  const { search } = useLocation();
  const session = useSession();
  const username =
    session.state.status === 'ready' ? (session.state.session.user?.username ?? '') : '';

  const defs = defsProp ?? useBoardDefs(project, view.trackers ?? []);
  const primaryDef = useMemo(
    () => (view.trackers ?? []).map((key) => defs.get(key)).find((d) => d !== undefined),
    [defs, view.trackers],
  );

  // — état de la vue dans l'adresse —
  const filter = useMemo(() => filterOf(search), [search]);
  const lane = laneOf(search);
  const goReplace = useCallback(
    (next: string) => navigate({ search: next }, { replace: true }),
    [navigate],
  );
  const go = useCallback((next: string) => navigate({ search: next }), [navigate]);

  // — sélection et barre de masse (L30) —
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [massAction, setMassAction] = useState<MassKind | null>(null);
  const openKey = ticketOf(search);
  const massEnabled = primaryDef !== undefined && selectedIds.size > 0 && openKey === null;
  useShortcut('assign', () => setMassAction('assign'), massEnabled);
  useShortcut('transition', () => setMassAction('transition'), massEnabled);
  useShortcut('link', () => setMassAction('link'), massEnabled);

  const allCards = useMemo(() => view.columns.flatMap((c) => c.cards), [view.columns]);
  const visibleKeys = useMemo(
    () => allVisibleKeysOf(view.columns, filter, username),
    [view.columns, filter, username],
  );
  useTicketSequence(visibleKeys);
  const massItems = useMemo(
    () => allCards.filter((c) => selectedIds.has(c.key)).map(massItemOf),
    [allCards, selectedIds],
  );

  // — annonce polie quand le board change en direct (SSE) —
  const [liveNote, setLiveNote] = useState('');
  const signature = visibleKeys
    .map((key) => {
      const card = allCards.find((c) => c.key === key);
      return `${key}:${card?.version ?? 0}:${card?.status ?? ''}`;
    })
    .join('|');
  const prevSignature = useRef<string | null>(null);
  useEffect(() => {
    if (prevSignature.current !== null && prevSignature.current !== signature)
      setLiveNote(B.liveUpdated);
    prevSignature.current = signature;
  }, [signature, B.liveUpdated]);

  // — déplacement d'une carte : la transition est appliquée par le serveur (POST …/move) —
  const move = useCallback(
    async (card: BoardCard, columnName: string) => {
      const current = view.columns.find((c) => c.cards.some((x) => x.key === card.key));
      if (!current || current.name === columnName) return;
      try {
        await api(
          'POST',
          `/v1/projects/${enc(project)}/boards/${enc(boardKey)}/cards/${enc(card.key)}/move`,
          { column: columnName, version: card.version },
        );
        notify({ message: B.move.done(card.key, columnName) });
      } catch (error) {
        const message =
          error instanceof ApiError && error.status === 423 && error.lock
            ? B.move.lockedBy(error.lock.holderName ?? error.lock.holder)
            : error instanceof ApiError
              ? error.readable
              : error instanceof Error
                ? error.message
                : String(error);
        notify({ message: B.move.failed(message) });
      }
      reload();
    },
    [project, boardKey, view.columns, reload, B],
  );

  // — glisser-déposer (dnd-kit) : souris sur toute la carte, clavier sur la poignée —
  // Au clavier, une flèche horizontale passe à la colonne (cible de dépôt) suivante, lue dans le DOM.
  const keyboardColumns = useMemo<KeyboardCoordinateGetter>(
    () =>
      (event, { currentCoordinates, context }) => {
        if (event.code !== 'ArrowRight' && event.code !== 'ArrowLeft') return undefined;
        const entries = [...context.droppableRects.entries()]
          .map(([id, rect]) => ({ id, rect }))
          .sort((a, b) => a.rect.left - b.rect.left || a.rect.top - b.rect.top);
        if (entries.length === 0) return undefined;
        const current = currentCoordinates ?? {
          x: entries[0]!.rect.left + 1,
          y: entries[0]!.rect.top + 1,
        };
        let index = entries.findIndex((e) => current.x >= e.rect.left && current.x <= e.rect.right);
        if (index < 0) index = 0;
        const next =
          event.code === 'ArrowRight'
            ? Math.min(index + 1, entries.length - 1)
            : Math.max(index - 1, 0);
        const rect = entries[next]!.rect;
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      },
    [],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardColumns }),
  );
  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart: ({ active }) => B.dnd.lift(String(active.id)),
      onDragOver: ({ active, over }) => {
        const column = columnOfOver(over);
        return column ? B.dnd.move(String(active.id), column) : B.dnd.dropNone(String(active.id));
      },
      onDragEnd: ({ active, over }) => {
        const column = columnOfOver(over);
        return column ? B.dnd.drop(String(active.id), column) : B.dnd.dropNone(String(active.id));
      },
      onDragCancel: ({ active }) => B.dnd.cancel(String(active.id)),
    }),
    [B.dnd],
  );
  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      const card = (event.active.data.current as { card?: BoardCard } | undefined)?.card;
      const column = columnOfOver(event.over);
      if (card && column) void move(card, column);
    },
    [move],
  );

  const openCard = (key: string) => go(searchWith(search, key));

  const laneOptions = useMemo(
    () => [
      { id: 'none', label: B.lane.none },
      { id: 'assignee', label: B.lane.assignee },
      { id: 'tracker', label: B.lane.tracker },
    ],
    [B.lane],
  );

  const chips: { label: string; remove: () => void }[] = [];
  if (filter.q.trim() !== '')
    chips.push({
      label: B.filters.chipText(filter.q.trim()),
      remove: () => goReplace(searchWithQ(search, null)),
    });
  if (filter.mine)
    chips.push({
      label: B.filters.chipMine,
      remove: () => goReplace(searchWithMine(search, false)),
    });
  if (filter.blockedOnly)
    chips.push({
      label: B.filters.chipBlocked,
      remove: () => goReplace(searchWithBlocked(search, false)),
    });

  const filtering = filter.q.trim() !== '' || filter.mine || filter.blockedOnly;
  const laneNames = useMemo(
    () => lanesOf(view.columns, filter, username, lane, B.lane.noAssignee),
    [view.columns, filter, username, lane, B.lane.noAssignee],
  );
  const anyVisible =
    lane === 'none'
      ? visibleKeys.length > 0
      : laneNames.some((name) =>
          view.columns.some((column) =>
            visibleCardsOf(column, filter, username).some(
              (card) => laneNameOf(card, lane, B.lane.noAssignee) === name,
            ),
          ),
        );

  const renderGrid = (laneName: string | null) => (
    <div className="ath-board__grid" role="group" aria-label={B.gridLabel}>
      {view.columns.map((column) => (
        <ColumnView
          key={column.name}
          allColumns={view.columns}
          column={column}
          lane={lane}
          laneName={laneName}
          filter={filter}
          username={username}
          filtering={filtering}
          noAssignee={B.lane.noAssignee}
          selectedIds={selectedIds}
          onToggle={(key, on) =>
            setSelectedIds((current) => {
              const next = new Set(current);
              if (on) next.add(key);
              else next.delete(key);
              return next;
            })
          }
          onOpen={openCard}
          onMove={(card, target) => void move(card, target)}
          me={username}
        />
      ))}
    </div>
  );

  return (
    <div className={header ? 'ath-page ath-board' : 'ath-board ath-board--embedded'}>
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>
      {header ? (
        <header className="ath-board__head">
          <div className="ath-board__title-row">
            <h1 className="ath-page__title">{view.name}</h1>
            <KeyChip variant="boxed">{boardKey}</KeyChip>
          </div>
          {view.unmapped > 0 ? (
            <p className="ath-board__unmapped">{B.unmapped(view.unmapped)}</p>
          ) : null}
        </header>
      ) : null}

      <div className="ath-board__toolbar">
        <div className="ath-board__chips">
          {chips.map((chip) => (
            <FilterChip
              key={chip.label}
              label={chip.label}
              onRemove={chip.remove}
              removeLabel={B.filters.remove(chip.label)}
            />
          ))}
          <Popover
            label={B.filters.addLabel}
            trigger={<AddFilterChip aria-label={B.filters.addLabel}>{B.filters.add}</AddFilterChip>}
          >
            <div className="ath-board__menu">
              <p className="ath-board__menu-section">{B.filters.textSection}</p>
              <input
                className="ath-board__text-filter"
                type="search"
                aria-label={B.filters.textLabel}
                value={filter.q}
                onChange={(event) => goReplace(searchWithQ(search, event.target.value || null))}
              />
              <p className="ath-board__menu-section">{B.filters.mineSection}</p>
              <Button
                variant="ghost"
                size="sm"
                className="ath-board__menu-item"
                aria-pressed={filter.mine}
                onPress={() => goReplace(searchWithMine(search, !filter.mine))}
              >
                {B.filters.mine}
              </Button>
              <p className="ath-board__menu-section">{B.filters.blockedSection}</p>
              <Button
                variant="ghost"
                size="sm"
                className="ath-board__menu-item"
                aria-pressed={filter.blockedOnly}
                onPress={() => goReplace(searchWithBlocked(search, !filter.blockedOnly))}
              >
                {B.filters.blocked}
              </Button>
            </div>
          </Popover>
        </div>
        <div className="ath-board__tools">
          <Select
            label={B.lane.label}
            hideLabel
            options={laneOptions}
            value={lane}
            onChange={(id) =>
              goReplace(searchWithLane(search, id === 'none' ? null : (id as Lane)))
            }
          />
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: B.dnd.instructions },
        }}
        onDragEnd={onDragEnd}
      >
        {!anyVisible ? (
          <p role="status" className="ath-page__lead">
            {filtering ? B.noMatch : B.empty}
          </p>
        ) : lane === 'none' ? (
          renderGrid(null)
        ) : (
          laneNames.map((name) => (
            <section key={name} aria-label={B.lane.section(name)} className="ath-board__lane">
              <h2 className="ath-board__lane-title">{name}</h2>
              {renderGrid(name)}
            </section>
          ))
        )}
      </DndContext>

      {primaryDef && selectedIds.size > 0 ? (
        <MassBar
          project={project}
          def={primaryDef}
          defs={defs}
          items={massItems}
          action={massAction}
          onActionChange={setMassAction}
          onClear={() => setSelectedIds(new Set())}
          onChanged={reload}
        />
      ) : null}
    </div>
  );
}

/** Une colonne du board : en-tête (point de teinte, nom, compteur, limite WIP) et cartes ; cible de dépôt. */
function ColumnView({
  allColumns,
  column,
  lane,
  laneName,
  filter,
  username,
  filtering,
  noAssignee,
  selectedIds,
  onToggle,
  onOpen,
  onMove,
  me,
}: {
  allColumns: readonly BoardColumn[];
  column: BoardColumn;
  lane: Lane;
  laneName: string | null;
  filter: ReturnType<typeof filterOf>;
  username: string;
  filtering: boolean;
  noAssignee: string;
  selectedIds: ReadonlySet<string>;
  onToggle: (key: string, on: boolean) => void;
  onOpen: (key: string) => void;
  onMove: (card: BoardCard, target: string) => void;
  me: string;
}) {
  const t = useT();
  const B = t.board;
  // Cible de dépôt : id unique par couloir (les mêmes colonnes réapparaissent dans chaque couloir),
  // et nom de colonne transmis en données pour le dépôt clavier et les annonces.
  const { setNodeRef, isOver } = useDroppable({
    id: `${laneName ?? 'all'}::${column.name}`,
    data: { column: column.name },
  });
  const cards = visibleCardsOf(column, filter, username).filter(
    (card) => laneName === null || laneNameOf(card, lane, noAssignee) === laneName,
  );
  const tone = toneOf(column.color);
  const over = column.overLimit;
  return (
    <section
      ref={setNodeRef}
      aria-label={
        over
          ? `${column.name} — ${B.column.overLimit(column.name, column.wipLimit ?? 0)}`
          : column.name
      }
      className={`ath-board__column${over ? ' ath-board__column--over' : ''}${isOver ? ' ath-board__column--drop' : ''}`}
    >
      <header className="ath-board__column-head">
        <span className="ath-board__dot" data-tone={tone} aria-hidden="true" />
        <b className="ath-board__column-name">{column.name}</b>
        <span className="ath-board__count">
          {filtering || laneName !== null ? cards.length : column.count}
        </span>
        {column.wipLimit !== null ? (
          <span
            className={`ath-board__limit${over ? ' ath-board__limit--over' : ''}`}
            title={over ? B.column.overLimit(column.name, column.wipLimit) : undefined}
          >
            {B.column.wipLimit(column.wipLimit)}
          </span>
        ) : null}
      </header>
      <div className="ath-board__cards">
        {cards.length === 0 ? <p className="ath-board__column-empty">{B.column.empty}</p> : null}
        {cards.map((card) => (
          <CardView
            key={card.key}
            card={card}
            columnName={column.name}
            columns={allColumns}
            selected={selectedIds.has(card.key)}
            onToggle={onToggle}
            onOpen={onOpen}
            onMove={onMove}
            me={me}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * Une carte du board : case de sélection, clé, poignée de glisser (souris et clavier), menu « Déplacer vers »,
 * titre (ouvre le tiroir), pastilles d'enrichissement et responsable.
 */
function CardView({
  card,
  columnName,
  columns,
  selected,
  onToggle,
  onOpen,
  onMove,
  me,
}: {
  card: BoardCard;
  columnName: string;
  columns: readonly BoardColumn[];
  selected: boolean;
  onToggle: (key: string, on: boolean) => void;
  onOpen: (key: string) => void;
  onMove: (card: BoardCard, target: string) => void;
  me: string;
}) {
  const t = useT();
  const B = t.board;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: card.key,
    data: { card },
  });
  const moveTargets: MenuEntry[] = columns
    .filter((c) => c.name !== columnName)
    .map((c) => ({ id: c.name, label: c.name }));
  const pipelineText = (pipeline: string | null): string | null => {
    const outcome: PipelineOutcome | null = pipelineOutcome(pipeline);
    if (outcome === null) return null;
    if (outcome === 'success') return B.card.pipeline(B.card.pipelineSuccess);
    if (outcome === 'failed') return B.card.pipeline(B.card.pipelineFailed);
    if (outcome === 'running') return B.card.pipeline(B.card.pipelineRunning);
    return B.card.pipeline(pipeline ?? B.card.pipelineOther);
  };
  const pipelineIcon = (pipeline: string | null): 'check' | 'alert-triangle' | 'refresh' | null => {
    const outcome = pipelineOutcome(pipeline);
    if (outcome === 'success') return 'check';
    if (outcome === 'failed') return 'alert-triangle';
    if (outcome === 'running') return 'refresh';
    return null;
  };
  const mrPipeline = card.mr ? pipelineText(card.mr.pipeline) : null;
  const branchPipeline = card.branch ? pipelineText(card.branch.pipeline) : null;
  return (
    <article
      ref={setNodeRef}
      {...listeners}
      className={`ath-board-card${selected ? ' ath-board-card--selected' : ''}${card.blocked ? ' ath-board-card--blocked' : ''}${isDragging ? ' ath-board-card--drag' : ''}`}
      aria-selected={selected || undefined}
      style={
        {
          '--dnd-transform': transform ? CSS.Transform.toString(transform) : undefined,
        } as CSSProperties
      }
    >
      <div className="ath-board-card__top">
        <Checkbox
          isSelected={selected}
          onChange={(on) => onToggle(card.key, on)}
          aria-label={B.card.select(card.key)}
        />
        <KeyChip variant="plain" quiet size="sm">
          {card.key}
        </KeyChip>
        <button
          type="button"
          className="ath-board-card__handle"
          aria-label={B.dnd.handle(card.key)}
          {...attributes}
          {...listeners}
        >
          <Icon name="grip" size="sm" aria-hidden="true" />
        </button>
        {moveTargets.length > 0 ? (
          <MenuButton
            iconOnly
            icon="arrow-right"
            variant="ghost"
            size="sm"
            className="ath-board-card__move"
            label={B.card.moveTo(card.key)}
            menuLabel={B.card.moveMenu}
            items={moveTargets}
            onAction={(id) => onMove(card, id)}
          />
        ) : null}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ath-board-card__title"
        onPress={() => onOpen(card.key)}
        aria-label={B.card.open(card.key)}
      >
        {card.title}
      </Button>
      <div className="ath-board-card__chips">
        {card.estimate ? (
          <span
            className="ath-board__chip"
            aria-label={B.card.estimate(card.estimateLabel ?? '', card.estimate)}
          >
            {card.estimate}
          </span>
        ) : null}
        {card.mr ? (
          <span className="ath-board__chip">
            {pipelineIcon(card.mr.pipeline) ? (
              <Icon name={pipelineIcon(card.mr.pipeline)!} size="sm" aria-hidden="true" />
            ) : null}
            {B.card.mr(card.mr.ref)}
            {mrPipeline ? ` · ${mrPipeline}` : ''}
          </span>
        ) : null}
        {card.branch ? (
          <span className="ath-board__chip">
            {pipelineIcon(card.branch.pipeline) ? (
              <Icon name={pipelineIcon(card.branch.pipeline)!} size="sm" aria-hidden="true" />
            ) : null}
            {B.card.branch(card.branch.ref)}
            {branchPipeline ? ` · ${branchPipeline}` : ''}
          </span>
        ) : null}
        {card.suspect ? <StatePill state="suspect" label={B.card.suspect} /> : null}
        {card.blocked ? (
          <StatePill state="blocking" label={B.card.blockedBy(card.blockedBy ?? card.key)} />
        ) : null}
      </div>
      {(card.assigneeName ?? card.assignee) ? (
        <div className="ath-board-card__foot">
          <Avatar
            name={card.assigneeName ?? card.assignee ?? ''}
            size="sm"
            tone={card.assignee === me ? 'strong' : 'neutral'}
          />
        </div>
      ) : null}
    </article>
  );
}
