import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ErrorState, Select, Skeleton, type SelectOption } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import type { Locale } from '@athena/web-core';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import {
  mtaGeometryOf,
  paramOf,
  slipDaysOf,
  withParam,
  type MilestoneSeries,
} from './portfolio-model';
import { PILOTAGE_ROLES, useMilestoneTrend, useRoadmap } from './use-portfolio';

const DAY_MS = 86_400_000;

/**
 * La section Jalons du portefeuille (`/portefeuilles/:clé/jalons`, L54) : l'analyse de tendance des jalons (MTA)
 * d'un projet, lue par `GET /v1/portfolios/:clé/milestone-trend/:projet` — pour chaque date prévue modifiée (fin
 * prévue, revue prévue d'une phase), la date du relevé et la nouvelle date prévue, tracées en SVG (maison, D-43) :
 * x = date du relevé, y = date prévue, une ligne par série, avec le glissement total en jours. Le projet se choisit
 * dans l'adresse (`?projet=…`, premier projet par défaut) ; la liste des projets vient de la roadmap
 * (`GET …/roadmap`). Lectures réservées aux rôles de pilotage.
 */
export function JalonsView({ clé }: { clé: string }) {
  const t = useT();
  const J = t.portfolio.jalons;
  const locale = useLocale();
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  // La liste des projets du portefeuille (la roadmap sans paramètre), pour le sélecteur.
  const roadmap = useRoadmap(clé, canRead, '');
  const projects = roadmap.state.status === 'ready' ? (roadmap.state.value?.projects ?? []) : [];
  const asked = paramOf(location.search, 'projet');
  const project =
    asked !== null && projects.some((p) => p.key === asked) ? asked : (projects[0]?.key ?? null);
  const trend = useMilestoneTrend(clé, canRead, project ?? '');
  const series = trend.state.status === 'ready' ? (trend.state.value?.series ?? []) : [];

  const options: SelectOption[] = useMemo(
    () => projects.map((p) => ({ id: p.key, label: `${p.key} — ${p.name}` })),
    [projects],
  );

  const setProject = (id: string) =>
    navigate(`${location.pathname}${withParam(location.search, 'projet', id)}`, {
      replace: true,
    });

  return (
    <div className="ath-portfolio__jalons">
      <div className="ath-portfolio__head">
        <Select
          label={J.project.label}
          className="ath-portfolio__select"
          options={options}
          value={project ?? ''}
          onChange={setProject}
          placeholder={J.project.empty}
        />
      </div>
      {roadmap.state.status === 'loading' || trend.state.status === 'loading' ? (
        <Skeleton label={J.loading} lines={5} />
      ) : roadmap.state.status === 'error' ? (
        <ErrorState
          title={J.loadError.title}
          retry={{ label: J.loadError.retry, onPress: roadmap.reload }}
          headingLevel={3}
        />
      ) : trend.state.status === 'error' ? (
        <ErrorState
          title={J.loadError.title}
          retry={{ label: J.loadError.retry, onPress: trend.reload }}
          headingLevel={3}
        />
      ) : !canRead || roadmap.state.value === null || trend.state.value === null ? (
        <p className="ath-portfolio__panel-note">{J.reserved}</p>
      ) : projects.length === 0 ? (
        <p className="ath-portfolio__panel-note">{J.project.empty}</p>
      ) : series.length === 0 ? (
        <p className="ath-portfolio__panel-note">{J.empty}</p>
      ) : (
        <MtaChart series={series} project={project ?? ''} locale={locale} />
      )}
    </div>
  );
}

/** Le graphe MTA : une ligne par série (phase × champ), points relevés, axes gradués en mois et en dates. */
function MtaChart({
  series,
  project,
  locale,
}: {
  series: MilestoneSeries[];
  project: string;
  locale: Locale;
}) {
  const t = useT();
  const J = t.portfolio.jalons;
  const C = J.chart;
  const g = useMemo(() => mtaGeometryOf(series), [series]);
  const month = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'short', year: '2-digit' }),
    [locale],
  );
  const day = (iso: string) => formatDay(iso, locale);
  const seriesLabel = (s: MilestoneSeries) => `${s.phase} · ${J.fields[s.field]}`;

  if (g === null) return <p className="ath-portfolio__panel-note">{J.empty}</p>;

  return (
    <div className="ath-portfolio__mta">
      <div className="ath-portfolio__chart">
        <svg
          viewBox={`0 0 ${g.width} ${g.height}`}
          className="ath-portfolio__svg"
          role="img"
          aria-label={C.caption(project)}
        >
          {g.yTicks.map((tick) => (
            <g key={tick}>
              <line
                className="ath-portfolio__grid"
                x1={g.pad}
                x2={g.width - g.pad}
                y1={g.yOfDay(tick)}
                y2={g.yOfDay(tick)}
              />
              <text
                className="ath-portfolio__axis"
                x={g.pad - 4}
                y={g.yOfDay(tick) + 3}
                textAnchor="end"
              >
                {day(new Date(tick * DAY_MS).toISOString().slice(0, 10))}
              </text>
            </g>
          ))}
          {g.xTicks.map((tick) => (
            <g key={tick}>
              <line
                className="ath-portfolio__grid"
                x1={g.xOfDay(tick)}
                x2={g.xOfDay(tick)}
                y1={g.pad}
                y2={g.height - g.pad}
              />
              <text
                className="ath-portfolio__axis"
                x={g.xOfDay(tick) + 3}
                y={g.height - g.pad / 2}
                textAnchor="middle"
              >
                {month.format(new Date(tick * DAY_MS))}
              </text>
            </g>
          ))}
          <text className="ath-portfolio__axis-title" x={g.pad} y={g.pad / 2}>
            {C.yAxis}
          </text>
          <text
            className="ath-portfolio__axis-title"
            x={g.width - g.pad}
            y={g.height - 4}
            textAnchor="end"
          >
            {C.xAxis}
          </text>
          {g.lines.map((line, i) => (
            <g key={`${line.series.phase}/${line.series.field}`}>
              <polyline
                className={`ath-portfolio__mta-line ath-portfolio__mta-line--${(i % 8) + 1}`}
                points={line.points.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
              />
              {line.points.map((p) => (
                <circle
                  key={`${p.at}-${p.planned}`}
                  className={`ath-portfolio__mta-point ath-portfolio__mta-point--${(i % 8) + 1}`}
                  cx={p.x}
                  cy={p.y}
                  r={3}
                >
                  <title>{C.pointTitle(seriesLabel(line.series), day(p.at), day(p.planned))}</title>
                </circle>
              ))}
            </g>
          ))}
        </svg>
      </div>
      <ul className="ath-portfolio__legend" aria-label={C.legendLabel}>
        {g.lines.map((line, i) => {
          const slip = slipDaysOf(line.series);
          return (
            <li key={`${line.series.phase}/${line.series.field}`}>
              <span
                className={`ath-portfolio__swatch ath-portfolio__swatch--mta ath-portfolio__swatch--mta-${(i % 8) + 1}`}
                aria-hidden="true"
              />
              {slip === null || slip === 0
                ? C.stable(seriesLabel(line.series))
                : C.slip(seriesLabel(line.series), slip)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
