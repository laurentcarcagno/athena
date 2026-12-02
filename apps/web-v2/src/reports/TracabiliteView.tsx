import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Checkbox,
  CoverageRing,
  ErrorState,
  Select,
  Skeleton,
  type SelectOption,
} from '@athena/ui-v2';
import { ApiError, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import type { WidgetLoad } from '../dashboard/use-widgets';
import {
  acquitSuspects,
  createMatrixLink,
  useCoverage,
  useLinkTypeOptions,
  useMatrix,
  useSuspects,
  useTrackerOptions,
  type SuspectsLoad,
} from './use-tracabilite';
import {
  cellMapOf,
  defaultMatrixPick,
  downloadTextFile,
  levelTone,
  scoreOf,
  searchHref,
  tracabiliteCsv,
  tracabiliteFileName,
  type CoverageRuleResult,
  type LinkTypeOption,
  type MatrixData,
  type MatrixPick,
  type MatrixRow,
  type SuspectLink,
  type TrackerOption,
} from './tracabilite-model';

const enc = encodeURIComponent;

/**
 * Le rapport Traçabilité (`/p/:p/rapports/tracabilite`, L48, motif M-Analyse) : score de couverture et règles de
 * l'organisation et du projet avec leur taux (`GET …/coverage`), matrice entre deux trackers dont une cellule
 * vide crée un lien (`GET …/matrix` + `POST …/artifacts/:key/links`), liens suspects avec acquittement groupé
 * (`GET …/search?q=suspect()` puis `…/artifacts/:key/links`, `POST …/links/:id/clear-suspect`) et export CSV.
 * Lectures rejouées sur SSE (`ticket`, `resync`), comme le rapport Avancement (L47).
 */
export function TracabiliteView({ project }: { project: string }) {
  const t = useT();
  const T = t.reports.tracabilite;

  const coverage = useCoverage(project);
  const trackers = useTrackerOptions(project);
  const types = useLinkTypeOptions(project);
  const suspects = useSuspects(project);

  const trackersReady = trackers.state.status === 'ready' ? trackers.state.value : null;
  const typesReady = types.state.status === 'ready' ? types.state.value : null;

  // La matrice par défaut se pose une fois trackers et types lus ; les sélecteurs restent modifiables ensuite.
  const [pick, setPick] = useState<MatrixPick | null>(null);
  const picked = useRef(false);
  useEffect(() => {
    if (picked.current || !trackersReady || !typesReady) return;
    const d = defaultMatrixPick(trackersReady, typesReady);
    if (d) {
      picked.current = true;
      setPick(d);
    }
  }, [trackersReady, typesReady]);

  const matrix = useMatrix(project, pick);

  const reloadAll = useCallback(() => {
    coverage.reload();
    trackers.reload();
    types.reload();
    suspects.reload();
    matrix.reload();
  }, [coverage, trackers, types, suspects, matrix]);

  const rules = coverage.state.status === 'ready' ? coverage.state.value : null;
  const matrixData = matrix.state.status === 'ready' ? matrix.state.value : null;

  const exportCsv = useCallback(() => {
    const file = tracabiliteFileName(project);
    const csv = tracabiliteCsv({
      project,
      generatedAt: new Date().toISOString(),
      score: scoreOf(rules ?? []),
      rules: rules ?? [],
      matrix: matrixData,
      matrixPick: pick,
      suspects: suspects.state.status === 'ready' ? suspects.state.links : [],
    });
    downloadTextFile(file, csv, 'text/csv');
    notify({ message: T.exported(file) });
  }, [project, rules, matrixData, pick, suspects.state, T]);

  return (
    <div className="ath-reports__tracabilite">
      <div className="ath-page__actions">
        <Button variant="secondary" onPress={exportCsv}>
          {T.export}
        </Button>
      </div>
      <ScoreSection project={project} state={coverage.state} reload={coverage.reload} />
      <MatrixSection
        project={project}
        pick={pick}
        onPick={setPick}
        trackers={trackers.state}
        types={types.state}
        matrix={matrix.state}
        reloadMatrix={matrix.reload}
        reloadAll={reloadAll}
      />
      <SuspectsSection project={project} state={suspects.state} reload={reloadAll} />
    </div>
  );
}

// — Score et règles ————————————————————————————————————————————————————————————

function ScoreSection({
  project,
  state,
  reload,
}: {
  project: string;
  state: WidgetLoad<CoverageRuleResult[]>;
  reload: () => void;
}) {
  const t = useT();
  const T = t.reports.tracabilite;
  const L = T.loadError;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-traca-score">
      <h2 className="ath-reports__section-title" id="ath-reports-traca-score">
        {T.score.title}
      </h2>
      {state.status === 'loading' ? (
        <Skeleton label={T.loading} lines={4} />
      ) : state.status === 'error' ? (
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />
      ) : (
        <ScoreBody project={project} rules={state.value} />
      )}
    </section>
  );
}

function ScoreBody({ project, rules }: { project: string; rules: CoverageRuleResult[] }) {
  const t = useT();
  const T = t.reports.tracabilite.score;
  const score = scoreOf(rules);
  if (rules.length === 0)
    return (
      <p className="ath-reports__empty">
        {T.none} {T.noneHint}
      </p>
    );
  return (
    <div className="ath-reports__traca-top">
      <div className="ath-reports__traca-score">
        {score.percent === null ? (
          <p className="ath-reports__traca-score-none">{T.noItems}</p>
        ) : (
          <CoverageRing
            label={T.title}
            value={score.percent}
            max={100}
            valueText={T.percent(score.percent)}
          />
        )}
        <div className="ath-reports__traca-score-side">
          <b>{T.title}</b>
          <span className="ath-reports__hint">{T.target(score.target)}</span>
          <span className="ath-reports__hint">{T.gaps(score.gaps)}</span>
        </div>
      </div>
      <div className="ath-reports__traca-rules">
        <h3 className="ath-reports__subtitle">{T.rulesTitle}</h3>
        <ul className="ath-reports__rule-list">
          {rules.map((rule) => (
            <RuleRow key={`${rule.scope}-${rule.key}`} project={project} rule={rule} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function RuleRow({ project, rule }: { project: string; rule: CoverageRuleResult }) {
  const t = useT();
  const T = t.reports.tracabilite.score;
  const tone = levelTone(rule.level);
  return (
    <li className="ath-reports__rule">
      <div className="ath-reports__rule-head">
        <b>{rule.name}</b>
        <span className="ath-reports__scope">
          {rule.scope === 'project' ? T.scope.project : T.scope.organization}
        </span>
      </div>
      <p className="ath-reports__hint">
        {T.sentence(rule.fromTracker, rule.linkType, rule.minCount, rule.direction)}
      </p>
      {rule.error ? (
        <p role="alert" className="ath-reports__hint">
          {rule.error}
        </p>
      ) : (
        <div className="ath-reports__rule-meter">
          <span
            className="ath-reports__rule-bar"
            role="img"
            aria-label={T.rateLabel(rule.rate)}
            style={{ '--rule-share': `${rule.rate ?? 0}%` } as CSSProperties}
          >
            <span className={`ath-reports__rule-fill ath-tone--${tone}`} />
          </span>
          <b className="ath-reports__rule-rate">
            {rule.rate === null ? '—' : T.percent(rule.rate)}
          </b>
          <span className="ath-reports__rule-links">
            <Link to={searchHref(project, rule.atql.gaps)}>
              {T.gapsLink(rule.total - rule.covered)}
            </Link>
            {rule.suspect > 0 ? (
              <Link to={searchHref(project, rule.atql.suspect)}>{T.suspectLink(rule.suspect)}</Link>
            ) : null}
          </span>
        </div>
      )}
    </li>
  );
}

// — Matrice ————————————————————————————————————————————————————————————————————

function MatrixSection({
  project,
  pick,
  onPick,
  trackers,
  types,
  matrix,
  reloadMatrix,
  reloadAll,
}: {
  project: string;
  pick: MatrixPick | null;
  onPick: (pick: MatrixPick) => void;
  trackers: WidgetLoad<TrackerOption[]>;
  types: WidgetLoad<LinkTypeOption[]>;
  matrix: WidgetLoad<MatrixData | null>;
  reloadMatrix: () => void;
  reloadAll: () => void;
}) {
  const t = useT();
  const T = t.reports.tracabilite.matrix;
  const L = t.reports.tracabilite.loadError;
  const trackerList = trackers.status === 'ready' ? trackers.value : [];
  const typeList = types.status === 'ready' ? types.value : [];
  const [busy, setBusy] = useState<string | null>(null);

  const optionsOf = (list: readonly { key: string; name?: string; outwardLabel?: string }[]) =>
    list.map((x) => ({
      id: x.key,
      label: x.name ? `${x.name} (${x.key})` : `${x.outwardLabel} (${x.key})`,
    }));

  const create = useCallback(
    async (rowKey: string, colKey: string) => {
      if (!pick || busy) return;
      const cell = `${rowKey}|${colKey}`;
      setBusy(cell);
      try {
        await createMatrixLink(project, rowKey, colKey, pick.type);
        notify({ message: T.created(rowKey, colKey) });
        reloadAll();
      } catch (error: unknown) {
        const readable = error instanceof ApiError ? error.readable : errorMessage(error);
        notify({ message: T.createFailed(readable) });
      } finally {
        setBusy(null);
      }
    },
    [project, pick, busy, reloadAll, T],
  );

  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-traca-matrix">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-traca-matrix">
          {T.title(pick?.rows ?? '—', pick?.cols ?? '—')}
        </h2>
        {pick?.type ? <span className="ath-reports__hint">{T.subtitle(pick.type)}</span> : null}
      </div>
      <div className="ath-reports__traca-selects">
        <Select
          label={T.rowsLabel}
          className="ath-reports__select"
          options={optionsOf(trackerList)}
          value={pick?.rows ?? ''}
          onChange={(id) => pick && onPick({ ...pick, rows: id })}
        />
        <Select
          label={T.colsLabel}
          className="ath-reports__select"
          options={optionsOf(trackerList)}
          value={pick?.cols ?? ''}
          onChange={(id) => pick && onPick({ ...pick, cols: id })}
        />
        <Select
          label={T.typeLabel}
          className="ath-reports__select"
          options={optionsOf(typeList)}
          value={pick?.type ?? ''}
          onChange={(id) => pick && onPick({ ...pick, type: id })}
        />
      </div>
      {matrix.status === 'loading' ? (
        <Skeleton label={T.loading} lines={5} />
      ) : matrix.status === 'error' ? (
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reloadMatrix }} />
      ) : matrix.value ? (
        <MatrixBody project={project} data={matrix.value} busy={busy} onCreate={create} />
      ) : (
        <p className="ath-reports__empty">{T.empty}</p>
      )}
    </section>
  );
}

function MatrixBody({
  project,
  data,
  busy,
  onCreate,
}: {
  project: string;
  data: MatrixData;
  busy: string | null;
  onCreate: (rowKey: string, colKey: string) => void;
}) {
  const t = useT();
  const T = t.reports.tracabilite.matrix;
  const cells = useMemo(() => cellMapOf(data), [data]);
  const ticketHref = (key: string) => `/p/${enc(project)}/a/${enc(key)}`;
  return (
    <div className="ath-reports__traca-matrix">
      <p className="ath-reports__hint">
        {T.summary(data.totalRows - data.uncoveredRows, data.totalRows, data.totalCols)}
        {data.totalRows > data.rows.length || data.totalCols > data.cols.length
          ? ` ${T.truncated(data.rows.length, data.cols.length, data.totalRows, data.totalCols)}`
          : ''}
      </p>
      <ul className="ath-reports__legend" aria-label={T.legendLabel}>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--link" aria-hidden="true" />
          {T.legend.link}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--suspect" aria-hidden="true" />
          {T.legend.suspect}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--gap" aria-hidden="true" />
          {T.legend.uncovered}
        </li>
      </ul>
      <div className="ath-reports__matrix-scroll">
        <div
          role="table"
          aria-label={T.tableLabel(data.type.outwardLabel)}
          className="ath-reports__matrix"
          style={
            {
              '--mx-grid': `minmax(var(--ath-size-col-grow), max-content) repeat(${data.cols.length}, var(--ath-size-col-xs))`,
            } as CSSProperties
          }
        >
          <span role="row" className="ath-reports__matrix-row">
            <span role="columnheader" />
            {data.cols.map((c) => (
              <span role="columnheader" key={c.key} className="ath-reports__matrix-colhead">
                <Link className="ath-reports__mono" to={ticketHref(c.key)}>
                  {c.key}
                </Link>
              </span>
            ))}
          </span>
          {data.rows.map((r) => (
            <MatrixRowCells
              key={r.key}
              project={project}
              row={r}
              cols={data.cols}
              cells={cells}
              busy={busy}
              onCreate={onCreate}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function MatrixRowCells({
  project,
  row,
  cols,
  cells,
  busy,
  onCreate,
}: {
  project: string;
  row: MatrixRow;
  cols: MatrixData['cols'];
  cells: Map<string, boolean>;
  busy: string | null;
  onCreate: (rowKey: string, colKey: string) => void;
}) {
  const t = useT();
  const T = t.reports.tracabilite.matrix;
  return (
    <span role="row" className="ath-reports__matrix-row">
      <span
        role="rowheader"
        className={
          row.linked
            ? 'ath-reports__matrix-rowhead'
            : 'ath-reports__matrix-rowhead ath-reports__matrix-rowhead--gap'
        }
      >
        <Link className="ath-reports__mono" to={`/p/${enc(project)}/a/${enc(row.key)}`}>
          {row.key}
        </Link>
        <span className="ath-reports__matrix-title" title={row.title}>
          {row.title}
        </span>
        {!row.linked ? <span className="ath-reports__gap-tag">{T.uncovered}</span> : null}
      </span>
      {cols.map((c) => {
        const cell = cells.get(`${row.key}|${c.key}`);
        if (cell !== undefined)
          return (
            <span
              key={c.key}
              role="cell"
              className={
                cell
                  ? 'ath-reports__matrix-cell ath-reports__matrix-cell--suspect'
                  : 'ath-reports__matrix-cell ath-reports__matrix-cell--link'
              }
            >
              <span
                aria-label={cell ? T.suspectCell(row.key, c.key) : T.linkedCell(row.key, c.key)}
              >
                {cell ? '!' : '✓'}
              </span>
            </span>
          );
        return (
          <span key={c.key} role="cell" className="ath-reports__matrix-cell">
            <button
              type="button"
              className="ath-reports__matrix-add"
              aria-label={T.create(row.key, c.key)}
              disabled={busy !== null}
              onClick={() => onCreate(row.key, c.key)}
            >
              +
            </button>
          </span>
        );
      })}
    </span>
  );
}

// — Liens suspects —————————————————————————————————————————————————————————————

function SuspectsSection({
  project,
  state,
  reload,
}: {
  project: string;
  state: SuspectsLoad;
  reload: () => void;
}) {
  const t = useT();
  const T = t.reports.tracabilite.suspects;
  const L = t.reports.tracabilite.loadError;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(false);
  const links = state.status === 'ready' ? state.links : null;

  // À chaque lecture, tous les liens suspects sont présélectionnés (acquittement groupé, comme la maquette).
  const lastKeys = useRef('');
  useEffect(() => {
    if (!links) return;
    const keys = links.map((l) => l.id).join('|');
    if (keys === lastKeys.current) return;
    lastKeys.current = keys;
    setSelected(new Set(links.map((l) => l.id)));
  }, [links]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const acquit = async () => {
    if (pending || selected.size === 0) return;
    setPending(true);
    try {
      const { ok, failed } = await acquitSuspects(project, [...selected]);
      notify({ message: failed ? T.acquitFailed(failed) : T.acquitted(ok) });
      reload();
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-traca-suspects">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-traca-suspects">
          {T.title}
        </h2>
        {links && links.length > 0 ? (
          <span className="ath-reports__count">{T.count(links.length)}</span>
        ) : null}
      </div>
      {state.status === 'loading' ? (
        <Skeleton label={T.loading} lines={3} />
      ) : state.status === 'error' ? (
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />
      ) : links === null || links.length === 0 ? (
        <p className="ath-reports__empty">
          {T.empty} {T.emptyHint}
        </p>
      ) : (
        <div className="ath-reports__suspects">
          <ul className="ath-reports__suspect-list">
            {links.map((link) => (
              <SuspectRow
                key={link.id}
                project={project}
                link={link}
                checked={selected.has(link.id)}
                onToggle={toggle}
              />
            ))}
          </ul>
          <div className="ath-reports__suspect-actions">
            <Button
              variant="primary"
              onPress={() => void acquit()}
              isDisabled={pending || selected.size === 0}
            >
              {T.acquit(selected.size)}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function SuspectRow({
  project,
  link,
  checked,
  onToggle,
}: {
  project: string;
  link: SuspectLink;
  checked: boolean;
  onToggle: (id: string) => void;
}) {
  const t = useT();
  const T = t.reports.tracabilite.suspects;
  return (
    <li className="ath-reports__suspect-row">
      <Checkbox
        isSelected={checked}
        onChange={() => onToggle(link.id)}
        aria-label={T.rowLabel(link.from, link.label, link.other ?? '')}
      >
        <span className="ath-reports__mono">{link.from}</span>
        <span className="ath-reports__hint">{link.label}</span>
        {link.other ? (
          <Link className="ath-reports__mono" to={`/p/${enc(project)}/a/${enc(link.other)}`}>
            {link.other}
          </Link>
        ) : (
          <span className="ath-reports__mono">{T.restricted}</span>
        )}
      </Checkbox>
    </li>
  );
}
