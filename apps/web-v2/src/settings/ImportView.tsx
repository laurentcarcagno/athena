import { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Modal,
  Select,
  Table,
  TextArea,
  type SelectOption,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { useImportWrites } from './use-l69-settings';
import {
  IMPORT_SOURCES,
  importBodyOf,
  importImpactOf,
  importProblemsOf,
  type ImportDraft,
  type ImportReportView,
  emptyImportDraft,
} from './l69-model';
import { ImpactPreview } from './StatutsView';

/**
 * La section Import de `/p/:p/parametres/import` (lot L69, phase J, réservée à `admin` comme l'API) : importer
 * des tickets depuis un export Jira (CSV) ou Tuleap (JSON) via `POST /v1/projects/:p/import`, avec le rapport.
 *
 * Règle de la phase J : la simulation (`dryRun` vrai, le défaut de l'API) calcule le rapport **sans rien écrire**
 * — c'est l'aperçu d'impact, affiché avant le bouton « Importer » (B-25) ; l'import appliqué n'est lancé qu'après
 * cette simulation, dans une fenêtre qui la rappelle.
 */
export function ImportView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const I = t.settings.importation;
  const writes = useImportWrites(project);

  const [draft, setDraft] = useState<ImportDraft>(emptyImportDraft);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReportView | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);

  const problems = importProblemsOf(draft);
  const body = importBodyOf(draft);
  const impact = report !== null ? importImpactOf(report) : null;

  const sourceOptions = useMemo<SelectOption[]>(
    () =>
      IMPORT_SOURCES.map((s) => ({
        id: s,
        label: s === 'jira' ? I.form.source.jira : I.form.source.tuleap,
      })),
    [I],
  );

  const errorColumns = useMemo<TableColumn<ImportReportView['errors'][number]>[]>(
    () => [
      {
        id: 'row',
        header: I.report.rowHeader,
        accessor: (r) => r.row,
        kind: 'number',
        width: 'sm',
      },
      { id: 'key', header: I.report.keyHeader, accessor: (r) => r.key, kind: 'key' },
      { id: 'message', header: I.report.messageHeader, accessor: (r) => r.message },
    ],
    [I],
  );
  const messages = {
    selectAll: 'Sélectionner toutes les lignes',
    selectRow: (row: string) => `Sélectionner ${row}`,
    resizeColumn: (header: string) => `Largeur de la colonne ${header}`,
    group: (label: string, count: number) => `${label}, ${count} lignes`,
    selectedCount: (count: number) =>
      count === 0 ? 'Aucune ligne sélectionnée' : `${count} lignes sélectionnées`,
    hint: 'Flèches pour se déplacer.',
  } as TableMessages;

  const run = async (dryRun: boolean) => {
    const next = { ...draft, dryRun };
    const nextBody = importBodyOf(next);
    if (nextBody === null) {
      setFailure(I.form.failed('formulaire invalide'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const result = await writes.run(nextBody);
      setReport(result);
      setDraft(next);
      notify({
        message: result.dryRun
          ? I.notifications.simulated
          : I.notifications.imported(result.created),
      });
      if (!dryRun) setApplyOpen(false);
    } catch (error) {
      setFailure(I.form.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const submitApply = async () => {
    await run(false);
  };

  return (
    <>
      <section className="ath-settings__section" aria-labelledby="ath-settings-import-title">
        <div className="ath-settings__head">
          <h2 className="ath-settings__section-title" id="ath-settings-import-title">
            {I.title}
          </h2>
        </div>
        <p className="ath-page__lead">{I.intro(project)}</p>
        {!canWrite ? <p className="ath-settings__muted">{I.readOnly}</p> : null}

        <Select
          label={I.form.source.label}
          options={sourceOptions}
          value={draft.source}
          onChange={(source) =>
            setDraft((d) => ({ ...d, source: source as ImportDraft['source'] }))
          }
        />
        <TextArea
          label={I.form.content.label}
          hint={I.form.content.hint}
          mono
          rows={8}
          value={draft.content}
          onChange={(content) => setDraft((d) => ({ ...d, content }))}
        />
        <TextArea
          label={I.form.config.label}
          hint={draft.source === 'jira' ? I.form.config.hintJira : I.form.config.hintTuleap}
          mono
          rows={6}
          value={draft.configText}
          onChange={(configText) => setDraft((d) => ({ ...d, configText }))}
        />
        <TextArea
          label={I.form.statusMap.label}
          hint={I.form.statusMap.hint}
          mono
          rows={3}
          value={draft.statusMapText}
          onChange={(statusMapText) => setDraft((d) => ({ ...d, statusMapText }))}
        />
        <Checkbox
          isSelected={draft.dryRun}
          onChange={(dryRun) => setDraft((d) => ({ ...d, dryRun }))}
        >
          {I.form.dryRun}
        </Checkbox>
        {problems.length > 0 ? (
          <ul className="ath-settings__impact-list" role="alert">
            {problems.map((p) => (
              <li key={p}>{I.form.problems[p] ?? I.form.failed('')}</li>
            ))}
          </ul>
        ) : null}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
        <div className="ath-settings__action">
          <Button
            variant="secondary"
            isDisabled={!canWrite || body === null}
            isPending={pending && draft.dryRun}
            onPress={() => void run(true)}
          >
            {pending && draft.dryRun ? I.form.simulating : I.form.simulate}
          </Button>
          <Button
            variant="primary"
            isDisabled={!canWrite || body === null || report === null || !report.dryRun}
            onPress={() => setApplyOpen(true)}
          >
            {I.form.apply}
          </Button>
        </div>

        {report !== null && impact !== null ? (
          <section className="ath-settings__section" aria-label={I.report.title}>
            <h3 className="ath-settings__subsection">{I.report.title}</h3>
            <p className="ath-admin__muted">
              {report.dryRun ? I.report.dryRunBadge : I.report.appliedBadge}
            </p>
            <ul className="ath-settings__impact-list">
              <li>{I.report.total(impact.total)}</li>
              <li>{I.report.created(impact.created)}</li>
              <li>{I.report.skipped(impact.skipped)}</li>
              <li>{I.report.linked(impact.linked)}</li>
              {impact.parseErrorCount > 0 ? (
                <li>
                  {I.report.parseErrors} : {impact.parseErrorCount}
                </li>
              ) : null}
              {impact.errorCount > 0 ? (
                <li>
                  {I.report.errors} : {impact.errorCount}
                </li>
              ) : null}
              {impact.warningCount > 0 ? (
                <li>
                  {I.report.warnings} : {impact.warningCount}
                </li>
              ) : null}
              {impact.unmappedCount > 0 ? (
                <li>
                  {I.report.unmapped} : {impact.unmappedCount}
                </li>
              ) : null}
            </ul>
            {report.parseErrors.length > 0 ? (
              <Table
                label={I.report.parseErrors}
                columns={errorColumns.map((c) =>
                  c.id === 'key'
                    ? { ...c, header: '' }
                    : c.id === 'message'
                      ? { ...c, header: I.report.parseErrors }
                      : c,
                )}
                rows={report.parseErrors.map((e) => ({ ...e, key: '' }))}
                getRowId={(r) => `${r.row}`}
                getRowLabel={(r) => String(r.row)}
                messages={messages}
              />
            ) : null}
            {report.errors.length > 0 ? (
              <Table
                label={I.report.errors}
                columns={errorColumns}
                rows={report.errors}
                getRowId={(r) => `${r.row}-${r.key}`}
                getRowLabel={(r) => String(r.row)}
                messages={messages}
              />
            ) : null}
            {report.warnings.length > 0 ? (
              <ul className="ath-settings__impact-list">
                {report.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            ) : null}
            {report.unmappedStatuses.length > 0 ? (
              <p className="ath-settings__mono">
                {I.report.unmapped} : {report.unmappedStatuses.join(', ')}
              </p>
            ) : null}
          </section>
        ) : null}
      </section>

      {/* Validation de l'import appliqué : la simulation est rappelée avant « Importer » (règle de la phase J). */}
      <Modal
        isOpen={applyOpen}
        onOpenChange={(next) => {
          if (!next) setApplyOpen(false);
        }}
        role="alertdialog"
        size="sm"
        title={I.applyDialog.title}
        closeLabel={I.applyDialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {I.applyDialog.cancel}
            </Button>
            <Button variant="danger" isPending={pending} onPress={() => void submitApply()}>
              {pending ? I.applyDialog.saving : I.applyDialog.confirm}
            </Button>
          </>
        )}
      >
        <ImpactPreview title={t.admin.l69.common.impactTitle}>
          {impact !== null ? (
            <>
              <p>{I.applyDialog.body}</p>
              <p>
                {I.report.total(impact.total)} — {I.report.created(impact.created)},{' '}
                {I.report.skipped(impact.skipped)}, {I.report.linked(impact.linked)}
              </p>
            </>
          ) : null}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </Modal>
    </>
  );
}
