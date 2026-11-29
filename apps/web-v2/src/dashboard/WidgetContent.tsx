import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  AriaLink,
  Avatar,
  EmptyState,
  ErrorState,
  KeyChip,
  Skeleton,
  StatusPill,
} from '@athena/ui-v2';
import type { SearchResult } from '@athena/web-core';
import type { Facets } from '../search/search-model';
import { useT } from '../i18n';
import { useSession } from '../session/session';
import { ago, type NotificationList } from '../shell/bar/notifications';
import { toneOf } from '../ticket/model';
import { sourceOf, type DashboardScope, type Placed } from './dashboard-model';
import {
  ApprovalsCard,
  CapacityCard,
  PhaseGateCard,
  PinsCard,
  PlatformOpsCard,
  PortfolioFinanceCard,
  PortfolioGatesCard,
  PortfolioHealthCard,
  PortfolioRequestsCard,
  ProjectFinanceCard,
  RiskMatrixCard,
  RoadmapCard,
} from './WidgetPilot';
import {
  BadgesCard,
  FlowCard,
  GeneralInfoCard,
  GlobalProgressCard,
  HealthCard,
  IndicatorsCard,
  KeyIndicatorsCard,
  PipelinesCard,
  QualityCard,
  ReleaseCard,
  SprintProgressCard,
  TrackersCard,
  VelocityCard,
} from './WidgetProject';
import {
  activityTextOf,
  chartHrefOf,
  dayLabelOf,
  formOf,
  partsOf,
  rowsOfHits,
  type ActivityFeed,
  type ChartPart,
  type DayLabels,
  type WidgetRow,
} from './widget-model';
import {
  useWidgetActivity,
  useWidgetFacets,
  useWidgetMentions,
  useWidgetSearch,
  type WidgetLoad,
} from './use-widgets';

/**
 * Le contenu d'une carte du tableau de bord : tous les genres du catalogue — la première série (L36 : liste `search`,
 * graphique `chart`, activité `activity`, mentions `mentions`) et les cartes de pilotage (L37 : approbations, favoris,
 * KPI du projet, trackers, flux, vélocité, versions, CI, qualité, finances, capacité, phases, portefeuilles, risques,
 * plateforme).
 *
 * La carte elle-même (titre, compteur, groupe nommé, lien source obligatoire) est rendue par le moteur (L35) : chaque
 * état du contenu (chargement, vide, erreur) se rend dans le corps de la carte, qui garde son titre et son lien.
 * `onCount` remonte au moteur le total à poser dans l'en-tête de la carte (maquette : « Mes tickets 9 »).
 */
export function WidgetBody({
  widget,
  scope,
  linkFor,
  onCount,
}: {
  widget: Placed;
  scope: DashboardScope;
  /** Adresse qui ouvre le tiroir du ticket sur la page courante (`?ticket=<clé>`). */
  linkFor: (key: string) => string;
  /** Remonte le total de la carte pour l'en-tête (« Mes tickets 9 »). */
  onCount?: ((n: number | null) => void) | undefined;
}) {
  switch (widget.kind) {
    case 'search':
      return <SearchCard widget={widget} scope={scope} linkFor={linkFor} onCount={onCount} />;
    case 'chart':
      return <ChartCard widget={widget} scope={scope} onCount={onCount} />;
    case 'activity':
      return <ActivityCard widget={widget} scope={scope} linkFor={linkFor} onCount={onCount} />;
    case 'mentions':
      return <MentionsCard scope={scope} linkFor={linkFor} onCount={onCount} />;
    case 'approvals':
      return <ApprovalsCard scope={scope} linkFor={linkFor} onCount={onCount} />;
    case 'favorites':
    case 'recents':
      return <PinsCard kind={widget.kind} scope={scope} onCount={onCount} />;
    case 'trackers':
    case 'tracker-status':
      return <TrackersCard widget={widget} scope={scope} onCount={onCount} />;
    case 'indicators':
      return <IndicatorsCard widget={widget} scope={scope} />;
    case 'flow':
      return <FlowCard widget={widget} scope={scope} />;
    case 'velocity':
      return <VelocityCard widget={widget} scope={scope} />;
    case 'release':
      return <ReleaseCard widget={widget} scope={scope} />;
    case 'general-info':
      return <GeneralInfoCard widget={widget} scope={scope} />;
    case 'global-progress':
      return <GlobalProgressCard widget={widget} scope={scope} />;
    case 'key-indicators':
      return <KeyIndicatorsCard widget={widget} scope={scope} />;
    case 'health':
      return <HealthCard widget={widget} scope={scope} />;
    case 'sprint-progress':
      return <SprintProgressCard widget={widget} scope={scope} />;
    case 'pipelines':
      return <PipelinesCard widget={widget} scope={scope} />;
    case 'quality':
      return <QualityCard widget={widget} scope={scope} />;
    case 'badges':
      return <BadgesCard widget={widget} scope={scope} />;
    case 'project-finance':
      return <ProjectFinanceCard widget={widget} scope={scope} />;
    case 'portfolio-finance':
      return <PortfolioFinanceCard widget={widget} scope={scope} />;
    case 'capacity':
      return <CapacityCard widget={widget} scope={scope} />;
    case 'roadmap':
      return <RoadmapCard widget={widget} scope={scope} />;
    case 'phase-gate':
      return <PhaseGateCard widget={widget} scope={scope} />;
    case 'portfolio-health':
    case 'portfolio-tiles':
      return (
        <PortfolioHealthCard
          widget={widget}
          scope={scope}
          tiles={widget.kind === 'portfolio-tiles'}
        />
      );
    case 'portfolio-gates':
      return <PortfolioGatesCard widget={widget} scope={scope} />;
    case 'portfolio-requests':
      return <PortfolioRequestsCard widget={widget} scope={scope} />;
    case 'risk-matrix':
      return <RiskMatrixCard widget={widget} scope={scope} linkFor={linkFor} />;
    case 'platform-ops':
      return <PlatformOpsCard />;
    default:
      return null;
  }
}

/** Le libellé des échéances en jours relatifs, plus le temps écoulé, depuis le dictionnaire. */
export function useDayLabels(): DayLabels {
  const t = useT();
  const bell = t.shell.bar.bell;
  return useMemo(
    () => ({
      today: t.dashboard.card.due.today,
      late: t.dashboard.card.due.late,
      in: t.dashboard.card.due.in,
      ago: (iso: string, now: number) => ago(iso, now, bell),
    }),
    [t, bell],
  );
}

/**
 * Annonce polie (`role="status"`) quand le contenu d'une carte change en direct (rechargement SSE `ticket`/`resync`) :
 * la première lecture n'annonce rien (comme la liste du tracker, L30).
 */
function useLiveNote<T>(state: WidgetLoad<T>): string {
  const t = useT();
  const signature = useMemo(
    () => (state.status === 'ready' ? JSON.stringify(state.value) : null),
    [state],
  );
  const previous = useRef<string | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (signature === null) return;
    if (previous.current !== null && previous.current !== signature)
      setNote(t.dashboard.card.updated);
    previous.current = signature;
  }, [signature, t.dashboard.card.updated]);
  return note;
}

/**
 * Chargement, erreur avec « Réessayer », vide avec son action, ou contenu. Le total de la carte (`countOf`) est remonté
 * à l'en-tête quand la lecture est prête ; un rechargement en direct qui change le contenu est annoncé (`role="status"`).
 */
export function CardState<T>({
  state,
  reload,
  skeleton,
  empty,
  isEmpty,
  countOf,
  onCount,
  children,
}: {
  state: WidgetLoad<T>;
  reload: () => void;
  skeleton: string;
  empty: { title: string; action: { label: string; href: string } };
  isEmpty: (value: T) => boolean;
  /** Le total à poser dans l'en-tête de la carte, quand le genre en a un. */
  countOf?: ((value: T) => number) | undefined;
  onCount?: ((n: number | null) => void) | undefined;
  children: (value: T) => ReactNode;
}) {
  const t = useT();
  const note = useLiveNote(state);
  useEffect(() => {
    if (!onCount) return;
    if (state.status === 'ready' && countOf) onCount(countOf(state.value));
    else onCount(null);
  }, [state, countOf, onCount]);
  const live = note ? (
    <span role="status" className="ath-visually-hidden">
      {note}
    </span>
  ) : null;
  if (state.status === 'loading') return <Skeleton label={skeleton} lines={4} />;
  if (state.status === 'error')
    return (
      <>
        {live}
        <ErrorState
          compact
          title={t.dashboard.card.error.title}
          retry={{ label: t.dashboard.card.error.retry, onPress: reload }}
        />
      </>
    );
  if (isEmpty(state.value))
    return (
      <>
        {live}
        <EmptyState compact icon="inbox" title={empty.title} action={empty.action} />
      </>
    );
  return (
    <>
      {live}
      {children(state.value)}
    </>
  );
}

// — liste (`search`) ————————————————————————————————————————————————————————

function SearchCard({
  widget,
  scope,
  linkFor,
  onCount,
}: {
  widget: Placed;
  scope: DashboardScope;
  linkFor: (key: string) => string;
  onCount?: ((n: number | null) => void) | undefined;
}) {
  const t = useT();
  const days = useDayLabels();
  const { state, reload } = useWidgetSearch(widget, scope);
  const source = sourceOf(widget, scope);
  const now = Date.now();
  return (
    <CardState<SearchResult>
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: t.dashboard.card.list.empty,
        action: { label: t.dashboard.source.seeAll, href: source.href },
      }}
      isEmpty={(result) => result.hits.length === 0}
      countOf={(result) => result.total}
      onCount={onCount}
    >
      {(result) => (
        <ul className="ath-dashboard__rows">
          {rowsOfHits(result.hits).map((row: WidgetRow) => (
            <li key={row.key} className="ath-dashboard__row">
              <AriaLink
                className="ath-dashboard__row-link"
                href={linkFor(row.key)}
                aria-label={t.dashboard.card.list.open(row.key, row.title)}
              >
                <KeyChip size="sm" quiet>
                  {row.key}
                </KeyChip>
                <span className="ath-dashboard__row-title">{row.title}</span>
                <StatusPill tone={toneOf(row.statusColor)} label={row.statusName} />
                <span className="ath-dashboard__row-date">{dayLabelOf(row, now, days)}</span>
              </AriaLink>
            </li>
          ))}
        </ul>
      )}
    </CardState>
  );
}

// — graphique (`chart`) : anneau, barres, indicateur ————————————————————————

function ChartCard({
  widget,
  scope,
  onCount,
}: {
  widget: Placed;
  scope: DashboardScope;
  onCount?: ((n: number | null) => void) | undefined;
}) {
  const t = useT();
  const session = useSession();
  const username =
    session.state.status === 'ready' ? (session.state.session.user?.username ?? '') : '';
  const { state, reload } = useWidgetFacets(widget, scope);
  const source = sourceOf(widget, scope);
  const form = formOf(widget);
  return (
    <CardState<Facets>
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: t.dashboard.card.chart.empty,
        action: { label: t.dashboard.source.seeAll, href: source.href },
      }}
      isEmpty={(facets) => facets.total === 0 && facets.buckets.length === 0}
      countOf={(facets) => facets.total}
      onCount={onCount}
    >
      {(facets) => {
        if (form === 'count')
          return <CountBody widget={widget} scope={scope} facets={facets} username={username} />;
        const parts = partsOf(facets);
        if (form === 'donut')
          return (
            <DonutBody
              parts={parts}
              total={facets.total}
              widget={widget}
              scope={scope}
              username={username}
            />
          );
        return <BarsBody parts={parts} widget={widget} scope={scope} username={username} />;
      }}
    </CardState>
  );
}

/** Indicateur chiffré (KPI) : le total de la recherche en grand, la valeur la plus fréquente en précision. */
function CountBody({
  widget,
  scope,
  facets,
  username,
}: {
  widget: Placed;
  scope: DashboardScope;
  facets: Facets;
  username: string;
}) {
  const t = useT();
  const top = facets.buckets[0];
  return (
    <div className="ath-dashboard__kpi">
      <span className="ath-dashboard__kpi-value">{facets.total}</span>
      {top ? (
        <AriaLink
          className="ath-dashboard__kpi-hint"
          href={chartHrefOf(widget, scope, username, top.value)}
        >
          {t.dashboard.card.chart.top(top.label, top.count)}
        </AriaLink>
      ) : null}
    </div>
  );
}

/** Anneau : les parts du champ en couleurs de données, la légende nommée à côté, chaque entrée mène à sa recherche. */
function DonutBody({
  parts,
  total,
  widget,
  scope,
  username,
}: {
  parts: ChartPart[];
  total: number;
  widget: Placed;
  scope: DashboardScope;
  username: string;
}) {
  const t = useT();
  let start = 0;
  const segments = parts.map((p) => {
    const seg = { ...p, from: start };
    start += p.share;
    return seg;
  });
  const summary = parts
    .map((p) => `${p.label || t.dashboard.card.chart.others} ${p.count}`)
    .join(', ');
  return (
    <div className="ath-dashboard__donut">
      <svg
        className="ath-dashboard__donut-svg"
        viewBox="0 0 100 100"
        role="img"
        aria-label={`${t.dashboard.card.chart.total(total)} : ${summary}`}
      >
        <circle className="ath-dashboard__donut-track" cx="50" cy="50" pathLength={100} />
        {segments.map((p) => (
          <circle
            key={p.key || '__others'}
            className={`ath-dashboard__donut-seg ath-dashboard__donut-seg--${p.slot}`}
            cx="50"
            cy="50"
            pathLength={100}
            strokeDasharray={`${Math.max(p.share - 0.5, 0)} 100`}
            strokeDashoffset={25 - p.from}
          />
        ))}
        <text
          className="ath-dashboard__donut-value"
          x="50"
          y="54"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {total}
        </text>
      </svg>
      <ul className="ath-dashboard__legend">
        {parts.map((p) => (
          <li key={p.key || '__others'} className="ath-dashboard__legend-row">
            <AriaLink
              className="ath-dashboard__legend-link"
              href={chartHrefOf(widget, scope, username, p.key)}
            >
              <span
                className={`ath-dashboard__swatch ath-dashboard__swatch--${p.slot}`}
                aria-hidden="true"
              />
              <span className="ath-dashboard__legend-label">
                {p.label || t.dashboard.card.chart.others}
              </span>
              <span className="ath-dashboard__legend-count">{p.count}</span>
            </AriaLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barres : une barre horizontale par valeur du champ, chaque ligne mène à sa recherche. */
function BarsBody({
  parts,
  widget,
  scope,
  username,
}: {
  parts: ChartPart[];
  widget: Placed;
  scope: DashboardScope;
  username: string;
}) {
  const t = useT();
  const max = Math.max(1, ...parts.map((p) => p.count));
  return (
    <ul className="ath-dashboard__bars">
      {parts.map((p) => (
        <li key={p.key || '__others'} className="ath-dashboard__bar-row">
          <AriaLink
            className="ath-dashboard__bar-link"
            href={chartHrefOf(widget, scope, username, p.key)}
            aria-label={t.dashboard.card.chart.row(
              p.label || t.dashboard.card.chart.others,
              p.count,
            )}
          >
            <span className="ath-dashboard__bar-label">
              {p.label || t.dashboard.card.chart.others}
            </span>
            <span className="ath-dashboard__bar-track" aria-hidden="true">
              <span
                className={`ath-dashboard__bar-fill ath-dashboard__swatch--${p.slot}`}
                style={{ '--bar-share': `${(p.count / max) * 100}%` } as CSSProperties}
              />
            </span>
            <span className="ath-dashboard__bar-count">{p.count}</span>
          </AriaLink>
        </li>
      ))}
    </ul>
  );
}

// — activité (`activity`) ————————————————————————————————————————————————————

function ActivityCard({
  widget,
  scope,
  linkFor,
  onCount,
}: {
  widget: Placed;
  scope: DashboardScope;
  linkFor: (key: string) => string;
  onCount?: ((n: number | null) => void) | undefined;
}) {
  const t = useT();
  const days = useDayLabels();
  const { state, reload } = useWidgetActivity(widget, scope);
  const source = sourceOf(widget, scope);
  const now = Date.now();
  return (
    <CardState<ActivityFeed>
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: t.dashboard.card.activity.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(feed) => feed.items.length === 0}
      countOf={(feed) => feed.items.length}
      onCount={onCount}
    >
      {(feed) => (
        <ul className="ath-dashboard__feed">
          {feed.items.map((entry) => (
            <li key={entry.id} className="ath-dashboard__feed-row">
              <Avatar name={entry.actorName} size="sm" decorative />
              <div className="ath-dashboard__feed-body">
                <AriaLink className="ath-dashboard__feed-text" href={linkFor(entry.key)}>
                  {activityTextOf(entry, t.dashboard.card.activity)}
                </AriaLink>
                <span className="ath-dashboard__feed-date">{days.ago(entry.at, now)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </CardState>
  );
}

// — mentions (`mentions`) ————————————————————————————————————————————————————

function MentionsCard({
  scope,
  linkFor,
  onCount,
}: {
  scope: DashboardScope;
  linkFor: (key: string) => string;
  onCount?: ((n: number | null) => void) | undefined;
}) {
  const t = useT();
  const days = useDayLabels();
  const { state, reload } = useWidgetMentions();
  const source = sourceOf({ id: 'mentions', kind: 'mentions' }, scope);
  const now = Date.now();
  const bell = t.shell.bar.bell;
  return (
    <CardState<NotificationList>
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: t.dashboard.card.mentions.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(list) => list.items.length === 0}
      countOf={(list) => list.items.length}
      onCount={onCount}
    >
      {(list) => (
        <ul className="ath-dashboard__feed">
          {list.items.map((item) => (
            <li key={item.id} className="ath-dashboard__feed-row">
              <Avatar name={item.actorName} size="sm" decorative />
              <div className="ath-dashboard__feed-body">
                <AriaLink
                  className="ath-dashboard__feed-text"
                  href={item.key ? linkFor(item.key) : source.href}
                  aria-label={
                    item.key
                      ? bell.events.mention(item.actorName || bell.someone, item.key)
                      : bell.events.other(item.actorName || bell.someone, item.project)
                  }
                >
                  <span className="ath-dashboard__mention-actor">
                    {item.actorName || bell.someone}
                  </span>{' '}
                  <KeyChip size="sm" quiet>
                    {item.key || item.project}
                  </KeyChip>
                </AriaLink>
                <span className="ath-dashboard__feed-date">{days.ago(item.createdAt, now)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </CardState>
  );
}
