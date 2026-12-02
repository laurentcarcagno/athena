import { useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState, Skeleton, StatePill, StatusPill, type SemanticState } from '@athena/ui-v2';
import { useT } from '../i18n';
import { toneOf } from '../ticket/model';
import { useRiskList, useRiskMatrix } from './use-risques';
import {
  bandCountsOf,
  bandOf,
  cellCountOf,
  MATRIX_PROBABILITIES,
  openBandCountsOf,
  RISK_LEVELS,
  scoreOf,
  type RiskBand,
  type RiskHit,
  type RiskMatrix,
} from './risques-model';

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
 * Le rapport Risques (`/p/:p/rapports/risques`, L50, motif M-Analyse) : la matrice 5 × 5 probabilité × impact des
 * risques ouverts notés (`GET …/risk-matrix`, dérivée de la planche Traçabilité L48 — grille `role="table"`), avec
 * les quatre paliers nommés de l'ADR-0006 § 2.4 et le score écrit dans chaque case, puis le registre
 * (`GET …/search?q=type = risk ORDER BY criticality DESC`, du plus critique au moins critique, comme la v1).
 * Lectures rejouées sur SSE (`ticket`, `resync`), comme le rapport Avancement (L47).
 */
export function RisquesView({ project }: { project: string }) {
  const matrix = useRiskMatrix(project);
  const list = useRiskList(project);
  return (
    <div className="ath-reports__risques">
      <RiskMatrixSection state={matrix.state} reload={matrix.reload} />
      <RiskListSection project={project} state={list.state} reload={list.reload} />
    </div>
  );
}

// — Matrice 5 × 5 ———————————————————————————————————————————————————————————————

function RiskMatrixSection({
  state,
  reload,
}: {
  state: ReturnType<typeof useRiskMatrix>['state'];
  reload: () => void;
}) {
  const t = useT();
  const T = t.reports.risques;
  const L = T.loadError;
  const data = state.status === 'ready' ? state.value : null;
  const counts = useMemo(() => (data ? bandCountsOf(data.cells) : null), [data]);
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-risques-matrix">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-risques-matrix">
          {T.matrix.title}
        </h2>
        {data ? <span className="ath-reports__hint">{T.matrix.summary(data.total)}</span> : null}
      </div>
      {state.status === 'loading' ? (
        <Skeleton label={T.loading} lines={6} />
      ) : state.status === 'error' ? (
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />
      ) : data === null || data.total === 0 ? (
        <p className="ath-reports__empty">
          {T.matrix.empty} {T.matrix.emptyHint}
        </p>
      ) : (
        <RiskMatrixBody data={data} counts={counts!} />
      )}
    </section>
  );
}

function RiskMatrixBody({ data, counts }: { data: RiskMatrix; counts: Record<RiskBand, number> }) {
  const t = useT();
  const T = t.reports.risques;
  const M = T.matrix;
  const bands: RiskBand[] = ['low', 'moderate', 'high', 'critical'];
  return (
    <div className="ath-reports__risk-matrix">
      <ul className="ath-reports__legend" aria-label={M.legendLabel}>
        {bands.map((band) => (
          <li key={band}>
            <span
              className={`ath-reports__swatch ath-reports__swatch--risk-${band}`}
              aria-hidden="true"
            />
            {M.bands[band]}
            <b className="ath-reports__legend-count">{counts[band]}</b>
          </li>
        ))}
      </ul>
      <div className="ath-reports__matrix-scroll">
        <div
          role="table"
          aria-label={M.tableLabel}
          className="ath-reports__matrix ath-reports__risk-grid"
          style={
            {
              '--mx-grid': `max-content repeat(${RISK_LEVELS.length}, var(--ath-size-col-lg))`,
            } as CSSProperties
          }
        >
          <span role="row" className="ath-reports__matrix-row">
            <span role="columnheader" className="ath-reports__matrix-colhead">
              {M.probabilityImpact}
            </span>
            {RISK_LEVELS.map((i) => (
              <span role="columnheader" key={i} className="ath-reports__matrix-colhead">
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
  );
}

function RiskMatrixRow({ probability, data }: { probability: number; data: RiskMatrix }) {
  const t = useT();
  const M = t.reports.risques.matrix;
  return (
    <span role="row" className="ath-reports__matrix-row">
      <span role="rowheader" className="ath-reports__matrix-rowhead">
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
            className={`ath-reports__risk-cell ath-reports__risk-cell--${band}`}
            aria-label={M.cellLabel(probability, i, score, M.bands[band], count)}
          >
            <span className="ath-reports__risk-score">{score}</span>
            {count > 0 ? <b className="ath-reports__risk-count">{count}</b> : null}
          </span>
        );
      })}
    </span>
  );
}

// — Registre ————————————————————————————————————————————————————————————————————

function RiskListSection({
  project,
  state,
  reload,
}: {
  project: string;
  state: ReturnType<typeof useRiskList>['state'];
  reload: () => void;
}) {
  const t = useT();
  const T = t.reports.risques;
  const L = T.loadError;
  const risks = state.status === 'ready' ? state.value : null;
  const counts = useMemo(() => (risks ? openBandCountsOf(risks) : null), [risks]);
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-risques-list">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-risques-list">
          {T.list.title}
        </h2>
        {counts ? (
          <span className="ath-reports__hint">
            {T.list.summary(counts.open, counts.critical, counts.high, counts.moderate, counts.low)}
          </span>
        ) : null}
      </div>
      {state.status === 'loading' ? (
        <Skeleton label={T.loading} lines={5} />
      ) : state.status === 'error' ? (
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />
      ) : risks === null || risks.length === 0 ? (
        <p className="ath-reports__empty">
          {T.list.empty} {T.list.emptyHint}
        </p>
      ) : (
        <div className="ath-reports__table ath-reports__risk-table">
          <table>
            <caption>{T.list.tableCaption(project)}</caption>
            <thead>
              <tr>
                <th scope="col">{T.list.columns.key}</th>
                <th scope="col">{T.list.columns.title}</th>
                <th scope="col">{T.list.columns.category}</th>
                <th scope="col">{T.list.columns.probability}</th>
                <th scope="col">{T.list.columns.impact}</th>
                <th scope="col">{T.list.columns.criticality}</th>
                <th scope="col">{T.list.columns.status}</th>
              </tr>
            </thead>
            <tbody>
              {risks.map((risk) => (
                <RiskRow key={risk.key} project={project} risk={risk} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function RiskRow({ project, risk }: { project: string; risk: RiskHit }) {
  const t = useT();
  const T = t.reports.risques;
  const L = T.list;
  const band = risk.criticality === null ? null : bandOf(risk.criticality);
  return (
    <tr>
      <td>
        <Link className="ath-reports__mono" to={`/p/${enc(project)}/a/${enc(risk.key)}`}>
          {risk.key}
        </Link>
      </td>
      <td>
        <span className="ath-reports__risk-title" title={risk.title}>
          {risk.title}
        </span>
      </td>
      <td>{risk.categoryText}</td>
      <td className="ath-reports__mono">{risk.probability ?? '—'}</td>
      <td className="ath-reports__mono">{risk.impact ?? '—'}</td>
      <td>
        {risk.criticality === null || band === null ? (
          <span className="ath-reports__hint">{L.unscored}</span>
        ) : (
          <span className="ath-reports__risk-criticality">
            <span className="ath-reports__mono">{risk.criticality}</span>{' '}
            <StatePill state={bandStateOf(band)} label={T.matrix.bands[band]} />
          </span>
        )}
      </td>
      <td>
        <StatusPill tone={toneOf(risk.statusColor)} label={risk.statusName} />
      </td>
    </tr>
  );
}
