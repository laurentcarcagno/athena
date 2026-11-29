import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, EmptyState, ErrorState, KeyChip, Skeleton, StatusPill } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { formatDay } from '../ticket/format';
import { toneOf } from '../ticket/model';
import '../board/board.css';
import {
  boardColumnsOf,
  filterScheduleOf,
  type GanttSchedule,
  type GanttTask,
} from './gantt-model';
import { filterStateOf, todayIso } from './planning-model';
import { useSchedule } from './use-gantt';

/**
 * Vue Board du planning (`/p/:p/planning?vue=board`, lot L46, motif M-Temps) : le même périmètre que le Gantt et la
 * Liste — les tâches de `GET …/schedule`, filtrées par l'adresse (`?q=`, `?filtre=`, `?moi=1`) — en colonnes par
 * catégorie de statut (à faire, en cours, terminé). Lecture seule : un changement de statut passe par la fiche du
 * ticket ou par le Board du projet ; une carte ouvre le ticket dans le tiroir (`?ticket=`, séquence `J`/`K`).
 */
export function PlanningBoardView({ project }: { project: string }) {
  const t = useT();
  const B = t.planning.board;
  const schedule = useSchedule(project, null);
  if (schedule.state.status === 'loading') return <Skeleton label={B.loading} lines={6} />;
  if (schedule.state.status !== 'ready')
    return (
      <ErrorState
        title={B.loadError.title}
        retry={{ label: B.loadError.retry, onPress: schedule.reload }}
        headingLevel={2}
      />
    );
  return <BoardReady project={project} schedule={schedule.state.value} />;
}

/** Le board prêt : colonnes par catégorie de statut, cartes des tâches planifiées retenues par les filtres. */
function BoardReady({ project, schedule }: { project: string; schedule: GanttSchedule }) {
  const t = useT();
  const B = t.planning.board;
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
  const columns = useMemo(() => boardColumnsOf(shown.tasks), [shown]);
  const keys = useMemo(() => columns.flatMap((c) => c.tasks.map((task) => task.key)), [columns]);
  useTicketSequence(keys.length > 0 ? keys : null);
  const open = useCallback(
    (key: string) => navigate({ search: searchWith(search, key) }),
    [search, navigate],
  );
  const day = useCallback((iso: string) => formatDay(iso, locale), [locale]);
  const anyScheduled = schedule.tasks.some((task) => task.scheduled && !task.summary);

  if (!anyScheduled)
    return (
      <EmptyState
        icon="calendar"
        title={B.empty.title}
        message={B.empty.message}
        action={{ label: B.empty.overviewAction, href: `/p/${encodeURIComponent(project)}` }}
        headingLevel={2}
      />
    );
  if (columns.length === 0)
    return (
      <p role="status" className="ath-page__lead">
        {B.noMatch}
      </p>
    );

  return (
    <div className="ath-board" role="region" aria-label={B.label}>
      <div className="ath-board__grid" role="group" aria-label={B.gridLabel}>
        {columns.map((column) => (
          <section
            key={column.category}
            aria-label={B.column(columnLabelOf(B, column.category), column.tasks.length)}
            className="ath-board__column"
          >
            <header className="ath-board__column-head">
              <b className="ath-board__column-name">{columnLabelOf(B, column.category)}</b>
              <span className="ath-board__count">{column.tasks.length}</span>
            </header>
            <div className="ath-board__cards">
              {column.tasks.length === 0 ? (
                <p className="ath-board__column-empty">{B.columnEmpty}</p>
              ) : null}
              {column.tasks.map((task) => (
                <BoardCard key={task.key} task={task} day={day} onOpen={open} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Le libellé d'une colonne : la catégorie nommée dans le dictionnaire, sinon la catégorie telle quelle. */
function columnLabelOf(B: { categories: Record<string, string> }, category: string): string {
  return B.categories[category] ?? category;
}

/** Une carte du board du planning : clé, titre (ouvre le tiroir), statut, dates et avancement. */
function BoardCard({
  task,
  day,
  onOpen,
}: {
  task: GanttTask;
  day: (iso: string) => string;
  onOpen: (key: string) => void;
}) {
  const t = useT();
  const B = t.planning.board;
  const dates =
    task.milestone && task.plannedEnd
      ? B.at(day(task.plannedEnd))
      : task.scheduled && task.plannedStart && task.plannedEnd
        ? B.dates(day(task.plannedStart), day(task.plannedEnd))
        : B.notScheduled;
  const pct =
    task.progress === null
      ? null
      : Math.min(
          100,
          Math.max(0, Math.round(task.progress > 1 ? task.progress : task.progress * 100)),
        );
  return (
    <article className="ath-board-card">
      <div className="ath-board-card__top">
        <KeyChip variant="plain" quiet size="sm">
          {task.key}
        </KeyChip>
        {task.critical ? <span className="ath-gantt__critical-chip">{B.criticalChip}</span> : null}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ath-board-card__title"
        onPress={() => onOpen(task.key)}
        aria-label={B.cardOpen(task.key, task.title)}
      >
        {task.title === task.key ? task.key : task.title}
      </Button>
      <div className="ath-board-card__chips">
        <StatusPill tone={toneOf(task.status.color)} label={task.status.name} />
        <span className="ath-board__chip">{dates}</span>
        {pct !== null ? <span className="ath-board__chip">{B.progress(pct)}</span> : null}
      </div>
    </article>
  );
}
