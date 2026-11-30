import { useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DatePicker, ErrorState, Select, Skeleton, type SelectOption } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { bcp47 } from '../ticket/format';
import { formatHM } from '../work/work-model';
import { groupedBarsGeometry } from '../reports/charge-model';
import { useCapacityView } from './use-capacity';
import {
  capacityPathOf,
  capacityWindowOf,
  equipeOf,
  granulariteOf,
  granulariteParamOf,
  percentOf,
  periodLabelOf,
  teamLoadOf,
  withAu,
  withDu,
  withParam,
  type CapacityView,
  type TeamCapacityRow,
} from './capacity-model';
import { PersonPanels } from './PersonPanels';
import { AllocationsPanel } from './AllocationsPanel';
import './capacity.css';

/**
 * L'onglet « Capacité » de la page Capacité (`/capacite`, lot L59) : la vue de capacité
 * (`GET /v1/capacity?from=…&to=…&granularity=…[&team=…]`, fenêtre, granularité et équipe dans l'adresse :
 * `?du=`, `?au=`, `?granularite=mois|semaine`, `?equipe=`) — carte de chaleur personne × période (pourcentage
 * écrit et palier nommé, projets en texte complet), graphique SVG maison capacité contre charge de l'équipe
 * (D-43, géométrie reprise du rapport Charge L52), besoins génériques par rôle et goulots d'étranglement ;
 * puis les disponibilités et absences de la personne choisie (`?personne=`, soi par défaut) et les
 * allocations en ETP d'un projet choisi (`?projet=`).
 */
export function CapacityHomeView() {
  const t = useT();
  const K = t.capacity;
  const locale = useLocale();
  const { search, pathname } = useLocation();
  const navigate = useNavigate();

  const view = useCapacityView(capacityPathOf({ search }));
  const data = view.state.status === 'ready' ? view.state.value : null;
  const window = capacityWindowOf(search);
  const granularity = granulariteOf(search);

  const teamOptions: SelectOption[] = useMemo(
    () => [
      { id: '', label: K.filters.team.all },
      ...(data?.teams ?? []).map((team) => ({ id: team.team, label: team.name })),
    ],
    [data, K.filters.team.all],
  );
  const equipe = equipeOf(search) ?? '';
  const equipeInView =
    data !== null && equipe !== '' && data.teams.some((row) => row.team === equipe);

  return (
    <div className="ath-capacity__block">
      <div className="ath-capacity__filters" role="group" aria-label={K.filters.label}>
        <DatePicker
          label={K.filters.from}
          className="ath-capacity__select"
          value={window.from}
          locale={bcp47(locale)}
          messages={K.filters.dates}
          onChange={(v) => navigate(`${pathname}${withDu(search, v)}`)}
        />
        <DatePicker
          label={K.filters.to}
          className="ath-capacity__select"
          value={window.to}
          locale={bcp47(locale)}
          messages={K.filters.dates}
          onChange={(v) => navigate(`${pathname}${withAu(search, v)}`)}
        />
        <Select
          label={K.filters.granularity.label}
          className="ath-capacity__select"
          options={[
            { id: 'mois', label: K.filters.granularity.mois },
            { id: 'semaine', label: K.filters.granularity.semaine },
          ]}
          value={granularity === 'week' ? 'semaine' : 'mois'}
          onChange={(v) =>
            navigate(
              `${pathname}${withParam(search, 'granularite', granulariteParamOf(v === 'semaine' ? 'week' : 'month'))}`,
            )
          }
        />
        {data !== null && data.teams.length > 0 ? (
          <Select
            label={K.filters.team.label}
            className="ath-capacity__select"
            options={teamOptions}
            value={equipeInView ? equipe : ''}
            onChange={(v) =>
              navigate(`${pathname}${withParam(search, 'equipe', v === '' ? null : v)}`)
            }
          />
        ) : null}
      </div>

      {view.state.status === 'loading' ? (
        <Skeleton label={K.loading} lines={8} />
      ) : view.state.status === 'error' ? (
        <ErrorState
          title={K.loadError.title}
          retry={{ label: K.loadError.retry, onPress: view.reload }}
          headingLevel={2}
        />
      ) : data === null || data.people.length === 0 ? (
        <p className="ath-capacity__empty">{K.view.empty}</p>
      ) : (
        <>
          <Heatmap view={data} equipe={equipeInView ? equipe : null} granularity={granularity} />
          <TeamChart view={data} equipe={equipeInView ? equipe : null} granularity={granularity} />
          <Bottlenecks view={data} granularity={granularity} />
          <PersonPanels people={data.people} />
          <AllocationsPanel />
        </>
      )}
    </div>
  );
}

/** L'équipe retenue pour le graphique et les besoins : celle de l'adresse, sinon la première de la vue. */
function selectedTeamOf(view: CapacityView, equipe: string | null): TeamCapacityRow | null {
  if (equipe !== null) {
    const found = view.teams.find((row) => row.team === equipe);
    if (found) return found;
  }
  return view.teams[0] ?? null;
}

// — Carte de chaleur personne × période —————————————————————————————————————————

function Heatmap({
  view,
  equipe,
  granularity,
}: {
  view: CapacityView;
  equipe: string | null;
  granularity: 'week' | 'month';
}) {
  const t = useT();
  const locale = useLocale();
  const H = t.capacity.view.heatmap;
  const people = useMemo(() => {
    if (equipe === null) return view.people;
    return view.people.filter((p) => p.teams.includes(equipe));
  }, [view, equipe]);
  return (
    <section className="ath-capacity__section" aria-labelledby="ath-capacity-heatmap">
      <div className="ath-capacity__head">
        <h2 className="ath-capacity__title" id="ath-capacity-heatmap">
          {H.title}
        </h2>
        <p className="ath-capacity__subtitle">{H.legend(view.overloadPercent)}</p>
      </div>
      <div className="ath-capacity__table ath-capacity__table--heat">
        <table>
          <caption>{H.caption(people.length)}</caption>
          <thead>
            <tr>
              <th scope="col">{H.person}</th>
              {view.periods.map((p) => (
                <th scope="col" key={p.key}>
                  {periodLabelOf(p, granularity, locale)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const cellOf = new Map(person.cells.map((c) => [c.period, c]));
              return (
                <tr key={person.subject}>
                  <th scope="row">{person.name}</th>
                  {view.periods.map((p) => {
                    const cell = cellOf.get(p.key);
                    if (!cell) return <td key={p.key} />;
                    const projects = cell.projects
                      .map((pr) => H.projectsOf(pr.project, formatHM(pr.minutes)))
                      .join(', ');
                    return (
                      <td
                        key={p.key}
                        className={`ath-capacity__cell ath-capacity__cell--${cell.level}`}
                        title={H.cell(
                          percentOf(cell.loadMinutes, cell.capacityMinutes, locale),
                          H.levels[cell.level],
                          projects,
                        )}
                      >
                        <strong>{percentOf(cell.loadMinutes, cell.capacityMinutes, locale)}</strong>{' '}
                        <small>{H.levels[cell.level]}</small>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// — Graphique capacité contre charge de l'équipe (SVG maison, D-43) —————————————————

function TeamChart({
  view,
  equipe,
  granularity,
}: {
  view: CapacityView;
  equipe: string | null;
  granularity: 'week' | 'month';
}) {
  const t = useT();
  const locale = useLocale();
  const CH = t.capacity.view.chart;
  const team = selectedTeamOf(view, equipe);
  const g = useMemo(() => {
    if (!team) return null;
    return groupedBarsGeometry(
      team.cells.map((c) => ({
        key: c.period,
        plannedMinutes: c.capacityMinutes,
        consumedMinutes: teamLoadOf(c),
      })),
    );
  }, [team]);
  if (!team || !g) return null;
  const baseline = g.height - g.pad;
  const totalCapacity = team.cells.reduce((n, c) => n + c.capacityMinutes, 0);
  const totalLoad = team.cells.reduce((n, c) => n + teamLoadOf(c), 0);
  return (
    <section className="ath-capacity__section" aria-labelledby="ath-capacity-chart">
      <h2 className="ath-capacity__title" id="ath-capacity-chart">
        {CH.title(team.name)}
      </h2>
      <div className="ath-capacity__chart">
        <svg
          viewBox={`0 0 ${g.width} ${g.height}`}
          className="ath-capacity__svg"
          role="img"
          aria-label={CH.label(team.name, formatHM(totalCapacity), formatHM(totalLoad))}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = g.pad + (g.height - g.pad * 2) * ratio;
            return (
              <line
                key={ratio}
                className="ath-capacity__grid"
                x1={g.pad}
                x2={g.width - g.pad}
                y1={y}
                y2={y}
              />
            );
          })}
          <text className="ath-capacity__axis" x={g.pad / 2} y={g.pad} textAnchor="middle">
            {formatHM(g.max)}
          </text>
          {g.bars.map((bar, i) => {
            const period = view.periods[i];
            const capacity = g.barOf(i, 'planned');
            const load = g.barOf(i, 'consumed');
            const label = period ? periodLabelOf(period, granularity, locale) : bar.key;
            return (
              <g key={bar.key}>
                <title>
                  {CH.bar(label, formatHM(bar.plannedMinutes), formatHM(bar.consumedMinutes))}
                </title>
                <rect
                  className="ath-capacity__bar-capacity"
                  x={capacity.x}
                  y={capacity.y}
                  width={capacity.width}
                  height={Math.max(0, baseline - capacity.y)}
                />
                <rect
                  className="ath-capacity__bar-load"
                  x={load.x}
                  y={load.y}
                  width={load.width}
                  height={Math.max(0, baseline - load.y)}
                />
                <text
                  className="ath-capacity__axis"
                  x={g.centerOf(i)}
                  y={g.height - g.pad / 3}
                  textAnchor="middle"
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
        <ul className="ath-capacity__legend" aria-label={CH.legend}>
          <li>
            <span
              className="ath-capacity__swatch ath-capacity__swatch--capacity"
              aria-hidden="true"
            />
            {CH.capacity}
          </li>
          <li>
            <span className="ath-capacity__swatch ath-capacity__swatch--load" aria-hidden="true" />
            {CH.load}
          </li>
        </ul>
      </div>
      {team.needs.length > 0 ? (
        <div className="ath-capacity__needs">
          <h3 className="ath-capacity__subtitle">{t.capacity.view.needs.title(team.name)}</h3>
          <ul>
            {team.needs.map((need) => (
              <li key={need.roleLabel}>
                {t.capacity.view.needs.line(
                  need.roleLabel,
                  formatHM(need.minutes.reduce((n, m) => n + m, 0)),
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

// — Goulots d'étranglement ———————————————————————————————————————————————————————

function Bottlenecks({ view, granularity }: { view: CapacityView; granularity: 'week' | 'month' }) {
  const t = useT();
  const locale = useLocale();
  const B = t.capacity.view.bottlenecks;
  const rows = view.bottlenecks.slice(0, 15);
  return (
    <section className="ath-capacity__section" aria-labelledby="ath-capacity-bottlenecks">
      <h2 className="ath-capacity__title" id="ath-capacity-bottlenecks">
        {B.title}
      </h2>
      {rows.length === 0 ? (
        <p className="ath-capacity__empty">{B.empty}</p>
      ) : (
        <div className="ath-capacity__table">
          <table>
            <caption>{B.caption(view.bottlenecks.length)}</caption>
            <thead>
              <tr>
                <th scope="col">{B.columns.team}</th>
                <th scope="col">{B.columns.period}</th>
                <th scope="col">{B.columns.saturation}</th>
                <th scope="col">{B.columns.projects}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={`${b.team}-${b.period}`}>
                  <th scope="row">{b.name}</th>
                  <td>
                    {periodLabelOf(
                      view.periods.find((p) => p.key === b.period) ?? {
                        key: b.period,
                        from: '',
                        to: '',
                      },
                      granularity,
                      locale,
                    )}
                  </td>
                  <td className="ath-capacity__num">
                    {percentOf(b.saturationPercent, 100, locale)}
                  </td>
                  <td>
                    {b.projects.map((p, i) => (
                      <span key={p.project}>
                        {i > 0 ? ', ' : ''}
                        <Link
                          className="ath-capacity__project-link"
                          to={`/p/${encodeURIComponent(p.project)}`}
                        >
                          {p.project}
                        </Link>{' '}
                        ({formatHM(p.minutes)})
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
