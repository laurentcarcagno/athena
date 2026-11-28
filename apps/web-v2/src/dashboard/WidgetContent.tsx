import { useMemo, type CSSProperties, type ReactNode } from 'react';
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
 * Le contenu d'une carte du tableau de bord (L36) : la première série des genres — liste (`search`, avec l'échéance en
 * jours relatifs quand le ticket en a une), graphique (`chart` : anneau, barres ou indicateur chiffré), activité
 * (`activity`) et mentions (`mentions`). Les autres genres gardent le placeholder « bientôt » (L37).
 *
 * La carte elle-même (titre, groupe nommé, lien source obligatoire) est rendue par le moteur (L35) : chaque état du
 * contenu (chargement, vide, erreur) se rend dans le corps de la carte, qui garde son titre et son lien.
 */
export function WidgetBody({
  widget,
  scope,
  linkFor,
}: {
  widget: Placed;
  scope: DashboardScope;
  /** Adresse qui ouvre le tiroir du ticket sur la page courante (`?ticket=<clé>`). */
  linkFor: (key: string) => string;
}) {
  switch (widget.kind) {
    case 'search':
      return <SearchCard widget={widget} scope={scope} linkFor={linkFor} />;
    case 'chart':
      return <ChartCard widget={widget} scope={scope} />;
    case 'activity':
      return <ActivityCard widget={widget} scope={scope} linkFor={linkFor} />;
    case 'mentions':
      return <MentionsCard scope={scope} linkFor={linkFor} />;
    default:
      return <SoonBody />;
  }
}

function SoonBody() {
  const t = useT();
  return <p className="ath-dashboard__soon">{t.dashboard.card.soon}</p>;
}

/** Le libellé des échéances en jours relatifs, plus le temps écoulé, depuis le dictionnaire. */
function useDayLabels(): DayLabels {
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

/** Chargement, erreur avec « Réessayer », vide avec son action, ou contenu. */
function CardState<T>({
  state,
  reload,
  skeleton,
  empty,
  isEmpty,
  children,
}: {
  state: WidgetLoad<T>;
  reload: () => void;
  skeleton: string;
  empty: { title: string; action: { label: string; href: string } };
  isEmpty: (value: T) => boolean;
  children: (value: T) => ReactNode;
}) {
  const t = useT();
  if (state.status === 'loading') return <Skeleton label={skeleton} lines={4} />;
  if (state.status === 'error')
    return (
      <ErrorState
        compact
        title={t.dashboard.card.error.title}
        retry={{ label: t.dashboard.card.error.retry, onPress: reload }}
      />
    );
  if (isEmpty(state.value))
    return <EmptyState compact icon="inbox" title={empty.title} action={empty.action} />;
  return <>{children(state.value)}</>;
}

// — liste (`search`) ————————————————————————————————————————————————————————

function SearchCard({
  widget,
  scope,
  linkFor,
}: {
  widget: Placed;
  scope: DashboardScope;
  linkFor: (key: string) => string;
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

function ChartCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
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
}: {
  widget: Placed;
  scope: DashboardScope;
  linkFor: (key: string) => string;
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
}: {
  scope: DashboardScope;
  linkFor: (key: string) => string;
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
