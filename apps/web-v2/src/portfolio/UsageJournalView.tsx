import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ErrorState,
  Select,
  Skeleton,
  Table,
  type SelectOption,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import {
  USAGE_DAYS,
  USAGE_DEFAULT_DAYS,
  joursOf,
  usageChartGeometry,
  usageTotalsOf,
  withParam,
  type UsageRowView,
} from './portfolio-model';
import { WRITE_ROLES, useUsageReport } from './use-portfolio';

/**
 * L'onglet Journal d'usage de la page Portefeuilles (`/portefeuilles?onglet=journal-usage`, L58, module
 * `ppm.portfolios`) : `GET /v1/portfolios/usage?days=…` — les compteurs quotidiens d'accès aux routes de
 * portefeuille, agrégés par jour, rôle et route, sans identité ni contenu (KPI 6). La fenêtre se lit dans
 * l'adresse (`?jours=7|30|90|365`, 30 par défaut). Rendu : la synthèse (total et accès par route), un
 * **graphique SVG maison** des accès par jour (D-43) et le tableau détaillé. Réservé à admin et pmo.
 */
export function UsageJournalView() {
  const t = useT();
  const J = t.portfolios.journal;
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, WRITE_ROLES); // admin, pmo (urls.md)
  const jours = joursOf(location.search);
  const usage = useUsageReport(jours, canRead);
  const rows = usage.state.status === 'ready' ? usage.state.value : null;
  const totals = useMemo(() => (rows !== null ? usageTotalsOf(rows) : null), [rows]);
  const chart = useMemo(() => (rows !== null ? usageChartGeometry(rows) : null), [rows]);

  const windowOptions: SelectOption[] = useMemo(
    () =>
      USAGE_DAYS.map((d) => ({
        id: String(d),
        label: J.window.options[d as keyof typeof J.window.options] ?? J.window.days(d),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés seuls
    [J],
  );

  const columns = useMemo<TableColumn<UsageRowView>[]>(
    () => [
      {
        id: 'day',
        header: J.table.columns.day,
        accessor: (r) => r.day,
        width: 'sm',
        cell: (r) => <span className="ath-portfolio__lane-key">{r.day}</span>,
      },
      {
        id: 'role',
        header: J.table.columns.role,
        accessor: (r) => J.roles[r.role],
        width: 'sm',
        cell: (r) => J.roles[r.role],
      },
      {
        id: 'route',
        header: J.table.columns.route,
        accessor: (r) => J.routes[r.route],
        width: 'md',
        cell: (r) => J.routes[r.route],
      },
      {
        id: 'hits',
        header: J.table.columns.hits,
        accessor: (r) => r.hits,
        kind: 'number',
        width: 'xs',
        cell: (r) => r.hits,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés seuls
    [J],
  );

  return (
    <section className="ath-portfolio__section" aria-labelledby="ath-portfolios-journal">
      <h2 className="ath-portfolio__section-title" id="ath-portfolios-journal">
        {t.portfolios.journalUsage}
      </h2>
      <div className="ath-portfolio__head">
        {totals !== null ? (
          <p className="ath-portfolio__subtitle">{J.subtitle(totals.total, jours)}</p>
        ) : null}
        <div className="ath-portfolio__filters">
          <Select
            label={J.window.label}
            className="ath-portfolio__select"
            options={windowOptions}
            value={String(jours)}
            onChange={(v) =>
              navigate(
                `${location.pathname}${withParam(location.search, 'jours', v === String(USAGE_DEFAULT_DAYS) ? null : v)}`,
                { replace: true },
              )
            }
          />
        </div>
      </div>
      {usage.state.status === 'loading' ? (
        <Skeleton label={J.loading} lines={6} />
      ) : usage.state.status === 'error' ? (
        <ErrorState
          title={J.loadError.title}
          retry={{ label: J.loadError.retry, onPress: usage.reload }}
          headingLevel={3}
        />
      ) : !canRead || rows === null ? (
        <p className="ath-portfolio__panel-note">{J.reserved}</p>
      ) : (
        <>
          {totals !== null && totals.total > 0 ? (
            <div className="ath-portfolio__panel">
              <h3 className="ath-portfolio__panel-title">{J.routesTitle}</h3>
              <span className="ath-portfolio__cell-inline">
                {(Object.entries(totals.byRoute) as [keyof typeof totals.byRoute, number][]).map(
                  ([route, hits]) =>
                    hits > 0 ? (
                      <span key={route} className="ath-portfolio__cell-inline">
                        <span className="ath-portfolio__note">{J.routes[route]}</span>
                        <b className="ath-portfolio__criteria">{hits}</b>
                      </span>
                    ) : null,
                )}
              </span>
            </div>
          ) : null}
          {chart !== null && chart.bars.length > 0 ? (
            <section
              className="ath-portfolio__section"
              aria-labelledby="ath-portfolios-journal-chart"
            >
              <h3 className="ath-portfolio__panel-title" id="ath-portfolios-journal-chart">
                {J.chart.title(jours)}
              </h3>
              <div className="ath-portfolio__chart">
                <svg
                  className="ath-portfolio__svg"
                  viewBox={`0 0 ${chart.width} ${chart.height}`}
                  role="img"
                  aria-label={J.chart.label(jours)}
                >
                  <line
                    className="ath-portfolio__grid"
                    x1={chart.pad}
                    y1={chart.height - chart.pad}
                    x2={chart.width - chart.pad}
                    y2={chart.height - chart.pad}
                  />
                  {chart.bars.map((b) => (
                    <g key={b.day}>
                      <rect
                        className="ath-portfolio__bar ath-portfolio__bar--score"
                        x={b.x}
                        y={b.y}
                        width={b.w}
                        height={b.h}
                        rx={1}
                      >
                        <title>{J.chart.barLabel(b.day, b.hits)}</title>
                      </rect>
                      <text
                        className="ath-portfolio__lane-key"
                        x={b.x + b.w / 2}
                        y={chart.height - chart.pad + 12}
                        textAnchor="middle"
                        fontSize={9}
                      >
                        {b.day.slice(5)}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </section>
          ) : null}
          <div className="ath-portfolio__table-frame">
            <Table
              label={J.table.label(jours)}
              columns={columns}
              rows={rows}
              getRowId={(r) => `${r.day}|${r.role}|${r.route}`}
              getRowLabel={(r) => J.table.rowLabel(r.day, J.roles[r.role], J.routes[r.route])}
              messages={J.table.messages as TableMessages}
              variant="rich"
              empty={<p>{J.table.empty}</p>}
            />
          </div>
          <p className="ath-portfolio__panel-note">{J.note}</p>
        </>
      )}
    </section>
  );
}
