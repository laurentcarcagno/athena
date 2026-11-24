import { useState, type ReactNode } from 'react';
import {
  DashboardCard,
  DashboardGrid,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Gauge,
  KeyChip,
  KpiCard,
  OfflineState,
  PartialNotice,
  Skeleton,
  StackedBar,
  StackedBarLegend,
  StatusPill,
  type CardWidth,
  type MeasureTone,
  type StatusTone,
} from '@athena/ui-v2';
import { useLocale } from '../i18n';
import { Choice } from './parts';
import type { GalleryMessages } from './messages';

/**
 * Carte de tableau de bord et famille d'états de `@athena/ui-v2` (lot L13b). Les exemples reprennent les planches Main (cartes de
 * chiffre clé, avancement par tracker, « À traiter par moi ») et MonTravail (« Mes tickets », lien « Tout voir ») ; les textes
 * sont ceux de la galerie, jamais ceux de l'application.
 */
type Messages = GalleryMessages['components'];

const HERE = '#gal-components-cards';
const SAMPLE_KEYS = ['SAT1-REQ-0042', 'SAT1-TSK-0108', 'SAT1-RID-0031'] as const;
const PART_TONES: readonly MeasureTone[] = ['green', 'blue', 'orange', 'gray'];
/** Les parts de trois trackers de la planche Main : validé, en cours, en revue, à faire. */
const TRACKERS = [
  ['requirements', [255, 58, 66, 33]],
  ['interfaces', [46, 21, 12, 17]],
  ['anomalies', [40, 10, 2, 5]],
] as const;
const WIDTHS: readonly (readonly CardWidth[])[] = [[3, 3, 6], [4, 8], [12]];

function Tickets({
  rows,
}: {
  rows: readonly { key: string; title: string; tone: StatusTone; status: string }[];
}) {
  return (
    <ul className="gal__tickets">
      {rows.map((row) => (
        <li className="gal__ticket" key={row.key}>
          <KeyChip>{row.key}</KeyChip>
          <span className="gal__ticket-title">{row.title}</span>
          <StatusPill tone={row.tone} label={row.status} />
        </li>
      ))}
    </ul>
  );
}

export function CardsDemo({ m }: { m: Messages }) {
  const c = m.cards;
  const locale = useLocale();
  const percent = (n: number) =>
    new Intl.NumberFormat(locale, { style: 'percent' }).format(n / 100);
  const legend = [
    { key: 'done', label: m.measures.done },
    { key: 'doing', label: m.measures.doing },
    { key: 'review', label: m.measures.review },
    { key: 'todo', label: m.measures.todo },
  ].map((item, index) => ({ ...item, tone: PART_TONES[index] ?? 'neutral' }));
  const rows = [
    { key: SAMPLE_KEYS[0], title: c.ticketReview, tone: 'orange', status: c.statusReview },
    { key: SAMPLE_KEYS[1], title: c.ticketDoing, tone: 'blue', status: c.statusDoing },
    { key: SAMPLE_KEYS[2], title: c.ticketDue, tone: 'red', status: c.due },
  ] as const;
  return (
    <div className="gal__stack gal__stack--fill">
      <DashboardGrid>
        <KpiCard label={c.kpiCoverage} value={percent(87)} hint={c.kpiCoverageHint} href={HERE}>
          <Gauge
            size="sm"
            label={c.kpiCoverage}
            showLabel={false}
            state="validated"
            stateLabel={c.kpiCoverageState}
            value={87}
            valueText={percent(87)}
          />
        </KpiCard>
        <KpiCard
          label={c.kpiSuspect}
          value="14"
          hint={c.kpiSuspectHint}
          tone="suspect"
          href={HERE}
        />
        <KpiCard
          label={c.kpiBlocked}
          value="6"
          hint={c.kpiBlockedHint}
          tone="blocking"
          href={HERE}
        />
        <KpiCard label={c.kpiReview} value={c.kpiReviewValue} hint={c.kpiReviewHint} href={HERE} />
        <DashboardCard
          title={c.progress}
          headingLevel={3}
          source={{ href: HERE, label: c.seeAll }}
          width={8}
        >
          <ul className="gal__trackers">
            {TRACKERS.map(([key, values]) => {
              const label = m.measures[key];
              return (
                <li className="gal__tracker" key={key}>
                  <span>{label}</span>
                  <StackedBar
                    label={label}
                    parts={legend.map((item, index) => ({
                      key: item.key,
                      label: item.label,
                      value: values[index] ?? 0,
                      tone: item.tone,
                    }))}
                  />
                  <span className="gal__value">{values.reduce((sum, n) => sum + n, 0)}</span>
                </li>
              );
            })}
          </ul>
          <StackedBarLegend items={legend} label={m.measures.legend} />
        </DashboardCard>
        <DashboardCard
          title={c.mine}
          headingLevel={3}
          count={rows.length}
          source={{ href: HERE, label: c.seeAll }}
          width={4}
        >
          <Tickets rows={rows} />
        </DashboardCard>
      </DashboardGrid>
      <h3 className="gal__card-title">{c.widthsTitle}</h3>
      <DashboardGrid>
        {WIDTHS.flat().map((width, index) => (
          <DashboardCard
            key={index}
            title={c.widthCard(width)}
            headingLevel={4}
            source={{ href: HERE, label: c.seeAll }}
            width={width}
          >
            <span className="gal__value">{c.widthBody(width)}</span>
          </DashboardCard>
        ))}
      </DashboardGrid>
    </div>
  );
}

type View = 'loading' | 'ready' | 'empty' | 'error' | 'forbidden' | 'offline' | 'partial';
const VIEWS: readonly View[] = [
  'loading',
  'ready',
  'empty',
  'error',
  'forbidden',
  'offline',
  'partial',
];

/** Le contenu d'une carte « Mes tickets » dans chacun des sept états ; `compact` : dans une carte, sinon pleine largeur. */
function viewOf(
  view: View,
  v: Messages['viewStates'],
  compact: boolean,
  onReady: () => void,
): ReactNode {
  const action = { onPress: onReady };
  const rows = [
    { key: SAMPLE_KEYS[0], title: v.ticketReview, tone: 'orange', status: v.statusReview },
    { key: SAMPLE_KEYS[1], title: v.ticketDoing, tone: 'blue', status: v.statusDoing },
  ] as const;
  switch (view) {
    case 'loading':
      return <Skeleton label={v.loadingLabel} lines={4} />;
    case 'ready':
      return <Tickets rows={rows} />;
    case 'empty':
      return (
        <EmptyState
          compact={compact}
          title={v.emptyTitle}
          message={v.emptyMessage}
          action={{ ...action, label: v.emptyAction }}
        />
      );
    case 'error':
      return (
        <ErrorState
          compact={compact}
          title={v.errorTitle}
          message={v.errorMessage}
          retry={{ ...action, label: v.errorRetry }}
          reference={{ label: v.errorReference, value: v.errorReferenceValue }}
        />
      );
    case 'forbidden':
      return (
        <ForbiddenState
          compact={compact}
          title={v.forbiddenTitle}
          message={v.forbiddenMessage}
          whoLabel={v.who}
          whoCanAct={[v.whoRole, v.whoPerson]}
          request={{ ...action, label: v.forbiddenRequest }}
        />
      );
    case 'offline':
      return (
        <OfflineState
          compact={compact}
          title={v.offlineTitle}
          message={v.offlineMessage}
          lastSync={v.offlineSync}
          retry={{ ...action, label: v.offlineRetry }}
        />
      );
    case 'partial':
      return (
        <>
          <PartialNotice message={v.partialMessage} retry={{ ...action, label: v.partialRetry }} />
          <Tickets rows={rows} />
        </>
      );
  }
}

export function ViewStatesDemo({ m }: { m: Messages }) {
  const v = m.viewStates;
  const [view, setView] = useState<View>('loading');
  return (
    <div className="gal__stack gal__stack--fill">
      <Choice
        legend={v.switcher}
        name="gal-view-state"
        value={view}
        options={VIEWS.map((value) => ({ value, label: v[value] }))}
        onChange={setView}
      />
      <DashboardGrid>
        <DashboardCard
          title={v.card}
          headingLevel={3}
          source={{ href: HERE, label: m.cards.seeAll }}
          width={6}
          busy={view === 'loading'}
        >
          {viewOf(view, v, true, () => setView('ready'))}
        </DashboardCard>
      </DashboardGrid>
      <h3 className="gal__card-title">{v.compactTitle}</h3>
      <DashboardGrid>
        {VIEWS.filter((value) => value !== 'ready' && value !== 'loading').map((value) => (
          <DashboardCard
            key={value}
            title={v[value]}
            headingLevel={4}
            width={4}
            source={{ href: HERE, label: m.cards.seeAll }}
          >
            {viewOf(value, v, true, () => undefined)}
          </DashboardCard>
        ))}
        <DashboardCard
          title={v.loading}
          headingLevel={4}
          source={{ href: HERE, label: m.cards.seeAll }}
          width={4}
          busy
        >
          {viewOf('loading', v, true, () => undefined)}
        </DashboardCard>
      </DashboardGrid>
      <h3 className="gal__card-title">{v.pageTitle}</h3>
      <div className="gal__samples">
        <div className="gal__frame">
          <EmptyState
            title={v.pageEmptyTitle}
            message={v.pageEmptyMessage}
            action={{ onPress: () => undefined, label: v.pageEmptyAction }}
          />
        </div>
        <div className="gal__frame">
          <ForbiddenState
            title={v.forbiddenTitle}
            message={v.forbiddenMessage}
            whoLabel={v.who}
            whoCanAct={[v.whoRole, v.whoPerson]}
            request={{ onPress: () => undefined, label: v.forbiddenRequest }}
          />
        </div>
      </div>
    </div>
  );
}
