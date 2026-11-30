import { useCallback, useMemo, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ErrorState, Gauge, Select, Skeleton, StatePill, type SelectOption } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { formatHM } from '../work/work-model';
import type { WidgetLoad } from '../dashboard/use-widgets';
import {
  HEALTH_PILL,
  indicatorTilesOf,
  type FlowDay,
  type Kpis,
  type Velocity,
} from '../dashboard/widget-model';
import { useProjectKpis } from '../overview/use-overview';
import {
  flowAreaPointsOf,
  flowGeometry,
  FLOW_PERIODS,
  joursOf,
  velocityBarOf,
  velocityGeometry,
  withJours,
  type FlowPeriod,
} from './reports-model';
import {
  useProjectDash,
  useProjectFlow,
  useProjectQuality,
  useProjectVelocity,
} from './use-reports';

/**
 * Le rapport Avancement (`/p/:p/rapports/avancement`, L47, motif M-Analyse) : quatre sections — indicateurs
 * (`GET …/kpis` + `GET …/dashboard`), vélocité (`GET …/velocity`), flux cumulé (`GET …/flow?days=…`, période dans
 * `?jours=`) et qualité (`GET …/quality`). Les deux graphiques sont tracés en SVG maison, comme le burndown (L42)
 * et la frise (L43) — arbitrage D-43 : pas de `<Chart>`/ECharts dans ce lot. Chaque graphique a sa légende nommée,
 * son `role="img"` décrit et sa vue tableau (`<details>`), la couleur ne porte jamais seule le sens.
 */
export function AvancementView({ project }: { project: string }) {
  const t = useT();
  const A = t.reports.avancement;
  const { search } = useLocation();
  const navigate = useNavigate();
  const jours = joursOf(search);

  const kpis = useProjectKpis(project);
  const dash = useProjectDash(project);
  const velocity = useProjectVelocity(project);
  const flow = useProjectFlow(project, jours);
  const quality = useProjectQuality(project);

  // « Réessayer » de la section Indicateurs : on recharge les deux lectures, comme les autres sections (plus de rechargement de page).
  const reloadIndicateurs = useCallback(() => {
    kpis.reload();
    dash.reload();
  }, [kpis, dash]);

  const periodOptions: SelectOption[] = FLOW_PERIODS.map((n) => ({
    id: String(n),
    label: A.flux.periodDays(n),
  }));

  const flowDays = flow.state.status === 'ready' ? flow.state.value : null;

  return (
    <div className="ath-reports__avancement">
      <IndicateursSection
        kpis={kpis.state}
        dash={dash.state}
        flowDays={flowDays}
        reload={reloadIndicateurs}
      />
      <VelociteSection state={velocity.state} reload={velocity.reload} />
      <section className="ath-reports__section" aria-labelledby="ath-reports-flux">
        <div className="ath-reports__section-head">
          <h2 className="ath-reports__section-title" id="ath-reports-flux">
            {A.flux.title}
          </h2>
          <Select
            label={A.flux.period}
            hideLabel
            className="ath-reports__select"
            options={periodOptions}
            value={String(jours)}
            onChange={(id) =>
              navigate({ search: withJours(search, Number(id) as FlowPeriod) }, { replace: true })
            }
          />
        </div>
        <FluxSection state={flow.state} reload={flow.reload} jours={jours} />
      </section>
      <QualiteSection state={quality.state} reload={quality.reload} />
    </div>
  );
}

/** États communs d'une section de graphique : chargement, erreur avec réessai, vide dit, sinon le contenu. */
function SectionBody<T>({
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
  empty: { title: string; hint: string };
  isEmpty: (value: T) => boolean;
  children: (value: T) => ReactNode;
}) {
  const t = useT();
  const L = t.reports.avancement.loadError;
  if (state.status === 'loading') return <Skeleton label={skeleton} lines={4} />;
  if (state.status === 'error')
    return <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />;
  if (isEmpty(state.value))
    return (
      <p className="ath-reports__empty">
        {empty.title} {empty.hint}
      </p>
    );
  return <>{children(state.value)}</>;
}

// — Indicateurs ————————————————————————————————————————————————————————————————

function IndicateursSection({
  kpis,
  dash,
  flowDays,
  reload,
}: {
  kpis: ReturnType<typeof useProjectKpis>['state'];
  dash: ReturnType<typeof useProjectDash>['state'];
  flowDays: FlowDay[] | null;
  reload: () => void;
}) {
  const t = useT();
  const A = t.reports.avancement;
  const K = A.indicateurs.kpis;
  const k: Kpis | null = kpis.status === 'ready' ? kpis.value : null;
  const d = dash.status === 'ready' ? dash.value : null;
  const tilesOf = useMemo(() => {
    if (d === null) return null;
    // la variation est calculée depuis le premier jour de la période du flux cumulé, comme la carte du tableau de bord
    return indicatorTilesOf(d, flowDays);
  }, [d, flowDays]);
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-indicateurs">
      <h2 className="ath-reports__section-title" id="ath-reports-indicateurs">
        {A.indicateurs.title}
      </h2>
      {kpis.status === 'loading' || dash.status === 'loading' ? (
        <Skeleton label={A.loading} lines={3} />
      ) : kpis.status === 'error' || dash.status === 'error' ? (
        <ErrorState
          compact
          title={A.loadError.title}
          retry={{ label: A.loadError.retry, onPress: reload }}
        />
      ) : !k || !tilesOf || !d ? null : (
        <>
          <ul className="ath-reports__tiles" aria-label={A.indicateurs.tiles.label}>
            {tilesOf.map((tile) => (
              <li key={tile.key} className="ath-reports__tile">
                <span className="ath-reports__tile-value">{tile.value}</span>
                <span className="ath-reports__tile-label">
                  {tile.key === 'open'
                    ? A.indicateurs.tiles.open
                    : tile.key === 'inProgress'
                      ? A.indicateurs.tiles.inProgress
                      : A.indicateurs.tiles.done}
                </span>
                {tile.delta !== null ? (
                  <span className="ath-reports__tile-delta">
                    {A.indicateurs.tiles.delta(tile.delta)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="ath-reports__hint">
            {A.indicateurs.tiles.total(
              d.byCategory.todo + d.byCategory.in_progress + d.byCategory.done,
            )}
          </p>
          <dl className="ath-reports__kpis">
            <div className="ath-reports__kpi">
              <dt>{K.progress}</dt>
              <dd>
                {k.progress.percent} %{' '}
                <span className="ath-reports__kpi-hint">
                  {K.progressHint(k.progress.done, k.progress.total)}
                </span>
              </dd>
            </div>
            <div className="ath-reports__kpi">
              <dt>{K.late}</dt>
              <dd>{k.late}</dd>
            </div>
            <div className="ath-reports__kpi">
              <dt>{K.blocked}</dt>
              <dd>{k.blocked}</dd>
            </div>
            <div className="ath-reports__kpi">
              <dt>{K.dueSoon}</dt>
              <dd>{k.dueSoon}</dd>
            </div>
            <div className="ath-reports__kpi">
              <dt>{K.open}</dt>
              <dd>{k.open}</dd>
            </div>
            <div className="ath-reports__kpi">
              <dt>{K.velocity}</dt>
              <dd>
                {k.velocity.average} {K.points}
              </dd>
            </div>
            <div className="ath-reports__kpi">
              <dt>{K.forecast}</dt>
              <dd>
                {k.velocity.forecast} {K.points}
              </dd>
            </div>
            <div className="ath-reports__kpi">
              <dt>{K.health}</dt>
              <dd>
                <StatePill
                  state={HEALTH_PILL[k.health.state]}
                  label={`${K.health} : ${K.states[k.health.state]}`}
                />
              </dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}

// — Vélocité (SVG maison) ———————————————————————————————————————————————————————

function VelociteSection({
  state,
  reload,
}: {
  state: ReturnType<typeof useProjectVelocity>['state'];
  reload: () => void;
}) {
  const t = useT();
  const V = t.reports.avancement.velocite;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-velocite">
      <h2 className="ath-reports__section-title" id="ath-reports-velocite">
        {V.title}
      </h2>
      <SectionBody<Velocity>
        state={state}
        reload={reload}
        skeleton={t.reports.avancement.loading}
        empty={{ title: V.empty, hint: V.emptyHint }}
        isEmpty={(v) => v.sprints.filter((s) => s.committed > 0 || s.completed > 0).length === 0}
      >
        {(v) => <VelocityChart v={v} />}
      </SectionBody>
    </section>
  );
}

/** Engagé et réalisé par sprint clos, avec la ligne de la moyenne — tracé SVG pleine page, modèle burndown (L42). */
function VelocityChart({ v }: { v: Velocity }) {
  const t = useT();
  const V = t.reports.avancement.velocite;
  const g = useMemo(() => velocityGeometry(v), [v]);
  const baseline = g.height - g.pad;
  return (
    <div className="ath-reports__chart">
      <svg
        viewBox={`0 0 ${g.width} ${g.height}`}
        className="ath-reports__svg"
        role="img"
        aria-label={V.summary(v.average)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = g.pad + (g.height - g.pad * 2) * ratio;
          return (
            <line
              key={ratio}
              className="ath-reports__grid"
              x1={g.pad}
              x2={g.width - g.pad}
              y1={y}
              y2={y}
            />
          );
        })}
        <text className="ath-reports__axis" x={g.pad / 2} y={g.pad} textAnchor="middle">
          {g.max}
        </text>
        {g.bars.map((s, i) => {
          const committed = velocityBarOf(g, i, 'committed');
          const completed = velocityBarOf(g, i, 'completed');
          return (
            <g key={s.sprint}>
              <title>{V.bar(s.sprint, s.committed, s.completed)}</title>
              <rect
                className="ath-reports__bar-committed"
                x={committed.x}
                y={committed.y}
                width={committed.width}
                height={Math.max(0, baseline - committed.y)}
              />
              <rect
                className="ath-reports__bar-completed"
                x={completed.x}
                y={completed.y}
                width={completed.width}
                height={Math.max(0, baseline - completed.y)}
              />
              <text
                className="ath-reports__axis"
                x={g.centerOf(i)}
                y={g.height - g.pad / 3}
                textAnchor="middle"
              >
                {s.sprint}
              </text>
            </g>
          );
        })}
        <line
          className="ath-reports__average"
          x1={g.pad}
          x2={g.width - g.pad}
          y1={g.yOf(v.average)}
          y2={g.yOf(v.average)}
        />
      </svg>
      <ul className="ath-reports__legend" aria-label={V.legend}>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--committed" aria-hidden="true" />
          {V.committed}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--completed" aria-hidden="true" />
          {V.completed}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--average" aria-hidden="true" />
          {V.average(v.average)}
        </li>
      </ul>
      <p className="ath-reports__hint">{V.forecast(v.forecast)}</p>
      <details className="ath-reports__table">
        <summary>{V.table}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{V.sprint}</th>
              <th scope="col">{V.committed}</th>
              <th scope="col">{V.completed}</th>
            </tr>
          </thead>
          <tbody>
            {g.bars.map((s) => (
              <tr key={s.sprint}>
                <th scope="row">{s.sprint}</th>
                <td>{s.committed}</td>
                <td>{s.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

// — Flux cumulé (SVG maison) ————————————————————————————————————————————————————

function FluxSection({
  state,
  reload,
  jours,
}: {
  state: ReturnType<typeof useProjectFlow>['state'];
  reload: () => void;
  jours: number;
}) {
  const t = useT();
  const F = t.reports.avancement.flux;
  return (
    <SectionBody<FlowDay[]>
      state={state}
      reload={reload}
      skeleton={t.reports.avancement.loading}
      empty={{ title: F.empty, hint: '' }}
      isEmpty={(days) =>
        days.length === 0 || days.every((d) => d.todo + d.in_progress + d.done === 0)
      }
    >
      {(days) => <FlowChart days={days} jours={jours} />}
    </SectionBody>
  );
}

/** Aires empilées du flux cumulé sur la période, avec l'axe des dates — tracé SVG pleine page, modèle burndown (L42). */
function FlowChart({ days, jours }: { days: FlowDay[]; jours: number }) {
  const t = useT();
  const locale = useLocale();
  const F = t.reports.avancement.flux;
  const g = useMemo(() => flowGeometry(days), [days]);
  const last = days[days.length - 1]!;
  const day = (iso: string) => formatDay(iso, locale);
  return (
    <div className="ath-reports__chart">
      <svg
        viewBox={`0 0 ${g.width} ${g.height}`}
        className="ath-reports__svg"
        role="img"
        aria-label={F.summary(last.todo, last.in_progress, last.done)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = g.pad + (g.height - g.pad * 2) * ratio;
          return (
            <line
              key={ratio}
              className="ath-reports__grid"
              x1={g.pad}
              x2={g.width - g.pad}
              y1={y}
              y2={y}
            />
          );
        })}
        <text className="ath-reports__axis" x={g.pad / 2} y={g.pad} textAnchor="middle">
          {g.max}
        </text>
        <polygon className="ath-reports__flow-done" points={flowAreaPointsOf(g, 2)} />
        <polygon className="ath-reports__flow-in-progress" points={flowAreaPointsOf(g, 1)} />
        <polygon className="ath-reports__flow-todo" points={flowAreaPointsOf(g, 0)} />
        <text className="ath-reports__axis" x={g.pad} y={g.height - g.pad / 3}>
          {day(days[0]!.date)}
        </text>
        <text
          className="ath-reports__axis"
          x={g.width - g.pad}
          y={g.height - g.pad / 3}
          textAnchor="end"
        >
          {day(last.date)}
        </text>
      </svg>
      <ul className="ath-reports__legend" aria-label={F.legend}>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--todo" aria-hidden="true" />
          {F.todo}
        </li>
        <li>
          <span
            className="ath-reports__swatch ath-reports__swatch--in-progress"
            aria-hidden="true"
          />
          {F.inProgress}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--done" aria-hidden="true" />
          {F.done}
        </li>
      </ul>
      <p className="ath-reports__hint">{F.periodDays(jours)}</p>
      <details className="ath-reports__table">
        <summary>{F.table}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{F.day}</th>
              <th scope="col">{F.todoCol}</th>
              <th scope="col">{F.inProgressCol}</th>
              <th scope="col">{F.doneCol}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date}>
                <th scope="row">{day(d.date)}</th>
                <td>{d.todo}</td>
                <td>{d.in_progress}</td>
                <td>{d.done}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

// — Qualité ————————————————————————————————————————————————————————————————————

function QualiteSection({
  state,
  reload,
}: {
  state: ReturnType<typeof useProjectQuality>['state'];
  reload: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const Q = t.reports.avancement.qualite;
  const L = t.reports.avancement.loadError;
  if (state.status === 'loading')
    return <Skeleton label={t.reports.avancement.loading} lines={3} />;
  if (state.status === 'error')
    return <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />;
  const q = state.value;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-qualite">
      <h2 className="ath-reports__section-title" id="ath-reports-qualite">
        {Q.title}
      </h2>
      {!q.connected || !q.measures ? (
        <p className="ath-reports__empty">
          {Q.notConnected} {Q.notConnectedHint}
        </p>
      ) : (
        <div className="ath-reports__quality">
          <Gauge
            label={Q.coverage}
            value={q.measures.coverage ?? 0}
            valueText={q.measures.coverage === null ? Q.none : `${q.measures.coverage} %`}
            max={100}
          />
          <div className="ath-reports__quality-side">
            <p className="ath-reports__quality-gate">
              {q.provider ? `${Q.provider(q.provider)} · ` : ''}
              <StatePill
                state={q.measures.gate === 'passed' ? 'validated' : 'blocking'}
                label={
                  q.measures.gate === 'passed'
                    ? Q.gate.passed
                    : q.measures.gate === 'failed'
                      ? Q.gate.failed
                      : Q.gateOther(q.measures.gate)
                }
              />
            </p>
            <dl className="ath-reports__kpis">
              <div className="ath-reports__kpi">
                <dt>{Q.bugs}</dt>
                <dd>{q.measures.bugs}</dd>
              </div>
              <div className="ath-reports__kpi">
                <dt>{Q.vulnerabilities}</dt>
                <dd>{q.measures.vulnerabilities}</dd>
              </div>
              <div className="ath-reports__kpi">
                <dt>{Q.smells}</dt>
                <dd>{q.measures.smells}</dd>
              </div>
              <div className="ath-reports__kpi">
                <dt>{Q.debt}</dt>
                <dd>
                  {q.measures.debtMinutes === null
                    ? Q.none
                    : Q.debtValue(formatHM(q.measures.debtMinutes))}
                </dd>
              </div>
            </dl>
            {q.measures.analyzedAt ? (
              <p className="ath-reports__hint">
                {Q.analyzedAt(formatDay(q.measures.analyzedAt, locale))}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
