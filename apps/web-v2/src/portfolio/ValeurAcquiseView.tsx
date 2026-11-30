import { useMemo } from 'react';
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
import { useLocale, useT } from '../i18n';
import { euroOf } from '../dashboard/widget-model';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { evChartGeometry, type EarnedValueRowView, type EvQuadrant } from './portfolio-model';
import { EV_ROLES, useEarnedValue, useDemandModule } from './use-portfolio';

const enc = encodeURIComponent;

/** La teinte du quadrant de lecture (le libellé nommé porte le sens, la couleur l'accompagne). */
const QUADRANT_TONE: Record<EvQuadrant, SemanticState> = {
  on_track: 'validated',
  late_under_budget: 'at-risk',
  early_over_budget: 'suspect',
  late_over_budget: 'blocking',
  unknown: 'in-progress',
};

/**
 * La section Valeur acquise du portefeuille (`/portefeuilles/:clé/valeur-acquise`, L57, module `ppm.demand`) :
 * `GET /v1/portfolios/:clé/earned-value` — par projet en exécution : BAC, VP, VA, CR (en euros), CPI, SPI et le
 * **quadrant de lecture** en pastille nommée, plus le nuage CPI × SPI en SVG maison (D-43, références à 1).
 * Lecture réservée à admin, pmo, director et finance (les rôles de l'API). Module inactif : la note du module.
 */
export function ValeurAcquiseView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const V = t.portfolio.valeurAcquise;
  const locale = useLocale();
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, EV_ROLES);
  const demandOn = useDemandModule();
  const ev = useEarnedValue(clé, canRead, demandOn);
  const data = ev.state.status === 'ready' ? ev.state.value : null;
  const euros = (n: number) => euroOf(n, locale);

  const columns = useMemo<TableColumn<EarnedValueRowView>[]>(
    () => [
      {
        id: 'project',
        header: V.table.columns.project,
        accessor: (r) => r.project,
        width: 'grow',
        cell: (r) => (
          <span className="ath-portfolio__cell-inline">
            <Link className="ath-portfolio__risk-key" to={`/p/${enc(r.project)}`}>
              <KeyChip variant="boxed" size="sm">
                {r.project}
              </KeyChip>
            </Link>
            <span className="ath-portfolio__cell-text">{r.name}</span>
          </span>
        ),
      },
      {
        id: 'bac',
        header: V.table.columns.bac,
        accessor: (r) => r.bac,
        kind: 'number',
        width: 'sm',
        cell: (r) => euros(r.bac),
      },
      {
        id: 'pv',
        header: V.table.columns.pv,
        accessor: (r) => r.pv,
        kind: 'number',
        width: 'sm',
        cell: (r) => euros(r.pv),
      },
      {
        id: 'ev',
        header: V.table.columns.ev,
        accessor: (r) => r.ev,
        kind: 'number',
        width: 'sm',
        cell: (r) => euros(r.ev),
      },
      {
        id: 'ac',
        header: V.table.columns.ac,
        accessor: (r) => r.ac,
        kind: 'number',
        width: 'sm',
        cell: (r) => euros(r.ac),
      },
      {
        id: 'cpi',
        header: V.table.columns.cpi,
        accessor: (r) => r.cpi ?? -1,
        kind: 'number',
        width: 'xs',
        cell: (r) => (r.cpi !== null ? r.cpi : V.table.none),
      },
      {
        id: 'spi',
        header: V.table.columns.spi,
        accessor: (r) => r.spi ?? -1,
        kind: 'number',
        width: 'xs',
        cell: (r) => (r.spi !== null ? r.spi : V.table.none),
      },
      {
        id: 'quadrant',
        header: V.table.columns.quadrant,
        accessor: (r) => V.quadrants[r.quadrant],
        width: 'md',
        cell: (r) => (
          <StatePill state={QUADRANT_TONE[r.quadrant]} label={V.quadrants[r.quadrant]} />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [V, locale],
  );

  return (
    <div className="ath-portfolio__valeur-acquise">
      {data !== null ? <p className="ath-portfolio__subtitle">{V.subtitle(data.length)}</p> : null}
      {ev.state.status === 'loading' ? (
        <Skeleton label={V.loading} lines={5} />
      ) : ev.state.status === 'error' ? (
        <ErrorState
          title={V.loadError.title}
          retry={{ label: V.loadError.retry, onPress: ev.reload }}
          headingLevel={3}
        />
      ) : ev.state.status === 'off' ? (
        <p className="ath-portfolio__panel-note">
          {t.portfolio.demandOff.title} {t.portfolio.demandOff.hint}
        </p>
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{V.reserved}</p>
      ) : (
        <>
          <div className="ath-portfolio__table-frame">
            <Table
              label={V.table.label(name || clé)}
              columns={columns}
              rows={data}
              getRowId={(r) => r.project}
              getRowLabel={(r) => V.table.rowLabel(r.project)}
              messages={V.table.messages as TableMessages}
              variant="rich"
              onRowOpen={(r) => navigate(`/p/${enc(r.project)}`)}
              empty={<p>{V.table.empty}</p>}
            />
          </div>
          <EvChart rows={data} />
          <p className="ath-portfolio__panel-note">{V.note}</p>
        </>
      )}
    </div>
  );
}

/** Le nuage CPI × SPI (SVG maison, D-43) : axes de 0 à 2, lignes de référence à 1, un point par projet. */
function EvChart({ rows }: { rows: EarnedValueRowView[] }) {
  const t = useT();
  const C = t.portfolio.valeurAcquise.chart;
  const geo = useMemo(() => evChartGeometry(rows), [rows]);
  if (geo.points.length === 0) return null;
  const { width, height, pad, xOf, yOf } = geo;
  return (
    <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-ev-chart">
      <h3 className="ath-portfolio__panel-title" id="ath-portfolio-ev-chart">
        {C.title}
      </h3>
      <div className="ath-portfolio__chart">
        <svg
          className="ath-portfolio__svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={C.label}
        >
          <line
            className="ath-portfolio__grid"
            x1={pad}
            y1={height - pad}
            x2={width - pad}
            y2={height - pad}
          />
          <line className="ath-portfolio__grid" x1={pad} y1={pad} x2={pad} y2={height - pad} />
          <line
            className="ath-portfolio__today"
            x1={xOf(1)}
            y1={pad}
            x2={xOf(1)}
            y2={height - pad}
          />
          <line
            className="ath-portfolio__today"
            x1={pad}
            y1={yOf(1)}
            x2={width - pad}
            y2={yOf(1)}
          />
          <text className="ath-portfolio__axis" x={xOf(1) + 3} y={pad + 10}>
            {C.cpi} · {C.ref}
          </text>
          <text className="ath-portfolio__axis" x={pad + 3} y={yOf(1) - 4}>
            {C.spi} · {C.ref}
          </text>
          <text className="ath-portfolio__axis" x={2} y={height - pad + 3}>
            0
          </text>
          <text className="ath-portfolio__axis" x={width - pad - 12} y={height - pad + 3}>
            2
          </text>
          <text className="ath-portfolio__axis" x={2} y={pad + 3}>
            2
          </text>
          {geo.points.map((p) => (
            <g key={p.project}>
              <circle
                className={`ath-portfolio__ev-point ath-portfolio__ev-point--${p.quadrant}`}
                cx={p.x}
                cy={p.y}
                r={5}
              >
                <title>
                  {C.pointLabel(
                    p.project,
                    rows.find((r) => r.project === p.project)?.cpi ?? 0,
                    rows.find((r) => r.project === p.project)?.spi ?? 0,
                  )}
                </title>
              </circle>
              <text className="ath-portfolio__lane-key" x={p.x + 8} y={p.y + 3} fontSize={9}>
                {p.project}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}
