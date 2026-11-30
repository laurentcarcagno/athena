import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ErrorState,
  KeyChip,
  Select,
  Skeleton,
  TabPanel,
  Table,
  Tabs,
  ToggleButton,
  type SelectOption,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import type { Locale } from '@athena/web-core';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import {
  friseScaleOf,
  paramOf,
  roadmapMilestonesOf,
  roadmapQueryOf,
  roadmapVueOf,
  ROADMAP_VIEWS,
  withParam,
  type PortfolioRoadmap,
  type RoadmapMilestone,
  type RoadmapProject,
} from './portfolio-model';
import { PILOTAGE_ROLES, useRoadmap } from './use-portfolio';

const enc = encodeURIComponent;
const DAY_MS = 86_400_000;

/**
 * La section Roadmap du portefeuille (`/portefeuilles/:clé/roadmap`, L54, maquettes « Portefeuille » — la frise
 * « Jalons consolidés » — et « Planning » — la baseline fantôme et l'écart en jours ouvrés) : la roadmap consolidée
 * lue par `GET /v1/portfolios/:clé/roadmap[?includeClosed=1][&baseline=…]` — phases, revues, versions et réel contre
 * baseline. Trois vues dans l'adresse (`?vue=frise|projets|jalons`) : la frise SVG (maison, D-43), le tableau des
 * projets et la liste des jalons consolidés. La baseline se choisit dans l'adresse (`?baseline=…`), les projets clos
 * s'ajoutent par `?clos=1`. Lecture réservée aux rôles de pilotage.
 */
export function RoadmapView({ clé }: { clé: string }) {
  const t = useT();
  const R = t.portfolio.roadmap;
  const locale = useLocale();
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const query = roadmapQueryOf(location.search);
  const roadmap = useRoadmap(clé, canRead, query);
  const vue = roadmapVueOf(location.search);
  const data = roadmap.state.status === 'ready' ? roadmap.state.value : null;

  const setParam = (name: string, value: string | null) =>
    navigate(`${location.pathname}${withParam(location.search, name, value)}`, { replace: true });

  const tabItems = ROADMAP_VIEWS.map((id) => ({
    id,
    label: R.tabs[id],
    href: `${location.pathname}${withParam(location.search, 'vue', id)}`,
  }));

  const baselineOptions: SelectOption[] = useMemo(() => {
    const list = data?.baselines ?? [];
    return [{ id: '', label: R.baseline.latest }, ...list.map((b) => ({ id: b, label: b }))];
  }, [data, R.baseline.latest]);

  const subtitle =
    data !== null
      ? [
          R.subtitle(data.projects.length),
          data.hiddenByState > 0 && paramOf(location.search, 'clos') !== '1'
            ? R.hidden(data.hiddenByState)
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : null;

  return (
    <div className="ath-portfolio__roadmap">
      <div className="ath-portfolio__head">
        {subtitle !== null ? <p className="ath-portfolio__subtitle">{subtitle}</p> : null}
        <div className="ath-portfolio__filters">
          {data !== null && data.baselines.length > 0 ? (
            <Select
              label={R.baseline.label}
              hideLabel
              className="ath-portfolio__select"
              options={baselineOptions}
              value={paramOf(location.search, 'baseline') ?? ''}
              onChange={(id) => setParam('baseline', id === '' ? null : id)}
            />
          ) : null}
          <ToggleButton
            size="sm"
            isSelected={paramOf(location.search, 'clos') === '1'}
            onChange={() => setParam('clos', paramOf(location.search, 'clos') === '1' ? null : '1')}
          >
            {R.includeClosed}
          </ToggleButton>
        </div>
      </div>
      {roadmap.state.status === 'loading' ? (
        <Skeleton label={R.loading} lines={6} />
      ) : roadmap.state.status === 'error' ? (
        <ErrorState
          title={R.loadError.title}
          retry={{ label: R.loadError.retry, onPress: roadmap.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{R.reserved}</p>
      ) : (
        <Tabs label={R.tabs.label} items={tabItems} selectedKey={vue}>
          {ROADMAP_VIEWS.map((id) => (
            <TabPanel key={id} id={id}>
              {id === 'frise' ? (
                <Frise data={data} locale={locale} />
              ) : id === 'projets' ? (
                <ProjectsTable data={data} clé={clé} locale={locale} />
              ) : (
                <MilestonesTable data={data} locale={locale} />
              )}
            </TabPanel>
          ))}
        </Tabs>
      )}
    </div>
  );
}

/** La frise de la roadmap : un couloir par projet, gradué en mois, avec la barre du projet, la baseline fantôme, la fin calculée, les chevrons de phase, les losanges de revue et les carrés de version. */
function Frise({ data, locale }: { data: PortfolioRoadmap; locale: Locale }) {
  const t = useT();
  const R = t.portfolio.roadmap;
  const F = R.frise;
  const today = useMemo(() => new Date(), []);
  const scale = useMemo(() => friseScaleOf(data.projects, today), [data.projects, today]);
  const rowH = 44;
  const headH = 28;
  const height = headH + data.projects.length * rowH;
  const month = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'short', year: '2-digit' }),
    [locale],
  );
  const day = (iso: string) => formatDay(iso, locale);
  const gapText = (gapDays: number | null): string =>
    gapDays === null
      ? R.gap.none
      : gapDays === 0
        ? R.gap.onTrack
        : gapDays > 0
          ? R.gap.days(gapDays)
          : R.gap.ahead(-gapDays);

  if (data.projects.length === 0)
    return <p className="ath-portfolio__panel-note">{R.projects.empty}</p>;

  return (
    <div className="ath-portfolio__frise">
      <div className="ath-portfolio__frise-scroll">
        <svg
          viewBox={`0 0 ${scale.width} ${height}`}
          className="ath-portfolio__svg"
          role="img"
          aria-label={F.caption(data.projects.length)}
        >
          {scale.months.map((m) => (
            <g key={m}>
              <line
                className="ath-portfolio__grid"
                x1={scale.xOfDay(m)}
                x2={scale.xOfDay(m)}
                y1={0}
                y2={height}
              />
              <text className="ath-portfolio__axis" x={scale.xOfDay(m) + 3} y={18}>
                {month.format(new Date(m * DAY_MS))}
              </text>
            </g>
          ))}
          <line
            className="ath-portfolio__today"
            x1={scale.todayX}
            x2={scale.todayX}
            y1={0}
            y2={height}
          >
            <title>{F.today}</title>
          </line>
          {data.projects.map((p, i) => {
            const top = headH + i * rowH;
            return (
              <g key={p.key} transform={`translate(0 ${top})`}>
                <line className="ath-portfolio__grid" x1={0} x2={scale.width} y1={rowH} y2={rowH} />
                <text className="ath-portfolio__lane-key" x={4} y={18}>
                  {p.key}
                </text>
                <text className="ath-portfolio__lane-sub" x={4} y={34}>
                  {p.unscheduled ? F.unscheduled : p.lifecycle.name}
                </text>
                {p.plannedStart !== null && p.plannedEnd !== null && (
                  <rect
                    className="ath-portfolio__bar"
                    x={scale.xOf(p.plannedStart)}
                    y={8}
                    width={Math.max(2, scale.xOf(p.plannedEnd) - scale.xOf(p.plannedStart))}
                    height={8}
                  >
                    <title>{F.barTitle(p.key, day(p.plannedStart), day(p.plannedEnd))}</title>
                  </rect>
                )}
                {p.baseline !== null && p.plannedStart !== null && (
                  <rect
                    className="ath-portfolio__ghost"
                    x={scale.xOf(p.plannedStart)}
                    y={18}
                    width={Math.max(2, scale.xOf(p.baseline.end) - scale.xOf(p.plannedStart))}
                    height={3}
                  >
                    <title>
                      {F.baselineTitle(
                        p.baseline.name,
                        day(p.baseline.end),
                        gapText(p.baseline.gapDays),
                      )}
                    </title>
                  </rect>
                )}
                {p.calculatedEnd !== null &&
                  p.plannedEnd !== null &&
                  p.calculatedEnd > p.plannedEnd && (
                    <polygon
                      className="ath-portfolio__calc"
                      points={`${scale.xOf(p.calculatedEnd)},6 ${scale.xOf(p.calculatedEnd) + 5},12 ${scale.xOf(p.calculatedEnd)},18`}
                    >
                      <title>{F.calculatedTitle(p.key, day(p.calculatedEnd))}</title>
                    </polygon>
                  )}
                {p.phases
                  .filter(
                    (ph) => !ph.offTemplate && ph.plannedStart !== null && ph.plannedEnd !== null,
                  )
                  .map((ph) => {
                    const a = scale.xOf(ph.plannedStart!);
                    const b = Math.max(a + 6, scale.xOf(ph.plannedEnd!));
                    return (
                      <polygon
                        key={ph.key}
                        className={
                          ph.current
                            ? 'ath-portfolio__phase ath-portfolio__phase--current'
                            : 'ath-portfolio__phase'
                        }
                        points={`${a},28 ${b - 5},28 ${b},34 ${b - 5},40 ${a},40`}
                      >
                        <title>
                          {F.phaseTitle(
                            ph.name,
                            day(ph.plannedStart!),
                            day(ph.plannedEnd!),
                            ph.current ? F.current : '',
                          )}
                        </title>
                      </polygon>
                    );
                  })}
                {p.phases
                  .filter((ph) => !ph.offTemplate && ph.reviewPlannedOn !== null)
                  .map((ph) => {
                    const cx = scale.xOf(ph.reviewPlannedOn!);
                    const cls = [
                      'ath-portfolio__review',
                      ph.reviewHeldOn !== null ? 'ath-portfolio__review--held' : '',
                      ph.heldLate ? 'ath-portfolio__review--late' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <polygon
                        key={`r-${ph.key}`}
                        className={cls}
                        points={`${cx},29 ${cx + 6},36 ${cx},43 ${cx - 6},36`}
                      >
                        <title>
                          {F.reviewTitle(
                            ph.review ? ph.review.toUpperCase() : ph.name,
                            day(ph.reviewPlannedOn!),
                            ph.reviewHeldOn !== null ? `${F.held} ${day(ph.reviewHeldOn)}` : '',
                            ph.heldLate ? F.late : '',
                          )}
                        </title>
                      </polygon>
                    );
                  })}
                {p.releases
                  .filter((r) => r.endsOn !== null || r.startsOn !== null)
                  .map((r) => (
                    <rect
                      key={r.name}
                      className={
                        r.state === 'released'
                          ? 'ath-portfolio__release ath-portfolio__release--done'
                          : 'ath-portfolio__release'
                      }
                      x={scale.xOf((r.endsOn ?? r.startsOn)!) - 3}
                      y={22}
                      width={6}
                      height={6}
                    >
                      <title>
                        {F.releaseTitle(
                          r.name,
                          r.endsOn !== null ? day(r.endsOn) : '—',
                          r.state === 'released' ? F.released : '',
                        )}
                      </title>
                    </rect>
                  ))}
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="ath-portfolio__legend" aria-label={F.legend.label}>
        <li>
          <span className="ath-portfolio__swatch ath-portfolio__swatch--bar" aria-hidden="true" />
          {F.legend.bar}
        </li>
        <li>
          <span className="ath-portfolio__swatch ath-portfolio__swatch--ghost" aria-hidden="true" />
          {F.legend.ghost}
        </li>
        <li>
          <span className="ath-portfolio__swatch ath-portfolio__swatch--calc" aria-hidden="true" />
          {F.legend.calc}
        </li>
        <li>
          <span className="ath-portfolio__swatch ath-portfolio__swatch--phase" aria-hidden="true" />
          {F.legend.phase}
        </li>
        <li>
          <span
            className="ath-portfolio__swatch ath-portfolio__swatch--review"
            aria-hidden="true"
          />
          {F.legend.review}
        </li>
        <li>
          <span
            className="ath-portfolio__swatch ath-portfolio__swatch--release"
            aria-hidden="true"
          />
          {F.legend.release}
        </li>
      </ul>
    </div>
  );
}

/** La vue « Projets » : le tableau des projets de la roadmap — état, fin prévue, fin calculée (le réel), baseline et écart en jours ouvrés, phase en cours, prochaine revue. */
function ProjectsTable({
  data,
  clé,
  locale,
}: {
  data: PortfolioRoadmap;
  clé: string;
  locale: Locale;
}) {
  const t = useT();
  const R = t.portfolio.roadmap;
  const P = R.projects;
  const navigate = useNavigate();
  const day = (iso: string) => formatDay(iso, locale);
  const gapText = (gapDays: number | null): string =>
    gapDays === null
      ? R.gap.none
      : gapDays === 0
        ? R.gap.onTrack
        : gapDays > 0
          ? R.gap.days(gapDays)
          : R.gap.ahead(-gapDays);

  const columns = useMemo<TableColumn<RoadmapProject>[]>(
    () => [
      {
        id: 'project',
        header: P.columns.project,
        accessor: (p) => p.name,
        fullText: (p) => `${p.key} ${p.name}`,
        width: 'grow',
        cell: (p) => (
          <span className="ath-portfolio__cell-inline">
            <KeyChip variant="boxed" size="sm">
              {p.key}
            </KeyChip>
            <span className="ath-portfolio__cell-text">{p.name}</span>
          </span>
        ),
      },
      {
        id: 'state',
        header: P.columns.state,
        accessor: (p) => (p.unscheduled ? P.unscheduled : p.lifecycle.name),
        width: 'xs',
        cell: (p) => (p.unscheduled ? P.unscheduled : p.lifecycle.name),
      },
      {
        id: 'plannedEnd',
        header: P.columns.plannedEnd,
        accessor: (p) => p.plannedEnd ?? '',
        width: 'md',
        cell: (p) => (p.plannedEnd !== null ? day(p.plannedEnd) : P.none),
      },
      {
        id: 'calculatedEnd',
        header: P.columns.calculatedEnd,
        accessor: (p) => p.calculatedEnd ?? '',
        width: 'md',
        cell: (p) => (p.calculatedEnd !== null ? day(p.calculatedEnd) : P.none),
      },
      {
        id: 'baseline',
        header: P.columns.baseline,
        accessor: (p) => (p.baseline !== null ? `${p.baseline.name} ${p.baseline.end}` : ''),
        width: 'md',
        cell: (p) => (p.baseline !== null ? `${p.baseline.name} · ${day(p.baseline.end)}` : P.none),
      },
      {
        id: 'gap',
        header: P.columns.gap,
        accessor: (p) => p.baseline?.gapDays ?? null,
        kind: 'number',
        width: 'sm',
        fullText: (p) => gapText(p.baseline?.gapDays ?? null),
        cell: (p) => gapText(p.baseline?.gapDays ?? null),
      },
      {
        id: 'phase',
        header: P.columns.phase,
        accessor: (p) => p.phases.find((ph) => ph.current)?.name ?? '',
        width: 'xs',
        cell: (p) => p.phases.find((ph) => ph.current)?.name ?? P.none,
      },
      {
        id: 'nextReview',
        header: P.columns.nextReview,
        accessor: (p) => p.phases.find((ph) => ph.current)?.reviewPlannedOn ?? '',
        width: 'md',
        cell: (p) => {
          const cur = p.phases.find((ph) => ph.current);
          return cur !== undefined && cur.reviewPlannedOn !== null
            ? `${cur.review ? `${cur.review.toUpperCase()} · ` : ''}${day(cur.reviewPlannedOn)}`
            : P.none;
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [P, R.gap, locale],
  );
  const messages: TableMessages = P.messages;

  return (
    <div className="ath-portfolio__table-frame">
      <Table
        label={P.label(data.portfolio.name || clé)}
        columns={columns}
        rows={data.projects}
        getRowId={(p) => p.key}
        getRowLabel={(p) => P.rowLabel(p.key)}
        messages={messages}
        variant="rich"
        onRowOpen={(p) => navigate(`/p/${enc(p.key)}`)}
        empty={<p>{P.empty}</p>}
      />
    </div>
  );
}

/** La vue « Jalons » : la liste des jalons consolidés (revues des phases au gabarit et versions), triée par date prévue. */
function MilestonesTable({ data, locale }: { data: PortfolioRoadmap; locale: Locale }) {
  const t = useT();
  const R = t.portfolio.roadmap;
  const M = R.milestones;
  const navigate = useNavigate();
  const day = (iso: string) => formatDay(iso, locale);
  const milestones = useMemo(() => roadmapMilestonesOf(data.projects), [data.projects]);

  const columns = useMemo<TableColumn<RoadmapMilestone>[]>(
    () => [
      {
        id: 'project',
        header: M.columns.project,
        accessor: (m) => m.project,
        kind: 'key',
        width: 'xs',
        cell: (m) => (
          <KeyChip variant="boxed" size="sm">
            {m.project}
          </KeyChip>
        ),
      },
      {
        id: 'kind',
        header: M.columns.kind,
        accessor: (m) => M.kinds[m.kind],
        width: 'xs',
      },
      {
        id: 'milestone',
        header: M.columns.milestone,
        accessor: (m) => m.label,
        width: 'grow',
      },
      {
        id: 'planned',
        header: M.columns.planned,
        accessor: (m) => m.planned ?? '',
        width: 'md',
        cell: (m) => (m.planned !== null ? day(m.planned) : M.none),
      },
      {
        id: 'actual',
        header: M.columns.actual,
        accessor: (m) => m.actual ?? '',
        width: 'md',
        cell: (m) => (m.actual !== null ? day(m.actual) : M.notHeld),
      },
      {
        id: 'deviation',
        header: M.columns.deviation,
        accessor: (m) => (m.late ? M.heldLate : m.actual !== null ? M.onTrack : ''),
        width: 'sm',
        cell: (m) => (m.late ? M.heldLate : m.actual !== null ? M.onTrack : M.none),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [M, locale],
  );
  const messages: TableMessages = M.messages;

  return (
    <div className="ath-portfolio__table-frame">
      <Table
        label={M.label(milestones.length)}
        columns={columns}
        rows={milestones}
        getRowId={(m) => `${m.project}-${m.kind}-${m.label}-${m.planned ?? m.actual ?? ''}`}
        getRowLabel={(m) => M.rowLabel(m.project, m.label)}
        messages={messages}
        onRowOpen={(m) =>
          navigate(
            m.kind === 'release'
              ? `/p/${enc(m.project)}/planning?vue=versions`
              : `/p/${enc(m.project)}`,
          )
        }
        empty={<p>{M.empty}</p>}
      />
    </div>
  );
}
