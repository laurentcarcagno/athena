import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  ErrorState,
  Modal,
  Select,
  Skeleton,
  StatePill,
  TextArea,
  TextField,
} from '@athena/ui-v2';
import { ApiError, errorMessage, useProjectManager, type Locale } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { notify } from '../shell/toasts';
import type { WidgetLoad } from '../dashboard/use-widgets';
import { formatDay } from '../ticket/format';
import {
  advancePhase,
  checkCriterion,
  clearTailoring,
  exportConformityCsv,
  importClauses,
  setTailoring,
  useConformity,
  useTailoring,
  useTemplateStatus,
} from './use-conformite';
import {
  advanceInputError,
  APPLICABILITIES,
  applicabilityState,
  canDecideGate,
  coveredState,
  criterionState,
  decisionState,
  importLineState,
  PHASE_DECISIONS,
  tailoringInputError,
  tailoringMatrixOf,
  type AdvanceInput,
  type Applicability,
  type Conformity,
  type ConformityRow,
  type ImportReport,
  type PhaseDecision,
  type TailoringInput,
  type TailoringMatrix,
  type TailoringView,
  type TemplateStatus,
} from './conformite-model';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Le rapport Conformité (`/p/:p/rapports/conformite`, L49, motif M-Analyse) : conformité par clause et par
 * catégorie avec export CSV marqué (`GET …/conformity`, `GET …/conformity/export`), import de clauses
 * (`POST …/clauses/import`, rapport ligne par ligne), matrice de tailoring clause × catégorie
 * (`GET …/tailoring`, `PUT …/tailoring`, `DELETE …/tailoring/:category/:clause`) et phases, critères et gates
 * du gabarit appliqué avec la décision de gate (`GET …/template`, `PUT …/template/phase/criteria`,
 * `POST …/template/phase/advance`). Lectures rejouées sur SSE (`ticket`, `resync`), comme L47/L48.
 */
export function ConformiteView({ project }: { project: string }) {
  const t = useT();
  const C = t.reports.conformite;
  const session = useSession();
  const canManage = useProjectManager(
    project,
    session.state.status === 'ready' ? session.state.session : undefined,
  );

  // `category` nul : la catégorie du projet (défaut de l'API) ; la première lecture la renseigne si le gabarit en a.
  const [category, setCategory] = useState<string | null>(null);
  const conformity = useConformity(project, category);
  const tailoring = useTailoring(project);
  const template = useTemplateStatus(project);

  const data = conformity.state.status === 'ready' ? conformity.state.value : null;
  const activeCategory = category ?? data?.category ?? null;

  const reloadAll = useCallback(() => {
    conformity.reload();
    tailoring.reload();
    template.reload();
  }, [conformity, tailoring, template]);

  const [importOpen, setImportOpen] = useState(false);
  const [tailoringCell, setTailoringCell] = useState<{
    clause: string;
    category: string;
  } | null>(null);

  const exportCsv = useCallback(() => {
    void exportConformityCsv(project, activeCategory)
      .then((file) => notify({ message: C.actions.exported(file) }))
      .catch((error: unknown) => notify({ message: errorMessage(error) }));
  }, [project, activeCategory, C.actions]);

  const matrix = useMemo<TailoringMatrix | null>(() => {
    if (!data) return null;
    return tailoringMatrixOf(
      data.rows,
      data.categories,
      tailoring.state.status === 'ready' ? tailoring.state.value : [],
    );
  }, [data, tailoring.state]);

  return (
    <div className="ath-reports__conformite">
      <div className="ath-page__actions">
        <Button variant="secondary" onPress={exportCsv}>
          {C.actions.export}
        </Button>
        {canManage ? (
          <Button variant="secondary" onPress={() => setImportOpen(true)}>
            {C.actions.import}
          </Button>
        ) : null}
      </div>
      <ConformitySection
        project={project}
        state={conformity.state}
        reload={conformity.reload}
        category={activeCategory}
        onCategory={setCategory}
        canManage={canManage}
        onTailor={(clause) => setTailoringCell({ clause, category: activeCategory ?? '*' })}
      />
      <TailoringSection
        state={tailoring.state}
        reload={tailoring.reload}
        matrix={matrix}
        canManage={canManage}
        onEdit={setTailoringCell}
      />
      <PhasesSection
        project={project}
        state={template.state}
        reload={template.reload}
        canManage={canManage}
      />
      {importOpen ? (
        <ImportDialog
          project={project}
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImported={reloadAll}
        />
      ) : null}
      {tailoringCell && matrix ? (
        <TailoringDialog
          project={project}
          matrix={matrix}
          clause={tailoringCell.clause}
          category={tailoringCell.category}
          open={tailoringCell !== null}
          onClose={() => setTailoringCell(null)}
          onSaved={reloadAll}
        />
      ) : null}
    </div>
  );
}

// — Conformité —————————————————————————————————————————————————————————————————

function ConformitySection({
  project,
  state,
  reload,
  category,
  onCategory,
  canManage,
  onTailor,
}: {
  project: string;
  state: WidgetLoad<Conformity | null>;
  reload: () => void;
  category: string | null;
  onCategory: (category: string | null) => void;
  canManage: boolean;
  onTailor: (clause: string) => void;
}) {
  const t = useT();
  const C = t.reports.conformite;
  const L = C.loadError;
  const data = state.status === 'ready' ? state.value : null;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-conf-conformity">
      <h2 className="ath-reports__section-title" id="ath-reports-conf-conformity">
        {C.conformity.title}
      </h2>
      {state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={4} />
      ) : state.status === 'error' ? (
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />
      ) : !data || data.totals.clauses === 0 ? (
        <p className="ath-reports__empty">
          {C.conformity.empty} {canManage ? C.conformity.emptyHint : ''}
        </p>
      ) : (
        <div className="ath-reports__conf-top">
          <div className="ath-reports__traca-score">
            <div className="ath-reports__traca-score-side">
              <b>{C.conformity.rateLabel}</b>
              <span
                className="ath-reports__conf-rate"
                role="img"
                aria-label={C.conformity.rate(data.totals.rate)}
              >
                {data.totals.rate === null ? '—' : `${data.totals.rate} %`}
              </span>
              <span className="ath-reports__hint">
                {C.conformity.counts(
                  data.totals.applicable,
                  data.totals.covered,
                  data.totals.notApplicable,
                  data.totals.modified,
                )}
              </span>
            </div>
          </div>
          {data.categories.length > 0 ? (
            <Select
              label={C.conformity.category}
              className="ath-reports__select"
              options={data.categories.map((c) => ({ id: c, label: c }))}
              value={category ?? ''}
              onChange={(id) => onCategory(id || null)}
            />
          ) : null}
          <div className="ath-reports__table ath-reports__conf-table">
            <table>
              <caption>{C.conformity.tableCaption(project, data.category)}</caption>
              <thead>
                <tr>
                  <th scope="col">{C.conformity.columns.reference}</th>
                  <th scope="col">{C.conformity.columns.clause}</th>
                  <th scope="col">{C.conformity.columns.applicability}</th>
                  <th scope="col">{C.conformity.columns.evidence}</th>
                  <th scope="col">{C.conformity.columns.covered}</th>
                  {canManage ? <th scope="col">{C.tailoring.title}</th> : null}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <ConformityRowView
                    key={row.key}
                    project={project}
                    row={row}
                    canManage={canManage}
                    onTailor={onTailor}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

function ConformityRowView({
  project,
  row,
  canManage,
  onTailor,
}: {
  project: string;
  row: ConformityRow;
  canManage: boolean;
  onTailor: (clause: string) => void;
}) {
  const t = useT();
  const C = t.reports.conformite;
  const required = row.applicability !== 'not_applicable';
  return (
    <tr>
      <td>
        <Link className="ath-reports__mono" to={`/p/${enc(project)}/a/${enc(row.key)}`}>
          {row.reference}
        </Link>
      </td>
      <td>
        {row.title}
        {row.standard ? <span className="ath-reports__hint"> · {row.standard}</span> : null}
        {row.justification ? (
          <>
            <br />
            <span className="ath-reports__hint">{row.justification}</span>
          </>
        ) : null}
      </td>
      <td>
        <StatePill
          state={applicabilityState(row.applicability)}
          label={C.conformity.applicabilities[row.applicability]}
          appearance="dot"
        />
      </td>
      <td>
        {row.evidence.length === 0 ? (
          <span className="ath-reports__hint">
            {required ? C.conformity.noEvidence : C.conformity.notRequired}
          </span>
        ) : (
          <ul className="ath-reports__conf-evidence">
            {row.evidence.map((e) => (
              <li key={e.key}>
                <Link
                  className="ath-reports__mono"
                  to={`/p/${enc(project)}/a/${enc(e.key)}`}
                  title={e.title}
                >
                  {e.key}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </td>
      <td>
        <StatePill
          state={coveredState(row)}
          label={
            !required ? C.conformity.notRequired : row.covered ? C.conformity.yes : C.conformity.no
          }
          appearance="dot"
        />
        <span className="ath-visually-hidden">
          {C.conformity.coveredLabel(row.reference, row.covered, required)}
        </span>
      </td>
      {canManage ? (
        <td>
          <Button
            variant="secondary"
            size="sm"
            aria-label={C.conformity.tailorFor(row.reference)}
            onPress={() => onTailor(row.reference)}
          >
            {C.tailoring.title}
          </Button>
        </td>
      ) : null}
    </tr>
  );
}

// — Matrice de tailoring ————————————————————————————————————————————————————————

const TAILORING_MARK: Record<Applicability, string> = {
  applicable: 'A',
  not_applicable: 'N',
  modified: 'M',
};

function TailoringSection({
  state,
  reload,
  matrix,
  canManage,
  onEdit,
}: {
  state: WidgetLoad<TailoringView[]>;
  reload: () => void;
  matrix: TailoringMatrix | null;
  canManage: boolean;
  onEdit: (cell: { clause: string; category: string }) => void;
}) {
  const t = useT();
  const C = t.reports.conformite;
  const T = C.tailoring;
  const L = C.loadError;
  if (state.status === 'loading' && !matrix)
    return (
      <section className="ath-reports__section" aria-labelledby="ath-reports-conf-tailoring">
        <h2 className="ath-reports__section-title" id="ath-reports-conf-tailoring">
          {T.title}
        </h2>
        <Skeleton label={C.loading} lines={4} />
      </section>
    );
  if (state.status === 'error')
    return (
      <section className="ath-reports__section" aria-labelledby="ath-reports-conf-tailoring">
        <h2 className="ath-reports__section-title" id="ath-reports-conf-tailoring">
          {T.title}
        </h2>
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />
      </section>
    );
  if (!matrix || matrix.rows.length === 0 || matrix.categories.length === 0)
    return (
      <section className="ath-reports__section" aria-labelledby="ath-reports-conf-tailoring">
        <h2 className="ath-reports__section-title" id="ath-reports-conf-tailoring">
          {T.title}
        </h2>
        <p className="ath-reports__empty">{T.empty}</p>
      </section>
    );
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-conf-tailoring">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-conf-tailoring">
          {T.title}
        </h2>
        <span className="ath-reports__hint">{T.subtitle}</span>
      </div>
      <p className="ath-reports__hint">{T.hint}</p>
      <ul className="ath-reports__legend" aria-label={T.legendLabel}>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--link" aria-hidden="true" />
          {T.legend.applicable}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--gap" aria-hidden="true" />
          {T.legend.notApplicable}
        </li>
        <li>
          <span className="ath-reports__swatch ath-reports__swatch--suspect" aria-hidden="true" />
          {T.legend.modified}
        </li>
      </ul>
      <div className="ath-reports__matrix-scroll">
        <div
          role="table"
          aria-label={T.tableLabel}
          className="ath-reports__matrix ath-reports__conf-matrix"
          style={
            {
              '--mx-grid': `minmax(var(--ath-size-col-grow), max-content) repeat(${matrix.categories.length}, minmax(var(--ath-size-col-md), max-content))`,
            } as CSSProperties
          }
        >
          <span role="row" className="ath-reports__matrix-row">
            <span role="columnheader">{T.clauseColumn}</span>
            {matrix.categories.map((c) => (
              <span role="columnheader" key={c} className="ath-reports__matrix-colhead">
                {c}
              </span>
            ))}
          </span>
          {matrix.rows.map((row) => (
            <TailoringRowCells
              key={row.key}
              row={row}
              matrix={matrix}
              canManage={canManage}
              onEdit={onEdit}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function TailoringRowCells({
  row,
  matrix,
  canManage,
  onEdit,
}: {
  row: TailoringMatrix['rows'][number];
  matrix: TailoringMatrix;
  canManage: boolean;
  onEdit: (cell: { clause: string; category: string }) => void;
}) {
  const t = useT();
  const T = t.reports.conformite.tailoring;
  const C = t.reports.conformite.conformity;
  return (
    <span role="row" className="ath-reports__matrix-row">
      <span role="rowheader" className="ath-reports__matrix-rowhead">
        <span className="ath-reports__mono">{row.reference}</span>
        <span className="ath-reports__matrix-title" title={row.title}>
          {row.title}
        </span>
      </span>
      {matrix.categories.map((category) => {
        const cell = matrix.cellOf(row.reference, category);
        const label = T.cellLabel(
          row.reference,
          category,
          C.applicabilities[cell.applicability],
          cell.source !== 'default',
        );
        const tone = applicabilityState(cell.applicability);
        const body = (
          <>
            <span aria-hidden="true">{TAILORING_MARK[cell.applicability]}</span>
            <span className="ath-visually-hidden">{label}</span>
          </>
        );
        return (
          <span
            key={category}
            role="cell"
            className={`ath-reports__matrix-cell ath-reports__conf-cell ath-reports__conf-cell--${cell.applicability}`}
          >
            {canManage ? (
              <button
                type="button"
                className={`ath-reports__matrix-add ath-reports__conf-edit ath-tone--${tone}`}
                aria-label={T.edit(row.reference, category)}
                onClick={() => onEdit({ clause: row.reference, category })}
              >
                {body}
              </button>
            ) : (
              <span className={`ath-tone--${tone}`} role="img" aria-label={label}>
                {body}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** La modale de tailoring d'une clause pour une catégorie : applicabilité, portée et justification. */
function TailoringDialog({
  project,
  matrix,
  clause,
  category,
  open,
  onClose,
  onSaved,
}: {
  project: string;
  matrix: TailoringMatrix;
  clause: string;
  category: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const C = t.reports.conformite;
  const D = C.tailoring.dialog;
  const initial = matrix.cellOf(clause, category);
  const [applicability, setApplicability] = useState<Applicability>(initial.applicability);
  const [scope, setScope] = useState<string>(category === '*' || category === '' ? '*' : category);
  const [justification, setJustification] = useState(initial.justification);
  const [error, setError] = useState<'justification' | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const input: TailoringInput = {
      clause,
      category: scope,
      applicability,
      justification: justification.trim(),
    };
    if (tailoringInputError(input)) {
      setError('justification');
      return;
    }
    setError(null);
    setFailure(null);
    setPending(true);
    try {
      if (applicability === 'applicable') await clearTailoring(project, scope, clause);
      else await setTailoring(project, input);
      notify({ message: applicability === 'applicable' ? D.cleared : D.saved });
      onClose();
      onSaved();
    } catch (e) {
      setFailure(D.failed(readableOf(e)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
        setError(null);
        setFailure(null);
      }}
      size="md"
      title={D.title(clause)}
      description={C.tailoring.subtitle}
      closeLabel={D.cancel}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={pending}>
            {D.cancel}
          </Button>
          <Button variant="primary" onPress={() => void submit()} isPending={pending}>
            {D.save}
          </Button>
        </>
      }
    >
      <div className="ath-reports__conf-dialog">
        <Select
          label={D.applicability}
          options={APPLICABILITIES.map((a) => ({
            id: a,
            label: C.conformity.applicabilities[a],
          }))}
          value={applicability}
          onChange={(id) => setApplicability(id as Applicability)}
        />
        <Select
          label={D.scope}
          options={[
            { id: '*', label: D.allScope },
            ...matrix.categories.map((c) => ({ id: c, label: c })),
          ]}
          value={scope}
          onChange={setScope}
        />
        <TextArea
          label={D.justification}
          value={justification}
          maxLength={2000}
          isInvalid={error === 'justification'}
          {...(error === 'justification' ? { errorMessage: D.justificationRequired } : {})}
          onChange={(value) => {
            setJustification(value);
            if (error === 'justification') setError(null);
          }}
        />
        {failure ? (
          <p role="alert" className="ath-reports__hint">
            {failure}
          </p>
        ) : null}
        {initial.source !== 'default' ? (
          <p className="ath-reports__hint">
            {C.tailoring.updated(initial.updatedBy, initial.updatedAt)}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

// — Import de clauses ——————————————————————————————————————————————————————————

/** La modale « Importer des clauses » : fichier CSV, norme et tracker cible facultatifs, rapport ligne par ligne. */
function ImportDialog({
  project,
  open,
  onClose,
  onImported,
}: {
  project: string;
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const t = useT();
  const D = t.reports.conformite.importDialog;
  const [file, setFile] = useState<File | null>(null);
  const [standard, setStandard] = useState('');
  const [tracker, setTracker] = useState('');
  const [error, setError] = useState<'file' | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  const submit = async () => {
    if (!file) {
      setError('file');
      return;
    }
    setError(null);
    setFailure(null);
    setPending(true);
    try {
      const result = await importClauses(project, {
        csv: await file.text(),
        ...(standard.trim() ? { standard: standard.trim() } : {}),
        ...(tracker.trim() ? { tracker: tracker.trim().toUpperCase() } : {}),
      });
      setReport(result);
      notify({
        message: D.imported(result.created, result.updated, result.unchanged, result.errors),
      });
      onImported();
    } catch (e) {
      setFailure(D.failed(readableOf(e)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
        setError(null);
        setFailure(null);
      }}
      size="md"
      title={D.title}
      description={D.description}
      closeLabel={D.cancel}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={pending}>
            {D.cancel}
          </Button>
          <Button variant="primary" onPress={() => void submit()} isPending={pending}>
            {pending ? D.running : D.run}
          </Button>
        </>
      }
    >
      <div className="ath-reports__conf-dialog">
        <label className="ath-reports__conf-file">
          <span>{D.file}</span>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-invalid={error === 'file' ? true : undefined}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              if (error === 'file') setError(null);
            }}
          />
          {error === 'file' ? (
            <span role="alert" className="ath-reports__hint">
              {D.fileRequired}
            </span>
          ) : null}
        </label>
        <TextField
          label={D.standard}
          value={standard}
          maxLength={200}
          placeholder={D.standardPlaceholder}
          onChange={setStandard}
        />
        <TextField
          label={D.tracker}
          value={tracker}
          maxLength={10}
          placeholder={D.trackerPlaceholder}
          onChange={setTracker}
        />
        {failure ? (
          <p role="alert" className="ath-reports__hint">
            {failure}
          </p>
        ) : null}
        {report ? (
          <div className="ath-reports__table">
            <table>
              <caption>{D.reportCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{D.columns.line}</th>
                  <th scope="col">{D.columns.reference}</th>
                  <th scope="col">{D.columns.status}</th>
                  <th scope="col">{D.columns.detail}</th>
                </tr>
              </thead>
              <tbody>
                {report.lines.map((line) => (
                  <tr key={`${line.line}-${line.reference}`}>
                    <td className="ath-reports__mono">{line.line}</td>
                    <td className="ath-reports__mono">{line.reference}</td>
                    <td>
                      <span className={`ath-tone--${importLineState(line.status)}`}>
                        {D.statuses[line.status]}
                      </span>
                    </td>
                    <td className="ath-reports__mono">{line.key ?? line.message ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

// — Phases, critères et gates ————————————————————————————————————————————————————

function PhasesSection({
  project,
  state,
  reload,
  canManage,
}: {
  project: string;
  state: WidgetLoad<TemplateStatus | null>;
  reload: () => void;
  canManage: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const C = t.reports.conformite;
  const P = C.phases;
  const L = C.loadError;
  const session = useSession();
  const roles = session.state.status === 'ready' ? (session.state.session.user?.roles ?? []) : [];
  const isQa = roles.includes('athena-qa');
  const status = state.status === 'ready' ? state.value : null;
  const check = status?.phaseCheck ?? null;
  const canDecide = canManage || (isQa && (check?.qaDecides ?? false));

  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-conf-phases">
      <h2 className="ath-reports__section-title" id="ath-reports-conf-phases">
        {P.title}
      </h2>
      {state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={4} />
      ) : state.status === 'error' ? (
        <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />
      ) : !status || !status.templateKey ? (
        <p className="ath-reports__empty">{P.noTemplate}</p>
      ) : (
        <div className="ath-reports__conf-phases">
          <p className="ath-reports__hint">
            {P.template(status.templateKey, status.version)}
            {status.criticality ? ` · ${P.criticality(status.criticality)}` : ''}
          </p>
          {check ? (
            <GateBlock
              project={project}
              status={status}
              canDecide={canDecide}
              canManage={canManage}
              reload={reload}
            />
          ) : null}
          <ol className="ath-reports__conf-phaselist">
            {status.phases.map((phase) => (
              <PhaseRow
                key={phase.key}
                phase={phase}
                current={status.phase === phase.key}
                locale={locale}
              />
            ))}
          </ol>
          {status.phaseHistory.length > 0 ? (
            <details className="ath-reports__conf-history">
              <summary>{P.history}</summary>
              <ul>
                {status.phaseHistory.map((h, i) => (
                  <li key={i} className="ath-reports__hint">
                    {P.historyLine(
                      P.historyFields[h.field],
                      h.phase,
                      h.from ? formatDay(h.from, locale) : '—',
                      h.to ? formatDay(h.to, locale) : '—',
                      h.by,
                      formatDay(h.at.slice(0, 10), locale),
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      )}
    </section>
  );
}

function PhaseRow({
  phase,
  current,
  locale,
}: {
  phase: TemplateStatus['phases'][number];
  current: boolean;
  locale: Locale;
}) {
  const t = useT();
  const P = t.reports.conformite.phases;
  const r = phase.record;
  return (
    <li aria-current={current ? 'step' : undefined} className="ath-reports__conf-phase">
      <div className="ath-reports__rule-head">
        <b>{phase.name}</b>
        {phase.review ? (
          <span className="ath-reports__mono">({phase.review.toUpperCase()})</span>
        ) : null}
        {current ? <StatePill state="in-progress" label={P.current} /> : null}
        {phase.offTemplate ? <StatePill state="suspect" label={P.offTemplate} /> : null}
        {r.decision ? (
          <StatePill state={decisionState(r.decision)} label={P.gate.decisions[r.decision]} />
        ) : null}
      </div>
      <p className="ath-reports__hint">
        {r.plannedStart || r.plannedEnd
          ? P.planned(
              r.plannedStart ? formatDay(r.plannedStart, locale) : '…',
              r.plannedEnd ? formatDay(r.plannedEnd, locale) : '…',
            )
          : P.noDates}
        {r.reviewPlannedOn || r.reviewHeldOn
          ? ` · ${P.review} ${r.reviewPlannedOn ? `${P.reviewPlanned} ${formatDay(r.reviewPlannedOn, locale)}` : ''}${r.reviewHeldOn ? ` · ${P.reviewHeld} ${formatDay(r.reviewHeldOn, locale)}` : ''}`
          : ''}
      </p>
      {r.decision && r.decidedBy && r.decidedAt ? (
        <p className="ath-reports__hint">
          {P.decidedBy(r.decidedBy, formatDay(r.decidedAt.slice(0, 10), locale))}
          {r.note ? ` · ${r.note}` : ''}
        </p>
      ) : null}
    </li>
  );
}

function GateBlock({
  project,
  status,
  canDecide,
  canManage,
  reload,
}: {
  project: string;
  status: TemplateStatus;
  canDecide: boolean;
  canManage: boolean;
  reload: () => void;
}) {
  const t = useT();
  const C = t.reports.conformite;
  const G = C.phases.gate;
  const check = status.phaseCheck!;
  const [decision, setDecision] = useState<PhaseDecision>('go');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const confirmCriterion = async (stage: 'exit' | 'entry', label: string, checked: boolean) => {
    const key = `${stage}-${label}`;
    setPending(key);
    try {
      await checkCriterion(project, { stage, label, checked });
      reload();
    } catch (error) {
      notify({ message: errorMessage(error) });
    } finally {
      setPending(null);
    }
  };

  const advance = async () => {
    const input: AdvanceInput = {
      decision,
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    if (advanceInputError(input)) return;
    setBusy(true);
    try {
      const out = await advancePhase(project, input);
      notify({
        message: out.to === out.from ? G.noGoRecorded : G.advanced(out.to),
      });
      setDecision('go');
      setNote('');
      reload();
    } catch (error) {
      notify({ message: G.failed(readableOf(error)) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ath-reports__conf-gate">
      <h3 className="ath-reports__subtitle">{G.title}</h3>
      <p className="ath-reports__hint">
        {G.phase(check.name, check.review)}
        {check.qaDecides && !canManage ? ` · ${G.qaDecides}` : ''}
      </p>
      <h4 className="ath-reports__subtitle">{G.criteriaTitle}</h4>
      <ul className="ath-reports__rule-list">
        {check.criteria.map((c) => (
          <li key={`${c.stage}-${c.label}`} className="ath-reports__rule">
            <div className="ath-reports__rule-head">
              <span className="ath-reports__scope">{G.stage[c.stage]}</span>
              <b>{c.label}</b>
              <StatePill
                state={criterionState(c)}
                label={c.met ? G.met : c.manual ? G.toConfirm : G.unmet(c.remaining)}
                appearance="dot"
              />
            </div>
            {c.manual && c.met && c.checkedBy ? (
              <p className="ath-reports__hint">
                {G.confirmedBy(
                  c.checkedBy,
                  c.checkedAt ? c.checkedAt.slice(0, 10) : '',
                  c.note ?? '',
                )}
              </p>
            ) : null}
            {c.manual && canManage ? (
              <Button
                variant="secondary"
                size="sm"
                isDisabled={pending !== null}
                onPress={() => void confirmCriterion(c.stage, c.label, !c.met)}
              >
                {c.met ? G.unconfirm : G.confirm}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="ath-reports__hint">{G.canAdvance(check.canAdvance)}</p>
      {check.next === null ? (
        <p className="ath-reports__empty">{G.last}</p>
      ) : canDecide ? (
        <div className="ath-reports__conf-gate-form">
          <Select
            label={G.decision}
            options={PHASE_DECISIONS.map((d) => ({ id: d, label: G.decisions[d] }))}
            value={decision}
            onChange={(id) => setDecision(id as PhaseDecision)}
          />
          <TextArea label={G.note} value={note} maxLength={2000} onChange={setNote} />
          {decision !== 'go' && note.trim() === '' ? (
            <p role="alert" className="ath-reports__hint">
              {G.noteRequired}
            </p>
          ) : null}
          <div className="ath-reports__suspect-actions">
            <Button
              variant="primary"
              isPending={busy}
              isDisabled={
                !canDecideGate(check, decision) || (decision !== 'go' && note.trim() === '')
              }
              onPress={() => void advance()}
            >
              {decision === 'no_go' ? G.recordNoGo : G.advance(check.next)}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
