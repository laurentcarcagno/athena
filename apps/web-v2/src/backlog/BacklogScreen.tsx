import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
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
  AriaLink,
  Avatar,
  Button,
  ErrorState,
  Icon,
  KeyChip,
  MenuButton,
  Skeleton,
  StatePill,
  StatusPill,
  type MenuEntry,
} from '@athena/ui-v2';
import { ApiError, api, useProjectManager } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { notify } from '../shell/toasts';
import { PeopleNamesContext, usePeopleNames } from '../shell/people-names';
import { formatDay } from '../ticket/format';
import { toneOf } from '../ticket/model';
import {
  activeSprintOf,
  afterForMove,
  backlogSearchHref,
  rankBodyOf,
  SPRINT_STATE_PILL,
  sprintTicketTone,
  type BacklogItem,
  type SprintRow,
  type SprintTicket,
} from './backlog-model';
import { useBacklog, useSprint, useSprints } from './use-backlog';
import { CloseSprintDialog, CreateSprintDialog } from './SprintDialogs';
import './backlog.css';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/** La zone de dépôt visée : lu dans les données de la cible. */
interface DropData {
  zone: 'backlog' | 'sprint';
  sprintId?: string;
  after: string | null;
  kind: 'top' | 'card';
}

/**
 * Écran Backlog (`/p/:p/backlog`, lot L42, motifs M-Colonnes et M-Liste) : deux colonnes — le sprint actif et le backlog
 * ordonné — et le volet des sprints. Le backlog se réordonne au clavier (poignée de glisser-déposer, ou « Monter » /
 * « Descendre » du menu de chaque ticket) par `POST …/backlog/rank` ; un ticket déposé dans la colonne du sprint actif y
 * est ajouté (`POST …/sprints/:id/items`), et en est retiré à l'inverse (`DELETE …/sprints/:id/items/:key`). Les sprints
 * se créent, démarrent et se clôturent (avec report) depuis le volet. La vue se relit en direct (SSE).
 */
export function BacklogScreen() {
  const { p = '' } = useParams();
  const t = useT();
  const B = t.backlog;
  const backlog = useBacklog(p);
  const sprints = useSprints(p);
  // les cartes nomment leur responsable : jamais d'avatar tiré d'un identifiant de compte
  const people = usePeopleNames(p);

  if (backlog.state.status === 'loading' || sprints.state.status === 'loading')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.backlog}</h1>
        <Skeleton label={B.loading} lines={6} />
      </div>
    );
  if (backlog.state.status !== 'ready' || sprints.state.status !== 'ready')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.backlog}</h1>
        <ErrorState
          title={B.loadError.title}
          retry={{
            label: B.loadError.retry,
            onPress: () => {
              backlog.reload();
              sprints.reload();
            },
          }}
          headingLevel={2}
        />
      </div>
    );
  return (
    <PeopleNamesContext.Provider value={people}>
      <BacklogReady
        key={p}
        project={p}
        items={backlog.state.value}
        sprints={sprints.state.value}
        reloadBacklog={backlog.reload}
        reloadSprints={sprints.reload}
      />
    </PeopleNamesContext.Provider>
  );
}

function BacklogReady({
  project,
  items,
  sprints,
  reloadBacklog,
  reloadSprints,
}: {
  project: string;
  items: BacklogItem[];
  sprints: SprintRow[];
  reloadBacklog: () => void;
  reloadSprints: () => void;
}) {
  const t = useT();
  const B = t.backlog;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const session = useSession();
  const canManage = useProjectManager(
    project,
    session.state.status === 'ready' ? session.state.session : undefined,
  );

  const activeSprint = useMemo(() => activeSprintOf(sprints), [sprints]);
  const sprint = useSprint(project, activeSprint?.id ?? null);
  const sprintTickets: SprintTicket[] =
    sprint.state.status === 'ready' ? sprint.state.value.items : [];

  const [createOpen, setCreateOpen] = useState(false);
  const [closeTarget, setCloseTarget] = useState<SprintRow | null>(null);

  // — ordre des tickets pour le tiroir (J/K) : le backlog d'abord, puis le sprint actif —
  const sequence = useMemo(
    () => [...items.map((i) => i.key), ...sprintTickets.map((i) => i.key)],
    [items, sprintTickets],
  );
  useTicketSequence(sequence);
  const openTicket = (key: string) => navigate({ search: searchWith(search, key) });

  // — le focus revient sur le ticket réordonné après la relecture (comme en v1) —
  const [focusKey, setFocusKey] = useState<string | null>(null);
  useEffect(() => {
    if (focusKey === null) return;
    const el = document.querySelector<HTMLElement>(
      `[data-backlog-card="${focusKey}"] .ath-backlog-card__menu`,
    );
    if (el) {
      el.focus();
      setFocusKey(null);
    }
  }, [focusKey, items, sprintTickets]);

  // — annonce polie quand la vue change en direct (SSE) —
  const [liveNote, setLiveNote] = useState('');
  const signature = useMemo(
    () =>
      [
        ...items.map((i) => `${i.key}:${i.version}:${i.status}`),
        ...sprintTickets.map((i) => `${i.key}:${i.status}:${i.done}`),
      ].join('|'),
    [items, sprintTickets],
  );
  const prevSignature = useRef<string | null>(null);
  useEffect(() => {
    if (prevSignature.current !== null && prevSignature.current !== signature)
      setLiveNote(B.liveUpdated);
    prevSignature.current = signature;
  }, [signature, B.liveUpdated]);

  const reloadAll = useCallback(() => {
    reloadBacklog();
    reloadSprints();
    sprint.reload();
  }, [reloadBacklog, reloadSprints, sprint]);

  // — réordonnancement (`POST …/backlog/rank { key, after }`) —
  const rank = useCallback(
    async (key: string, after: string | null) => {
      try {
        await api('POST', `/v1/projects/${enc(project)}/backlog/rank`, rankBodyOf(key, after));
        notify({ message: B.rank.done(key, after) });
        setFocusKey(key);
      } catch (error) {
        notify({ message: B.rank.failed(readableOf(error)) });
      }
      reloadAll();
    },
    [project, B, reloadAll],
  );
  const move = useCallback(
    (key: string, direction: 'up' | 'down') => {
      const body = afterForMove(items, key, direction);
      if (body === null) return;
      void rank(body.key, body.after);
    },
    [items, rank],
  );

  // — ajouter à un sprint non clos / retirer du sprint actif (`POST …/items`, `DELETE …/items/:key`) —
  const addToSprint = useCallback(
    async (key: string, sprintId: string, sprintName: string) => {
      try {
        await api('POST', `/v1/projects/${enc(project)}/sprints/${enc(sprintId)}/items`, {
          artifact: key,
        });
        notify({ message: B.add.done(key, sprintName) });
      } catch (error) {
        notify({ message: B.add.failed(readableOf(error)) });
      }
      reloadAll();
    },
    [project, B, reloadAll],
  );
  const removeFromSprint = useCallback(
    async (key: string) => {
      if (!activeSprint) return;
      try {
        await api(
          'DELETE',
          `/v1/projects/${enc(project)}/sprints/${enc(activeSprint.id)}/items/${enc(key)}`,
        );
        notify({ message: B.remove.done(key) });
      } catch (error) {
        notify({ message: B.remove.failed(readableOf(error)) });
      }
      reloadAll();
    },
    [project, activeSprint, B, reloadAll],
  );

  // — démarrer / clôturer un sprint (responsable du projet) —
  const startSprint = useCallback(
    async (row: SprintRow) => {
      try {
        await api('POST', `/v1/projects/${enc(project)}/sprints/${enc(row.id)}/start`);
        notify({ message: B.sprints.startDone(row.name) });
      } catch (error) {
        notify({ message: B.sprints.startFailed(readableOf(error)) });
      }
      reloadAll();
    },
    [project, B, reloadAll],
  );

  // — glisser-déposer (dnd-kit) : souris sur toute la carte, clavier sur la poignée —
  const keyboardGetter = useMemo<KeyboardCoordinateGetter>(
    () =>
      (event, { currentCoordinates, context }) => {
        if (
          event.code !== 'ArrowUp' &&
          event.code !== 'ArrowDown' &&
          event.code !== 'ArrowLeft' &&
          event.code !== 'ArrowRight'
        )
          return undefined;
        const entries = [...context.droppableRects.entries()]
          .map(([id, rect]) => ({ id, rect }))
          .sort((a, b) => a.rect.left - b.rect.left || a.rect.top - b.rect.top);
        if (entries.length === 0) return undefined;
        const current = currentCoordinates ?? {
          x: entries[0]!.rect.left + 1,
          y: entries[0]!.rect.top + 1,
        };
        const cols = [...new Set(entries.map((e) => Math.round(e.rect.left)))].sort(
          (a, b) => a - b,
        );
        const colOf = (x: number) =>
          cols.reduce((best, c) => (Math.abs(c - x) < Math.abs(best - x) ? c : best), cols[0]!);
        const curCol = colOf(current.x);
        const inCol = entries.filter((e) => Math.round(e.rect.left) === curCol);
        let index = inCol.findIndex(
          (e) => current.y >= e.rect.top - 8 && current.y <= e.rect.bottom + 8,
        );
        if (index < 0) index = 0;
        let target;
        if (event.code === 'ArrowUp') target = inCol[Math.max(0, index - 1)];
        else if (event.code === 'ArrowDown') target = inCol[Math.min(inCol.length - 1, index + 1)];
        else {
          const other =
            event.code === 'ArrowRight'
              ? cols.find((c) => c > curCol)
              : [...cols].reverse().find((c) => c < curCol);
          if (other === undefined) return undefined;
          const there = entries.filter((e) => Math.round(e.rect.left) === other);
          target = there.reduce((best, e) =>
            Math.abs(e.rect.top - current.y) < Math.abs(best.rect.top - current.y) ? e : best,
          );
        }
        if (!target) return undefined;
        return {
          x: target.rect.left + target.rect.width / 2,
          y: target.rect.top + target.rect.height / 2,
        };
      },
    [],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardGetter }),
  );
  const dropLabel = (data: DropData | undefined, activeName: string | null): string => {
    if (!data) return '';
    return data.zone === 'backlog'
      ? B.columns.backlog
      : activeName
        ? B.columns.activeSprint(activeName)
        : B.columns.noActiveSprint;
  };
  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart: ({ active }) => B.dnd.lift(String(active.id)),
      onDragOver: ({ active, over }) => {
        const data = over?.data.current as DropData | undefined;
        const key = String(active.id);
        if (!data) return B.dnd.dropNone(key);
        if (data.kind === 'card') return B.dnd.overCard(key, data.after ?? '');
        return B.dnd.overColumn(key, dropLabel(data, activeSprint?.name ?? null));
      },
      onDragEnd: ({ active, over }) => {
        const data = over?.data.current as DropData | undefined;
        const key = String(active.id);
        if (!data) return B.dnd.dropNone(key);
        if (data.kind === 'card') return B.dnd.dropCard(key, data.after ?? '');
        return B.dnd.dropColumn(key, dropLabel(data, activeSprint?.name ?? null));
      },
      onDragCancel: ({ active }) => B.dnd.cancel(String(active.id)),
    }),
    [B.dnd, dropLabel, activeSprint],
  );
  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      const from = event.active.data.current as
        | { key: string; zone: 'backlog' | 'sprint' }
        | undefined;
      const over = event.over?.data.current as DropData | undefined;
      if (!from || !over) return;
      if (from.zone === 'backlog' && over.zone === 'backlog') {
        if (over.kind === 'card' && over.after === from.key) return;
        void rank(from.key, over.after);
      } else if (from.zone === 'backlog' && over.zone === 'sprint') {
        if (activeSprint) void addToSprint(from.key, activeSprint.id, activeSprint.name);
      } else if (from.zone === 'sprint' && over.zone === 'backlog') {
        void removeFromSprint(from.key);
      } else if (from.zone === 'sprint' && over.zone === 'sprint') {
        if (over.kind === 'card' && over.after === from.key) return;
        void rank(from.key, over.after);
      }
    },
    [rank, addToSprint, removeFromSprint],
  );

  const day = (iso: string) => formatDay(iso, locale);

  return (
    <div className="ath-page ath-backlog">
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>
      <header className="ath-backlog__head">
        <div className="ath-backlog__title-row">
          <h1 className="ath-page__title">{t.shell.screens.backlog}</h1>
          <KeyChip variant="boxed">{project}</KeyChip>
        </div>
        <div className="ath-backlog__actions">
          <AriaLink className="ath-backlog__search-link" href={backlogSearchHref(project)}>
            {B.searchLink}
          </AriaLink>
          {canManage ? (
            <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
              {B.createSprint}
            </Button>
          ) : null}
        </div>
      </header>

      <div className="ath-backlog__body">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{
            announcements,
            screenReaderInstructions: { draggable: B.dnd.instructions },
          }}
          onDragEnd={onDragEnd}
        >
          <div className="ath-backlog__grid" role="group" aria-label={B.columns.label}>
            {activeSprint ? (
              <SprintColumn
                sprint={activeSprint}
                tickets={sprintTickets}
                canManage={canManage}
                loading={sprint.state.status === 'loading'}
                onOpen={openTicket}
                onRemove={(key) => void removeFromSprint(key)}
              />
            ) : (
              <section
                className="ath-backlog__column ath-backlog__column--empty"
                aria-label={B.columns.noActiveSprint}
              >
                <header className="ath-backlog__column-head">
                  <b className="ath-backlog__column-name">{B.columns.noActiveSprint}</b>
                </header>
                <p className="ath-backlog__column-empty">{B.columns.emptySprint}</p>
              </section>
            )}
            <BacklogColumn
              items={items}
              canManage={canManage}
              targetSprints={sprints.filter((s) => s.state !== 'closed')}
              onOpen={openTicket}
              onMove={move}
              onAddToSprint={(key, sprintId, sprintName) =>
                void addToSprint(key, sprintId, sprintName)
              }
            />
          </div>
        </DndContext>

        <SprintsPanel
          project={project}
          sprints={sprints}
          canManage={canManage}
          day={day}
          onStart={(row) => void startSprint(row)}
          onClose={(row) => setCloseTarget(row)}
        />
      </div>

      <CreateSprintDialog
        project={project}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={reloadAll}
      />
      {closeTarget ? (
        <CloseSprintDialog
          project={project}
          sprint={closeTarget}
          sprints={sprints}
          open={closeTarget !== null}
          onClose={() => setCloseTarget(null)}
          onClosed={reloadAll}
        />
      ) : null}
    </div>
  );
}

/** La colonne du backlog : rangée de dépôt en tête, puis une cible de dépôt par ticket (dépôt = « après »). */
function BacklogColumn({
  items,
  canManage,
  targetSprints,
  onOpen,
  onMove,
  onAddToSprint,
}: {
  items: BacklogItem[];
  canManage: boolean;
  /** Les sprints non clos vers qui un ticket peut être ajouté (menu de la carte). */
  targetSprints: readonly SprintRow[];
  onOpen: (key: string) => void;
  onMove: (key: string, direction: 'up' | 'down') => void;
  onAddToSprint: (key: string, sprintId: string, sprintName: string) => void;
}) {
  const t = useT();
  const B = t.backlog;
  const { setNodeRef, isOver } = useDroppable({
    id: 'zone:backlog:top',
    data: { zone: 'backlog', after: null, kind: 'top' } satisfies DropData,
  });
  return (
    <section className="ath-backlog__column" aria-label={B.columns.backlog}>
      <header className="ath-backlog__column-head">
        <b className="ath-backlog__column-name">{B.columns.backlog}</b>
        <span className="ath-backlog__count">{B.columns.count(items.length)}</span>
      </header>
      <div
        ref={setNodeRef}
        className={`ath-backlog__drop-top${isOver ? ' ath-backlog__drop-top--over' : ''}`}
      />
      <div className="ath-backlog__cards">
        {items.length === 0 ? (
          <p className="ath-backlog__column-empty">{B.columns.emptyBacklog}</p>
        ) : null}
        {items.map((item, index) => (
          <BacklogCard
            key={item.key}
            item={item}
            canManage={canManage}
            targetSprints={targetSprints}
            isFirst={index === 0}
            isLast={index === items.length - 1}
            onOpen={onOpen}
            onMove={onMove}
            onAddToSprint={onAddToSprint}
          />
        ))}
      </div>
    </section>
  );
}

/** La colonne du sprint actif : les tickets du sprint dans l'ordre du backlog ; dépôt = ajout au sprint. */
function SprintColumn({
  sprint,
  tickets,
  canManage,
  loading,
  onOpen,
  onRemove,
}: {
  sprint: SprintRow;
  tickets: SprintTicket[];
  canManage: boolean;
  loading: boolean;
  onOpen: (key: string) => void;
  onRemove: (key: string) => void;
}) {
  const t = useT();
  const B = t.backlog;
  const { setNodeRef, isOver } = useDroppable({
    id: `zone:sprint:${sprint.id}`,
    data: { zone: 'sprint', sprintId: sprint.id, after: null, kind: 'top' } satisfies DropData,
  });
  return (
    <section
      ref={setNodeRef}
      className={`ath-backlog__column ath-backlog__column--sprint${isOver ? ' ath-backlog__column--drop' : ''}`}
      aria-label={B.columns.activeSprint(sprint.name)}
    >
      <header className="ath-backlog__column-head">
        <b className="ath-backlog__column-name">{B.columns.activeSprint(sprint.name)}</b>
        <StatePill state={SPRINT_STATE_PILL[sprint.state]} label={B.sprints.states[sprint.state]} />
        <span className="ath-backlog__count">{B.columns.count(tickets.length)}</span>
      </header>
      <div className="ath-backlog__cards">
        {loading ? <Skeleton label={B.loading} lines={2} /> : null}
        {!loading && tickets.length === 0 ? (
          <p className="ath-backlog__column-empty">{B.columns.emptySprint}</p>
        ) : null}
        {!loading &&
          tickets.map((ticket) => (
            <SprintCard
              key={ticket.key}
              sprintId={sprint.id}
              ticket={ticket}
              canManage={canManage}
              onOpen={onOpen}
              onRemove={onRemove}
            />
          ))}
      </div>
    </section>
  );
}

/** Une carte du backlog : poignée de glisser (souris et clavier), cible de dépôt, menu d'actions. */
function BacklogCard({
  item,
  canManage,
  targetSprints,
  isFirst,
  isLast,
  onOpen,
  onMove,
  onAddToSprint,
}: {
  item: BacklogItem;
  canManage: boolean;
  targetSprints: readonly SprintRow[];
  isFirst: boolean;
  isLast: boolean;
  onOpen: (key: string) => void;
  onMove: (key: string, direction: 'up' | 'down') => void;
  onAddToSprint: (key: string, sprintId: string, sprintName: string) => void;
}) {
  const t = useT();
  const people = useContext(PeopleNamesContext);
  const assigneeName = item.assignee ? (people?.nameOf(item.assignee) ?? '') : '';
  const B = t.backlog;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `card:backlog:${item.key}`,
    data: { key: item.key, zone: 'backlog' as const },
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `at:backlog:${item.key}`,
    data: { zone: 'backlog', after: item.key, kind: 'card' } satisfies DropData,
  });
  const menu: MenuEntry[] = [
    { id: 'up', label: B.card.up, isDisabled: isFirst || !canManage },
    { id: 'down', label: B.card.down, isDisabled: isLast || !canManage },
    { type: 'separator' },
    { id: 'open', label: B.card.open(item.key, item.title) },
    ...(targetSprints.length > 0 ? [{ type: 'separator' } as MenuEntry] : []),
    ...targetSprints.map(
      (s): MenuEntry => ({ id: `add:${s.id}`, label: B.card.addToSprint(s.name) }),
    ),
  ];
  return (
    <article
      ref={(node) => {
        setNodeRef(node);
        setDropRef(node);
      }}
      className={`ath-backlog-card${isOver ? ' ath-backlog-card--drop' : ''}${isDragging ? ' ath-backlog-card--drag' : ''}`}
      data-backlog-card={item.key}
      style={
        {
          '--dnd-transform': transform ? CSS.Transform.toString(transform) : undefined,
        } as CSSProperties
      }
    >
      <div className="ath-backlog-card__top">
        <KeyChip variant="plain" quiet size="sm">
          {item.key}
        </KeyChip>
        <button
          type="button"
          className="ath-backlog-card__handle"
          aria-label={B.dnd.handle(item.key)}
          {...attributes}
          {...listeners}
        >
          <Icon name="grip" size="sm" aria-hidden="true" />
        </button>
        <MenuButton
          iconOnly
          icon="more"
          variant="ghost"
          size="sm"
          className="ath-backlog-card__menu"
          label={B.card.menu(item.key)}
          menuLabel={B.card.menu(item.key)}
          items={menu}
          onAction={(id) => {
            if (id === 'up') onMove(item.key, 'up');
            else if (id === 'down') onMove(item.key, 'down');
            else if (id === 'open') onOpen(item.key);
            else if (id.startsWith('add:')) {
              const target = targetSprints.find((s) => `add:${s.id}` === id);
              if (target) onAddToSprint(item.key, target.id, target.name);
            }
          }}
        />
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ath-backlog-card__title"
        onPress={() => onOpen(item.key)}
        aria-label={B.card.open(item.key, item.title)}
      >
        {item.title}
      </Button>
      <div className="ath-backlog-card__chips">
        <StatusPill tone={toneOf(item.statusColor)} label={item.statusName} />
        {item.points !== null ? (
          <span className="ath-backlog__chip">{B.card.points(item.points)}</span>
        ) : null}
        {item.tracker ? <span className="ath-backlog__chip">{item.tracker}</span> : null}
      </div>
      {assigneeName ? (
        <div className="ath-backlog-card__foot">
          {people?.known(item.assignee) ? (
            <Avatar name={assigneeName} size="sm" />
          ) : (
            <span className="ath-backlog__chip">{assigneeName}</span>
          )}
        </div>
      ) : null}
    </article>
  );
}

/** Une carte du sprint actif : retirable du sprint (responsable du projet), déposable pour réordonner. */
function SprintCard({
  sprintId,
  ticket,
  canManage,
  onOpen,
  onRemove,
}: {
  sprintId: string;
  ticket: SprintTicket;
  canManage: boolean;
  onOpen: (key: string) => void;
  onRemove: (key: string) => void;
}) {
  const t = useT();
  const B = t.backlog;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `card:sprint:${sprintId}:${ticket.key}`,
    data: { key: ticket.key, zone: 'sprint' as const },
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `at:sprint:${sprintId}:${ticket.key}`,
    data: { zone: 'sprint', sprintId, after: ticket.key, kind: 'card' } satisfies DropData,
  });
  const menu: MenuEntry[] = [
    { id: 'open', label: B.card.open(ticket.key, ticket.title) },
    ...(canManage ? [{ id: 'remove', label: B.card.removeFromSprint } as MenuEntry] : []),
  ];
  return (
    <article
      ref={(node) => {
        setNodeRef(node);
        setDropRef(node);
      }}
      className={`ath-backlog-card${isOver ? ' ath-backlog-card--drop' : ''}${isDragging ? ' ath-backlog-card--drag' : ''}`}
      data-backlog-card={ticket.key}
      style={
        {
          '--dnd-transform': transform ? CSS.Transform.toString(transform) : undefined,
        } as CSSProperties
      }
    >
      <div className="ath-backlog-card__top">
        <KeyChip variant="plain" quiet size="sm">
          {ticket.key}
        </KeyChip>
        <button
          type="button"
          className="ath-backlog-card__handle"
          aria-label={B.dnd.handle(ticket.key)}
          {...attributes}
          {...listeners}
        >
          <Icon name="grip" size="sm" aria-hidden="true" />
        </button>
        <MenuButton
          iconOnly
          icon="more"
          variant="ghost"
          size="sm"
          className="ath-backlog-card__menu"
          label={B.card.menu(ticket.key)}
          menuLabel={B.card.menu(ticket.key)}
          items={menu}
          onAction={(id) => {
            if (id === 'open') onOpen(ticket.key);
            else if (id === 'remove') onRemove(ticket.key);
          }}
        />
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ath-backlog-card__title"
        onPress={() => onOpen(ticket.key)}
        aria-label={B.card.open(ticket.key, ticket.title)}
      >
        {ticket.title}
      </Button>
      <div className="ath-backlog-card__chips">
        <StatusPill tone={sprintTicketTone(ticket.done)} label={ticket.statusName} />
        {ticket.points > 0 ? (
          <span className="ath-backlog__chip">{B.card.points(ticket.points)}</span>
        ) : null}
      </div>
    </article>
  );
}

/** Le volet des sprints (M-Liste) : liste des sprints du projet, « Démarrer » / « Clôturer… » selon l'état. */
function SprintsPanel({
  project,
  sprints,
  canManage,
  day,
  onStart,
  onClose,
}: {
  project: string;
  sprints: SprintRow[];
  canManage: boolean;
  day: (iso: string) => string;
  onStart: (row: SprintRow) => void;
  onClose: (row: SprintRow) => void;
}) {
  const t = useT();
  const B = t.backlog;
  return (
    <aside className="ath-backlog__panel" aria-labelledby="ath-backlog-sprints-title">
      <h2 id="ath-backlog-sprints-title" className="ath-backlog__panel-title">
        {B.sprints.title}
      </h2>
      {sprints.length === 0 ? <p className="ath-backlog__panel-empty">{B.sprints.empty}</p> : null}
      <ul className="ath-backlog__sprint-list">
        {sprints.map((row) => (
          <li key={row.id} className="ath-backlog__sprint-row">
            <div className="ath-backlog__sprint-main">
              <AriaLink
                className="ath-backlog__sprint-name"
                href={`/p/${enc(project)}/sprints/${enc(row.id)}`}
                aria-label={B.sprints.open(row.name)}
              >
                {row.name}
              </AriaLink>
              <StatePill state={SPRINT_STATE_PILL[row.state]} label={B.sprints.states[row.state]} />
            </div>
            <div className="ath-backlog__sprint-meta">
              {B.sprints.dates(
                row.startsOn ? day(row.startsOn) : '',
                row.endsOn ? day(row.endsOn) : '',
              )}
            </div>
            {canManage && row.state === 'planned' ? (
              <Button variant="secondary" size="sm" onPress={() => onStart(row)}>
                {B.sprints.start}
              </Button>
            ) : null}
            {canManage && row.state === 'active' ? (
              <Button variant="secondary" size="sm" onPress={() => onClose(row)}>
                {B.sprints.close}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </aside>
  );
}
