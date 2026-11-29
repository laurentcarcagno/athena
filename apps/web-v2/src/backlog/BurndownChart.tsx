import { useMemo } from 'react';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { burndownGeometry, lastRemainingOf, type BurndownPoint } from './backlog-model';

/**
 * Le burndown du sprint (L42), tracé en SVG dans la page : une courbe « Reste à faire » (trait plein, points) et la
 * ligne de référence « Idéal » (pointillés). La distinction ne repose pas sur la couleur seule : trait plein contre
 * pointillés, légende nommée, libellé direct du dernier point, et la vue tableau (`details`) donne les mêmes valeurs.
 * Le tracé est une image décrite (`role="img"`) : ses points ne prennent pas le focus.
 */
export function BurndownChart({ points }: { points: readonly BurndownPoint[] }) {
  const t = useT();
  const locale = useLocale();
  const C = t.backlog.sprintPage.chart;

  const width = 600;
  const height = 240;
  const pad = 28;
  const geometry = useMemo(
    () => burndownGeometry(points, width, height, pad),
    [points, width, height, pad],
  );
  const remaining = useMemo(
    () => points.map((p, i) => `${geometry.xOf(i)},${geometry.yOf(p.remaining)}`).join(' '),
    [points, geometry],
  );
  const ideal = useMemo(
    () => points.map((p, i) => `${geometry.xOf(i)},${geometry.yOf(p.ideal)}`).join(' '),
    [points, geometry],
  );
  const last = lastRemainingOf(points);
  const day = (iso: string) => formatDay(iso, locale);

  if (points.length === 0)
    return (
      <p className="ath-backlog__column-empty">
        {C.empty} {C.emptyHint}
      </p>
    );
  return (
    <div className="ath-backlog__burndown-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ath-backlog__burndown-svg"
        role="img"
        aria-label={C.summary(points.length, last)}
      >
        {/* lignes de grille horizontales */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = pad + (height - pad * 2) * ratio;
          return (
            <line
              key={ratio}
              className="ath-backlog__burndown-grid"
              x1={pad}
              x2={width - pad}
              y1={y}
              y2={y}
            />
          );
        })}
        {/* axe des jours : premier et dernier jour */}
        <text className="ath-backlog__burndown-axis" x={pad} y={height - pad / 3}>
          {day(points[0]!.date)}
        </text>
        <text
          className="ath-backlog__burndown-axis"
          x={width - pad}
          y={height - pad / 3}
          textAnchor="end"
        >
          {day(points[points.length - 1]!.date)}
        </text>
        <text className="ath-backlog__burndown-axis" x={pad / 2} y={pad} textAnchor="middle">
          {geometry.max}
        </text>
        <polyline className="ath-backlog__burndown-ideal" points={ideal} fill="none" />
        <polyline className="ath-backlog__burndown-remaining" points={remaining} fill="none" />
        {points.map((p, i) => (
          <circle
            key={p.date}
            className="ath-backlog__burndown-point"
            cx={geometry.xOf(i)}
            cy={geometry.yOf(p.remaining)}
            r={4}
          >
            <title>{`${day(p.date)} : ${p.remaining} pts`}</title>
          </circle>
        ))}
        {/* libellé direct du dernier point */}
        <text
          className="ath-backlog__burndown-label"
          x={geometry.xOf(points.length - 1)}
          y={geometry.yOf(last) - 8}
          textAnchor="end"
        >
          {`${C.remaining} : ${last}`}
        </text>
      </svg>
      <ul className="ath-backlog__burndown-legend">
        <li>
          <span className="ath-backlog__swatch ath-backlog__swatch--remaining" aria-hidden="true" />
          {C.remaining}
        </li>
        <li>
          <span className="ath-backlog__swatch ath-backlog__swatch--ideal" aria-hidden="true" />
          {C.ideal}
        </li>
      </ul>
      <details className="ath-backlog__burndown-table">
        <summary>{C.table}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{C.day}</th>
              <th scope="col">{C.remaining}</th>
              <th scope="col">{C.ideal}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date}>
                <th scope="row">{day(p.date)}</th>
                <td>{p.remaining}</td>
                <td>{p.ideal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
