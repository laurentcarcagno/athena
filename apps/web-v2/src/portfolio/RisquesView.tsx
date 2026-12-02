import { useMemo, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ErrorState,
  KeyChip,
  Skeleton,
  StatePill,
  Table,
  type SemanticState,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import {
  bandCountsOf,
  bandOf,
  cellCountOf,
  MATRIX_PROBABILITIES,
  RISK_LEVELS,
  scoreOf,
  type RiskBand,
  type RiskMatrix,
  type RiskTopEntry,
} from '../reports/risques-model';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { majorRisksOf } from './portfolio-model';
import { PILOTAGE_ROLES, usePortfolioRisks } from './use-portfolio';

const enc = encodeURIComponent;

/** Le palier porté par une pastille d'état (le libellé nommé porte le sens, la couleur l'accompagne). */
function bandStateOf(band: RiskBand): SemanticState {
  switch (band) {
    case 'low':
      return 'validated';
    case 'moderate':
      return 'at-risk';
    default:
      return 'blocking';
  }
}

/**
 * La section Risques du portefeuille (`/portefeuilles/:clé/risques`, L56, maquette « Portefeuille » — le lien
 * « Registre des risques du portefeuille » du panneau de la section Santé) : la **matrice 5 × 5 consolidée**
 * (`GET /v1/portfolios/:clé/risks`, dérivée de la planche Traçabilité comme le rapport Risques L50 — grille
 * `role="table"`, quatre paliers nommés de l'ADR-0006 § 2.4 en légende, score écrit dans chaque case) puis le
 * **registre** des dix risques les plus critiques (clé en lien vers la fiche `/p/:projet/a/:clé`, projet,
 * probabilité, impact, criticité écrite + pastille du palier). Lecture réservée aux rôles de pilotage.
 */
export function RisquesView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const R = t.portfolio.risques;
  const M = t.reports.risques.matrix;
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const risks = usePortfolioRisks(clé, canRead);
  const data = risks.state.status === 'ready' ? risks.state.value : null;
  const majors = data !== null ? majorRisksOf(data).length : 0;

  const columns = useMemo<TableColumn<RiskTopEntry>[]>(
    () => [
      {
        id: 'key',
        header: R.register.columns.key,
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
        header: R.register.columns.project,
        accessor: (r) => r.project,
        width: 'sm',
        cell: (r) => r.project,
      },
      {
        id: 'probability',
        header: R.register.columns.probability,
        accessor: (r) => r.probability,
        kind: 'number',
        width: 'xs',
        cell: (r) => r.probability,
      },
      {
        id: 'impact',
        header: R.register.columns.impact,
        accessor: (r) => r.impact,
        kind: 'number',
        width: 'xs',
        cell: (r) => r.impact,
      },
      {
        id: 'criticality',
        header: R.register.columns.criticality,
        accessor: (r) => r.criticality,
        kind: 'number',
        width: 'md',
        fullText: (r) =>
          `${R.register.criticality(r.criticality, r.probability, r.impact)} — ${M.bands[bandOf(r.criticality)]}`,
        cell: (r) => (
          <span className="ath-portfolio__risk-meta">
            <StatePill
              state={bandStateOf(bandOf(r.criticality))}
              label={M.bands[bandOf(r.criticality)]}
            />
            {R.register.criticality(r.criticality, r.probability, r.impact)}
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés seuls
    [R, M],
  );
  const messages: TableMessages = R.register.messages;

  return (
    <div className="ath-portfolio__risques">
      {risks.state.status === 'loading' ? (
        <Skeleton label={R.loading} lines={6} />
      ) : risks.state.status === 'error' ? (
        <ErrorState
          title={R.loadError.title}
          retry={{ label: R.loadError.retry, onPress: risks.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{R.reserved}</p>
      ) : (
        <>
          <p className="ath-portfolio__subtitle">{R.subtitle(data.total, majors)}</p>
          <RiskMatrixBody data={data} />
          <section
            className="ath-portfolio__section"
            aria-labelledby="ath-portfolio-risques-register"
          >
            <h3 className="ath-portfolio__panel-title" id="ath-portfolio-risques-register">
              {R.register.title}
            </h3>
            <div className="ath-portfolio__table-frame">
              <Table
                label={R.register.label(name || clé)}
                columns={columns}
                rows={data.top}
                getRowId={(r) => r.key}
                getRowLabel={(r) => R.register.rowLabel(r.key)}
                messages={messages}
                variant="rich"
                onRowOpen={(r) => navigate(`/p/${enc(r.project)}/a/${enc(r.key)}`)}
                empty={<p>{R.register.empty}</p>}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** La matrice 5 × 5 consolidée : mêmes libellés que le rapport Risques (L50), classes du portefeuille. */
function RiskMatrixBody({ data }: { data: RiskMatrix }) {
  const t = useT();
  const M = t.reports.risques.matrix;
  const counts = useMemo(() => bandCountsOf(data.cells), [data]);
  const bands: RiskBand[] = ['low', 'moderate', 'high', 'critical'];
  return (
    <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-risques-matrix">
      <h3 className="ath-portfolio__panel-title" id="ath-portfolio-risques-matrix">
        {M.title}
      </h3>
      {data.total === 0 ? (
        <p className="ath-portfolio__panel-note">
          {M.empty} {M.emptyHint}
        </p>
      ) : (
        <div className="ath-portfolio__risk-matrix">
          <ul className="ath-portfolio__legend" aria-label={M.legendLabel}>
            {bands.map((band) => (
              <li key={band}>
                <span
                  className={`ath-portfolio__swatch ath-portfolio__swatch--risk-${band}`}
                  aria-hidden="true"
                />
                {M.bands[band]}
                <b className="ath-portfolio__legend-count">{counts[band]}</b>
              </li>
            ))}
          </ul>
          <div className="ath-portfolio__matrix-scroll">
            <div
              role="table"
              aria-label={M.tableLabel}
              className="ath-portfolio__matrix ath-portfolio__risk-grid"
              style={
                {
                  '--mx-grid': `max-content repeat(${RISK_LEVELS.length}, var(--ath-size-col-lg))`,
                } as CSSProperties
              }
            >
              <span role="row" className="ath-portfolio__matrix-row">
                <span role="columnheader" className="ath-portfolio__matrix-colhead">
                  {M.probabilityImpact}
                </span>
                {RISK_LEVELS.map((i) => (
                  <span role="columnheader" key={i} className="ath-portfolio__matrix-colhead">
                    {M.impact} {i}
                  </span>
                ))}
              </span>
              {MATRIX_PROBABILITIES.map((p) => (
                <RiskMatrixRow key={p} probability={p} data={data} />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function RiskMatrixRow({ probability, data }: { probability: number; data: RiskMatrix }) {
  const t = useT();
  const M = t.reports.risques.matrix;
  return (
    <span role="row" className="ath-portfolio__matrix-row">
      <span role="rowheader" className="ath-portfolio__matrix-rowhead">
        {M.probability} {probability}
      </span>
      {RISK_LEVELS.map((i) => {
        const score = scoreOf(probability, i);
        const band = bandOf(score);
        const count = cellCountOf(data, probability, i);
        return (
          <span
            key={i}
            role="cell"
            className={`ath-portfolio__risk-cell ath-portfolio__risk-cell--${band}`}
            aria-label={M.cellLabel(probability, i, score, M.bands[band], count)}
          >
            <span className="ath-portfolio__risk-score">{score}</span>
            {count > 0 ? <b className="ath-portfolio__risk-count">{count}</b> : null}
          </span>
        );
      })}
    </span>
  );
}
