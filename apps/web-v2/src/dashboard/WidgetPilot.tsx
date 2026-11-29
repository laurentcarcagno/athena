import { useState, type ReactNode } from 'react';
import { AriaLink, Button, KeyChip, StatePill } from '@athena/ui-v2';
import { api, errorMessage } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { bcp47, formatDay } from '../ticket/format';
import { pinTarget, type Pin } from '../shell/rail-model';
import { notify } from '../shell/toasts';
import {
  portfolioOf,
  projectOf,
  sourceOf,
  type DashboardScope,
  type Placed,
} from './dashboard-model';
import { CardState } from './WidgetContent';
import {
  HEALTH_PILL,
  euroOf,
  milestonesOf,
  peakOf,
  projectMilestonesOf,
  riskBandOf,
  riskCellOf,
  sumTotalsOf,
  upcomingMilestonesOf,
  type Finance,
  type PhaseStatus,
  type PlatformStatus,
  type ReleaseView,
  type RiskMatrix,
  type RoadmapProject,
} from './widget-model';
import type { WidgetLoad } from './use-widgets';
import {
  useWidgetApprovals,
  useWidgetCapacity,
  useWidgetFinance,
  useWidgetGates,
  useWidgetPhase,
  useWidgetPins,
  useWidgetPlatformOps,
  useWidgetPortfolioFinance,
  useWidgetPortfolioHealth,
  useWidgetPortfolioRoadmap,
  useWidgetPortfolios,
  useWidgetProjectRoadmap,
  useWidgetRanking,
  useWidgetRiskMatrix,
} from './use-widgets';

/**
 * Les cartes de pilotage hors projet (L37) : approbations, favoris et récents, finances (projet et portefeuille),
 * charge et capacité, feuille de route, phase et prochaine revue, santé et tuiles de portefeuille, portes et décisions,
 * demandes, matrice des risques consolidée, état de la plateforme. Chaque carte lit les routes de la page
 * correspondante, sous les droits de la personne, et garde son lien source (rendu par le moteur).
 */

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

// — approbations (`approvals`) —————————————————————————————————————————————————

/**
 * Les tickets qui attendent ma décision, avec l'étape du circuit ; chaque ligne ouvre le tiroir et porte une action
 * « Approuver » (`ItemApproval_decide`, L38) qui enregistre la décision nominative et recharge la liste.
 */
export function ApprovalsCard({
  scope,
  linkFor,
  onCount,
}: {
  scope: DashboardScope;
  linkFor: (key: string) => string;
  onCount?: ((n: number | null) => void) | undefined;
}) {
  const t = useT();
  const c = t.dashboard.card.approvals;
  const { state, reload } = useWidgetApprovals();
  const source = sourceOf({ id: 'approvals', kind: 'approvals' }, scope);
  const [pending, setPending] = useState<string | null>(null);

  const approve = async (item: { project: string; key: string }) => {
    if (pending) return;
    setPending(item.key);
    try {
      await api(
        'POST',
        `/v1/projects/${encodeURIComponent(item.project)}/artifacts/${encodeURIComponent(item.key)}/approval/decision`,
        { decision: 'approved', comment: '' },
      );
      notify({ message: c.approved(item.key) });
      reload();
    } catch (error) {
      notify({ message: c.approveFailed(errorMessage(error)) });
    } finally {
      setPending(null);
    }
  };

  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => v.items.length === 0}
      countOf={(v) => v.items.length}
      onCount={onCount}
    >
      {({ items }) => (
        <ul className="ath-dashboard__rows">
          {items.map((item) => (
            <li
              key={`${item.project}-${item.key}`}
              className="ath-dashboard__row ath-dashboard__row--action"
            >
              <AriaLink
                className="ath-dashboard__row-link"
                href={linkFor(item.key)}
                aria-label={c.open(item.key, item.step)}
              >
                <KeyChip size="sm" quiet>
                  {item.key}
                </KeyChip>
                <span className="ath-dashboard__row-title">{item.step}</span>
                <span className="ath-dashboard__row-date">{item.project}</span>
              </AriaLink>
              <Button
                variant="secondary"
                size="sm"
                className="ath-dashboard__row-button"
                aria-label={c.approveItem(item.key)}
                isDisabled={pending !== null}
                onPress={() => void approve(item)}
              >
                {c.approve}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </CardState>
  );
}

// — favoris et récents (`favorites`, `recents`) ————————————————————————————————

/** Les favoris ou les récents de la personne, chaque ligne mène à sa cible. */
export function PinsCard({
  kind,
  scope,
  onCount,
}: {
  kind: 'favorites' | 'recents';
  scope: DashboardScope;
  onCount?: ((n: number | null) => void) | undefined;
}) {
  const t = useT();
  const c = t.dashboard.card.pins;
  const { state, reload } = useWidgetPins(kind);
  const source = sourceOf({ id: kind, kind }, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: kind === 'favorites' ? c.emptyFavorites : c.emptyRecents,
        action: { label: c.browse, href: source.href },
      }}
      isEmpty={(pins) => pins.length === 0}
      countOf={(pins) => pins.length}
      onCount={onCount}
    >
      {(pins: Pin[]) => (
        <ul className="ath-dashboard__rows">
          {pins.map((pin) => (
            <li key={pin.id} className="ath-dashboard__row">
              <AriaLink className="ath-dashboard__row-link" href={pinTarget(pin).href}>
                {pin.kind === 'item' ? (
                  <KeyChip size="sm" quiet>
                    {pin.ref}
                  </KeyChip>
                ) : null}
                <span className="ath-dashboard__row-title">{pin.label}</span>
              </AriaLink>
            </li>
          ))}
        </ul>
      )}
    </CardState>
  );
}

// — finances (`project-finance`, `portfolio-finance`) ——————————————————————————

/** Les cinq totaux d'une ligne de finances, en euros. */
function FinanceFacts({ totals, locale }: { totals: Finance['totals']; locale: string }) {
  const t = useT();
  const c = t.dashboard.card.finance;
  const euro = (n: number) => euroOf(n, locale);
  return (
    <Facts
      rows={[
        [c.budget, euro(totals.budget)],
        [c.committed, euro(totals.committed)],
        [c.actual, euro(totals.actual)],
        [c.eac, euro(totals.eac)],
        [
          c.variance,
          <span className={totals.variance < 0 ? 'ath-dashboard__text-danger' : undefined}>
            {euro(totals.variance)}
            {totals.variance < 0 ? ` · ${c.over}` : ''}
          </span>,
        ],
      ]}
    />
  );
}

/** Finances d'un projet : budget, engagé, réel, prévision à terminaison, écart. */
export function ProjectFinanceCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.finance;
  const p = projectOf(widget, scope);
  const { state, reload } = useWidgetFinance(widget, scope);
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
      isEmpty={(v) => v.lines.length === 0}
    >
      {(v: Finance) => (
        <div aria-label={c.projectCaption(p)} role="group">
          <FinanceFacts totals={v.totals} locale={bcp47(locale)} />
        </div>
      )}
    </CardState>
  );
}

/** Finances d'un portefeuille : une ligne par projet et le total. */
export function PortfolioFinanceCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.finance;
  const q = portfolioOf(widget, scope);
  const { state, reload } = useWidgetPortfolioFinance(widget, scope);
  const source = sourceOf(widget, scope);
  const euro = (n: number) => euroOf(n, bcp47(locale));
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(rows) => rows.length === 0}
    >
      {(rows: Finance[]) => {
        const totals = sumTotalsOf(rows);
        return (
          <ul className="ath-dashboard__rows" aria-label={c.portfolioCaption(q)}>
            {rows.map((r) => (
              <li key={r.project} className="ath-dashboard__kv-row">
                <span>{r.project}</span>
                <span className="ath-dashboard__kv-value">
                  {euro(r.totals.actual)} / {euro(r.totals.budget)}
                  {r.totals.variance < 0 ? ` · ${c.over}` : ''}
                </span>
              </li>
            ))}
            <li className="ath-dashboard__kv-row ath-dashboard__kv-row--total">
              <span>{c.total}</span>
              <span className="ath-dashboard__kv-value">
                {euro(totals.actual)} / {euro(totals.budget)}
                {totals.variance < 0 ? ` · ${c.over}` : ''}
              </span>
            </li>
          </ul>
        );
      }}
    </CardState>
  );
}

// — charge et capacité (`capacity`) ————————————————————————————————————————————

/** Charge contre capacité sur 12 semaines : pic et surcharges par équipe, goulots d'étranglement. */
export function CapacityCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const c = t.dashboard.card.capacity;
  const { state, reload } = useWidgetCapacity(widget, scope);
  const source = sourceOf(widget, scope);
  const q = portfolioOf(widget, scope);
  const p = projectOf(widget, scope);
  const portfolios = useWidgetPortfolios();
  const portfolioProjects =
    q && portfolios.state.status === 'ready'
      ? (portfolios.state.value.find((x) => x.key === q)?.projects ?? [])
      : null;
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: p || portfolioProjects === null ? c.noneScope : c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(view) => {
        const scopeKeys = p ? [p] : (portfolioProjects ?? []);
        const teams = view.teams.filter(
          (tm) =>
            scopeKeys.length === 0 ||
            view.bottlenecks.some(
              (b) => b.team === tm.team && b.projects.some((x) => scopeKeys.includes(x.project)),
            ),
        );
        return teams.length === 0;
      }}
    >
      {(view) => {
        const scopeKeys = p ? [p] : (portfolioProjects ?? []);
        const bottlenecks = view.bottlenecks.filter(
          (b) => scopeKeys.length === 0 || b.projects.some((x) => scopeKeys.includes(x.project)),
        );
        const inScope = new Set(bottlenecks.map((b) => b.team));
        const teams = view.teams.filter((tm) => scopeKeys.length === 0 || inScope.has(tm.team));
        return (
          <>
            <ul className="ath-dashboard__rows">
              {teams.map((tm) => {
                const over = tm.cells.filter((cell) => cell.level === 'overload').length;
                return (
                  <li key={tm.team} className="ath-dashboard__kv-row">
                    <span>{tm.name}</span>
                    <span className="ath-dashboard__kv-value">
                      {c.peak} {peakOf(tm)} % ·{' '}
                      {over > 0 ? c.overloadedWeeks(over) : c.overloadedNone}
                    </span>
                  </li>
                );
              })}
            </ul>
            {bottlenecks.length > 0 ? (
              <>
                <p className="ath-dashboard__hint-text">{c.bottlenecks}</p>
                <ul className="ath-dashboard__rows">
                  {bottlenecks.slice(0, 4).map((b) => (
                    <li key={`${b.team}-${b.period}`} className="ath-dashboard__kv-row">
                      <span>
                        {b.name} · {b.period}
                      </span>
                      <span className="ath-dashboard__kv-value">
                        {c.saturation(b.saturationPercent)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </>
        );
      }}
    </CardState>
  );
}

// — feuille de route (`roadmap`) ————————————————————————————————————————————————

/** Les jalons des 90 prochains jours : revues de phase et versions, les retards signalés. */
export function RoadmapCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.roadmap;
  const p = projectOf(widget, scope);
  const project = useWidgetProjectRoadmap(widget, scope);
  const portfolio = useWidgetPortfolioRoadmap(widget, scope);
  const source = sourceOf(widget, scope);
  const now = Date.now();
  const state: WidgetLoad<[ReleaseView[], PhaseStatus] | RoadmapProject[]> = p
    ? project.state
    : portfolio.state;
  const reload = p ? project.reload : portfolio.reload;
  const milestonesOfValue = (
    v: [ReleaseView[], PhaseStatus] | RoadmapProject[],
  ): import('./widget-model').Milestone[] =>
    p
      ? projectMilestonesOf(v[0] as ReleaseView[], v[1] as PhaseStatus, p)
      : milestonesOf(v as RoadmapProject[]);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => upcomingMilestonesOf(milestonesOfValue(v), now).length === 0}
    >
      {(v) => (
        <ul className="ath-dashboard__rows">
          {upcomingMilestonesOf(milestonesOfValue(v), now).map((m) => (
            <li
              key={`${m.project}-${m.kind}-${m.label}-${m.planned}`}
              className="ath-dashboard__row-line"
            >
              <span className="ath-dashboard__row-date">
                {m.planned ? formatDay(m.planned, locale) : '—'}
              </span>
              <span className="ath-dashboard__row-title">
                {m.project} · {m.label} ({c.kinds[m.kind]}){m.late ? ` · ${c.late}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </CardState>
  );
}

// — phase et prochaine revue (`phase-gate`) ————————————————————————————————————

/** Phase en cours, prochaine revue et sa date, critères de sortie remplis, prêt à passer ou non. */
export function PhaseGateCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.phase;
  const { state, reload } = useWidgetPhase(widget, scope);
  const source = sourceOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.none,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => !v.templateKey || !v.phaseCheck}
    >
      {(v) => {
        const check = v.phaseCheck!;
        const record = v.phases.find((ph) => ph.key === check.key)?.record;
        const exit = check.criteria.filter((x) => x.stage === 'exit');
        const met = exit.filter((x) => x.met).length;
        const manual = exit.filter((x) => x.manual && !x.met).length;
        return (
          <Facts
            rows={[
              [c.current, check.name],
              [
                c.review,
                `${check.review ? check.review.toUpperCase() : '—'}${
                  record?.reviewPlannedOn
                    ? ` · ${formatDay(record.reviewPlannedOn, locale)}`
                    : ` · ${c.undated}`
                }`,
              ],
              [
                c.criteriaLabel,
                `${c.criteria(met, exit.length)}${manual > 0 ? ` · ${c.manual(manual)}` : ''}`,
              ],
              [c.advanceLabel, check.canAdvance ? c.canAdvance.yes : c.canAdvance.no],
            ]}
          />
        );
      }}
    </CardState>
  );
}

// — santé d'un portefeuille (`portfolio-health`, `portfolio-tiles`) ————————————

/** Santé d'un portefeuille : tuiles des totaux, puis une ligne par projet avec sa pastille de santé. */
export function PortfolioHealthCard({
  widget,
  scope,
  tiles,
}: {
  widget: Placed;
  scope: DashboardScope;
  /** `portfolio-tiles` : les tuiles seules ; `portfolio-health` : tuiles + projets. */
  tiles: boolean;
}) {
  const t = useT();
  const c = t.dashboard.card.portfolioHealth;
  const h = t.dashboard.card.health;
  const { state, reload } = useWidgetPortfolioHealth(widget, scope);
  const source = sourceOf(widget, scope);
  const q = portfolioOf(widget, scope);
  const tileRows: Array<[keyof typeof c.tiles, number]> = [
    ['projects', 0],
    ['critical', 0],
    ['attention', 0],
    ['ok', 0],
    ['gaps', 0],
    ['late', 0],
  ];
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => v.rows.length === 0}
    >
      {(v) => {
        const values: Record<string, number> = {
          projects: v.totals.projects,
          critical: v.totals.byHealth.critical,
          attention: v.totals.byHealth.attention,
          ok: v.totals.byHealth.ok,
          gaps: v.totals.gaps,
          late: v.totals.late,
        };
        return (
          <>
            <ul className="ath-dashboard__tiles" aria-label={q}>
              {tileRows.map(([key]) => (
                <li key={key} className="ath-dashboard__tile">
                  <span className="ath-dashboard__tile-value">{values[key]}</span>
                  <span className="ath-dashboard__tile-label">{c.tiles[key]}</span>
                </li>
              ))}
            </ul>
            {tiles ? null : (
              <ul className="ath-dashboard__rows">
                {v.rows.slice(0, 8).map((row) => (
                  <li key={row.key} className="ath-dashboard__kv-row">
                    <span>{row.name}</span>
                    <span className="ath-dashboard__kv-value">
                      <StatePill
                        state={HEALTH_PILL[row.health]}
                        label={`${h.states[row.health]}${row.overridden ? ` (${c.forced})` : ''}`}
                      />
                      <span className="ath-dashboard__row-date"> {c.progress(row.progress)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        );
      }}
    </CardState>
  );
}

// — portes et décisions (`portfolio-gates`) —————————————————————————————————————

/** Revues des 60 prochains jours, décisions en attente d'application, dernières décisions. */
export function PortfolioGatesCard({ widget, scope }: { widget: Placed; scope: DashboardScope }) {
  const t = useT();
  const locale = useLocale();
  const c = t.dashboard.card.gates;
  const r = t.dashboard.card.roadmap;
  const { state, reload } = useWidgetGates(widget, scope);
  const source = sourceOf(widget, scope);
  const q = portfolioOf(widget, scope);
  const now = Date.now();
  const limit = new Date(now + 60 * 86_400_000).toISOString().slice(0, 10);
  const today = new Date(now).toISOString().slice(0, 10);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => {
        const rows = v.gates.filter(
          (g) => !g.reviewHeldOn && g.reviewPlannedOn && g.reviewPlannedOn <= limit,
        );
        const pending = v.decisions.filter(
          (d) =>
            !d.appliedAt &&
            (d.costDelta !== null || d.scheduleDeltaDays !== null || d.proposedState !== null),
        );
        return rows.length === 0 && pending.length === 0 && v.decisions.length === 0;
      }}
    >
      {(v) => {
        const rows = v.gates
          .filter((g) => !g.reviewHeldOn && g.reviewPlannedOn && g.reviewPlannedOn <= limit)
          .slice(0, 6);
        const pending = v.decisions.filter(
          (d) =>
            !d.appliedAt &&
            (d.costDelta !== null || d.scheduleDeltaDays !== null || d.proposedState !== null),
        );
        const recent = [...v.decisions]
          .sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))
          .slice(0, 3);
        return (
          <>
            {rows.length > 0 ? (
              <ul className="ath-dashboard__rows" aria-label={c.caption(q)}>
                {rows.map((g) => (
                  <li
                    key={`${g.project}-${g.review}-${g.reviewPlannedOn}`}
                    className="ath-dashboard__kv-row"
                  >
                    <span>
                      {g.project} · {g.review ? g.review.toUpperCase() : g.phaseName}
                    </span>
                    <span className="ath-dashboard__kv-value">
                      {g.reviewPlannedOn ? formatDay(g.reviewPlannedOn, locale) : '—'}
                      {g.reviewPlannedOn && g.reviewPlannedOn < today ? ` · ${r.late}` : ''} ·{' '}
                      {c.criteria(g.criteria.met, g.criteria.total)}
                      {g.canAdvance ? ` · ${c.ready}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="ath-dashboard__hint-text">
              {pending.length > 0 ? c.pending(pending.length) : c.noPending}
            </p>
            {recent.length > 0 ? (
              <>
                <p className="ath-dashboard__hint-text">{c.recent}</p>
                <ul className="ath-dashboard__rows">
                  {recent.map((d) => (
                    <li key={d.id} className="ath-dashboard__kv-row">
                      <span>
                        {d.project} · {d.kind}
                      </span>
                      <span className="ath-dashboard__kv-value">
                        {formatDay(d.decidedAt, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </>
        );
      }}
    </CardState>
  );
}

// — demandes (`portfolio-requests`) ————————————————————————————————————————————

/** Les demandes de projet en cours du portefeuille, triées par score, avec leur étape. */
export function PortfolioRequestsCard({
  widget,
  scope,
}: {
  widget: Placed;
  scope: DashboardScope;
}) {
  const t = useT();
  const c = t.dashboard.card.requests;
  const { state, reload } = useWidgetRanking(widget, scope);
  const source = sourceOf(widget, scope);
  const q = portfolioOf(widget, scope);
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.empty,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={(v) => v.requests.filter((x) => x.converted === null).length === 0}
    >
      {(v) => (
        <ul className="ath-dashboard__rows" aria-label={c.caption(q)}>
          {v.requests
            .filter((x) => x.converted === null)
            .slice(0, 6)
            .map((x) => (
              <li key={`${x.project}-${x.key}`} className="ath-dashboard__row">
                <AriaLink
                  className="ath-dashboard__row-link"
                  href={`/p/${encodeURIComponent(x.project)}/a/${encodeURIComponent(x.key)}`}
                >
                  <KeyChip size="sm" quiet>
                    {x.key}
                  </KeyChip>
                  <span className="ath-dashboard__row-title">{x.title}</span>
                  <span className="ath-dashboard__row-date">
                    {x.score === null ? '—' : x.score} · {x.incomplete ? c.incomplete : c.toReview}
                  </span>
                </AriaLink>
              </li>
            ))}
        </ul>
      )}
    </CardState>
  );
}

// — matrice des risques (`risk-matrix`) ————————————————————————————————————————

/** Matrice probabilité × impact des risques ouverts, et les cinq plus critiques. */
export function RiskMatrixCard({
  widget,
  scope,
  linkFor,
}: {
  widget: Placed;
  scope: DashboardScope;
  linkFor: (key: string) => string;
}) {
  const t = useT();
  const c = t.dashboard.card.risks;
  const { state, reload } = useWidgetRiskMatrix(widget, scope);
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
      isEmpty={(m) => m.total === 0}
    >
      {(m: RiskMatrix) => (
        <>
          <table className="ath-dashboard__matrix" aria-label={c.matrix(m.total)}>
            <thead>
              <tr>
                <th scope="col">{c.probabilityImpact}</th>
                {[1, 2, 3, 4, 5].map((i) => (
                  <th key={i} scope="col">
                    {c.impact} {i}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[5, 4, 3, 2, 1].map((p) => (
                <tr key={p}>
                  <th scope="row">
                    {c.probability} {p}
                  </th>
                  {[1, 2, 3, 4, 5].map((i) => {
                    const n = riskCellOf(m, p, i);
                    const band = riskBandOf(p * i);
                    return (
                      <td
                        key={i}
                        className={`ath-dashboard__matrix-cell ath-dashboard__matrix-cell--${band}`}
                      >
                        {n > 0 ? <strong>{n}</strong> : <span aria-hidden="true">·</span>}
                        <span className="ath-visually-hidden">
                          {c.cell(p, i, n, c.bands[band])}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {m.top.length > 0 ? (
            <>
              <p className="ath-dashboard__hint-text">{c.top}</p>
              <ul className="ath-dashboard__rows">
                {m.top.slice(0, 5).map((x) => (
                  <li key={x.key} className="ath-dashboard__row">
                    <AriaLink
                      className="ath-dashboard__row-link"
                      href={linkFor(x.key)}
                      aria-label={c.open(x.key, x.criticality, x.probability, x.impact)}
                    >
                      <KeyChip size="sm" quiet>
                        {x.key}
                      </KeyChip>
                      <span className="ath-dashboard__row-title">
                        {c.criticality} {x.criticality} ({x.probability} × {x.impact})
                      </span>
                    </AriaLink>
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

// — état de la plateforme (`platform-ops`) ——————————————————————————————————————

/** Historique en retard, webhooks en échec, plugins désactivés, jetons proches de l'échéance. */
export function PlatformOpsCard() {
  const t = useT();
  const c = t.dashboard.card.ops;
  const { state, reload } = useWidgetPlatformOps();
  const source = sourceOf({ id: 'platform-ops', kind: 'platform-ops' }, {});
  const rows = (
    s: PlatformStatus,
  ): Array<{
    label: string;
    text: string;
    bad: boolean;
  }> => [
    {
      label: c.history,
      text:
        s.history.pending > 0
          ? c.historyPending(s.history.pending, s.history.oldestMinutes ?? 0)
          : c.historyOk,
      bad: s.history.pending > 0,
    },
    {
      label: c.reconcile,
      text:
        s.history.reconcileErrors > 0
          ? c.reconcileErrors(s.history.reconcileErrors)
          : c.reconcileOk,
      bad: s.history.reconcileErrors > 0,
    },
    {
      label: c.webhooks,
      text:
        s.webhooks.failed + s.webhooks.late > 0
          ? c.webhooksBad(s.webhooks.failed, s.webhooks.late)
          : c.webhooksOk,
      bad: s.webhooks.failed + s.webhooks.late > 0,
    },
    {
      label: c.plugins,
      text:
        s.plugins.disabled > 0
          ? c.pluginsOff(s.plugins.disabled, s.plugins.installed)
          : c.pluginsOk(s.plugins.installed),
      bad: s.plugins.disabled > 0,
    },
    {
      label: c.tokens,
      text: s.tokens.expiring > 0 ? c.tokensBad(s.tokens.expiring) : c.tokensOk,
      bad: s.tokens.expiring > 0,
    },
  ];
  return (
    <CardState
      state={state}
      reload={reload}
      skeleton={t.dashboard.card.loading}
      empty={{
        title: c.historyOk,
        action: { label: t.dashboard.source.open, href: source.href },
      }}
      isEmpty={() => false}
    >
      {(s) => (
        <ul className="ath-dashboard__rows">
          {rows(s).map((row) => (
            <li key={row.label} className="ath-dashboard__kv-row">
              <span>{row.label}</span>
              <span
                className={`ath-dashboard__kv-value${row.bad ? ' ath-dashboard__text-danger' : ''}`}
              >
                {row.bad ? `${c.attention} · ` : ''}
                {row.text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </CardState>
  );
}
