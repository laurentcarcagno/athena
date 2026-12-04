import { useMemo } from 'react';
import { ErrorState, Skeleton, StatePill } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { euroOf } from '../dashboard/widget-model';
import { formatHM } from '../work/work-model';
import { useShell } from '../shell/shell-context';
import { hasAny, type Role } from '../shell/roles';
import { moduleResolver } from '../shell/rail-model';
import { usePeopleNames, type PeopleNames } from '../shell/people-names';
import {
  consumedTotalOf,
  fteOf,
  groupedBarsGeometry,
  monthLabelOf,
  plannedTotalOf,
  totalFteOf,
  type Allocation,
  type ChargePeriod,
} from './charge-model';
import type { FinanceLoad } from './use-charge';
import { useAllocations, usePlannedVsConsumed, useProjectFinance, useTimeCost } from './use-charge';

/**
 * Les rôles qui lisent les finances d'un projet dans le rapport Charge : ceux de `GET /v1/finance/projects/:p`
 * (`urls.md`, section « Rapports » — le rapport Finances a le module `ppm.finance` ; ici la section vit dans
 * Charge, sans module, et n'est rendue que pour ces rôles).
 */
const FINANCE_ROLES: readonly Role[] = ['admin', 'pm', 'pmo', 'director', 'finance'];
/** Les seuls rôles qui lisent le coût du temps passé (`GET …/time-cost`, finance et administrateur, PMO). */
const TIME_COST_ROLES: readonly Role[] = ['admin', 'pmo', 'finance'];

/**
 * Le rapport Charge (`/p/:p/rapports/charge`, L52, motif M-Analyse, garde de route inchangé : rôles du projet,
 * sans module) : les allocations du projet en ETP (`GET …/allocations`), le planifié contre le consommé sur
 * six mois (`GET …/planned-vs-consumed`, graphique SVG maison comme les autres rapports, D-43) et, selon les
 * rôles, les finances du projet (`GET /v1/finance/projects/:p`, module `ppm.finance` — 404 dit « module
 * inactif », 403 « réservé ») avec le coût du temps passé pour la finance seule. Lectures rejouées sur SSE
 * (`ticket`, `resync`), comme le rapport Avancement (L47).
 */
export function ChargeView({ project }: { project: string }) {
  const t = useT();
  const C = t.reports.charge;
  const shell = useShell();

  const allocations = useAllocations(project);
  const planned = usePlannedVsConsumed(project);

  const canSeeFinance = hasAny(shell.roles, FINANCE_ROLES);
  const featuresReady = shell.features.status === 'ready';
  const financeModule = moduleResolver(shell.features, shell.roles)('ppm.finance');
  // `null` tant que les interrupteurs ne sont pas lus (chargement), puis vrai/faux selon le module.
  const financeMode = !canSeeFinance ? false : !featuresReady ? null : financeModule;
  const finance = useProjectFinance(project, financeMode);
  const timeCost = useTimeCost(
    project,
    canSeeFinance && featuresReady && financeModule && hasAny(shell.roles, TIME_COST_ROLES),
  );

  return (
    <div className="ath-reports__charge">
      <AllocationsSection project={project} state={allocations.state} reload={allocations.reload} />
      <PlannedSection project={project} state={planned.state} reload={planned.reload} />
      {canSeeFinance ? (
        <FinanceSection
          project={project}
          state={finance.state}
          reload={finance.reload}
          timeCost={timeCost.state}
        />
      ) : null}
    </div>
  );
}

// — États communs d'une section —————————————————————————————————————————————————

function SectionHead({ id, title, hint }: { id: string; title: string; hint?: string | null }) {
  return (
    <div className="ath-reports__section-head">
      <h2 className="ath-reports__section-title" id={id}>
        {title}
      </h2>
      {hint ? <span className="ath-reports__hint">{hint}</span> : null}
    </div>
  );
}

// — Allocations —————————————————————————————————————————————————————————————————

function AllocationsSection({
  project,
  state,
  reload,
}: {
  project: string;
  state: ReturnType<typeof useAllocations>['state'];
  reload: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const C = t.reports.charge;
  const A = C.allocations;
  const data = state.status === 'ready' ? state.value : null;
  // la personne d'une allocation se lit par son nom (membres du projet, annuaire de l'organisation)
  const people = usePeopleNames(project, data !== null && data.some((a) => a.subject));
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-charge-allocations">
      <SectionHead
        id="ath-reports-charge-allocations"
        title={A.title}
        hint={
          data && data.length > 0 ? A.summary(data.length, fteOf(totalFteOf(data), locale)) : null
        }
      />
      {state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={4} />
      ) : state.status === 'error' ? (
        <ErrorState
          compact
          title={C.loadError.title}
          retry={{ label: C.loadError.retry, onPress: reload }}
        />
      ) : data === null || data.length === 0 ? (
        <p className="ath-reports__empty">
          {A.empty} {A.emptyHint}
        </p>
      ) : (
        <div className="ath-reports__table">
          <table>
            <caption>{A.tableCaption(project)}</caption>
            <thead>
              <tr>
                <th scope="col">{A.columns.who}</th>
                <th scope="col">{A.columns.from}</th>
                <th scope="col">{A.columns.to}</th>
                <th scope="col">{A.columns.fte}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <AllocationRow key={a.id} allocation={a} locale={locale} people={people} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Une ligne d'allocation : la personne (ou l'équipe et son rôle), la plage de dates et l'ETP. */
function AllocationRow({
  allocation,
  locale,
  people,
}: {
  allocation: Allocation;
  locale: ReturnType<typeof useLocale>;
  people: PeopleNames;
}) {
  const t = useT();
  const A = t.reports.charge.allocations;
  const who = allocation.subject
    ? people.nameOf(allocation.subject)
    : A.teamRole(allocation.team ?? '', allocation.roleLabel ?? '');
  const day = (iso: string | null) =>
    iso ? <time dateTime={iso}>{formatDay(iso, locale)}</time> : A.openEnded;
  return (
    <tr>
      <td>{who}</td>
      <td>{day(allocation.from)}</td>
      <td>{day(allocation.to)}</td>
      <td className="ath-reports__mono">{A.fteValue(fteOf(allocation.fte, locale))}</td>
    </tr>
  );
}

// — Planifié contre consommé ————————————————————————————————————————————————————

function PlannedSection({
  project,
  state,
  reload,
}: {
  project: string;
  state: ReturnType<typeof usePlannedVsConsumed>['state'];
  reload: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const C = t.reports.charge;
  const P = C.planned;
  const data = state.status === 'ready' ? state.value : null;
  const empty =
    data !== null &&
    plannedTotalOf(data.periods) === 0 &&
    consumedTotalOf(data.periods) === 0 &&
    data.byPerson.length === 0;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-charge-planned">
      <SectionHead
        id="ath-reports-charge-planned"
        title={P.title}
        hint={
          data && !empty
            ? P.summary(
                formatHM(plannedTotalOf(data.periods)),
                formatHM(consumedTotalOf(data.periods)),
              )
            : null
        }
      />
      {state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={6} />
      ) : state.status === 'error' ? (
        <ErrorState
          compact
          title={C.loadError.title}
          retry={{ label: C.loadError.retry, onPress: reload }}
        />
      ) : data === null || empty ? (
        <p className="ath-reports__empty">
          {P.empty} {P.emptyHint}
        </p>
      ) : (
        <>
          <PlannedChart periods={data.periods} />
          {data.byPerson.length > 0 ? (
            <div className="ath-reports__table">
              <table>
                <caption>{P.byPersonCaption(project)}</caption>
                <thead>
                  <tr>
                    <th scope="col">{P.columns.person}</th>
                    <th scope="col">{P.columns.consumed}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byPerson.map((row) => (
                    <tr key={row.subject}>
                      <td>{row.name}</td>
                      <td className="ath-reports__mono">{formatHM(row.consumedMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Le graphique planifié/consommé : barres groupées par mois, SVG maison (D-43), légende nommée. */
function PlannedChart({ periods }: { periods: readonly ChargePeriod[] }) {
  const t = useT();
  const locale = useLocale();
  const P = t.reports.charge.planned;
  const g = useMemo(() => groupedBarsGeometry(periods), [periods]);
  const baseline = g.height - g.pad;
  return (
    <div className="ath-reports__chart">
      <svg
        viewBox={`0 0 ${g.width} ${g.height}`}
        className="ath-reports__svg"
        role="img"
        aria-label={P.chartSummary(
          formatHM(plannedTotalOf(periods)),
          formatHM(consumedTotalOf(periods)),
        )}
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
          {formatHM(g.max)}
        </text>
        {g.bars.map((p, i) => {
          const planned = g.barOf(i, 'planned');
          const consumed = g.barOf(i, 'consumed');
          return (
            <g key={p.key}>
              <title>
                {P.bar(
                  monthLabelOf(p.key, locale),
                  formatHM(p.plannedMinutes),
                  formatHM(p.consumedMinutes),
                )}
              </title>
              <rect
                className="ath-reports__bar-planned"
                x={planned.x}
                y={planned.y}
                width={planned.width}
                height={Math.max(0, baseline - planned.y)}
              />
              <rect
                className="ath-reports__bar-consumed"
                x={consumed.x}
                y={consumed.y}
                width={consumed.width}
                height={Math.max(0, baseline - consumed.y)}
              />
              <text
                className="ath-reports__axis"
                x={g.centerOf(i)}
                y={g.height - g.pad / 3}
                textAnchor="middle"
              >
                {monthLabelOf(p.key, locale)}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="ath-reports__legend" aria-label={P.legend}>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--planned" aria-hidden="true" />
          {P.planned}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--consumed" aria-hidden="true" />
          {P.consumed}
        </li>
      </ul>
    </div>
  );
}

// — Finances du projet (selon les rôles) ————————————————————————————————————————

function FinanceSection({
  project,
  state,
  reload,
  timeCost,
}: {
  project: string;
  state: FinanceLoad;
  reload: () => void;
  timeCost: ReturnType<typeof useTimeCost>['state'];
}) {
  const t = useT();
  const locale = useLocale();
  const C = t.reports.charge;
  const F = C.finances;
  const data = state.status === 'ready' ? state.value : null;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-charge-finances">
      <SectionHead
        id="ath-reports-charge-finances"
        title={F.title}
        hint={data && data.lines.length > 0 ? F.summary(data.lines.length) : null}
      />
      {state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={5} />
      ) : state.status === 'error' ? (
        <ErrorState
          compact
          title={C.loadError.title}
          retry={{ label: C.loadError.retry, onPress: reload }}
        />
      ) : state.status === 'off' ? (
        <p className="ath-reports__empty">
          {F.moduleOff} {F.moduleOffHint}
        </p>
      ) : state.status === 'forbidden' ? (
        <p className="ath-reports__empty">{F.forbidden}</p>
      ) : data === null || data.lines.length === 0 ? (
        <>
          <p className="ath-reports__empty">
            {F.empty} {F.emptyHint}
          </p>
          <TimeCostLine state={timeCost} />
        </>
      ) : (
        <>
          {data.alerts.length > 0 ? (
            <ul className="ath-reports__charge-alerts" aria-label={F.alertsLabel}>
              {data.alerts.map((a, i) => (
                <li key={`${a.kind}:${a.category ?? i}`}>
                  <StatePill
                    state={a.kind === 'exceeded' ? 'blocking' : 'at-risk'}
                    label={F.alertKinds[a.kind === 'exceeded' ? 'exceeded' : 'overrun']}
                  />
                  {a.category ? <span className="ath-reports__mono"> {a.category}</span> : null}{' '}
                  {F.alertExcess(euroOf(a.excess, locale))}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="ath-reports__table">
            <table>
              <caption>{F.tableCaption(project)}</caption>
              <thead>
                <tr>
                  <th scope="col">{F.columns.category}</th>
                  <th scope="col">{F.columns.budget}</th>
                  <th scope="col">{F.columns.committed}</th>
                  <th scope="col">{F.columns.actual}</th>
                  <th scope="col">{F.columns.forecast}</th>
                  <th scope="col">{F.columns.eac}</th>
                  <th scope="col">{F.columns.variance}</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.category}>
                    <td className="ath-reports__mono">{l.category}</td>
                    <td className="ath-reports__mono">{euroOf(l.budget, locale)}</td>
                    <td className="ath-reports__mono">{euroOf(l.committed, locale)}</td>
                    <td className="ath-reports__mono">{euroOf(l.actual, locale)}</td>
                    <td className="ath-reports__mono">{euroOf(l.forecast, locale)}</td>
                    <td className="ath-reports__mono">{euroOf(l.eac, locale)}</td>
                    <td className="ath-reports__mono">{euroOf(l.variance, locale)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{F.totals}</th>
                  <td className="ath-reports__mono">{euroOf(data.totals.budget, locale)}</td>
                  <td className="ath-reports__mono">{euroOf(data.totals.committed, locale)}</td>
                  <td className="ath-reports__mono">{euroOf(data.totals.actual, locale)}</td>
                  <td className="ath-reports__mono">{euroOf(data.totals.forecast, locale)}</td>
                  <td className="ath-reports__mono">{euroOf(data.totals.eac, locale)}</td>
                  <td className="ath-reports__mono">{euroOf(data.totals.variance, locale)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <TimeCostLine state={timeCost} />
        </>
      )}
    </section>
  );
}

/** La ligne « coût du temps passé » quand la finance la lit (`GET …/time-cost`). */
function TimeCostLine({ state }: { state: ReturnType<typeof useTimeCost>['state'] }) {
  const t = useT();
  const locale = useLocale();
  const F = t.reports.charge.finances;
  if (state.status !== 'ready' || state.value === null) return null;
  const v = state.value;
  return (
    <p className="ath-reports__hint">
      {F.timeCost(euroOf(v.cost, locale), formatHM(v.minutes), formatHM(v.unpricedMinutes))}
    </p>
  );
}
