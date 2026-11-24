import { useState } from 'react';
import {
  Chart,
  DashboardCard,
  DashboardGrid,
  Switch,
  type ChartCategory,
  type ChartSeries,
} from '@athena/ui-v2';
import { useLocale } from '../i18n';
import type { GalleryMessages } from './messages';

/**
 * Graphique de `@athena/ui-v2` (lot L15b). Aucune planche ne dessine de graphique : l'avancement par tracker reprend la planche Main
 * (les mêmes cinq trackers, les mêmes quatre états) ; les courbes, les aires et les barres groupées sont dérivées du même motif de
 * carte. Chaque point mène à `#…` : la galerie n'a pas de ticket à ouvrir. Les textes sont ceux de la galerie.
 */
type Messages = GalleryMessages['components'];

/** Cinq trackers de la planche Main : validé, en cours, en revue, à faire. */
const TRACKERS = [
  ['requirements', [256, 74, 40, 42]],
  ['interfaces', [46, 24, 14, 12]],
  ['tasks', [128, 60, 20, 30]],
  ['tests', [124, 63, 33, 81]],
  ['anomalies', [38, 12, 3, 4]],
] as const;

const WEEKS = 8;
const REMAINING = [120, 112, 101, 95, 83, 70, 58, 41] as const;
const IDEAL = [120, 105, 90, 75, 60, 45, 30, 15] as const;
const FLOW = [
  [40, 38, 35, 33, 30, 26, 22, 18],
  [12, 18, 22, 25, 27, 29, 28, 26],
  [8, 14, 23, 32, 43, 55, 70, 86],
] as const;
const TEAMS = [
  [32, 28, 40, 18],
  [29, 31, 34, 20],
] as const;

const hrefs = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `#${prefix}-${i + 1}`);

export function ChartsDemo({ m }: { m: Messages }) {
  const t = m.chart;
  const locale = useLocale();
  const [decals, setDecals] = useState(false);
  const [exportedFile, setExportedFile] = useState('');

  const trackerCategories: ChartCategory[] = TRACKERS.map(([key]) => ({
    key,
    label: t.trackers[key],
  }));
  const trackerSeries: ChartSeries[] = t.states.map((label, index) => ({
    key: ['validated', 'in-progress', 'review', 'todo'][index] as string,
    label,
    values: TRACKERS.map(([, parts]) => parts[index] as number),
    hrefs: TRACKERS.map(([key]) => `#${key}-${index}`),
  }));
  const weeks: ChartCategory[] = Array.from({ length: WEEKS }, (_, i) => ({
    key: `w${i + 1}`,
    label: t.week(i + 1),
  }));
  const burndown: ChartSeries[] = [
    { key: 'remaining', label: t.remaining, values: REMAINING, hrefs: hrefs('semaine', WEEKS) },
    { key: 'ideal', label: t.ideal, values: IDEAL },
  ];
  const flow: ChartSeries[] = t.flow.map((label, index) => ({
    key: ['todo', 'in-progress', 'done'][index] as string,
    label,
    values: FLOW[index] as readonly number[],
  }));
  const teamCategories: ChartCategory[] = t.teams.map((label, index) => ({
    key: `t${index}`,
    label,
  }));
  const load: ChartSeries[] = [
    { key: 'planned', label: t.planned, values: TEAMS[0], hrefs: hrefs('equipe', 4) },
    { key: 'consumed', label: t.consumed, values: TEAMS[1], hrefs: hrefs('equipe', 4) },
  ];
  const gaps: ChartSeries[] = [
    { key: 'remaining', label: t.remaining, values: [120, null, 101, null, 83, 70, null, 41] },
  ];
  const exported = (fileName: string) => setExportedFile(fileName);

  return (
    <div className="gal__stack gal__stack--fill">
      <div className="gal__row">
        <Switch isSelected={decals} onChange={setDecals}>
          {t.decalsLabel}
        </Switch>
        <p className="gal__note" role="status">
          {exportedFile ? t.exported(exportedFile) : ''}
        </p>
      </div>
      <DashboardGrid>
        <DashboardCard
          title={t.progressTitle}
          headingLevel={3}
          width={8}
          source={{ href: '#gal-components-chart', label: m.cards.seeAll }}
        >
          <Chart
            title={t.progressTitle}
            kind="bar"
            stacked
            horizontal
            categories={trackerCategories}
            series={trackerSeries}
            locale={locale}
            decals={decals ? true : 'auto'}
            marking={t.marking}
            computedAt={t.computedAt}
            onNavigate={() => undefined}
            onExport={exported}
            messages={t.messages}
          />
        </DashboardCard>
        <DashboardCard
          title={t.burndownTitle}
          headingLevel={3}
          width={4}
          source={{ href: '#gal-components-chart', label: m.cards.seeAll }}
        >
          <Chart
            title={t.burndownTitle}
            kind="line"
            categories={weeks}
            series={burndown}
            locale={locale}
            decals={decals ? true : 'auto'}
            marking={t.marking}
            onNavigate={() => undefined}
            onExport={exported}
            messages={t.messages}
          />
        </DashboardCard>
        <DashboardCard
          title={t.flowTitle}
          headingLevel={3}
          width={6}
          source={{ href: '#gal-components-chart', label: m.cards.seeAll }}
        >
          <Chart
            title={t.flowTitle}
            kind="area"
            stacked
            categories={weeks}
            series={flow}
            locale={locale}
            decals={decals ? true : 'auto'}
            marking={t.marking}
            messages={t.messages}
          />
        </DashboardCard>
        <DashboardCard
          title={t.loadTitle}
          headingLevel={3}
          width={6}
          source={{ href: '#gal-components-chart', label: m.cards.seeAll }}
        >
          <Chart
            title={t.loadTitle}
            kind="bar"
            categories={teamCategories}
            series={load}
            locale={locale}
            unit={t.days}
            decals={decals ? true : 'auto'}
            partial={t.partial}
            onNavigate={() => undefined}
            marking={t.marking}
            messages={t.messages}
          />
        </DashboardCard>
      </DashboardGrid>
      <h3 className="gal__subtitle">{t.statesTitle}</h3>
      <DashboardGrid>
        <DashboardCard
          title={t.busyTitle}
          headingLevel={4}
          width={4}
          busy
          source={{ href: '#gal-components-chart', label: m.cards.seeAll }}
        >
          <Chart
            title={t.busyTitle}
            kind="bar"
            categories={weeks}
            series={burndown}
            busy
            messages={t.messages}
          />
        </DashboardCard>
        <DashboardCard
          title={t.emptyTitle}
          headingLevel={4}
          width={4}
          source={{ href: '#gal-components-chart', label: m.cards.seeAll }}
        >
          <Chart
            title={t.emptyTitle}
            kind="bar"
            categories={weeks}
            series={[{ key: 'none', label: t.remaining, values: [] }]}
            messages={t.messages}
          />
        </DashboardCard>
        <DashboardCard
          title={t.gapsTitle}
          headingLevel={4}
          width={4}
          source={{ href: '#gal-components-chart', label: m.cards.seeAll }}
        >
          <Chart
            title={t.gapsTitle}
            kind="line"
            categories={weeks}
            series={gaps}
            locale={locale}
            messages={t.messages}
          />
        </DashboardCard>
      </DashboardGrid>
    </div>
  );
}
