import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
import { useLocale, useT } from '../i18n';
import { useTicketSequence } from '../shell/drawer/sequence';
import { searchWith } from '../shell/drawer/ticket-param';
import { formatDay } from '../ticket/format';
import { todayIso } from './planning-model';
import {
  GANTT_ZOOMS,
  barOf,
  baselineOf,
  depthOf,
  durationLabelOf,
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
import { useBaselines, useCalendar, useSchedule } from './use-gantt';

const enc = encodeURIComponent;

/** Lignes tenues hors de l'écran de chaque côté : le défilement rapide ne montre pas de blanc. */
const OVERSCAN = 8;

/** Valeur en pixels d'un jeton, lue sur l'élément (comme le tableau lit ses bornes). */
const tokenPx = (el: Element, name: string): number =>
  Number.parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;

/**
 * Vue Gantt du planning (`/p/:p/planning?vue=gantt`, lot L44, motif M-Temps, lecture seule) : lignes virtualisées
 * (fluides à 500 tâches), échelle de temps (`?zoom=jours|semaines|mois`), chemin critique (bascule), calque de
 * baseline avec l'écart en jours ouvrés (`?baseline=<nom>`, lu dans `GET …/schedule`), jalons et légende.
 * Les pixels et hauteurs viennent des jetons (sondes de hauteur, largeurs d'échelle en CSS) ; les positions de
 * barres et de lignes ne sont que des propriétés personnalisées de géométrie (CSP). Chaque ligne ouvre le ticket
 * dans le tiroir (`?ticket=`, séquence `J`/`K`).
 */
export function GanttView({ project }: { project: string }) {
  const t = useT();
  const G = t.planning.gantt;
  const navigate = useNavigate();
  const { search } = useLocation();
  const baseline = baselineOf(search);
  const zoom = zoomOf(search);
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
  baselines,
  calendar,
  baseline,
  zoom,
}: {
  project: string;
  schedule: GanttSchedule;
  baselines: { name: string; createdAt: string; tasks: number }[];
  calendar: { workDays: number[]; holidays: { day: string; label: string }[] } | null;
  baseline: string | null;
  zoom: (typeof GANTT_ZOOMS)[number];
}) {
  const t = useT();
  const G = t.planning.gantt;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const tasks = schedule.tasks;

  // — bascule « Chemin critique » (état local, allumée par défaut comme la maquette) —
  const [critical, setCritical] = useState(true);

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

  // — sondes de hauteur (densité) et fenêtre virtualisée —
  const [probe, setProbe] = useState<HTMLElement | null>(null);
  const metrics = useGanttMetrics(probe);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const range = useWindowedRows(tasks.length, metrics.row, rowsRef);

  // — largeur de l'axe et pas d'étiquetage —
  const axisRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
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

  if (tasks.length === 0)
    return (
      <>
        <div className="ath-gantt__toolbar">
          <div className="ath-gantt__controls">
            <ToggleButton size="sm" isSelected={critical} onChange={setCritical}>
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
        <EmptyState
          icon="calendar"
          title={G.empty.title}
          message={G.empty.message}
          action={{ label: G.empty.overviewAction, href: `/p/${enc(project)}` }}
          headingLevel={2}
        />
        <span role="status" className="ath-visually-hidden">
          {liveNote}
        </span>
      </>
    );

  return (
    <>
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
            isSelected={critical}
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

      <section className={`ath-gantt ath-gantt--${zoom}`} aria-label={G.section}>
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
                        criticalOn={critical}
                        withBaseline={baselineName !== null && baselineName !== ''}
                        day={day}
                        onOpen={openTicket}
                      />
                    );
                  })
                : null}
            </div>
          </div>
        </div>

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
        </div>

        <div className="ath-gantt__probe" aria-hidden="true" ref={setProbe}>
          <span data-probe="row" />
          <span data-probe="head" />
        </div>
      </section>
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
}) {
  const t = useT();
  const G = t.planning.gantt;
  const depth = depthOf(task, byKey);
  const bar = barOf(task, axis);
  const summaryBar = summaryBarOf(task, tasks, axis);
  const ghost = withBaseline ? ghostOf(task, axis) : null;
  const milestoneAt = milestoneAtOf(task, axis);
  const progress = progressPctOf(task);
  const isCritical = criticalOn && task.critical;
  const varianceLabel = varianceLabelOf(task.variance);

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

  return (
    <div
      className={`ath-gantt__row${task.summary ? ' ath-gantt__row--summary' : ''}`}
      role="listitem"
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
      <div className="ath-gantt__lane" aria-hidden="true">
        {ghost !== null ? (
          <span
            className="ath-gantt__ghost"
            style={{ '--gantt-x': `${ghost.x}%`, '--gantt-w': `${ghost.w}%` } as CSSProperties}
          />
        ) : null}
        {milestoneAt !== null ? (
          <span
            className={`ath-gantt__milestone-wrap${milestoneAt >= 80 ? ' ath-gantt__milestone-wrap--end' : ''}`}
            style={{ '--gantt-x': `${milestoneAt}%` } as CSSProperties}
          >
            <span className="ath-gantt__milestone" />
            {task.plannedEnd !== null ? (
              <span className="ath-gantt__milestone-label">{day(task.plannedEnd)}</span>
            ) : null}
          </span>
        ) : null}
        {summaryBar !== null ? (
          <span
            className="ath-gantt__bar ath-gantt__bar--summary"
            style={
              { '--gantt-x': `${summaryBar.x}%`, '--gantt-w': `${summaryBar.w}%` } as CSSProperties
            }
          />
        ) : null}
        {bar !== null ? (
          <span
            className={`ath-gantt__bar${isCritical ? ' ath-gantt__bar--critical' : ''}`}
            style={
              {
                '--gantt-x': `${bar.x}%`,
                '--gantt-w': `${bar.w}%`,
                '--gantt-progress': `${progress ?? 0}%`,
              } as CSSProperties
            }
          >
            {progress !== null ? <span className="ath-gantt__bar-fill" /> : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}
