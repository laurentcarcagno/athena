import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AriaLink,
  Avatar,
  Button,
  ButtonLink,
  DashboardCard,
  DashboardGrid,
  Gauge,
  KeyChip,
  KpiCard,
  Skeleton,
  StackedBar,
  StackedBarLegend,
  StatePill,
  StatusPill,
  ErrorState,
} from '@athena/ui-v2';
import { useT, useLocale } from '../i18n';
import { formatDay, relativeTime } from '../ticket/format';
import { toneOf } from '../ticket/model';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { DashboardBoard } from '../dashboard/DashboardBoard';
import { CardState, useDayLabels } from '../dashboard/WidgetContent';
import { HEALTH_PILL, activityTextOf, partsOfTracker, rowsOfHits } from '../dashboard/widget-model';
import {
  NOTE_PILL,
  datesOf,
  kpiCardsOf,
  milestonesOf,
  myOpenHref,
  worstLevelOf,
  type NoteLevel,
  type StatusNote,
} from './overview-model';
import {
  useMyOpenTickets,
  useProjectActivity,
  useProjectKpis,
  useProjectMeta,
  useProjectReleases,
  useProjectTrackers,
  useStatusNotes,
} from './use-overview';
import { StatusNoteDialog } from './StatusNoteDialog';
import { LifecycleControl } from './LifecycleControl';
import '../dashboard/dashboard.css';
import { FavoriteToggle } from '../shell/FavoriteToggle';
import { PluginCards } from '../plugins/PluginCards';
import { useVisit } from '../shell/pins';
import { pinEntryOf } from '../shell/pins-model';
import './overview.css';

/**
 * Écran Vue d'ensemble du projet (`/p/:p`, lot L41, maquette Main) : l'en-tête du projet (clé, nom, méta : dates prévues,
 * sponsor, description, modules actifs, santé), la note de statut (météo), puis le bento — quatre cartes KPI, avancement
 * par tracker, activité récente, « à traiter par moi », jalons à venir — et le moteur de tableaux de bord du projet (L35)
 * dessous. Chaque carte mène à sa recherche ou sa vue source.
 */
export function ProjectOverviewScreen() {
  const { p = '' } = useParams();
  const t = useT();
  const O = t.overview;
  const locale = useLocale();
  const shell = useShell();
  const now = Date.now();

  const meta = useProjectMeta(p);
  const notes = useStatusNotes(p);
  const kpis = useProjectKpis(p);
  const trackers = useProjectTrackers(p);
  const activity = useProjectActivity(p);
  const mine = useMyOpenTickets(p);
  const releases = useProjectReleases(p);

  const [noteOpen, setNoteOpen] = useState(false);
  const canWriteNote = hasAny(shell.roles, ['pm', 'admin']);

  const projectName =
    kpis.state.status === 'ready' && kpis.state.value.project.name !== ''
      ? kpis.state.value.project.name
      : p;
  const health = kpis.state.status === 'ready' ? kpis.state.value.health : null;
  // Favori et visite du projet (L81), une fois son nom connu.
  const pinEntry = useMemo(
    () => (kpis.state.status === 'ready' ? pinEntryOf('project', p, p, projectName) : null),
    [kpis.state.status, p, projectName],
  );
  useVisit(pinEntry);
  const members = kpis.state.status === 'ready' ? kpis.state.value.project.members : null;

  const kpiCards = useMemo(() => {
    if (kpis.state.status !== 'ready' || releases.state.status !== 'ready') return null;
    return kpiCardsOf(kpis.state.value, releases.state.value, p, now, {
      progress: O.kpis.progress,
      progressHint: O.kpis.progressHint,
      late: O.kpis.late,
      lateHint: O.kpis.lateHint,
      blocked: O.kpis.blocked,
      blockedHint: O.kpis.blockedHint,
      next: O.kpis.next,
      nextHint: O.kpis.nextHint,
      noNext: O.kpis.noNext,
      daysLeft: O.kpis.daysLeft,
      atqlLate: O.kpis.atqlLate,
      atqlBlocked: O.kpis.atqlBlocked,
    });
  }, [kpis.state, releases.state, p, now, O]);

  const modules = shell.project?.status === 'ready' ? [...shell.project.value.modules] : [];
  const day = (iso: string) => formatDay(iso, locale);
  const latestNote = notes.state.status === 'ready' ? (notes.state.value[0] ?? null) : null;

  return (
    <div className="ath-page ath-dashboard-page">
      <div className="ath-dashboard__title-row ath-overview__head">
        <KeyChip>{p}</KeyChip>
        <h1 className="ath-page__title">{projectName}</h1>
        <FavoriteToggle entry={pinEntry} subject={t.pins.subjects.project(p)} />
        {health ? (
          <StatePill
            className="ath-overview__health"
            state={HEALTH_PILL[health.state]}
            label={`${O.health.label} : ${O.health.states[health.state]}`}
          />
        ) : null}
        <LifecycleControl project={p} />
        <ButtonLink
          className="ath-overview__sheet"
          href={`/p/${encodeURIComponent(p)}/fiche`}
          variant="secondary"
          size="sm"
        >
          {t.fiche.open}
        </ButtonLink>
      </div>

      <MetaLine
        meta={meta.state}
        reload={meta.reload}
        members={members}
        modules={modules}
        day={day}
      />

      <section className="ath-overview__note" aria-labelledby="ath-overview-note-title">
        <div className="ath-overview__note-head">
          <h2 id="ath-overview-note-title" className="ath-overview__note-title">
            {O.note.title}
          </h2>
          {canWriteNote ? (
            <Button variant="secondary" size="sm" onPress={() => setNoteOpen(true)}>
              {O.note.write}
            </Button>
          ) : null}
        </div>
        {notes.state.status === 'loading' ? (
          <Skeleton label={O.loading} lines={2} />
        ) : notes.state.status === 'error' ? (
          <ErrorState
            compact
            title={O.loadError.title}
            retry={{ label: O.loadError.retry, onPress: notes.reload }}
            headingLevel={3}
          />
        ) : latestNote === null ? (
          <p className="ath-overview__note-empty">{O.note.none}</p>
        ) : (
          <LatestNote note={latestNote} />
        )}
      </section>
      {canWriteNote ? (
        <StatusNoteDialog
          project={p}
          open={noteOpen}
          onClose={() => setNoteOpen(false)}
          onWritten={notes.reload}
        />
      ) : null}

      <DashboardGrid className="ath-overview__grid">
        {kpiCards === null ? (
          <div className="ath-overview__kpi-loading">
            <Skeleton label={O.loading} lines={2} />
          </div>
        ) : (
          kpiCards.map((kpi) => (
            <KpiCard
              key={kpi.key}
              label={kpi.label}
              value={kpi.value}
              hint={kpi.hint}
              {...(kpi.tone ? { tone: kpi.tone } : {})}
              href={kpi.href}
              width={3}
            >
              {kpi.gauge !== null ? (
                <Gauge
                  label={kpi.label}
                  value={kpi.gauge}
                  max={100}
                  valueText={`${kpi.gauge} %`}
                  size="sm"
                  showLabel={false}
                />
              ) : null}
            </KpiCard>
          ))
        )}

        <DashboardCard
          className="ath-overview__card"
          title={O.trackers.title}
          width={8}
          source={{ href: `/p/${encodeURIComponent(p)}/trackers`, label: O.trackers.source }}
        >
          <CardState
            state={trackers.state}
            reload={trackers.reload}
            skeleton={O.loading}
            empty={{
              title: O.trackers.empty,
              action: { label: O.trackers.source, href: `/p/${encodeURIComponent(p)}/trackers` },
            }}
            isEmpty={(v) => v.trackers.length === 0}
          >
            {(v) => (
              <>
                <StackedBarLegend
                  label={O.trackers.legend}
                  items={[
                    { key: 'done', label: O.trackers.cats.done, tone: 'validated' },
                    { key: 'inProgress', label: O.trackers.cats.inProgress, tone: 'in-progress' },
                    { key: 'todo', label: O.trackers.cats.todo, tone: 'neutral' },
                  ]}
                />
                <ul className="ath-dashboard__rows">
                  {v.trackers.map((tr) => {
                    const parts = partsOfTracker(tr);
                    const open = parts
                      .filter((x) => x.key !== 'done')
                      .reduce((n, x) => n + x.value, 0);
                    return (
                      <li key={tr.key} className="ath-dashboard__tracker">
                        <div className="ath-dashboard__tracker-head">
                          <AriaLink
                            className="ath-dashboard__tracker-link"
                            href={`/p/${encodeURIComponent(p)}/t/${encodeURIComponent(tr.key)}/tableau`}
                          >
                            {tr.name}
                          </AriaLink>
                          <span className="ath-dashboard__tracker-count">
                            {O.trackers.openOf(open, tr.artifacts)}
                          </span>
                        </div>
                        <StackedBar
                          label={O.trackers.bar(
                            tr.name,
                            parts[0]!.value,
                            parts[1]!.value,
                            parts[2]!.value,
                          )}
                          parts={parts.map((x) => ({
                            key: x.key,
                            label:
                              O.trackers.cats[
                                x.key === 'todo'
                                  ? 'todo'
                                  : x.key === 'in_progress'
                                    ? 'inProgress'
                                    : 'done'
                              ],
                            value: x.value,
                            tone: x.tone,
                          }))}
                        />
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </CardState>
        </DashboardCard>

        <DashboardCard
          className="ath-overview__card"
          title={O.activity.title}
          width={4}
          rows={2}
          source={{
            href: `/p/${encodeURIComponent(p)}/rapports/activite`,
            label: O.activity.all,
            placement: 'footer',
          }}
        >
          <ActivitySection project={p} state={activity.state} reload={activity.reload} />
        </DashboardCard>

        <DashboardCard
          className="ath-overview__card"
          title={O.mine.title}
          width={4}
          {...(mine.state.status === 'ready'
            ? { count: O.mine.count(mine.state.value.total) }
            : {})}
          source={{ href: myOpenHref(p), label: O.mine.all }}
        >
          <CardState
            state={mine.state}
            reload={mine.reload}
            skeleton={O.loading}
            empty={{ title: O.mine.empty, action: { label: O.mine.all, href: myOpenHref(p) } }}
            isEmpty={(v) => v.hits.length === 0}
            countOf={(v) => v.total}
          >
            {(v) => (
              <ul className="ath-dashboard__rows">
                {rowsOfHits(v.hits).map((row) => (
                  <li key={row.key} className="ath-dashboard__row">
                    <AriaLink
                      className="ath-dashboard__row-link"
                      href={`/p/${encodeURIComponent(p)}/a/${encodeURIComponent(row.key)}`}
                      aria-label={O.mine.open(row.key, row.title)}
                    >
                      <KeyChip size="sm" quiet>
                        {row.key}
                      </KeyChip>
                      <span className="ath-dashboard__row-title">{row.title}</span>
                      <StatusPill tone={toneOf(row.statusColor)} label={row.statusName} />
                    </AriaLink>
                  </li>
                ))}
              </ul>
            )}
          </CardState>
        </DashboardCard>

        <DashboardCard
          className="ath-overview__card"
          title={O.milestones.title}
          width={4}
          source={{
            href: `/p/${encodeURIComponent(p)}/planning?vue=versions`,
            label: O.milestones.all,
          }}
        >
          <CardState
            state={releases.state}
            reload={releases.reload}
            skeleton={O.loading}
            empty={{
              title: O.milestones.empty,
              action: {
                label: O.milestones.all,
                href: `/p/${encodeURIComponent(p)}/planning?vue=versions`,
              },
            }}
            isEmpty={(v) => milestonesOf(v).length === 0}
          >
            {(v) => (
              <ol className="ath-overview__milestones">
                {milestonesOf(v).map((m) => (
                  <li key={m.id} className="ath-overview__milestone">
                    <span className="ath-overview__milestone-dot" aria-hidden="true" />
                    <b className="ath-overview__milestone-date">{day(m.endsOn)}</b>
                    <span className="ath-overview__milestone-name">
                      {m.name}
                      <span className="ath-overview__milestone-state">
                        {O.milestones.states[m.state as 'planned' | 'released'] ?? m.state}
                      </span>
                    </span>
                    <span className="ath-overview__milestone-left">
                      {O.milestones.itemsLeft(m.itemsLeft)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardState>
        </DashboardCard>
      </DashboardGrid>

      <DashboardBoard scope={{ project: p }} />
      <PluginCards project={p} />
    </div>
  );
}

/** La ligne de méta sous le titre : dates prévues, sponsor, membres, modules actifs, description. */
function MetaLine({
  meta,
  reload,
  members,
  modules,
  day,
}: {
  meta: ReturnType<typeof useProjectMeta>['state'];
  reload: () => void;
  members: number | null;
  modules: readonly string[];
  day: (iso: string) => string;
}) {
  const t = useT();
  const O = t.overview;
  if (meta.status === 'loading') return <Skeleton label={O.loading} lines={1} />;
  if (meta.status === 'error')
    return (
      <div className="ath-overview__meta">
        <ErrorState
          compact
          title={O.loadError.title}
          retry={{ label: O.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      </div>
    );
  const m = meta.value;
  const dates = datesOf(m, day);
  const bits: string[] = [];
  if (dates) bits.push(O.meta.dates(dates));
  if (m.sponsorName) bits.push(O.meta.sponsor(m.sponsorName));
  if (members !== null) bits.push(O.meta.members(members));
  return (
    <div className="ath-overview__meta">
      <p className="ath-overview__meta-line">
        {bits.length > 0 ? bits.join(' · ') : O.meta.noMeta}
      </p>
      {modules.length > 0 ? (
        <p className="ath-overview__meta-line ath-overview__meta-modules">
          {O.meta.modules} :{' '}
          {modules
            .map(
              (key) => t.shell.refused.modules[key as keyof typeof t.shell.refused.modules] ?? key,
            )
            .join(', ')}
        </p>
      ) : null}
      {m.description !== '' ? (
        <p className="ath-overview__description">
          <span className="ath-visually-hidden">{O.meta.descriptionLabel} : </span>
          {m.description}
        </p>
      ) : null}
    </div>
  );
}

/** La dernière note de statut : auteur et date, les cinq axes en pastilles, le commentaire. */
function LatestNote({ note }: { note: StatusNote }) {
  const t = useT();
  const O = t.overview;
  const locale = useLocale();
  const axes: Array<[string, NoteLevel | null]> = [
    ['schedule', note.schedule],
    ['scope', note.scope],
    ['risk', note.risk],
    ['resources', note.resources],
    ['cost', note.cost],
  ];
  return (
    <div className="ath-overview__note-body">
      <p className="ath-overview__note-author">
        <StatePill
          state={NOTE_PILL[worstLevelOf(note)]}
          label={O.note.levels[worstLevelOf(note)]}
        />{' '}
        {O.note.latest(
          note.authorName ?? note.author,
          formatDay(note.writtenAt.slice(0, 10), locale),
        )}{' '}
        · {relativeTime(note.writtenAt, locale, Date.now(), '')}
      </p>
      <ul className="ath-overview__note-axes" aria-label={O.note.title}>
        {axes.map(([axis, level]) =>
          level === null ? null : (
            <li key={axis}>
              <StatePill
                state={NOTE_PILL[level]}
                label={`${O.note.axes[axis as keyof typeof O.note.axes]} : ${O.note.levels[level]}`}
              />
            </li>
          ),
        )}
      </ul>
      {note.comment !== '' ? <p className="ath-overview__note-comment">{note.comment}</p> : null}
    </div>
  );
}

/** La carte « Activité récente » : le flux du projet, chaque entrée menant au ticket. */
function ActivitySection({
  project,
  state,
  reload,
}: {
  project: string;
  state: ReturnType<typeof useProjectActivity>['state'];
  reload: () => void;
}) {
  const t = useT();
  const O = t.overview;
  const days = useDayLabels();
  const now = Date.now();
  const href = `/p/${encodeURIComponent(project)}/rapports/activite`;
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={O.loading}
      empty={{ title: O.activity.empty, action: { label: O.activity.all, href } }}
      isEmpty={(feed) => feed.items.length === 0}
      countOf={(feed) => feed.items.length}
    >
      {(feed) => (
        <ul className="ath-dashboard__feed">
          {feed.items.map((entry) => (
            <li key={entry.id} className="ath-dashboard__feed-row">
              <Avatar name={entry.actorName} size="sm" decorative />
              <div className="ath-dashboard__feed-body">
                <AriaLink
                  className="ath-dashboard__feed-text"
                  href={`/p/${encodeURIComponent(project)}/a/${encodeURIComponent(entry.key)}`}
                >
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
