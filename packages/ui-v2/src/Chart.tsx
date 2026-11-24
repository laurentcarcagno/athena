import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from './Button';
import {
  csvFileName,
  hasData,
  hrefAt,
  isPlottable,
  MAX_SERIES,
  numberFormatter,
  peak,
  plotted,
  slotOf,
  toCsv,
  type ChartCategory,
  type ChartKind,
  type ChartSeries,
  type ChartSummaryInfo,
  type ChartView,
} from './chart-model';
import { buildOption, DECALS, layoutOf, markerOf, type DecalSpec } from './chart-option';
import { readChartTheme, type ChartTheme } from './chart-theme';
import type { ChartInstance } from './chart-engine';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import { EmptyState, ErrorState, PartialNotice, Skeleton, type StateAction } from './StateView';
import { ToggleButton } from './ToggleButton';

export interface ChartMessages {
  /** Bascule vers la vue tableau, qui contient les mêmes valeurs : « Vue tableau ». */
  viewTable: string;
  /** Export des valeurs en fichier CSV : « Exporter en CSV ». */
  exportCsv: string;
  /** En-tête de la première colonne de la vue tableau et du CSV : « Catégorie ». */
  categoryHeader: string;
  /** Nom de la légende : « Légende ». */
  legend: string;
  /** Cellule sans valeur, lue en toutes lettres : « Aucune valeur ». */
  noValue: string;
  /** Description du graphique pour les technologies d'assistance : « Barres empilées, 4 séries sur 5 catégories. » */
  summary: (info: ChartSummaryInfo) => string;
  /** Le point le plus haut : « Maximum : 412, Exigences logicielles. » */
  peak: (value: string, category: string) => string;
  /** Les séries au-delà de huit ne sont pas tracées : « 8 séries tracées sur 11. Les autres sont dans la vue tableau. » */
  seriesCapped: (shown: number, total: number) => string;
  /** Le graphique se charge : « Chargement du graphique ». */
  loading: string;
  /** Rien à tracer : « Aucune donnée à tracer ». */
  empty: string;
  /** Pourquoi, et quoi faire. */
  emptyHint?: string;
  /** Le moteur de tracé n'a pas pu être chargé : « Le graphique n'a pas pu être chargé ». */
  loadError: string;
  loadErrorHint?: string;
  /** Relance le chargement du moteur : « Réessayer le chargement ». */
  retry: string;
}

export interface ChartProps {
  /**
   * Nom du graphique : « Avancement par tracker ». Il nomme le tracé, la vue tableau et le fichier exporté, mais n'est pas écrit à
   * l'écran : le titre visible est celui de la carte ou de la section qui le porte.
   */
  title: string;
  /** Barres, courbes ou courbes à aire. */
  kind: ChartKind;
  categories: readonly ChartCategory[];
  /** Huit séries au plus sont tracées ; les suivantes restent dans la vue tableau et l'export. */
  series: readonly ChartSeries[];
  /** Pile (barres) ou cumul (aires) : les séries s'additionnent. */
  stacked?: boolean;
  /** Barres couchées, première catégorie en haut : pour des noms de catégorie longs. */
  horizontal?: boolean;
  /** Langue des nombres (axe, infobulle, tableau) : `fr`, `en`. */
  locale?: string;
  /** Unité écrite à la suite d'une valeur : `%`, `j`. */
  unit?: string;
  /** Le graphique se charge côté données : un squelette tient la place du tracé. */
  busy?: boolean;
  /** Avis de périmètre : « Périmètre : les projets que vous pouvez voir. ». Le graphique reste affiché. */
  partial?: string;
  /** Avis de calcul : « Calculé le 24 nov. à 09:12 ». Les données viennent d'un instantané. */
  computedAt?: string;
  /** Vue de départ. */
  defaultView?: ChartView;
  onViewChange?: (view: ChartView) => void;
  /**
   * Motifs : `auto` (défaut) les active quand le thème le demande (contraste élevé) ou en couleurs forcées. `true` et `false`
   * imposent le réglage. Avec les motifs, chaque série porte une trame (barres) ou une forme de point (courbes et aires).
   */
  decals?: boolean | 'auto';
  /**
   * Mention de protection de l'instance (« Diffusion restreinte ») : écrite en première et en dernière ligne de l'export CSV, comme
   * le font les exports du serveur.
   */
  marking?: string;
  /** Un clic ou `Entrée` sur un point : navigue vers son adresse. Sans lui, la page est chargée à cette adresse. */
  onNavigate?: (href: string) => void;
  /** Appelée après le téléchargement du CSV, avec le nom du fichier : de quoi afficher « Exporté ». */
  onExport?: (fileName: string) => void;
  /** Action proposée quand il n'y a rien à tracer. Sans elle, le vide est un simple message. */
  emptyAction?: StateAction;
  messages: ChartMessages;
  className?: string;
}

type EngineState = 'idle' | 'loading' | 'ready' | 'error';

const sameTheme = (a: ChartTheme | null, b: ChartTheme) =>
  a !== null && JSON.stringify(a) === JSON.stringify(b);

/** Le thème, le mode ou la densité change : les jetons sont à relire. */
const THEME_ATTRIBUTES = ['data-theme', 'data-mode', 'data-density'];

function download(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url));
}

/**
 * Graphique : barres, pile, courbes ou aires, tracés par Apache ECharts (SVG) chargé à la demande, au premier affichage.
 * Le moteur lit les jetons du thème en cours (`chart.*`) et les relit quand le thème, le mode ou la densité change.
 *
 * La couleur ne porte jamais seule l'information : légende et infobulle nomment les séries, les motifs ajoutent une trame ou une
 * forme de point, et la **vue tableau** donne les mêmes valeurs en texte, avec un **export CSV** marqué. Chaque point qui a une
 * adresse est un lien : au clic il ouvre l'objet d'origine (`Ctrl` ou `Cmd` : un autre onglet) ; au clavier, ce sont les liens de la
 * vue tableau. Le tracé est une image décrite (`role="img"`) : ses points ne prennent pas le focus.
 *
 * États : `busy` (squelette), vide (message, ou état avec action), partiel (`partial`), calculé le (`computedAt`), moteur non chargé
 * (erreur avec relance).
 */
export function Chart({
  title,
  kind,
  categories,
  series,
  stacked = false,
  horizontal = false,
  locale,
  unit,
  busy = false,
  partial,
  computedAt,
  defaultView = 'chart',
  onViewChange,
  decals = 'auto',
  marking,
  onNavigate,
  onExport,
  emptyAction,
  messages,
  className,
}: ChartProps) {
  const descriptionId = useId();
  const legendId = useId().replace(/:/g, '');
  const hostRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ChartInstance | null>(null);
  const [view, setView] = useState<ChartView>(defaultView);
  const [engine, setEngine] = useState<EngineState>('idle');
  const [attempt, setAttempt] = useState(0);
  const [theme, setTheme] = useState<ChartTheme | null>(null);
  const [themeTick, setThemeTick] = useState(0);
  // Largeur du tracé : elle décide de la place d'une étiquette de catégorie (`layoutOf`), et un redimensionnement redessine.
  const [width, setWidth] = useState(0);
  const [forcedColors, setForcedColors] = useState(false);

  const shown = useMemo(() => plotted(series), [series]);
  const format = useMemo(() => numberFormatter(locale, unit), [locale, unit]);
  const filled = hasData(shown);
  const showPlot = view === 'chart' && !busy && filled;
  const useDecals = decals === 'auto' ? forcedColors || (theme?.decal ?? 0) >= 1 : decals;

  // Les valeurs lues par les écouteurs du moteur : toujours les dernières, sans relancer l'effet du moteur.
  const latest = useRef({ shown, onNavigate });
  latest.current = { shown, onNavigate };

  // Couleurs forcées : le réglage suit la préférence du système.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(forced-colors: active)');
    const update = () => setForcedColors(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // Le thème, le mode ou la densité change : relire les jetons.
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeTick((n) => n + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: THEME_ATTRIBUTES,
    });
    return () => observer.disconnect();
  }, []);

  // Chargement du moteur : un paquet à part, au premier tracé affiché.
  useEffect(() => {
    const host = hostRef.current;
    if (!showPlot || !host) return undefined;
    let cancelled = false;
    let instance: ChartInstance | null = null;
    let observer: ResizeObserver | undefined;
    setEngine('loading');
    import('./chart-engine')
      .then((module) => {
        if (cancelled) return;
        instance = module.createChart(host);
        instance.onPoint(({ seriesIndex, dataIndex, newTab }) => {
          const current = latest.current;
          const point = current.shown[seriesIndex];
          const href = point ? hrefAt(point, dataIndex) : undefined;
          if (href === undefined) return;
          if (newTab) window.open(href, '_blank', 'noopener');
          else if (current.onNavigate) current.onNavigate(href);
          else window.location.assign(href);
        });
        instanceRef.current = instance;
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(() => {
            instance?.resize();
            setWidth(Math.round(host.clientWidth));
          });
          observer.observe(host);
        }
        setWidth(Math.round(host.clientWidth));
        setEngine('ready');
      })
      // Le paquet du moteur n'a pas pu être chargé (réseau coupé, version déployée entre-temps) ou n'a pas pu s'initialiser.
      .catch(() => {
        if (!cancelled) setEngine('error');
      });
    return () => {
      cancelled = true;
      observer?.disconnect();
      instance?.dispose();
      instanceRef.current = null;
      setEngine('idle');
    };
  }, [showPlot, attempt]);

  // Tracé : à chaque changement de données, de réglage ou de thème.
  useEffect(() => {
    const host = hostRef.current;
    const instance = instanceRef.current;
    if (engine !== 'ready' || !host || !instance) return;
    const next = readChartTheme(host);
    setTheme((previous) => (sameTheme(previous, next) ? previous : next));
    instance.render(
      buildOption(
        { kind, stacked, horizontal, categories, series: shown, format, decals: useDecals, width },
        next,
      ),
    );
  }, [engine, kind, stacked, horizontal, categories, shown, format, useDecals, width, themeTick]);

  // WCAG 1.4.13 : Échap ferme l'infobulle, où que soit le focus, sans autre effet.
  useEffect(() => {
    if (engine !== 'ready') return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') instanceRef.current?.hideTip();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [engine]);

  // Les jetons sont lus une fois le graphique monté : la légende a besoin de leurs mesures.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !filled) return;
    const next = readChartTheme(host);
    setTheme((previous) => (sameTheme(previous, next) ? previous : next));
  }, [filled, themeTick, view]);

  const changeView = useCallback(
    (next: ChartView) => {
      setView(next);
      onViewChange?.(next);
    },
    [onViewChange],
  );

  const exportCsv = () => {
    const fileName = csvFileName(title);
    download(toCsv(messages.categoryHeader, categories, series, marking), fileName);
    onExport?.(fileName);
  };

  // Le résumé lu par le lecteur d'écran dit la mise en page réellement tracée : sur un petit écran, des barres debout se couchent
  // d'elles-mêmes (`layoutOf`), et « barres debout » serait faux. Avant la lecture des jetons, la mise en page demandée.
  const laidOutHorizontal = useMemo(
    () =>
      theme
        ? layoutOf(
            {
              kind,
              stacked,
              horizontal,
              categories,
              series: shown,
              format,
              decals: useDecals,
              width,
            },
            theme,
          ).horizontal
        : horizontal,
    [theme, kind, stacked, horizontal, categories, shown, format, useDecals, width],
  );
  const summary = useMemo(() => {
    const info: ChartSummaryInfo = {
      kind,
      stacked,
      horizontal: laidOutHorizontal,
      series: shown.length,
      categories: categories.length,
    };
    const top = peak(categories, shown, stacked);
    return [messages.summary(info), top ? messages.peak(format(top.value), top.category.label) : '']
      .filter(Boolean)
      .join(' ');
  }, [kind, stacked, laidOutHorizontal, shown, categories, messages, format]);

  return (
    <figure className={cx('ath-chart', className)} aria-label={title} aria-busy={busy || undefined}>
      {filled && !busy ? (
        <div className="ath-chart__toolbar">
          <ToggleButton
            size="sm"
            isSelected={view === 'table'}
            onChange={(selected) => changeView(selected ? 'table' : 'chart')}
          >
            {messages.viewTable}
          </ToggleButton>
          <Button size="sm" variant="secondary" onPress={exportCsv}>
            <Icon name="download" />
            {messages.exportCsv}
          </Button>
        </div>
      ) : null}

      {partial ? <PartialNotice message={partial} /> : null}
      {series.length > MAX_SERIES ? (
        <PartialNotice message={messages.seriesCapped(MAX_SERIES, series.length)} />
      ) : null}

      {busy ? (
        <Skeleton shape="block" label={messages.loading} className="ath-chart__busy" />
      ) : !filled ? (
        emptyAction ? (
          <EmptyState
            compact
            title={messages.empty}
            {...(messages.emptyHint ? { message: messages.emptyHint } : {})}
            action={emptyAction}
          />
        ) : (
          <p className="ath-chart__empty">
            <Icon name="chart" />
            <span>{messages.empty}</span>
          </p>
        )
      ) : view === 'table' ? (
        <ChartTable
          title={title}
          categories={categories}
          series={series}
          format={format}
          messages={messages}
          onNavigate={onNavigate}
        />
      ) : (
        <div className="ath-chart__stage">
          <div
            ref={hostRef}
            className="ath-chart__plot"
            role="img"
            aria-label={title}
            aria-describedby={descriptionId}
            data-decals={useDecals ? 'on' : 'off'}
            hidden={engine === 'error'}
          />
          {engine === 'error' ? (
            <ErrorState
              compact
              title={messages.loadError}
              {...(messages.loadErrorHint ? { message: messages.loadErrorHint } : {})}
              retry={{ label: messages.retry, onPress: () => setAttempt((n) => n + 1) }}
            />
          ) : engine !== 'ready' ? (
            <Skeleton shape="block" label={messages.loading} className="ath-chart__busy" />
          ) : null}
          <p id={descriptionId} className="ath-visually-hidden">
            {summary}
          </p>
        </div>
      )}

      {showPlot && shown.length > 1 ? (
        <ChartLegend
          id={legendId}
          kind={kind}
          series={shown}
          theme={theme}
          decals={useDecals}
          label={messages.legend}
        />
      ) : null}

      {computedAt && filled ? (
        <p className="ath-chart__meta">
          <Icon name="clock" />
          <span>{computedAt}</span>
        </p>
      ) : null}
    </figure>
  );
}

interface TableProps {
  title: string;
  categories: readonly ChartCategory[];
  series: readonly ChartSeries[];
  format: (value: number) => string;
  messages: ChartMessages;
  onNavigate: ((href: string) => void) | undefined;
}

/**
 * Vue tableau : les mêmes valeurs que le tracé, en texte (toutes les séries, y compris celles qui ne sont pas tracées). Une valeur
 * qui a une adresse est un lien, nommé par sa valeur et complété, pour un lecteur d'écran, de la série et de la catégorie.
 */
function ChartTable({ title, categories, series, format, messages, onNavigate }: TableProps) {
  return (
    <div className="ath-chart__table-wrap" role="region" aria-label={title} tabIndex={0}>
      <table className="ath-chart__table">
        <caption className="ath-visually-hidden">{title}</caption>
        <thead>
          <tr>
            <th scope="col">{messages.categoryHeader}</th>
            {series.map((s) => (
              <th key={s.key} scope="col" className="ath-chart__num">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {categories.map((category, ci) => (
            <tr key={category.key}>
              <th scope="row">{category.label}</th>
              {series.map((s) => {
                const value = s.values[ci];
                const href = hrefAt(s, ci);
                return (
                  <td key={s.key} className="ath-chart__num">
                    {!isPlottable(value) ? (
                      <>
                        <span aria-hidden="true">—</span>
                        <span className="ath-visually-hidden">{messages.noValue}</span>
                      </>
                    ) : href !== undefined ? (
                      <a
                        className="ath-chart__link"
                        href={href}
                        onClick={(event) => {
                          // Comme le clic sur le tracé : l'application navigue elle-même (routeur), sauf clic modifié (autre onglet).
                          if (
                            !onNavigate ||
                            event.button !== 0 ||
                            event.ctrlKey ||
                            event.metaKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          event.preventDefault();
                          onNavigate(href);
                        }}
                      >
                        {format(value)}
                        <span className="ath-visually-hidden">{` (${s.label}, ${category.label})`}</span>
                      </a>
                    ) : (
                      format(value)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface LegendProps {
  id: string;
  kind: ChartKind;
  series: readonly ChartSeries[];
  theme: ChartTheme | null;
  decals: boolean;
  label: string;
}

/** Une trame de légende : le même motif que celui du tracé (`DECALS`), écrit en `<pattern>` SVG, sans style en ligne. */
function PatternDefs({ id, spec, unit }: { id: string; spec: DecalSpec; unit: number }) {
  const period = unit * spec.period;
  return (
    <pattern
      id={id}
      patternUnits="userSpaceOnUse"
      width={period}
      height={period}
      patternTransform={spec.shape === 'stripe' ? `rotate(${spec.angle})` : undefined}
    >
      {spec.shape === 'stripe' ? (
        <rect className="ath-chart__ink" width={period} height={unit} />
      ) : spec.shape === 'dot' ? (
        <circle className="ath-chart__ink" cx={period / 2} cy={period / 2} r={unit / 2} />
      ) : (
        <rect
          className="ath-chart__ink"
          x={(period - unit) / 2}
          y={(period - unit) / 2}
          width={unit}
          height={unit}
          transform={`rotate(45 ${period / 2} ${period / 2})`}
        />
      )}
    </pattern>
  );
}

/** Forme d'un point de courbe dans une pastille de légende, centrée en (cx, cy) ; `r` est son demi-côté. */
function MarkerShape({
  shape,
  cx: x,
  cy: y,
  r,
}: {
  shape: string;
  cx: number;
  cy: number;
  r: number;
}) {
  if (shape === 'rect')
    return <rect className="ath-chart__point" x={x - r} y={y - r} width={2 * r} height={2 * r} />;
  if (shape === 'triangle')
    return (
      <polygon
        className="ath-chart__point"
        points={`${x},${y - r} ${x + r},${y + r} ${x - r},${y + r}`}
      />
    );
  if (shape === 'diamond')
    return (
      <polygon
        className="ath-chart__point"
        points={`${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`}
      />
    );
  return <circle className="ath-chart__point" cx={x} cy={y} r={r} />;
}

/**
 * Légende : un `<ul>` HTML (elle passe à la ligne sur un téléphone), avec pour chaque série sa pastille. La teinte vient d'une classe
 * (`data-slot`), pas d'un attribut de style ; une trame ou une forme de point la double quand les motifs sont actifs.
 */
function ChartLegend({ id, kind, series, theme, decals, label }: LegendProps) {
  const width = theme?.legendSwatchWidth ?? 0;
  const height = theme?.legendSwatchHeight ?? 0;
  const unit = theme?.gap ?? 0;
  const measured = width > 0 && height > 0;
  return (
    <ul className="ath-chart__legend" aria-label={label}>
      {series.map((s, index) => {
        const slot = slotOf(s, index);
        const spec = DECALS[slot - 1] as DecalSpec;
        const patternId = `${id}-${slot}`;
        return (
          <li key={s.key} className="ath-chart__legend-item">
            <svg
              className={cx('ath-chart__swatch', `ath-chart__swatch--${kind}`)}
              data-slot={slot}
              viewBox={measured ? `0 0 ${width} ${height}` : undefined}
              aria-hidden="true"
              focusable="false"
            >
              {kind !== 'bar' ? (
                <>
                  <line
                    className="ath-chart__swatch-line"
                    x1={0}
                    x2={width}
                    y1={height / 2}
                    y2={height / 2}
                  />
                  {measured ? (
                    <MarkerShape
                      shape={decals ? markerOf(slot) : 'circle'}
                      cx={width / 2}
                      cy={height / 2}
                      r={height / 2}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  <rect className="ath-chart__swatch-fill" width={width} height={height} />
                  {decals && measured ? (
                    <>
                      <defs>
                        <PatternDefs id={patternId} spec={spec} unit={unit} />
                      </defs>
                      <rect width={width} height={height} fill={`url(#${patternId})`} />
                    </>
                  ) : null}
                </>
              )}
            </svg>
            <span>{s.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
