import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ErrorState,
  KeyChip,
  Skeleton,
  StatePill,
  Table,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { type GateRow, type PhaseDecision } from './portfolio-model';
import { PILOTAGE_ROLES, useGates } from './use-portfolio';

const enc = encodeURIComponent;

/** La teinte d'une décision de gate : go valide, go avec réserves à risque, no-go bloquant. */
const DECISION_TONE: Record<PhaseDecision, 'validated' | 'at-risk' | 'blocking'> = {
  go: 'validated',
  go_with_reserves: 'at-risk',
  no_go: 'blocking',
};

/**
 * La section Gates du portefeuille (`/portefeuilles/:clé/gates`, L54) : le tableau de passage lu par
 * `GET /v1/portfolios/:clé/gates` — pour chaque projet à gabarit, la gate en cours (phase et revue), la revue
 * prévue ou tenue, la décision et l'état des critères (remplis, à confirmer, restants automatiques), et si le
 * passage est possible. Lecture réservée aux rôles de pilotage.
 */
export function GatesView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const G = t.portfolio.gates;
  const locale = useLocale();
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const gates = useGates(clé, canRead);
  const data = gates.state.status === 'ready' ? gates.state.value : null;
  const day = (iso: string) => formatDay(iso, locale);

  const columns = useMemo<TableColumn<GateRow>[]>(
    () => [
      {
        id: 'project',
        header: G.table.columns.project,
        accessor: (r) => r.name,
        fullText: (r) => `${r.project} ${r.name}`,
        width: 'grow',
        cell: (r) => (
          <span className="ath-portfolio__cell-inline">
            <KeyChip variant="boxed" size="sm">
              {r.project}
            </KeyChip>
            <span className="ath-portfolio__cell-text">{r.name}</span>
          </span>
        ),
      },
      {
        id: 'gate',
        header: G.table.columns.gate,
        accessor: (r) => G.table.gateLabel(r.phaseName, r.review),
        width: 'md',
        cell: (r) => G.table.gateLabel(r.phaseName, r.review),
      },
      {
        id: 'reviewPlanned',
        header: G.table.columns.reviewPlanned,
        accessor: (r) => r.reviewPlannedOn ?? '',
        width: 'md',
        cell: (r) => (r.reviewPlannedOn !== null ? day(r.reviewPlannedOn) : G.table.none),
      },
      {
        id: 'reviewHeld',
        header: G.table.columns.reviewHeld,
        accessor: (r) => r.reviewHeldOn ?? '',
        width: 'md',
        cell: (r) => (r.reviewHeldOn !== null ? day(r.reviewHeldOn) : G.table.none),
      },
      {
        id: 'decision',
        header: G.table.columns.decision,
        accessor: (r) => (r.decision !== null ? G.table.decisions[r.decision] : ''),
        width: 'sm',
        cell: (r) =>
          r.decision !== null ? (
            <StatePill state={DECISION_TONE[r.decision]} label={G.table.decisions[r.decision]} />
          ) : (
            G.table.none
          ),
      },
      {
        id: 'criteria',
        header: G.table.columns.criteria,
        accessor: (r) => r.criteria.met,
        kind: 'number',
        width: 'md',
        fullText: (r) =>
          [
            G.table.criteria.met(r.criteria.met, r.criteria.total),
            G.table.criteria.manual(r.criteria.manualPending),
            G.table.criteria.automatic(r.criteria.automaticRemaining),
          ]
            .filter(Boolean)
            .join(' · '),
        cell: (r) => (
          <span className="ath-portfolio__criteria">
            {[
              G.table.criteria.met(r.criteria.met, r.criteria.total),
              G.table.criteria.manual(r.criteria.manualPending),
              G.table.criteria.automatic(r.criteria.automaticRemaining),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        ),
      },
      {
        id: 'passage',
        header: G.table.columns.passage,
        accessor: (r) => (r.canAdvance ? G.table.passage.yes : G.table.passage.no),
        width: 'sm',
        cell: (r) => (
          <StatePill
            state={r.canAdvance ? 'validated' : 'at-risk'}
            label={r.canAdvance ? G.table.passage.yes : G.table.passage.no}
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [G, locale],
  );
  const messages: TableMessages = G.table.messages;

  return (
    <div className="ath-portfolio__gates">
      {gates.state.status === 'loading' ? (
        <Skeleton label={G.loading} lines={5} />
      ) : gates.state.status === 'error' ? (
        <ErrorState
          title={G.loadError.title}
          retry={{ label: G.loadError.retry, onPress: gates.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{G.reserved}</p>
      ) : (
        <>
          <p className="ath-portfolio__subtitle">{G.subtitle(data.rows.length)}</p>
          <div className="ath-portfolio__table-frame">
            <Table
              label={G.table.label(name || clé)}
              columns={columns}
              rows={data.rows}
              getRowId={(r) => r.project}
              getRowLabel={(r) => G.table.rowLabel(r.project)}
              messages={messages}
              variant="rich"
              onRowOpen={(r) => navigate(`/p/${enc(r.project)}`)}
              empty={<p>{G.empty}</p>}
            />
          </div>
        </>
      )}
    </div>
  );
}
