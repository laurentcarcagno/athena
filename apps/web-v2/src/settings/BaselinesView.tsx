import { useMemo, useState } from 'react';
import {
  Button,
  ErrorState,
  Modal,
  Select,
  Skeleton,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import {
  fetchBaselineDiff,
  fetchBaselineExport,
  useBaselines,
  useBaselineWrites,
} from './use-l65-settings';
import {
  baselineImpactOf,
  diffCountOf,
  shortSha,
  type BaselineDiffView,
  type BaselineView,
} from './l65-model';
import { ImpactPreview } from './StatutsView';

/**
 * La section Baselines de `/p/:p/parametres/baselines` (lot L65, phase J) : la liste des baselines
 * (`GET …/baselines` : nom, commit, empreintes des documents, date), la création (`POST …/baselines`, réservée
 * aux responsables — 503 « Historique GitLab non configuré » dit tel quel quand l'historique n'est pas branché,
 * état suivi depuis L32), la comparaison de deux baselines (`GET …/baselines-diff`) et son export CSV
 * (`GET …/baselines-diff/export`). Règle de la phase J : la fenêtre de création affiche l'aperçu d'impact
 * calculé côté client **avant** « Valider » (B-19, B-21).
 */
export function BaselinesView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const locale = useLocale();
  const BL = t.settings.baselines;
  const baselines = useBaselines(project);
  const writes = useBaselineWrites(project, baselines.reload);
  const [createOpen, setCreateOpen] = useState(false);

  const list = baselines.state.status === 'ready' ? baselines.state.value : null;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [diff, setDiff] = useState<BaselineDiffView | null>(null);
  const [comparePending, setComparePending] = useState(false);
  const [compareFailure, setCompareFailure] = useState<string | null>(null);

  const day = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return new Intl.DateTimeFormat('fr', { dateStyle: 'medium', timeStyle: 'short' });
    }
  }, [locale]);
  const dateOf = (iso: string): string => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : day.format(d);
  };

  const columns = useMemo<TableColumn<BaselineView>[]>(
    () => [
      {
        id: 'name',
        header: BL.table.name,
        accessor: (row) => row.name,
        cell: (row) => <span className="ath-settings__mono">{row.name}</span>,
      },
      {
        id: 'commit',
        header: BL.table.commit,
        accessor: (row) => shortSha(row.gitSha) ?? '',
        cell: (row) => <span className="ath-settings__mono">{shortSha(row.gitSha) ?? '—'}</span>,
      },
      {
        id: 'documents',
        header: BL.table.documents,
        accessor: (row) => Object.keys(row.docShas).join(', '),
        cell: (row) => (
          <span className="ath-settings__mono">
            {Object.keys(row.docShas).length === 0
              ? '—'
              : Object.entries(row.docShas)
                  .map(([source, sha]) => `${source} ${shortSha(sha) ?? '—'}`)
                  .join(', ')}
          </span>
        ),
      },
      {
        id: 'date',
        header: BL.table.date,
        accessor: (row) => row.createdAt,
        cell: (row) => dateOf(row.createdAt),
        width: 'sm',
      },
    ],
    [BL, day],
  );

  const messages: TableMessages = BL.table.messages;
  const names = (list ?? []).map((b) => b.name);
  const effectiveFrom = from !== '' ? from : (names[1] ?? '');
  const effectiveTo = to !== '' ? to : (names[0] ?? '');

  const compare = async () => {
    if (effectiveFrom === '' || effectiveTo === '' || effectiveFrom === effectiveTo) return;
    setComparePending(true);
    setCompareFailure(null);
    try {
      setDiff(await fetchBaselineDiff(project, effectiveFrom, effectiveTo));
    } catch (error) {
      setCompareFailure(BL.compare.failed(readableOf(error)));
    } finally {
      setComparePending(false);
    }
  };

  const exportCsv = async () => {
    if (effectiveFrom === '' || effectiveTo === '' || effectiveFrom === effectiveTo) return;
    try {
      const out = await fetchBaselineExport(project, effectiveFrom, effectiveTo);
      const blob = new Blob([out.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = out.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      notify({ message: BL.compare.exported(out.filename) });
    } catch (error) {
      notify({ message: BL.compare.exportFailed(readableOf(error)) });
    }
  };

  const total = diff !== null ? diffCountOf(diff) : 0;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-baselines-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-baselines-title">
          {BL.title}
        </h2>
        {canWrite ? (
          <Button variant="primary" onPress={() => setCreateOpen(true)}>
            {BL.create}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{BL.intro}</p>
      {baselines.state.status === 'loading' ? (
        <Skeleton label={BL.loading} lines={4} />
      ) : baselines.state.status === 'error' ? (
        <>
          <ErrorState
            title={BL.loadError.title}
            message={baselines.state.message}
            retry={{ label: BL.loadError.retry, onPress: baselines.reload }}
            headingLevel={3}
          />
          <p className="ath-settings__muted">{BL.unavailable}</p>
        </>
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{BL.empty}</p>
      ) : (
        <>
          <Table
            label={BL.table.tableLabel(project)}
            columns={columns}
            rows={list}
            getRowId={(row) => row.name}
            getRowLabel={(row) => row.name}
            messages={messages}
          />
          {list.length < 2 ? (
            <p className="ath-settings__muted">{BL.compare.needTwo}</p>
          ) : (
            <section className="ath-settings__section" aria-label={BL.compare.title}>
              <h3 className="ath-settings__subsection">{BL.compare.title}</h3>
              <div className="ath-settings__row2">
                <Select
                  label={BL.compare.from}
                  options={names.map((n) => ({ id: n, label: n }))}
                  value={effectiveFrom}
                  onChange={setFrom}
                />
                <Select
                  label={BL.compare.to}
                  options={names.map((n) => ({ id: n, label: n }))}
                  value={effectiveTo}
                  onChange={setTo}
                />
                <Button
                  variant="primary"
                  isPending={comparePending}
                  isDisabled={
                    effectiveFrom === '' || effectiveTo === '' || effectiveFrom === effectiveTo
                  }
                  onPress={() => void compare()}
                >
                  {BL.compare.compare}
                </Button>
                <Button
                  variant="secondary"
                  isDisabled={
                    effectiveFrom === '' || effectiveTo === '' || effectiveFrom === effectiveTo
                  }
                  onPress={() => void exportCsv()}
                >
                  {BL.compare.exportCsv}
                </Button>
              </div>
              {compareFailure !== null ? (
                <p className="ath-form__error" role="alert">
                  {compareFailure}
                </p>
              ) : null}
              {diff !== null ? (
                <div className="ath-settings__diff" aria-live="polite">
                  <p>
                    {total === 0
                      ? BL.compare.noChange
                      : BL.compare.summary(effectiveFrom, effectiveTo, total)}
                  </p>
                  {diff.created.length +
                    diff.modified.length +
                    diff.deleted.length +
                    diff.trackers.length >
                  0 ? (
                    <ul aria-label={BL.compare.items}>
                      {diff.created.length > 0 ? (
                        <li>
                          {BL.compare.created} :{' '}
                          <span className="ath-settings__mono">{diff.created.join(', ')}</span>
                        </li>
                      ) : null}
                      {diff.modified.length > 0 ? (
                        <li>
                          {BL.compare.modified} :{' '}
                          <span className="ath-settings__mono">{diff.modified.join(', ')}</span>
                        </li>
                      ) : null}
                      {diff.deleted.length > 0 ? (
                        <li>
                          {BL.compare.deleted} :{' '}
                          <span className="ath-settings__mono">{diff.deleted.join(', ')}</span>
                        </li>
                      ) : null}
                      {diff.trackers.length > 0 ? (
                        <li>
                          {BL.compare.trackers} :{' '}
                          <span className="ath-settings__mono">{diff.trackers.join(', ')}</span>
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                  {diff.docs.map((doc) => (
                    <section
                      key={doc.source}
                      className="ath-settings__docdiff"
                      aria-label={BL.compare.docOf(doc.source)}
                    >
                      <h4 className="ath-settings__subsection">
                        <span className="ath-settings__mono">{doc.source}</span>
                        {doc.from !== doc.to ? (
                          <span className="ath-settings__muted">
                            {' '}
                            {BL.compare.shaChanged(
                              shortSha(doc.from) ?? '—',
                              shortSha(doc.to) ?? '—',
                            )}
                          </span>
                        ) : null}
                      </h4>
                      {(
                        [
                          ['added', doc.added],
                          ['modified', doc.modified],
                          ['removed', doc.removed],
                        ] as const
                      ).map(([kind, nodes]) =>
                        nodes.length > 0 ? (
                          <div key={kind}>
                            <span className="ath-settings__muted">
                              {BL.compare.requirements[kind]} ({nodes.length})
                            </span>
                            <ul>
                              {nodes.map((n) => (
                                <li key={n.uid}>
                                  <span className="ath-settings__mono">{n.uid}</span> {n.title}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null,
                      )}
                    </section>
                  ))}
                </div>
              ) : null}
            </section>
          )}
        </>
      )}
      {canWrite ? (
        <CreateBaselineDialog open={createOpen} onOpenChange={setCreateOpen} writes={writes} />
      ) : null}
    </section>
  );
}

/** `POST …/baselines` : fige une baseline, aperçu d'impact avant validation. */
function CreateBaselineDialog({
  open,
  onOpenChange,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  writes: ReturnType<typeof useBaselineWrites>;
}) {
  const t = useT();
  const BL = t.settings.baselines;
  const D = BL.dialogs.create;
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const impact = baselineImpactOf(name);

  const submit = async () => {
    if (impact === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.create(name);
      onOpenChange(false);
      setName('');
      notify({ message: BL.notifications.created(impact.name) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setFailure(null);
        }
      }}
      size="sm"
      title={D.title}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={impact === null}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={D.name}
          hint={D.nameHint}
          mono
          value={name}
          maxLength={61}
          onChange={setName}
        />
        <ImpactPreview title={BL.impact.title}>
          {impact !== null ? (
            <>
              <p>{BL.impact.create(impact.name)}</p>
              <p className="ath-settings__impact-note">{BL.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{BL.impact.pending}</p>
          )}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
