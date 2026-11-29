import { useCallback, useMemo, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  EmptyState,
  ErrorState,
  Kbd,
  Skeleton,
  StatusPill,
  Table,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith, ticketOf } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { formatDay } from '../ticket/format';
import { toneOf } from '../ticket/model';
import {
  depthOf,
  durationLabelOf,
  filterScheduleOf,
  slackLabelOf,
  type GanttSchedule,
  type GanttTask,
} from './gantt-model';
import { filterStateOf, todayIso } from './planning-model';
import { useSchedule } from './use-gantt';

/**
 * Vue Liste du planning (`/p/:p/planning?vue=liste`, lot L46, motif M-Liste) : le même périmètre que le Gantt et le
 * Board — les tâches de `GET …/schedule`, filtrées par l'adresse (`?q=`, `?filtre=`, `?moi=1`) — en liste dense
 * (tableau virtualisé, comme la vue tableau d'un tracker L29) : clé, titre (retrait de la hiérarchie), statut, début,
 * fin, durée, marge, avancement et reste à faire, dans l'ordre de la hiérarchie. Une ligne ouvre le ticket dans le
 * tiroir (`?ticket=`, séquence `J`/`K`).
 */
export function PlanningListeView({ project }: { project: string }) {
  const t = useT();
  const L = t.planning.liste;
  const schedule = useSchedule(project, null);
  if (schedule.state.status === 'loading') return <Skeleton label={L.loading} lines={8} />;
  if (schedule.state.status !== 'ready')
    return (
      <ErrorState
        title={L.loadError.title}
        retry={{ label: L.loadError.retry, onPress: schedule.reload }}
        headingLevel={2}
      />
    );
  return <ListeReady project={project} schedule={schedule.state.value} />;
}

/** La liste prête : lignes du périmètre filtré, colonnes de la liste dense. */
function ListeReady({ project, schedule }: { project: string; schedule: GanttSchedule }) {
  const t = useT();
  const L = t.planning.liste;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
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
  const byKey = useMemo(() => new Map(tasks.map((task) => [task.key, task])), [tasks]);
  useTicketSequence(tasks.length > 0 ? tasks.map((task) => task.key) : null);
  const open = useCallback(
    (task: GanttTask) => navigate({ search: searchWith(search, task.key) }),
    [search, navigate],
  );
  const day = useCallback((iso: string) => formatDay(iso, locale), [locale]);

  const columns = useMemo<TableColumn<GanttTask>[]>(
    () => [
      { id: 'key', header: L.head.key, accessor: (task) => task.key, width: 'lg', kind: 'key' },
      {
        id: 'title',
        header: L.head.title,
        accessor: (task) => task.title,
        width: 'grow',
        fullText: (task) => task.title,
        cell: (task) => (
          <span
            className="ath-gantt__title"
            style={{ '--gantt-depth': depthOf(task, byKey) } as CSSProperties}
          >
            {task.title === task.key ? '' : task.title}
          </span>
        ),
      },
      {
        id: 'status',
        header: L.head.status,
        accessor: (task) => task.status.name,
        width: 'md',
        cell: (task) => <StatusPill tone={toneOf(task.status.color)} label={task.status.name} />,
      },
      {
        id: 'start',
        header: L.head.start,
        accessor: (task) => (task.milestone ? '' : (task.plannedStart ?? '')),
        width: 'sm',
        cell: (task) => (
          <>{task.milestone || !task.plannedStart ? L.none : day(task.plannedStart)}</>
        ),
      },
      {
        id: 'end',
        header: L.head.end,
        accessor: (task) => task.plannedEnd ?? '',
        width: 'sm',
        cell: (task) => <>{task.plannedEnd ? day(task.plannedEnd) : L.none}</>,
      },
      {
        id: 'duration',
        header: L.head.duration,
        accessor: (task) =>
          task.scheduled && !task.summary && !task.milestone ? task.duration : '',
        width: 'xs',
        kind: 'number',
        cell: (task) => (
          <>
            {task.scheduled && !task.summary
              ? task.milestone
                ? L.milestone
                : durationLabelOf(task)
              : L.none}
          </>
        ),
      },
      {
        id: 'slack',
        header: L.head.slack,
        accessor: (task) => (task.slack === null ? '' : task.slack),
        width: 'sm',
        kind: 'number',
        cell: (task) => (
          <>
            {slackLabelOf(task)}
            {task.critical ? (
              <span className="ath-gantt__critical-chip">{L.criticalChip}</span>
            ) : null}
          </>
        ),
      },
      {
        id: 'progress',
        header: L.head.progress,
        accessor: (task) => (task.progress === null ? '' : task.progress),
        width: 'xs',
        kind: 'number',
        cell: (task) => (
          <>
            {task.progress === null
              ? L.none
              : `${Math.min(100, Math.max(0, Math.round(task.progress > 1 ? task.progress : task.progress * 100)))} %`}
          </>
        ),
      },
      {
        id: 'remaining',
        header: L.head.remaining,
        accessor: (task) => (task.remaining === null ? '' : task.remaining),
        width: 'xs',
        kind: 'number',
        cell: (task) => <>{task.remaining === null ? L.none : L.days(task.remaining)}</>,
      },
    ],
    [L, byKey, day],
  );

  const messages: TableMessages = L.table.messages;
  const filtering = filter.q.trim() !== '' || filter.filtre !== null || filter.moi;

  if (tasks.length === 0 && schedule.tasks.length === 0)
    return (
      <EmptyState
        icon="calendar"
        title={L.empty.title}
        message={L.empty.message}
        action={{ label: L.empty.overviewAction, href: `/p/${encodeURIComponent(project)}` }}
        headingLevel={2}
      />
    );

  return (
    <div className="ath-planning__table-frame">
      <Table
        label={L.label}
        columns={columns}
        rows={tasks}
        getRowId={(task) => task.key}
        getRowLabel={(task) => task.key}
        messages={messages}
        activeRowId={ticketOf(search)}
        onRowOpen={open}
        empty={<p className="ath-planning__table-empty">{filtering ? L.noMatch : L.emptyRows}</p>}
        footer={
          <div className="ath-planning__table-footer">
            <span>{L.summary(tasks.length)}</span>
            <span className="ath-planning__table-keys">
              <Kbd>J</Kbd> <Kbd>K</Kbd> · <Kbd>{L.keyEnter}</Kbd>
            </span>
          </div>
        }
      />
    </div>
  );
}
