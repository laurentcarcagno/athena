import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ErrorState,
  KeyChip,
  Skeleton,
  Table,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { actionTotalsOf, type ActionEntry, type ActionSummary } from './portfolio-model';
import { PILOTAGE_ROLES, useActions } from './use-portfolio';

const enc = encodeURIComponent;

/**
 * La section Actions du portefeuille (`/portefeuilles/:clé/actions`, L56) : le suivi des actions (tickets de
 * type « action ») lu par `GET /v1/portfolios/:clé/actions` — le tableau par projet (ouvertes, en retard,
 * closes, ligne ouvrant le projet) puis la liste des **retards** (échéance dépassée : clé en lien vers la fiche
 * `/p/:projet/a/:clé`, projet, échéance, assignée à). Lecture réservée aux rôles de pilotage.
 */
export function ActionsView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const A = t.portfolio.actionTracking;
  const locale = useLocale();
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const actions = useActions(clé, canRead);
  const data = actions.state.status === 'ready' ? actions.state.value : null;
  const day = (iso: string) => formatDay(iso, locale);

  const summaryColumns = useMemo<TableColumn<ActionSummary>[]>(
    () => [
      {
        id: 'project',
        header: A.summary.columns.project,
        accessor: (r) => r.project,
        width: 'grow',
        cell: (r) => (
          <span className="ath-portfolio__cell-inline">
            <KeyChip variant="boxed" size="sm">
              {r.project}
            </KeyChip>
          </span>
        ),
      },
      {
        id: 'open',
        header: A.summary.columns.open,
        accessor: (r) => r.open,
        kind: 'number',
        width: 'sm',
        cell: (r) => r.open,
      },
      {
        id: 'late',
        header: A.summary.columns.late,
        accessor: (r) => r.late,
        kind: 'number',
        width: 'sm',
        cell: (r) => r.late,
      },
      {
        id: 'closed',
        header: A.summary.columns.closed,
        accessor: (r) => r.closed,
        kind: 'number',
        width: 'sm',
        cell: (r) => r.closed,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés seuls
    [A],
  );

  const overdueColumns = useMemo<TableColumn<ActionEntry>[]>(
    () => [
      {
        id: 'key',
        header: A.overdue.columns.key,
        accessor: (r) => r.key,
        width: 'md',
        cell: (r) => (
          <Link className="ath-portfolio__risk-key" to={`/p/${enc(r.project)}/a/${enc(r.key)}`}>
            <KeyChip variant="boxed" size="sm">
              {r.key}
            </KeyChip>
          </Link>
        ),
      },
      {
        id: 'project',
        header: A.overdue.columns.project,
        accessor: (r) => r.project,
        width: 'sm',
        cell: (r) => r.project,
      },
      {
        id: 'due',
        header: A.overdue.columns.due,
        accessor: (r) => r.due,
        width: 'md',
        cell: (r) => (r.due !== '' ? day(r.due) : A.overdue.none),
      },
      {
        id: 'assignee',
        header: A.overdue.columns.assignee,
        accessor: (r) => r.assignee ?? '',
        width: 'md',
        cell: (r) => r.assignee ?? A.overdue.none,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [A, locale],
  );

  const summaryMessages: TableMessages = A.summary.messages;
  const overdueMessages: TableMessages = A.overdue.messages;
  const totals = data !== null ? actionTotalsOf(data) : null;

  return (
    <div className="ath-portfolio__actions">
      {actions.state.status === 'loading' ? (
        <Skeleton label={A.loading} lines={6} />
      ) : actions.state.status === 'error' ? (
        <ErrorState
          title={A.loadError.title}
          retry={{ label: A.loadError.retry, onPress: actions.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{A.reserved}</p>
      ) : (
        <>
          {totals !== null ? (
            <p className="ath-portfolio__subtitle">
              {A.subtitle(totals.open, totals.late, totals.closed)}
            </p>
          ) : null}
          <section
            className="ath-portfolio__section"
            aria-labelledby="ath-portfolio-actions-summary"
          >
            <h3 className="ath-portfolio__panel-title" id="ath-portfolio-actions-summary">
              {A.summary.title}
            </h3>
            <div className="ath-portfolio__table-frame">
              <Table
                label={A.summary.label(name || clé)}
                columns={summaryColumns}
                rows={data.projects}
                getRowId={(r) => r.project}
                getRowLabel={(r) => A.summary.rowLabel(r.project)}
                messages={summaryMessages}
                variant="rich"
                onRowOpen={(r) => navigate(`/p/${enc(r.project)}`)}
                empty={<p>{A.summary.empty}</p>}
              />
            </div>
          </section>
          <section
            className="ath-portfolio__section"
            aria-labelledby="ath-portfolio-actions-overdue"
          >
            <h3 className="ath-portfolio__panel-title" id="ath-portfolio-actions-overdue">
              {A.overdue.title}
            </h3>
            <div className="ath-portfolio__table-frame">
              <Table
                label={A.overdue.label(name || clé)}
                columns={overdueColumns}
                rows={data.overdue}
                getRowId={(r) => r.key}
                getRowLabel={(r) => A.overdue.rowLabel(r.key)}
                messages={overdueMessages}
                variant="rich"
                onRowOpen={(r) => navigate(`/p/${enc(r.project)}/a/${enc(r.key)}`)}
                empty={<p>{A.overdue.empty}</p>}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
