import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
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
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import {
  Button,
  EmptyState,
  ErrorState,
  KeyChip,
  Select,
  Skeleton,
  ToggleButton,
  type SelectOption,
} from '@athena/ui-v2';
import { useProjectManager } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { useTicketSequence } from '../shell/drawer/sequence';
import { searchWith } from '../shell/drawer/ticket-param';
import { useShortcut } from '../shell/keys/registry';
import { notify } from '../shell/toasts';
import { formatDay } from '../ticket/format';
import { filterStateOf, todayIso } from './planning-model';
import {
  GANTT_ZOOMS,
  barOf,
  baselineOf,
  depthOf,
  durationLabelOf,
  filterScheduleOf,
  ganttAxisOf,
  ghostOf,
  milestoneAtOf,
  projectVarianceOf,
  slackLabelOf,
  summaryBarOf,
  varianceLabelOf,
  withBaseline,
  withZoom,
  zoomOf,
  type GanttAxis,
  type GanttSchedule,
  type GanttTask,
} from './gantt-model';
import {
  critiqueOf,
  daysFromDelta,
  moveChangeOf,
  restorePlanOf,
  saisieOf,
  stretchChangeOf,
  withCritique,
  workCalOf,
  type TaskChange,
} from './gantt-edit-model';
import { readableOf, useGanttEdit } from './use-gantt-edit';
import { useBaselines, useCalendar, useSchedule } from './use-gantt';
import { GanttLinkDialog } from './GanttLinkDialog';

const enc = encodeURIComponent;

/** Lignes tenues hors de l'écran de chaque côté : le défilement rapide ne montre pas de blanc. */
const OVERSCAN = 8;

/** Valeur en pixels d'un jeton, lue sur l'élément (comme le tableau lit ses bornes). */
const tokenPx = (el: Element, name: string): number =>
  Number.parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;

/** Le mode et la clé d'un identifiant de glisser : `move:ARI-TASK-0108`. */
const dragIdOf = (id: string): { mode: string; key: string } => {
  const at = id.indexOf(':');
  return { mode: id.slice(0, at), key: id.slice(at + 1) };
};

/**
 * Vue Gantt du planning (`/p/:p/planning?vue=gantt`, motif M-Temps) : lignes virtualisées (fluides à 500
 * tâches), échelle de temps (`?zoom=jours|semaines|mois`), chemin critique (`?critique=0` l'éteint, L45),
 * calque de baseline avec l'écart en jours ouvrés (`?baseline=<nom>`), jalons et légende (L44) — et, pour
 * un responsable du projet, l'édition (L45) : glisser la barre pour déplacer, étirer sa fin pour la durée,
 * lier deux tâches (poignée de lien ou « Lier à… », `L`), le tout au clavier sur la barre et les poignées
 * nommées (dnd-kit, D-42) ; chaque écriture replanifie en un seul commit avec un toast « Annuler », et un
 * cycle de dépendances est refusé avec le message du serveur. Les pixels et hauteurs viennent des jetons
 * (sondes de hauteur, largeur d'un jour lue dans `--gantt-day-w`) ; les positions ne sont que des
 * propriétés personnalisées de géométrie (CSP). Chaque ligne ouvre le ticket dans le tiroir (`?ticket=`,
 * séquence `J`/`K`).
 */
export function GanttView({ project }: { project: string }) {
  const t = useT();
  const G = t.planning.gantt;
  const navigate = useNavigate();
  const { search } = useLocation();
  const baseline = baselineOf(search);
  const zoom = zoomOf(search);
  const session = useSession();
  // L'API n'accepte l'édition que d'un admin ou chef de projet responsable du projet (inventaire).
  const canEdit = useProjectManager(
    project,
    session.state.status === 'ready' ? session.state.session : undefined,
  );
  const schedule = useSchedule(project, baseline);
  const baselines = useBaselines(project);
  const calendar = useCalendar();

  // baseline demandée mais inconnue du serveur (404) : on retombe sans calque
  useEffect(() => {
    if (schedule.state.status === 'notFound' && baselineOf(search) !== null)
      navigate({ search: withBaseline(search, null) }, { replace: true });
  }, [schedule.state.status, search, navigate]);
  if (schedule.state.status === 'loading') return <Skeleton label={G.loading} lines={6} />;
  if (schedule.state.status !== 'ready')
    return (
      <ErrorState
        title={G.loadError.title}
        retry={{ label: G.loadError.retry, onPress: schedule.reload }}
        headingLevel={2}
      />
    );
  return (
    <GanttReady
      key={`${project}:${baseline ?? ''}`}
      project={project}
      schedule={schedule.state.value}
      reload={schedule.reload}
      canEdit={canEdit}
      baselines={baselines.state.status === 'ready' ? baselines.state.value : []}
      calendar={calendar.state.status === 'ready' ? calendar.state.value : null}
      baseline={baseline}
      zoom={zoom}
    />
  );
}

/** Hauteurs vraies d'une ligne et de l'en-tête, lues sur des sondes (densité) — comme le tableau. */
function useGanttMetrics(probe: HTMLElement | null): { row: number; head: number } {
  const [metrics, setMetrics] = useState({ row: 0, head: 0 });
  useLayoutEffect(() => {
    if (!probe) return undefined;
    const row = probe.querySelector<HTMLElement>('[data-probe="row"]')!;
    const head = probe.querySelector<HTMLElement>('[data-probe="head"]')!;
    const measure = () => {
      const r = row.getBoundingClientRect().height;
      const h = head.getBoundingClientRect().height;
      setMetrics((prev) => (prev.row === r && prev.head === h ? prev : { row: r, head: h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    observer.observe(head);
    return () => observer.disconnect();
  }, [probe]);
  return metrics;
}

/**
 * La fenêtre de lignes visibles : le Gantt défile avec la page (les lignes sont posées par `translateY`), la
 * fenêtre se lit donc dans le défilement de la fenêtre et le rectangle de la zone des lignes.
 */
function useWindowedRows(
  count: number,
  rowH: number,
  rowsRef: React.RefObject<HTMLElement | null>,
): { start: number; end: number } {
  const [range, setRange] = useState({ start: 0, end: 0 });
  useLayoutEffect(() => {
    const el = rowsRef.current;
    if (!el) return undefined;
    const measure = () => {
      if (rowH <= 0) return;
      const top = el.getBoundingClientRect().top;
      const viewport = window.innerHeight || 0;
      const start = Math.max(0, Math.floor(-top / rowH) - OVERSCAN);
      const end = Math.min(count, Math.ceil((viewport - top) / rowH) + OVERSCAN);
      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [count, rowH, rowsRef]);
  return range;
}

/** Le pas d'étiquetage des graduations : assez de place entre deux libellés (`gantt.axis-label-min`). */
function labelEveryOf(axis: GanttAxis, axisPx: number, labelMin: number): number {
  if (axis.span <= 0 || axis.ticks.length < 2 || axisPx <= 0 || labelMin <= 0) return 1;
  const pxPerDay = axisPx / axis.span;
  const gapDays = axis.span / axis.ticks.length;
  return Math.max(1, Math.ceil(labelMin / (pxPerDay * gapDays)));
}

/** La barre de progression d'une tâche en % : l'API rend 0..1 ou un pourcentage. */
const progressPctOf = (task: GanttTask): number | null => {
  if (task.progress === null) return null;
  const pct = task.progress > 1 ? task.progress : task.progress * 100;
  return Math.min(100, Math.max(0, Math.round(pct)));
};

/** Le Gantt prêt : en-tête (fin prévue, écart de baseline, bascules), échelle, lignes virtualisées, légende. */
function GanttReady({
  project,
  schedule,
  reload,
  canEdit,
  baselines,
  calendar,
  baseline,
  zoom,
}: {
  project: string;
  schedule: GanttSchedule;
  reload: () => void;
  canEdit: boolean;
  baselines: { name: string; createdAt: string; tasks: number }[];
  calendar: { workDays: number[]; holidays: { day: string; label: string }[] } | null;
  baseline: string | null;
  zoom: (typeof GANTT_ZOOMS)[number];
}) {
  const t = useT();
  const G = t.planning.gantt;
  const E = G.edit;
  const L = G.link;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  // — périmètre filtré, commun au Gantt, au Board et à la Liste : filtres dans l'adresse (`?q=`, `?filtre=`, `?moi=1`, L46) —
  const session = useSession();
  const me = session.state.status === 'ready' ? (session.state.session.user?.username ?? '') : '';
  const filter = filterStateOf(search);
  const shown = useMemo(
    () =>
      filterScheduleOf(schedule, {
        q: filter.q,
        filtre: filter.filtre,
        moi: filter.moi,
        me,
        today: todayIso(),
      }),
    [schedule, filter.q, filter.filtre, filter.moi, me],
  );
  const tasks = shown.tasks;

  // — bascule « Chemin critique » : dans l'adresse comme `zoom` et `baseline` (arbitrage revue L44, L45) —
  const criticalOn = critiqueOf(search);
  const setCritical = useCallback(
    (on: boolean) => {
      navigate({ search: withCritique(search, on) }, { replace: true });
    },
    [search, navigate],
  );

  // — adresse : `zoom` et `baseline` —
  const setZoom = useCallback(
    (next: string) => {
      navigate(
        { search: withZoom(search, next as (typeof GANTT_ZOOMS)[number]) },
        { replace: true },
      );
    },
    [search, navigate],
  );
  const setBaseline = useCallback(
    (name: string) => {
      navigate({ search: withBaseline(search, name === '' ? null : name) }, { replace: true });
    },
    [search, navigate],
  );

  // — géométrie : domaine de jours partagé avec la frise, échelle selon `zoom` —
  const axis = useMemo(() => ganttAxisOf(tasks, todayIso(), zoom), [tasks, zoom]);
  const byKey = useMemo(() => new Map(tasks.map((task) => [task.key, task])), [tasks]);
  const cal = useMemo(() => workCalOf(calendar), [calendar]);

  // — sondes de hauteur (densité) et fenêtre virtualisée —
  const [probe, setProbe] = useState<HTMLElement | null>(null);
  const metrics = useGanttMetrics(probe);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const range = useWindowedRows(tasks.length, metrics.row, rowsRef);

  // — largeur de l'axe et pas d'étiquetage —
  const axisRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [axisPx, setAxisPx] = useState(0);
  useLayoutEffect(() => {
    const el = axisRef.current;
    if (!el) return undefined;
    const measure = () => setAxisPx(el.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [axis, zoom]);
  const labelMin = innerRef.current ? tokenPx(innerRef.current, '--ath-gantt-axis-label-min') : 0;
  const labelEvery = labelEveryOf(axis, axisPx, labelMin);
  const labeledTicks = useMemo(
    () => axis.ticks.filter((_, i) => i % labelEvery === 0),
    [axis, labelEvery],
  );

  // — lignes : J/K et tiroir —
  useTicketSequence(tasks.map((task) => task.key));
  const openTicket = useCallback(
    (key: string) => navigate({ search: searchWith(search, key) }),
    [search, navigate],
  );

  // — édition (L45) : écritures du planning, sélection, « Lier à… » —
  const editor = useGanttEdit(project);
  const [selected, setSelected] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const picked = selected !== null ? (byKey.get(selected) ?? null) : null;
  useShortcut(
    'link',
    () => {
      if (selected !== null) setLinking(selected);
    },
    canEdit && selected !== null,
  );

  /** Annule une replanification : retire le lien créé (s'il y en a un) et rend les dates saisies d'avant. */
  const undo = useCallback(
    async (
      keys: readonly string[],
      before: Map<string, { start: string | null; end: string | null; milestone: boolean }>,
      unlinkId: string | null,
    ) => {
      try {
        if (unlinkId !== null && unlinkId !== '') await editor.removeLink(unlinkId);
        for (const r of restorePlanOf(keys, before)) await editor.editTask(r.key, r.change);
        notify({ message: E.undone });
      } catch (error) {
        notify({ message: E.undoFailed(readableOf(error)) });
      }
      reload();
    },
    [editor, reload, E],
  );

  /** `PATCH …/schedule/tasks/:key` (glisser, étirer, clavier) : replanification en un commit + toast « Annuler ». */
  const runEdit = useCallback(
    async (key: string, change: TaskChange) => {
      const before = saisieOf(tasks);
      try {
        const result = await editor.editTask(key, change);
        const keys = result.keys.length > 0 ? result.keys : [key];
        notify({
          message: E.moved(key, result.moved),
          actionLabel: E.undo,
          onAction: () => void undo(keys, before, null),
        });
      } catch (error) {
        notify({ message: E.failed(readableOf(error)) });
      }
      reload();
    },
    [editor, tasks, reload, undo, E],
  );

  /** Crée le lien « précède » puis replanifie (`POST …/schedule/apply`) ; lève si le serveur refuse (cycle). */
  const linkChecked = useCallback(
    async (from: string, to: string, lagDays: number): Promise<void> => {
      const before = saisieOf(tasks);
      const linkId = await editor.createLink(from, to, lagDays);
      const result = await editor.apply();
      notify({
        message: L.created(from, to, result.moved),
        actionLabel: E.undo,
        onAction: () => void undo(result.keys, before, linkId),
      });
      reload();
    },
    [editor, tasks, reload, undo, L, E],
  );

  /** Poignée de lien déposée sur une ligne : liaison avec toast (le refus de cycle est annoncé). */
  const runLink = useCallback(
    async (from: string, to: string, lagDays: number) => {
      try {
        await linkChecked(from, to, lagDays);
      } catch (error) {
        notify({ message: L.failed(readableOf(error)) });
      }
    },
    [linkChecked, L],
  );

  const runLag = useCallback(
    async (id: string, lagDays: number) => {
      try {
        const result = await editor.setLag(id, lagDays);
        notify({ message: L.lagged(result.moved) });
      } catch (error) {
        notify({ message: L.failed(readableOf(error)) });
      }
      reload();
    },
    [editor, reload, L],
  );

  const runUnlink = useCallback(
    async (id: string) => {
      try {
        await editor.removeLink(id);
        notify({ message: L.unlinked });
      } catch (error) {
        notify({ message: L.unlinkFailed(readableOf(error)) });
      }
      reload();
    },
    [editor, reload, L],
  );

  // — glisser-déposer (dnd-kit, D-42) : souris sur la barre, clavier sur la barre et les poignées nommées —
  const dayWRef = useRef(0);
  const stretchRef = useRef(false);
  /** Flèches vues pendant un glisser au clavier (le delta de dnd-kit inclut les ajustements de défilement). */
  const keysRef = useRef({ net: 0, viaKeyboard: false });
  const keyboardGantt = useMemo<KeyboardCoordinateGetter>(
    () =>
      (event, { currentCoordinates, context, active }) => {
        const { mode } = dragIdOf(String(active));
        if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
          if (mode === 'link') return undefined;
          // Maj + flèches étire (change la fin) au lieu de déplacer, comme la v1.
          stretchRef.current = event.shiftKey === true;
          const dayW = dayWRef.current > 0 ? dayWRef.current : 1;
          const dx = event.code === 'ArrowRight' ? dayW : -dayW;
          // Le delta rendu par dnd-kit au clavier inclut les ajustements de défilement : on compte plutôt
          // les flèches vues (une par frappe, dédoublonnée par timeStamp) pour un déplacement d'un jour.
          keysRef.current.net += event.code === 'ArrowRight' ? 1 : -1;
          keysRef.current.viaKeyboard = true;
          return { x: (currentCoordinates?.x ?? 0) + dx, y: currentCoordinates?.y ?? 0 };
        }
        if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
          if (mode !== 'link') return undefined;
          // La cible de dépôt est la ligne visée, lue dans le DOM (comme les colonnes du board).
          const entries = [...context.droppableRects.entries()]
            .filter(([id]) => String(id).startsWith('row:'))
            .map(([id, rect]) => ({ id, rect }))
            .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
          if (entries.length === 0) return undefined;
          const y = currentCoordinates?.y ?? entries[0]!.rect.top + 1;
          let index = entries.findIndex((e) => y >= e.rect.top && y <= e.rect.bottom);
          if (index < 0) index = 0;
          const next =
            event.code === 'ArrowDown'
              ? Math.min(index + 1, entries.length - 1)
              : Math.max(index - 1, 0);
          const rect = entries[next]!.rect;
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
        return undefined;
      },
    [],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardGantt }),
  );
  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart: ({ active }) => {
        const { mode, key } = dragIdOf(String(active.id));
        return mode === 'resize'
          ? E.dnd.liftStretch(key)
          : mode === 'link'
            ? E.dnd.liftLink(key)
            : E.dnd.liftMove(key);
      },
      onDragOver: ({ over }) => (over ? E.dnd.over(dragIdOf(String(over)).key) : undefined),
      onDragEnd: ({ active, over }) =>
        over ? E.dnd.over(dragIdOf(String(over)).key) : E.dnd.dropNone,
      onDragCancel: ({ active }) => E.dnd.cancel(dragIdOf(String(active.id)).key),
    }),
    [E.dnd],
  );
  const onDragStart = useCallback((event: DragStartEvent) => {
    const { key } = dragIdOf(String(event.active.id));
    // Largeur d'un jour lue dans le jeton de zoom, pour traduire le glisser en jours.
    dayWRef.current = sectionRef.current ? tokenPx(sectionRef.current, '--gantt-day-w') : 0;
    stretchRef.current = false;
    setSelected(key);
  }, []);
  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { mode, key } = dragIdOf(String(event.active.id));
      const task = byKey.get(key);
      const stretch = stretchRef.current;
      const keys = keysRef.current;
      stretchRef.current = false;
      keysRef.current = { net: 0, viaKeyboard: false };
      if (!task || !canEdit) return;
      if (mode === 'link') {
        const overId = event.over ? String(event.over.id) : null;
        const to =
          overId !== null && overId.startsWith('row:') ? overId.slice('row:'.length) : null;
        if (to !== null && to !== key) void runLink(key, to, 0);
        return;
      }
      const days = keys.viaKeyboard ? keys.net : daysFromDelta(event.delta.x, dayWRef.current);
      const change =
        mode === 'resize' || (mode === 'move' && stretch)
          ? stretchChangeOf(task, days, cal)
          : moveChangeOf(task, days, cal);
      if (change !== null) void runEdit(key, change);
    },
    [byKey, canEdit, cal, runEdit, runLink],
  );

  // — annonce polie quand le planning change en direct (SSE) —
  const [liveNote, setLiveNote] = useState('');
  const signature = useMemo(
    () =>
      tasks
        .map((task) => `${task.key}:${task.plannedStart}:${task.plannedEnd}:${task.critical}`)
        .join('|'),
    [tasks],
  );
  const prevSignature = useRef<string | null>(null);
  useEffect(() => {
    if (prevSignature.current !== null && prevSignature.current !== signature)
      setLiveNote(G.liveUpdated);
    prevSignature.current = signature;
  }, [signature, G.liveUpdated]);
  const day = useCallback((iso: string) => formatDay(iso, locale), [locale]);
  const variance = projectVarianceOf(schedule);
  const baselineName = schedule.baseline?.name ?? baseline;

  const zoomOptions: SelectOption[] = GANTT_ZOOMS.map((id) => ({ id, label: G.zoom[id] }));
  const baselineOptions: SelectOption[] = [
    { id: '', label: G.baseline.none },
    ...baselines.map((b) => ({ id: b.name, label: G.baseline.option(b.name) })),
  ];

  const toolbar = (
    <div className="ath-gantt__toolbar">
      <p className="ath-gantt__summary">
        {schedule.projectEnd !== null ? G.summary.end(day(schedule.projectEnd)) : G.summary.noEnd}
        {baselineName !== null && baselineName !== '' && variance !== null
          ? ` · ${G.summary.variance(variance, baselineName)}`
          : null}
      </p>
      <div className="ath-gantt__controls">
        <ToggleButton
          size="sm"
          isSelected={criticalOn}
          onChange={setCritical}
          aria-label={G.critical}
        >
          {G.critical}
        </ToggleButton>
        <Select
          label={G.baseline.label}
          hideLabel
          className="ath-gantt__select"
          options={baselineOptions}
          value={baseline ?? ''}
          onChange={setBaseline}
        />
        <Select
          label={G.zoom.label}
          hideLabel
          className="ath-gantt__select"
          options={zoomOptions}
          value={zoom}
          onChange={setZoom}
        />
      </div>
    </div>
  );

  if (tasks.length === 0)
    return (
      <>
        {toolbar}
        {schedule.tasks.length > 0 ? (
          <p role="status" className="ath-page__lead">
            {t.planning.filters.noMatch}
          </p>
        ) : (
          <EmptyState
            icon="calendar"
            title={G.empty.title}
            message={G.empty.message}
            action={{ label: G.empty.overviewAction, href: `/p/${enc(project)}` }}
            headingLevel={2}
          />
        )}
        <span role="status" className="ath-visually-hidden">
          {liveNote}
        </span>
      </>
    );

  return (
    <>
      {toolbar}
      {canEdit ? (
        <div className="ath-gantt__toolbar" role="toolbar" aria-label={E.selected}>
          {picked !== null ? (
            <>
              <KeyChip variant="plain" quiet size="sm">
                {picked.key}
              </KeyChip>
              <span className="ath-gantt__summary">
                {picked.title === picked.key ? '' : picked.title}
              </span>
              <Button variant="ghost" size="sm" onPress={() => setLinking(picked.key)}>
                {E.linkTo}
              </Button>
            </>
          ) : (
            <span className="ath-gantt__summary">{E.selectHint}</span>
          )}
        </div>
      ) : null}

      <section
        className={`ath-gantt ath-gantt--${zoom}${canEdit ? ' ath-gantt--edit' : ''}`}
        aria-label={G.section}
        ref={sectionRef}
      >
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{
            announcements,
            screenReaderInstructions: { draggable: E.keyboard },
          }}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            stretchRef.current = false;
            keysRef.current = { net: 0, viaKeyboard: false };
          }}
        >
          <div className="ath-gantt__scroll">
            <div
              className="ath-gantt__inner"
              ref={innerRef}
              style={{ '--gantt-span': axis.span } as CSSProperties}
            >
              <div className="ath-gantt__head">
                <div className="ath-gantt__head-labels">
                  <span>{G.head.key}</span>
                  <span>{G.head.title}</span>
                  <span>{G.head.duration}</span>
                  <span>{G.head.slack}</span>
                </div>
                <div className="ath-gantt__axis" ref={axisRef} aria-hidden="true">
                  {labeledTicks.map((tick) => (
                    <span
                      key={tick.date}
                      className="ath-gantt__tick"
                      style={{ '--gantt-at': tick.at } as CSSProperties}
                    >
                      <span className="ath-gantt__tick-label">{day(tick.date)}</span>
                    </span>
                  ))}
                  {axis.todayAt !== null ? (
                    <span
                      className="ath-gantt__today"
                      style={{ '--gantt-at': axis.todayAt } as CSSProperties}
                    >
                      <span className="ath-gantt__today-label">{G.axis.today}</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div
                className="ath-gantt__rows"
                ref={rowsRef}
                role="list"
                aria-label={G.rows}
                style={{ '--gantt-count': tasks.length } as CSSProperties}
              >
                <div className="ath-gantt__gridlines" aria-hidden="true">
                  <span />
                  <span className="ath-gantt__gridlines-lane">
                    {labeledTicks.map((tick) => (
                      <span
                        key={tick.date}
                        className="ath-gantt__gridline"
                        style={{ '--gantt-at': tick.at } as CSSProperties}
                      />
                    ))}
                    {axis.todayAt !== null ? (
                      <span
                        className="ath-gantt__todayline"
                        style={{ '--gantt-at': axis.todayAt } as CSSProperties}
                      />
                    ) : null}
                  </span>
                </div>

                {metrics.row > 0
                  ? tasks.slice(range.start, range.end).map((task, offset) => {
                      const index = range.start + offset;
                      return (
                        <GanttRow
                          key={task.key}
                          task={task}
                          index={index}
                          axis={axis}
                          tasks={tasks}
                          byKey={byKey}
                          criticalOn={criticalOn}
                          withBaseline={baselineName !== null && baselineName !== ''}
                          day={day}
                          onOpen={openTicket}
                          canEdit={canEdit}
                          selected={selected === task.key}
                          onSelect={setSelected}
                        />
                      );
                    })
                  : null}
              </div>
            </div>
          </div>
        </DndContext>

        <div className="ath-gantt__footer">
          <span className="ath-gantt__calendar-note">
            {calendar !== null
              ? G.legend.calendar(
                  calendar.workDays
                    .map((d) => G.weekdays[d] ?? '')
                    .filter((w) => w !== '')
                    .join('–'),
                  calendar.holidays.length,
                )
              : G.legend.calendarUnknown}
          </span>
          <span className="ath-gantt__legend">
            <span>
              <span className="ath-gantt__swatch ath-gantt__swatch--critical" aria-hidden="true" />
              {G.legend.critical}
            </span>
            <span>
              <span className="ath-gantt__swatch ath-gantt__swatch--baseline" aria-hidden="true" />
              {G.legend.baseline}
            </span>
            <span>
              <span className="ath-gantt__swatch ath-gantt__swatch--milestone" aria-hidden="true" />
              {G.legend.milestone}
            </span>
          </span>
          {canEdit ? <span className="ath-gantt__hint">{E.hint}</span> : null}
        </div>

        <div className="ath-gantt__probe" aria-hidden="true" ref={setProbe}>
          <span data-probe="row" />
          <span data-probe="head" />
        </div>
      </section>
      {canEdit && linking !== null && byKey.get(linking) !== undefined ? (
        <GanttLinkDialog
          task={byKey.get(linking)!}
          tasks={tasks}
          links={shown.links}
          onClose={() => setLinking(null)}
          onLink={linkChecked}
          onLag={runLag}
          onUnlink={runUnlink}
        />
      ) : null}
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>
    </>
  );
}

/** Une ligne du Gantt : libellés (clé, titre, durée, marge) et la lane des barres (positionnées en %). */
function GanttRow({
  task,
  index,
  axis,
  tasks,
  byKey,
  criticalOn,
  withBaseline,
  day,
  onOpen,
  canEdit,
  selected,
  onSelect,
}: {
  task: GanttTask;
  index: number;
  axis: GanttAxis;
  tasks: readonly GanttTask[];
  byKey: ReadonlyMap<string, GanttTask>;
  criticalOn: boolean;
  withBaseline: boolean;
  day: (iso: string) => string;
  onOpen: (key: string) => void;
  canEdit: boolean;
  selected: boolean;
  onSelect: (key: string | null) => void;
}) {
  const t = useT();
  const G = t.planning.gantt;
  const E = G.edit;
  const depth = depthOf(task, byKey);
  const bar = barOf(task, axis);
  const summaryBar = summaryBarOf(task, tasks, axis);
  const ghost = withBaseline ? ghostOf(task, axis) : null;
  const milestoneAt = milestoneAtOf(task, axis);
  const progress = progressPctOf(task);
  const isCritical = criticalOn && task.critical;
  const varianceLabel = varianceLabelOf(task.variance);
  // Édition (L45) : une tâche planifiée non parente se déplace, s'étire et se lie ; une parente a ses dates calculées.
  const editable = canEdit && task.scheduled && !task.summary;

  // — glisser-déposer de la ligne : déplacer (`move:`), étirer (`resize:`), lier (`link:`) —
  const move = useDraggable({
    id: `move:${task.key}`,
    data: { key: task.key },
    disabled: !editable,
  });
  const resize = useDraggable({
    id: `resize:${task.key}`,
    data: { key: task.key },
    disabled: !editable || task.milestone,
  });
  const link = useDraggable({
    id: `link:${task.key}`,
    data: { key: task.key },
    disabled: !editable,
  });
  const lane = useDroppable({ id: `row:${task.key}`, data: { key: task.key } });

  /** Un fils de la barre (poignée) ne doit pas déclencher le glisser de la barre elle-même. */
  const stopPointer = useCallback((event: ReactPointerEvent) => event.stopPropagation(), []);

  const dates =
    task.milestone && task.plannedEnd
      ? G.row.at(day(task.plannedEnd))
      : task.scheduled && task.plannedStart && task.plannedEnd
        ? G.row.dates(day(task.plannedStart), day(task.plannedEnd))
        : G.row.notScheduled;
  const ariaLabel = [
    G.row.open(task.key, task.title),
    durationLabelOf(task),
    dates,
    `${G.head.slack} ${slackLabelOf(task)}`,
    ...(isCritical ? [G.row.critical] : []),
    ...(varianceLabel !== null && withBaseline ? [G.row.variance(task.variance ?? 0)] : []),
  ].join(', ');

  const handleX = bar !== null ? bar.x + bar.w : (milestoneAt ?? 0);

  return (
    <div
      className={`ath-gantt__row${task.summary ? ' ath-gantt__row--summary' : ''}${selected ? ' ath-gantt__row--selected' : ''}`}
      role="listitem"
      aria-selected={canEdit ? selected || undefined : undefined}
      style={{ '--gantt-i': index } as CSSProperties}
    >
      <div className="ath-gantt__labels">
        <KeyChip variant="plain" quiet size="sm">
          {task.key}
        </KeyChip>
        <span className="ath-gantt__title" style={{ '--gantt-depth': depth } as CSSProperties}>
          <Button
            variant="ghost"
            size="sm"
            className={`ath-gantt__title-btn${task.summary ? ' ath-gantt__title-btn--summary' : ''}`}
            onPress={() => onOpen(task.key)}
            aria-label={ariaLabel}
          >
            {task.title}
          </Button>
          {isCritical ? (
            <span className="ath-gantt__critical-chip">{G.row.criticalChip}</span>
          ) : null}
        </span>
        <span className="ath-gantt__num">{durationLabelOf(task)}</span>
        <span className="ath-gantt__num ath-gantt__num--slack">
          {slackLabelOf(task)}
          {varianceLabel !== null && withBaseline ? (
            <span
              className={`ath-gantt__variance${
                task.variance !== null && task.variance > 0
                  ? ' ath-gantt__variance--late'
                  : task.variance !== null && task.variance < 0
                    ? ' ath-gantt__variance--early'
                    : ''
              }`}
            >
              {varianceLabel}
            </span>
          ) : null}
        </span>
      </div>
      <div
        className={`ath-gantt__lane${lane.isOver ? ' ath-gantt__lane--over' : ''}`}
        ref={lane.setNodeRef}
        aria-hidden={canEdit ? undefined : true}
      >
        {ghost !== null ? (
          <span
            className="ath-gantt__ghost"
            aria-hidden="true"
            style={{ '--gantt-x': `${ghost.x}%`, '--gantt-w': `${ghost.w}%` } as CSSProperties}
          />
        ) : null}
        {milestoneAt !== null ? (
          <>
            <span
              ref={move.setNodeRef}
              className={`ath-gantt__milestone-wrap${milestoneAt >= 80 ? ' ath-gantt__milestone-wrap--end' : ''}${move.isDragging ? ' ath-gantt__milestone-wrap--drag' : ''}`}
              style={
                {
                  '--gantt-x': `${milestoneAt}%`,
                  '--gantt-drag-dx': move.transform !== null ? `${move.transform.x}px` : '0px',
                } as CSSProperties
              }
              {...(editable ? { ...move.attributes, ...move.listeners } : {})}
              role={editable ? 'button' : undefined}
              aria-label={editable ? E.moveHandle(task.key) : undefined}
              onClick={editable ? () => onSelect(task.key) : undefined}
            >
              <span className="ath-gantt__milestone" aria-hidden="true" />
              {task.plannedEnd !== null ? (
                <span className="ath-gantt__milestone-label" aria-hidden="true">
                  {day(task.plannedEnd)}
                </span>
              ) : null}
            </span>
            {editable ? (
              <button
                type="button"
                ref={link.setNodeRef}
                className="ath-gantt__link-handle"
                style={{ '--gantt-x': `${handleX}%` } as CSSProperties}
                aria-label={E.linkHandle(task.key)}
                {...link.attributes}
                {...link.listeners}
                onPointerDown={(event) => {
                  stopPointer(event);
                  link.listeners?.onPointerDown?.(event);
                }}
              />
            ) : null}
          </>
        ) : null}
        {summaryBar !== null ? (
          <span
            className="ath-gantt__bar ath-gantt__bar--summary"
            aria-hidden="true"
            style={
              { '--gantt-x': `${summaryBar.x}%`, '--gantt-w': `${summaryBar.w}%` } as CSSProperties
            }
          />
        ) : null}
        {bar !== null ? (
          <>
            <span
              ref={move.setNodeRef}
              className={`ath-gantt__bar${isCritical ? ' ath-gantt__bar--critical' : ''}${editable ? ' ath-gantt__bar--editable' : ''}${move.isDragging ? ' ath-gantt__bar--drag' : ''}`}
              style={
                {
                  '--gantt-x': `${bar?.x ?? 0}%`,
                  '--gantt-w': `${bar?.w ?? 0}%`,
                  '--gantt-progress': `${progress ?? 0}%`,
                  '--gantt-drag-dx': move.transform !== null ? `${move.transform.x}px` : '0px',
                } as CSSProperties
              }
              {...(editable ? { ...move.attributes, ...move.listeners } : {})}
              role={editable ? 'button' : undefined}
              aria-label={editable ? E.moveHandle(task.key) : undefined}
              onClick={editable ? () => onSelect(task.key) : undefined}
            >
              {progress !== null ? (
                <span className="ath-gantt__bar-fill" aria-hidden="true" />
              ) : null}
            </span>
            {editable && !task.milestone ? (
              <button
                type="button"
                ref={resize.setNodeRef}
                className={`ath-gantt__resize${resize.isDragging ? ' ath-gantt__resize--drag' : ''}`}
                style={
                  {
                    '--gantt-x': `${handleX}%`,
                    '--gantt-drag-dx':
                      resize.transform !== null ? `${resize.transform.x}px` : '0px',
                  } as CSSProperties
                }
                aria-label={E.resizeHandle(task.key)}
                {...resize.attributes}
                {...resize.listeners}
                onPointerDown={(event) => {
                  stopPointer(event);
                  resize.listeners?.onPointerDown?.(event);
                }}
              />
            ) : null}
            {editable ? (
              <button
                type="button"
                ref={link.setNodeRef}
                className={`ath-gantt__link-handle${link.isDragging ? ' ath-gantt__link-handle--drag' : ''}`}
                style={
                  {
                    '--gantt-x': `${handleX}%`,
                    '--gantt-drag-dx': link.transform !== null ? `${link.transform.x}px` : '0px',
                    '--gantt-drag-dy': link.transform !== null ? `${link.transform.y}px` : '0px',
                  } as CSSProperties
                }
                aria-label={E.linkHandle(task.key)}
                {...link.attributes}
                {...link.listeners}
                onPointerDown={(event) => {
                  stopPointer(event);
                  link.listeners?.onPointerDown?.(event);
                }}
              />
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
