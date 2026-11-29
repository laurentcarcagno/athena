import type { CSSProperties } from 'react';
import type { ReactNode } from 'react';
import {
  AriaLink,
  CoverageRing,
  StackedBar,
  StackedBarLegend,
  StatePill,
  StatusPill,
  type SemanticState,
  type StatusTone,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { projectOf, sourceOf, type DashboardScope, type Placed } from './dashboard-model';
import { CardState } from './WidgetContent';
import {
  HEALTH_PILL,
  flowAreaOf,
  indicatorTilesOf,
  nextReleaseOf,
  partsOfTracker,
  velocityBarsOf,
  RUN_TONE,
  type Kpis,
  type Pipelines,
  type Quality,
  type ReleaseView,
  type Velocity,
} from './widget-model';
import {
  useWidgetBadges,
  useWidgetFlow,
  useWidgetIndicators,
  useWidgetKpis,
  useWidgetOverview,
  useWidgetPipelines,
  useWidgetQuality,
  useWidgetReleases,
  useWidgetVelocity,
} from './use-widgets';

/**
 * Les cartes de pilotage d'un projet (L37) : trackers, indicateurs, flux cumulé, vélocité, prochaine version, infos
 * générales, avancement, indicateurs clés, santé, sprint, pipelines, qualité et badges. Chaque carte lit les routes de
 * la page correspondante, sous les droits de la personne, et garde son lien source (rendu par le moteur).
 */

/** L'adresse d'une recherche du projet, dans `?atql=`. */
const searchHref = (project: string, atql: string) =>
  `/p/${encodeURIComponent(project)}/recherche?atql=${encodeURIComponent(atql)}`;

// — trackers (`trackers`, `tracker-status`) ————————————————————————————————————

/** Une barre empilée par tracker, répartie par catégorie de statut ; chaque barre mène au tableau du tracker. */
export function TrackersCard({
  widget,
  scope,
  onCount,
}: {
  widget: Placed;
  scope: DashboardScope;
  onCount?: ((n: number | null) => void) | undefined;
}) {
  const t = useT();
  const c = t.dashboard.card.trackers;
  const { state, reload } = useWidgetOverview(widget, scope);
  const source = sourceOf(widget, scope);
  const p = projectOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => v.trackers.length === 0}
      countOf={(v) => v.trackers.length}
      onCount={onCount}
    >
      {({ trackers }) => (
        <>
          <ul className="ath-dashboard__rows">
            {trackers.map((tr) => {
              const parts = partsOfTracker(tr);
              const open = parts.filter((x) => x.key !== 'done').reduce((n, x) => n + x.value, 0);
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
                      {c.openOf(open, tr.artifacts)}
                    </span>
                  </div>
                  <StackedBar
                    label={c.bar(tr.name, parts[0]!.value, parts[1]!.value, parts[2]!.value)}
                    parts={parts.map((x) => ({
                      key: x.key,
                      label:
                        c.cats[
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
          <StackedBarLegend
            label={c.legend}
            items={[
              { key: 'todo', label: c.cats.todo, tone: 'neutral' },
              { key: 'in_progress', label: c.cats.inProgress, tone: 'in-progress' },
              { key: 'done', label: c.cats.done, tone: 'validated' },
            ]}
          />
        </>
      )}
    </CardState>
  );
}

// — indicateurs (`indicators`) —————————————————————————————————————————————————

/** Trois tuiles (ouverts, en cours, terminés) avec la variation sur 7 jours. */
export function IndicatorsCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.indicators;
  const { state, reload } = useWidgetIndicators(widget, scope);
  const source = sourceOf(widget, scope);
  const labels = { open: c.open, inProgress: c.inProgress, done: c.done } as const;
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: t.dashboard.card.flow.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={([flow]) => flow.length === 0}
    >
      {([flow, dash]) => (
        <>
          <ul className="ath-dashboard__tiles">
            {indicatorTilesOf(dash, flow).map((tile) => (
              <li key={tile.key} className="ath-dashboard__tile">
                <span className="ath-dashboard__tile-value">{tile.value}</span>
                <span className="ath-dashboard__tile-label">{labels[tile.key]}</span>
                {tile.delta !== null ? (
                  <span className="ath-dashboard__tile-delta">{c.delta(tile.delta)}</span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="ath-dashboard__hint-text">
            {c.total(dash.byCategory.todo + dash.byCategory.in_progress + dash.byCategory.done)}
          </p>
        </>
      )}
    </CardState>
  );
}

// — flux cumulé (`flow`) ———————————————————————————————————————————————————————

/** Aires empilées du flux cumulé sur 7 jours, avec l'axe des dates et la légende. */
export function FlowCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.flow;
  const tr = t.dashboard.card.trackers;
  const { state, reload } = useWidgetFlow(widget, scope);
  const source = sourceOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(days) => days.length === 0}
    >
      {(days) => {
        const last = days[days.length - 1]!;
        return (
          <>
            <svg
              className="ath-dashboard__flow"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              role="img"
              aria-label={c.label(last.todo, last.in_progress, last.done)}
            >
              <polygon className="ath-dashboard__flow-done" points={flowAreaOf(days, 2)} />
              <polygon className="ath-dashboard__flow-in-progress" points={flowAreaOf(days, 1)} />
              <polygon className="ath-dashboard__flow-todo" points={flowAreaOf(days, 0)} />
            </svg>
            <div className="ath-dashboard__flow-axis" aria-hidden="true">
              <span>{formatDay(days[0]!.date, locale)}</span>
              <span>{formatDay(last.date, locale)}</span>
            </div>
            <StackedBarLegend
              label={c.legend}
              items={[
                { key: 'todo', label: tr.cats.todo, tone: 'neutral' },
                { key: 'in_progress', label: tr.cats.inProgress, tone: 'in-progress' },
                { key: 'done', label: tr.cats.done, tone: 'validated' },
              ]}
            />
          </>
        );
      }}
    </CardState>
  );
}

// — vélocité (`velocity`) ———————————————————————————————————————————————————————

/** Engagé et réalisé par sprint (6 derniers), avec la ligne de la moyenne. */
export function VelocityCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.velocity;
  const { state, reload } = useWidgetVelocity(widget, scope);
  const source = sourceOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => velocityBarsOf(v).length === 0}
    >
      {(v: Velocity) => {
        const bars = velocityBarsOf(v);
        const max = Math.max(1, ...bars.flatMap((s) => [s.committed, s.completed]));
        const w = 100 / bars.length;
        return (
          <>
            <svg
              className="ath-dashboard__velocity"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              role="img"
              aria-label={c.label(v.average)}
            >
              {bars.map((s, i) => (
                <g key={s.sprint}>
                  <title>{c.bar(s.sprint, s.committed, s.completed)}</title>
                  <rect
                    className="ath-dashboard__velocity-committed"
                    x={i * w + w * 0.15}
                    y={100 - (s.committed / max) * 80 - 12}
                    width={w * 0.33}
                    height={(s.committed / max) * 80}
                  />
                  <rect
                    className="ath-dashboard__velocity-completed"
                    x={i * w + w * 0.52}
                    y={100 - (s.completed / max) * 80 - 12}
                    width={w * 0.33}
                    height={(s.completed / max) * 80}
                  />
                  <text
                    className="ath-dashboard__velocity-label"
                    x={i * w + w / 2}
                    y={98}
                    textAnchor="middle"
                  >
                    {s.sprint}
                  </text>
                </g>
              ))}
              <line
                className="ath-dashboard__velocity-average"
                x1={0}
                x2={100}
                y1={100 - (v.average / max) * 80 - 12}
                y2={100 - (v.average / max) * 80 - 12}
              />
            </svg>
            <StackedBarLegend
              label={c.label(v.average)}
              items={[
                { key: 'committed', label: c.committed, tone: 'neutral' },
                { key: 'completed', label: c.completed, tone: 'validated' },
                { key: 'average', label: c.average(v.average), tone: 'in-progress' },
              ]}
            />
          </>
        );
      }}
    </CardState>
  );
}

// — prochaine version (`release`) ———————————————————————————————————————————————

/** La prochaine version : jours restants, tickets à terminer, avancement et rythme. */
export function ReleaseCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.release;
  const { state, reload } = useWidgetReleases(widget, scope);
  const source = sourceOf(widget, scope);
  const now = Date.now();
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(releases) => nextReleaseOf(releases, now) === null}
    >
      {(releases) => {
        const next = nextReleaseOf(releases, now)!;
        const r = next.release;
        const percent = Math.round(r.progress * 100);
        const elapsed = Math.round(next.elapsed * 100);
        return (
          <>
            <p className="ath-dashboard__lead">
              <strong>{r.name}</strong>{' '}
              <span className="ath-dashboard__hint-text">
                {c.span(formatDay(r.startsOn, locale), formatDay(r.endsOn, locale))}
              </span>
            </p>
            <ul className="ath-dashboard__tiles ath-dashboard__tiles--two">
              <li className="ath-dashboard__tile">
                <span className="ath-dashboard__tile-value">{next.daysLeft}</span>
                <span className="ath-dashboard__tile-label">{c.daysLeft(next.daysLeft)}</span>
              </li>
              <li className="ath-dashboard__tile">
                <span className="ath-dashboard__tile-value">{r.items - r.doneItems}</span>
                <span className="ath-dashboard__tile-label">
                  {c.toFinish(r.items - r.doneItems)}
                </span>
              </li>
            </ul>
            <span
              className="ath-dashboard__bar-track ath-dashboard__progress"
              role="img"
              aria-label={c.progress(percent)}
            >
              <span
                className="ath-dashboard__bar-fill ath-dashboard__progress-fill"
                style={{ '--bar-share': `${percent}%` } as CSSProperties}
              />
            </span>
            <p className="ath-dashboard__hint-text">
              {c.pace(percent, elapsed)}{' '}
              <strong className={next.late ? 'ath-dashboard__text-warning' : undefined}>
                {next.late ? c.late : c.onPace}
              </strong>
            </p>
          </>
        );
      }}
    </CardState>
  );
}

// — KPI du projet (`general-info`, `global-progress`, `key-indicators`, `health`, `sprint-progress`) —

/** Les faits (définition) d'une carte : libellé / valeur. */
function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="ath-dashboard__facts">
      {rows.map(([label, value]) => (
        <div key={label} className="ath-dashboard__fact">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Infos générales du projet : nom, chefs de projet, membres, date de création. */
export function GeneralInfoCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.kpis;
  const { state, reload } = useWidgetKpis(widget, scope);
  const source = sourceOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.unavailable,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(k) => k.project.name === ''}
    >
      {(k: Kpis) => (
        <Facts
          rows={[
            [c.name, `${k.project.name} (${k.project.key})`],
            [c.managers, k.project.managers.length > 0 ? k.project.managers.join(', ') : c.none],
            [c.members, String(k.project.members)],
            [c.since, k.project.createdAt ? formatDay(k.project.createdAt, locale) : c.none],
          ]}
        />
      )}
    </CardState>
  );
}

/** Avancement global du projet : anneau de pourcentage et compteurs par catégorie. */
export function GlobalProgressCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.progress;
  const { state, reload } = useWidgetKpis(widget, scope);
  const source = sourceOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.noTickets,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(k) => k.progress.total === 0}
    >
      {(k: Kpis) => (
        <div className="ath-dashboard__ring-row">
          <CoverageRing
            label={c.label(k.progress.percent, k.progress.done, k.progress.total)}
            value={k.progress.percent}
            valueText={`${k.progress.percent} %`}
          />
          <ul className="ath-dashboard__rows">
            <li>{c.done(k.progress.done)}</li>
            <li>{c.inProgress(k.progress.inProgress)}</li>
            <li>{c.todo(k.progress.todo)}</li>
          </ul>
        </div>
      )}
    </CardState>
  );
}

/** Indicateurs clés : en retard, échéance à 7 jours, vélocité moyenne, et charge par personne. */
export function KeyIndicatorsCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.keyIndicators;
  const { state, reload } = useWidgetKpis(widget, scope);
  const source = sourceOf(widget, scope);
  const p = projectOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: t.dashboard.card.kpis.unavailable,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(k) => k.progress.total === 0}
    >
      {(k: Kpis) => (
        <>
          <ul className="ath-dashboard__tiles">
            <li className="ath-dashboard__tile">
              <AriaLink
                className="ath-dashboard__tile-value ath-dashboard__tile-link"
                href={searchHref(p, 'late()')}
              >
                {k.late}
              </AriaLink>
              <span className="ath-dashboard__tile-label">{c.late}</span>
            </li>
            <li className="ath-dashboard__tile">
              <AriaLink
                className="ath-dashboard__tile-value ath-dashboard__tile-link"
                href={searchHref(
                  p,
                  'category != done AND dueDate >= daysFromNow(0) AND dueDate <= daysFromNow(7)',
                )}
              >
                {k.dueSoon}
              </AriaLink>
              <span className="ath-dashboard__tile-label">{c.dueSoon}</span>
            </li>
            <li className="ath-dashboard__tile">
              <span className="ath-dashboard__tile-value">
                {k.velocity.sprints === 0 ? c.noVelocity : k.velocity.average}
              </span>
              <span className="ath-dashboard__tile-label">{c.velocity}</span>
            </li>
          </ul>
          {k.workload.length > 0 ? (
            <>
              <p className="ath-dashboard__hint-text">{c.workload}</p>
              <ul className="ath-dashboard__rows">
                {k.workload.map((w) => (
                  <li key={w.assignee} className="ath-dashboard__kv-row">
                    <span>{w.assignee}</span>
                    <span className="ath-dashboard__kv-value">{w.count}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
    </CardState>
  );
}

/** Santé du projet : bloqués en grand, pastille de santé, en retard et ouverts. */
export function HealthCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.health;
  const { state, reload } = useWidgetKpis(widget, scope);
  const source = sourceOf(widget, scope);
  const p = projectOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: t.dashboard.card.kpis.unavailable,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(k) => k.progress.total === 0}
    >
      {(k: Kpis) => (
        <>
          <div className="ath-dashboard__kpi">
            <span className="ath-dashboard__kpi-value">{k.blocked}</span>
            <span className="ath-dashboard__kpi-hint">{c.blocked(k.blocked)}</span>
            <StatePill state={HEALTH_PILL[k.health.state]} label={c.states[k.health.state]} />
          </div>
          <Facts
            rows={[
              [
                c.late,
                <AriaLink className="ath-dashboard__inline-link" href={searchHref(p, 'late()')}>
                  {k.late}
                </AriaLink>,
              ],
              [
                c.open,
                <AriaLink
                  className="ath-dashboard__inline-link"
                  href={searchHref(p, 'category != done')}
                >
                  {k.open}
                </AriaLink>,
              ],
            ]}
          />
        </>
      )}
    </CardState>
  );
}

/** Sprint en cours : anneau d'avancement, tickets et points faits, jours restants. */
export function SprintProgressCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.sprint;
  const { state, reload } = useWidgetKpis(widget, scope);
  const source = sourceOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(k) => k.sprint === null}
    >
      {(k: Kpis) => {
        const s = k.sprint!;
        return (
          <div className="ath-dashboard__ring-row">
            <CoverageRing
              label={c.label(s.name, s.percent)}
              value={s.percent}
              valueText={`${s.percent} %`}
            />
            <Facts
              rows={[
                [c.name, s.name],
                [c.ticketsLabel, c.tickets(s.doneItems, s.items)],
                ...(s.totalPoints > 0
                  ? [[c.pointsLabel, c.points(s.donePoints, s.totalPoints)] as [string, ReactNode]]
                  : []),
                ...(s.daysLeft !== null
                  ? [
                      [c.daysLeftLabel, s.daysLeft < 0 ? c.over : c.daysLeft(s.daysLeft)] as [
                        string,
                        ReactNode,
                      ],
                    ]
                  : []),
              ]}
            />
          </div>
        );
      }}
    </CardState>
  );
}

// — pipelines, qualité, badges (`pipelines`, `quality`, `badges`) ———————————————

/** Pipelines CI : taux de succès en grand, puis les dernières exécutions de chaque dépôt. */
export function PipelinesCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.pipelines;
  const { state, reload } = useWidgetPipelines(widget, scope);
  const source = sourceOf(widget, scope);
  const runLabel = (state: string) => c.states[state as keyof typeof c.states] ?? c.other(state);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.notConfigured,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => !v.configured || v.repos.length === 0}
    >
      {(v: Pipelines) => (
        <>
          <div className="ath-dashboard__kpi">
            <span className="ath-dashboard__kpi-value">
              {v.successRate === null ? '–' : `${v.successRate} %`}
            </span>
            <span className="ath-dashboard__kpi-hint">{c.successRate}</span>
            {v.running ? <StatusPill tone="blue" label={c.running} /> : null}
          </div>
          {v.repos.map((r) => (
            <div key={r.repo} className="ath-dashboard__repo">
              <span className="ath-dashboard__repo-name">{r.repo}</span>
              {r.runs.length === 0 ? (
                <span className="ath-dashboard__hint-text">{c.noRuns}</span>
              ) : (
                <ul className="ath-dashboard__runs" aria-label={c.runsOf(r.repo)}>
                  {r.runs.map((run) => (
                    <li key={run.id}>
                      <AriaLink
                        className="ath-dashboard__run-link"
                        href={run.url}
                        aria-label={`${run.ref} · #${run.id}`}
                      >
                        <StatusPill
                          tone={RUN_TONE[run.state] ?? 'gray'}
                          label={runLabel(run.state)}
                        />
                      </AriaLink>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </>
      )}
    </CardState>
  );
}

/** Qualité (SonarQube) : couverture en grand, porte qualité, anomalies, vulnérabilités, code smells. */
export function QualityCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.quality;
  const { state, reload } = useWidgetQuality(widget, scope);
  const source = sourceOf(widget, scope);
  const gateLabel = (gate: string) =>
    gate === 'passed' ? c.gate.passed : gate === 'failed' ? c.gate.failed : c.gateOther(gate);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.notConnected,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => !v.connected || v.measures === null}
    >
      {(v: Quality) => {
        const m = v.measures!;
        return (
          <>
            <div className="ath-dashboard__kpi">
              <span className="ath-dashboard__kpi-value">
                {m.coverage === null ? '–' : `${m.coverage} %`}
              </span>
              <span className="ath-dashboard__kpi-hint">{c.coverage}</span>
              <StatePill
                state={m.gate === 'passed' ? 'validated' : 'blocking'}
                label={gateLabel(m.gate)}
              />
            </div>
            <Facts
              rows={[
                [c.bugs, String(m.bugs)],
                [c.vulnerabilities, String(m.vulnerabilities)],
                [c.smells, String(m.smells)],
              ]}
            />
          </>
        );
      }}
    </CardState>
  );
}

/** Badges : dernier état de pipeline, dernière version publiée, porte qualité quand elle est reliée. */
export function BadgesCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.badges;
  const p = t.dashboard.card.pipelines;
  const q = t.dashboard.card.quality;
  const { state, reload } = useWidgetBadges(widget, scope);
  const source = sourceOf(widget, scope);
  const runLabel = (state: string) => p.states[state as keyof typeof p.states] ?? p.other(state);
  const gateLabel = (gate: string) =>
    gate === 'passed' ? q.gate.passed : gate === 'failed' ? q.gate.failed : q.gateOther(gate);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={([pipelines, quality, releases]) => {
        const last = pipelines.repos.map((r) => r.last).find((s) => s) ?? null;
        const published = releases.filter((r) => r.state === 'published');
        return !last && published.length === 0 && !(quality.connected && quality.measures);
      }}
    >
      {([pipelines, quality, releases]) => {
        const last = pipelines.repos.map((r) => r.last).find((s) => s) ?? null;
        const published = releases.filter((r) => r.state === 'published');
        const items: Array<
          { key: string; label: string } & (
            | { kind: 'status'; tone: StatusTone }
            | { kind: 'state'; state: SemanticState }
          )
        > = [];
        if (last)
          items.push({
            key: 'ci',
            kind: 'status',
            tone: RUN_TONE[last] ?? 'gray',
            label: c.pipeline(runLabel(last)),
          });
        if (published.length > 0)
          items.push({
            key: 'ver',
            kind: 'state',
            state: 'validated',
            label: c.version(published[published.length - 1]!.name),
          });
        if (quality.connected && quality.measures)
          items.push({
            key: 'gate',
            kind: 'state',
            state: quality.measures.gate === 'passed' ? 'validated' : 'blocking',
            label: c.gate(gateLabel(quality.measures.gate)),
          });
        return (
          <ul className="ath-dashboard__badges">
            {items.map((item) => (
              <li key={item.key}>
                {item.kind === 'state' ? (
                  <StatePill state={item.state} label={item.label} />
                ) : (
                  <StatusPill tone={item.tone} label={item.label} />
                )}
              </li>
            ))}
          </ul>
        );
      }}
    </CardState>
  );
}
