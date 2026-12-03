import { useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  Icon,
  KeyChip,
  Skeleton,
  StatePill,
  Table,
  ToggleButton,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { euroOf } from '../dashboard/widget-model';
import { formatDay } from '../ticket/format';
import { bandOf } from '../reports/risques-model';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import {
  filterOf,
  HEALTH_RANK,
  HEALTH_TONE,
  majorsByProjectOf,
  majorRisksOf,
  rowsOf,
  trendOf,
  type HealthFilter,
  type HealthRow,
  type PreviousSnapshot,
} from './portfolio-model';
import {
  useAlerts,
  useHealthTable,
  usePortfolioRisks,
  useTrend,
  WRITE_ROLES,
} from './use-portfolio';
import { SanteActions } from './SanteActions';
import { PortfolioProjectsDialog } from './PortfolioProjectsDialog';
import { PROJECT_ROLES } from './use-portfolio-admin';

const enc = encodeURIComponent;

/** Les rôles qui lisent le centre d'alertes et les risques consolidés d'un portefeuille (`GET …/alerts`, `…/risks`). */
const PILOTAGE_ROLES = ['admin', 'pm', 'pmo', 'director'] as const;

/**
 * La section Santé du portefeuille (`/portefeuilles/:clé`, L53, maquette « Portefeuille ») : le tableau des
 * projets (`GET …/health` — santé forcée avec sa note, phase, prochaine revue, risque maximal), la flèche de
 * tendance comparée à l'instantané précédent (`GET …/trend`), les filtres « Tous les projets » / « À risque »
 * dans l'adresse (`?sante=risque`), et le panneau latéral : alertes (`GET …/alerts`) et risques majeurs
 * (`GET …/risks`, palier élevé ou critique, ADR-0006 § 2.4). En L55, les actions de la maquette pour les rôles
 * qui écrivent (admin, pmo) : « Figer un instantané » et « Préparer la revue ». Le tableau est la liste virtualisée
 * (D-23) : la phase I se teste à 300 projets.
 */
export function SanteView({ clé }: { clé: string }) {
  const t = useT();
  const S = t.portfolio.sante;
  const locale = useLocale();
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();

  const health = useHealthTable(clé);
  const trend = useTrend(clé);
  const canReadPanels = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);
  const canManageProjects = hasAny(shell.roles, PROJECT_ROLES);
  const [managing, setManaging] = useState(false);
  const alerts = useAlerts(clé, canReadPanels);
  const risks = usePortfolioRisks(clé, canReadPanels);

  const filter = filterOf(location.search);
  const setFilter = (next: HealthFilter) => {
    const params = new URLSearchParams(location.search);
    if (next === 'atRisk') params.set('sante', 'risque');
    else params.delete('sante');
    const search = params.toString();
    navigate(`${location.pathname}${search ? `?${search}` : ''}`, { replace: true });
  };

  const data = health.state.status === 'ready' ? health.state.value : null;
  // « Gérer les projets » (L79) reste ouvert pendant la relecture qui suit une écriture : il garde la dernière lecture.
  const lastData = useRef(data);
  if (data !== null) lastData.current = data;
  const managed = lastData.current;
  const rows = data !== null ? rowsOf(data.rows, filter) : [];
  const previous = trend.state.status === 'ready' ? trend.state.value.previous : null;
  const risksValue = risks.state.status === 'ready' ? risks.state.value : null;
  const majors = risksValue !== null ? majorsByProjectOf(risksValue) : null;
  const majorsList = risksValue !== null ? majorRisksOf(risksValue) : null;

  const date = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
    [locale],
  );
  const day = (iso: string) => formatDay(iso, locale);

  const columns = useMemo<TableColumn<HealthRow>[]>(
    () => [
      {
        id: 'project',
        header: S.table.columns.project,
        accessor: (row) => row.name,
        fullText: (row) => `${row.key} ${row.name}`,
        width: 'grow',
        cell: (row) => (
          <span className="ath-portfolio__cell-inline">
            <KeyChip variant="boxed" size="sm">
              {row.key}
            </KeyChip>
            <span className="ath-portfolio__cell-text">{row.name}</span>
          </span>
        ),
      },
      {
        id: 'phase',
        header: S.table.columns.phase,
        accessor: (row) => row.phase ?? '',
        width: 'xs',
        cell: (row) => row.phase ?? S.table.none,
      },
      {
        id: 'health',
        header: S.table.columns.health,
        accessor: (row) => HEALTH_RANK[row.health],
        width: 'grow',
        fullText: (row) =>
          `${S.table.healthStates[row.health]}${row.overridden ? ` (${S.table.forced})` : ''}${row.note ? ` — ${row.note}` : ''}`,
        cell: (row) => (
          <span className="ath-portfolio__cell-health">
            <span className="ath-portfolio__pill-row">
              <StatePill state={HEALTH_TONE[row.health]} label={S.table.healthStates[row.health]} />
              {row.overridden ? (
                <span className="ath-portfolio__forced">
                  {S.table.forced}
                  {row.health !== row.computedHealth
                    ? ` · ${S.table.computed(S.table.healthStates[row.computedHealth])}`
                    : ''}
                </span>
              ) : null}
              <TrendCell row={row} previous={previous} />
            </span>
            {row.note ? <span className="ath-portfolio__note">{row.note}</span> : null}
          </span>
        ),
      },
      {
        id: 'nextReview',
        header: S.table.columns.nextReview,
        accessor: (row) => row.nextReview ?? '',
        width: 'md',
        cell: (row) =>
          row.nextReview !== null
            ? S.table.reviewOn(
                row.phase !== null ? row.phase.toUpperCase() : '',
                date.format(new Date(`${row.nextReview}T00:00:00Z`)),
              )
            : S.table.none,
      },
      {
        id: 'risks',
        header: S.table.columns.risks,
        accessor: (row) => majors?.get(row.key) ?? 0,
        kind: 'number',
        width: 'md',
        cell: (row) => S.table.majors(majors?.get(row.key) ?? 0),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `previous`, `majors` et les libellés ne changent qu'avec les lectures ou la langue
    [S, date, previous, majors],
  );

  const messages: TableMessages = S.table.messages;

  const subtitle = data
    ? [
        S.subtitle(data.totals.projects),
        previous
          ? previous.kind === 'review'
            ? S.compareReview(date.format(new Date(previous.takenAt)))
            : S.compareSnapshot(date.format(new Date(previous.takenAt)))
          : null,
        data.hiddenByState > 0 ? S.hidden(data.hiddenByState) : null,
        filter === 'atRisk' ? S.filters.shown(rows.length, data.totals.projects) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  return (
    <div className="ath-portfolio__sante">
      <div className="ath-portfolio__head">
        {subtitle !== null ? <p className="ath-portfolio__subtitle">{subtitle}</p> : null}
        <div className="ath-portfolio__filters" role="group" aria-label={S.filters.label}>
          <ToggleButton size="sm" isSelected={filter === 'all'} onChange={() => setFilter('all')}>
            {S.filters.all}
          </ToggleButton>
          <ToggleButton
            size="sm"
            isSelected={filter === 'atRisk'}
            onChange={() => setFilter('atRisk')}
          >
            {S.filters.atRisk}
          </ToggleButton>
          {canWrite ? <SanteActions clé={clé} /> : null}
          {canManageProjects && managed !== null ? (
            <>
              <Button size="sm" variant="secondary" onPress={() => setManaging(true)}>
                {t.portfolioAdmin.manageProjects}
              </Button>
              <PortfolioProjectsDialog
                isOpen={managing}
                onOpenChange={setManaging}
                portfolioKey={clé}
                name={managed.portfolio.name || clé}
                rows={managed.rows}
                total={managed.portfolio.projects}
                onChanged={() => {
                  health.reload();
                  trend.reload();
                }}
              />
            </>
          ) : null}
        </div>
      </div>
      <div className="ath-portfolio__grid">
        <section className="ath-portfolio__main" aria-label={S.table.label(clé)}>
          {health.state.status === 'loading' ? (
            <Skeleton label={S.loading} lines={6} />
          ) : health.state.status === 'error' ? (
            <ErrorState
              title={S.loadError.title}
              retry={{ label: S.loadError.retry, onPress: health.reload }}
              headingLevel={3}
            />
          ) : data === null ? null : (
            <div className="ath-portfolio__table-frame">
              <Table
                label={S.table.label(data.portfolio.name || clé)}
                columns={columns}
                rows={rows}
                getRowId={(row) => row.key}
                getRowLabel={(row) => S.table.rowLabel(row.key)}
                messages={messages}
                variant="rich"
                onRowOpen={(row) => navigate(`/p/${enc(row.key)}`)}
                empty={<p>{filter === 'atRisk' ? S.table.emptyAtRisk : S.table.empty}</p>}
              />
            </div>
          )}
        </section>
        <aside className="ath-portfolio__side">
          <AlertsPanel
            state={alerts.state}
            reload={alerts.reload}
            reserved={!canReadPanels}
            day={day}
            locale={locale}
          />
          <RisksPanel
            state={risks.state}
            reload={risks.reload}
            reserved={!canReadPanels}
            clé={clé}
            entries={majorsList}
          />
        </aside>
      </div>
    </div>
  );
}

/** La flèche de tendance d'une ligne : comparaison avec l'instantané précédent (« était … », « stable »). */
function TrendCell({ row, previous }: { row: HealthRow; previous: PreviousSnapshot | null }) {
  const t = useT();
  const S = t.portfolio.sante.table;
  const trend = trendOf(row, previous);
  if (trend === null) return null;
  if (trend.direction === 'stable')
    return <span className="ath-portfolio__trend">{S.trend.stable}</span>;
  return (
    <span className="ath-portfolio__trend">
      <Icon name={trend.direction === 'down' ? 'arrow-down' : 'arrow-up'} size="sm" />
      {S.trend.was(S.healthStates[trend.was])}
    </span>
  );
}

// — Panneau des alertes ————————————————————————————————————————————————————————

function AlertsPanel({
  state,
  reload,
  reserved,
  day,
  locale,
}: {
  state: ReturnType<typeof useAlerts>['state'];
  reload: () => void;
  reserved: boolean;
  day: (iso: string) => string;
  locale: string;
}) {
  const t = useT();
  const S = t.portfolio.sante.alerts;
  const list = state.status === 'ready' ? state.value : null;
  return (
    <section className="ath-portfolio__panel" aria-labelledby="ath-portfolio-alerts">
      <h2 className="ath-portfolio__panel-title" id="ath-portfolio-alerts">
        {S.title}
      </h2>
      {state.status === 'loading' ? (
        <Skeleton label={S.loading} lines={2} />
      ) : state.status === 'error' ? (
        <ErrorState
          compact
          title={S.loadError.title}
          retry={{ label: S.loadError.retry, onPress: reload }}
        />
      ) : reserved || list === null ? (
        <p className="ath-portfolio__panel-note">{S.reserved}</p>
      ) : list.length === 0 ? (
        <p className="ath-portfolio__panel-note">{S.empty}</p>
      ) : (
        <ul className="ath-portfolio__alerts">
          {list.map((a, i) => (
            <li
              key={`${a.kind}:${a.project ?? a.team ?? ''}:${i}`}
              className="ath-portfolio__alert"
            >
              <b className="ath-portfolio__alert-kind">{S.kind[a.kind]}</b>
              <span>
                {a.kind === 'review_late'
                  ? S.text.reviewLate(
                      a.project ?? '',
                      a.since !== null ? day(a.since) : '',
                      a.value,
                    )
                  : a.kind === 'critical_persistent'
                    ? S.text.criticalPersistent(a.project ?? '')
                    : a.kind === 'budget_exceeded'
                      ? S.text.budgetExceeded(a.project ?? '', euroOf(a.value, locale))
                      : a.kind === 'budget_overrun'
                        ? S.text.budgetOverrun(a.project ?? '', euroOf(a.value, locale))
                        : S.text.overload(a.team ?? '', `${a.value} %`)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// — Panneau des risques majeurs ————————————————————————————————————————————————

function RisksPanel({
  state,
  reload,
  reserved,
  clé,
  entries,
}: {
  state: ReturnType<typeof usePortfolioRisks>['state'];
  reload: () => void;
  reserved: boolean;
  clé: string;
  entries: ReturnType<typeof majorRisksOf> | null;
}) {
  const t = useT();
  const S = t.portfolio.sante.risks;
  const list = state.status === 'ready' ? state.value : null;
  const majors = entries ?? (list !== null ? majorRisksOf(list) : null);
  return (
    <section className="ath-portfolio__panel" aria-labelledby="ath-portfolio-risks">
      <h2 className="ath-portfolio__panel-title" id="ath-portfolio-risks">
        {S.title}
      </h2>
      {state.status === 'loading' ? (
        <Skeleton label={S.loading} lines={2} />
      ) : state.status === 'error' ? (
        <ErrorState
          compact
          title={S.loadError.title}
          retry={{ label: S.loadError.retry, onPress: reload }}
        />
      ) : reserved || majors === null ? (
        <p className="ath-portfolio__panel-note">{S.reserved}</p>
      ) : majors.length === 0 ? (
        <p className="ath-portfolio__panel-note">{S.empty}</p>
      ) : (
        <>
          <ul className="ath-portfolio__risks">
            {majors.map((r) => (
              <li key={r.key} className="ath-portfolio__risk">
                <Link
                  className="ath-portfolio__risk-key"
                  to={`/p/${enc(r.project)}/a/${enc(r.key)}`}
                >
                  <KeyChip variant="boxed" size="sm">
                    {r.key}
                  </KeyChip>
                </Link>
                <span className="ath-portfolio__risk-meta">
                  <StatePill
                    state={bandOf(r.criticality) === 'critical' ? 'blocking' : 'at-risk'}
                    label={S.bands[bandOf(r.criticality)]}
                  />
                  {S.criticality(r.criticality, r.probability, r.impact)}
                </span>
              </li>
            ))}
          </ul>
          <Link className="ath-portfolio__register" to={`/portefeuilles/${enc(clé)}/risques`}>
            {S.register}
          </Link>
        </>
      )}
    </section>
  );
}
