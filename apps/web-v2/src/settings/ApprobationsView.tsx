import { useMemo, useState } from 'react';
import {
  Button,
  ErrorState,
  Modal,
  Skeleton,
  StatePill,
  Table,
  TextField,
  type SemanticState,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { useApprovals, useApprovalWrites } from './use-l65-settings';
import {
  approvalDecisionImpactOf,
  approvalRequiredImpactOf,
  type ApprovalObjectView,
} from './l65-model';
import { ImpactPreview } from './StatutsView';

/** La pastille d'un état d'approbation (le texte porte l'information, la teinte la suggère). */
const STATE_PILL: Record<ApprovalObjectView['state'], SemanticState> = {
  not_required: 'in-progress',
  pending: 'at-risk',
  approved: 'validated',
  rejected: 'blocking',
};

/**
 * La section Approbations de `/p/:p/parametres/approbations` (lot L65, phase J) : les jalons et baselines du
 * projet (`GET …/approvals`) avec leur état, l'exigence d'approbation (`PUT …/required`, réservée aux
 * administrateurs et chefs de projet) et la décision nominative de l'assurance qualité étatique
 * (`POST …/decision`, rôle `qa`). Règle de la phase J : chaque fenêtre affiche l'aperçu d'impact calculé côté
 * client **avant** le bouton « Valider » (B-19, B-21).
 */
export function ApprobationsView({
  project,
  canWrite,
  canDecide,
}: {
  project: string;
  canWrite: boolean;
  canDecide: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const AP = t.settings.approbations;
  const approvals = useApprovals(project);
  const writes = useApprovalWrites(project, approvals.reload);
  const [requireFor, setRequireFor] = useState<ApprovalObjectView | null>(null);
  const [decideFor, setDecideFor] = useState<{
    object: ApprovalObjectView;
    decision: 'approved' | 'rejected';
  } | null>(null);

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

  const columns = useMemo<TableColumn<ApprovalObjectView>[]>(
    () => [
      {
        id: 'object',
        header: AP.table.object,
        accessor: (row) => `${AP.types[row.type] ?? row.type} ${row.ref}`,
        cell: (row) => (
          <span>
            <span className="ath-settings__muted">{AP.types[row.type] ?? row.type}</span>{' '}
            <span className="ath-settings__mono">{row.ref}</span>
          </span>
        ),
      },
      {
        id: 'required',
        header: AP.table.required,
        accessor: (row) => (row.requiresApproval ? AP.yes : AP.no),
        width: 'xs',
      },
      {
        id: 'state',
        header: AP.table.state,
        accessor: (row) => AP.states[row.state],
        width: 'xs',
        cell: (row) => (
          <StatePill state={STATE_PILL[row.state]} label={AP.states[row.state] ?? row.state} />
        ),
      },
      {
        id: 'decisions',
        header: AP.table.decisions,
        accessor: (row) => row.decisions.map((d) => d.approverName).join(', '),
        cell: (row) =>
          row.decisions.length === 0 ? (
            <span className="ath-settings__muted">—</span>
          ) : (
            <ul className="ath-settings__decisions">
              {row.decisions.map((d) => (
                <li key={d.approver}>
                  {d.decision === 'approved'
                    ? AP.approvedBy(d.approverName)
                    : AP.rejectedBy(d.approverName)}{' '}
                  <span className="ath-settings__mono">{dateOf(d.decidedAt)}</span>
                  {d.comment !== '' ? <> · {d.comment}</> : null}
                </li>
              ))}
            </ul>
          ),
      },
      ...(canWrite || canDecide
        ? [
            {
              id: 'actions',
              header: AP.table.actions,
              accessor: (row: ApprovalObjectView) => `${row.type}-${row.id}`,
              width: 'sm' as const,
              sortable: false,
              cell: (row: ApprovalObjectView) => (
                <span className="ath-settings__row2">
                  {canWrite ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${row.requiresApproval ? AP.drop : AP.require} ${row.ref}`}
                      onPress={() => setRequireFor(row)}
                    >
                      {row.requiresApproval ? AP.drop : AP.require}
                    </Button>
                  ) : null}
                  {canDecide ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`${AP.approve} ${row.ref}`}
                        onPress={() => setDecideFor({ object: row, decision: 'approved' })}
                      >
                        {AP.approve}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        aria-label={`${AP.reject} ${row.ref}`}
                        onPress={() => setDecideFor({ object: row, decision: 'rejected' })}
                      >
                        {AP.reject}
                      </Button>
                    </>
                  ) : null}
                </span>
              ),
            },
          ]
        : []),
    ],
    [AP, canWrite, canDecide],
  );

  const messages: TableMessages = AP.table.messages;
  const list = approvals.state.status === 'ready' ? approvals.state.value : null;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-approbations-title">
      <h2 className="ath-settings__section-title" id="ath-settings-approbations-title">
        {AP.title}
      </h2>
      <p className="ath-page__lead">{AP.intro}</p>
      {!canWrite && !canDecide ? <p className="ath-settings__muted">{AP.qaOnly}</p> : null}
      {approvals.state.status === 'loading' ? (
        <Skeleton label={AP.loading} lines={4} />
      ) : approvals.state.status === 'error' ? (
        <ErrorState
          title={AP.loadError.title}
          message={approvals.state.message}
          retry={{ label: AP.loadError.retry, onPress: approvals.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{AP.empty}</p>
      ) : (
        <Table
          label={AP.table.tableLabel(project)}
          columns={columns}
          rows={list}
          getRowId={(row) => `${row.type}-${row.id}`}
          getRowLabel={(row) => `${AP.types[row.type] ?? row.type} ${row.ref}`}
          messages={messages}
        />
      )}
      <RequireDialog object={requireFor} onClose={() => setRequireFor(null)} writes={writes} />
      <DecideDialog target={decideFor} onClose={() => setDecideFor(null)} writes={writes} />
    </section>
  );
}

/** `PUT …/approvals/{type}/{ref}/required` : exige ou lève l'approbation, aperçu d'impact avant validation. */
function RequireDialog({
  object,
  onClose,
  writes,
}: {
  object: ApprovalObjectView | null;
  onClose: () => void;
  writes: ReturnType<typeof useApprovalWrites>;
}) {
  const t = useT();
  const AP = t.settings.approbations;
  const D = AP.dialogs.require;
  // renommé : un appel littéral sur la clé `require` serait pris pour un chargement dynamique par guard.test.ts
  const { require: requireImpact } = AP.impact;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = object !== null;
  const required = object !== null ? !object.requiresApproval : false;
  const impact = object !== null ? approvalRequiredImpactOf(object, required) : null;

  const submit = async () => {
    if (object === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.setRequired(object.type, object.ref, required);
      onClose();
      notify({
        message: required
          ? AP.notifications.required(object.ref)
          : AP.notifications.dropped(object.ref),
      });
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
          onClose();
          setFailure(null);
        }
      }}
      role="alertdialog"
      size="sm"
      title={object !== null ? (required ? D.title(object.ref) : D.dropTitle(object.ref)) : ''}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      {impact !== null ? (
        <ImpactPreview title={AP.impact.title}>
          <p>
            {impact.required
              ? requireImpact(AP.types[impact.type] ?? impact.type, impact.ref)
              : AP.impact.drop(AP.types[impact.type] ?? impact.type, impact.ref)}
          </p>
          <p className="ath-settings__impact-note">{AP.impact.clientNote}</p>
        </ImpactPreview>
      ) : null}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/** `POST …/approvals/{type}/{ref}/decision` : décision nominative de l'assurance qualité, aperçu avant validation. */
function DecideDialog({
  target,
  onClose,
  writes,
}: {
  target: { object: ApprovalObjectView; decision: 'approved' | 'rejected' } | null;
  onClose: () => void;
  writes: ReturnType<typeof useApprovalWrites>;
}) {
  const t = useT();
  const AP = t.settings.approbations;
  const D = AP.dialogs.decide;
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = target !== null;
  const decision = target?.decision ?? 'approved';
  const impact = target !== null ? approvalDecisionImpactOf(target.object, target.decision) : null;

  const submit = async () => {
    if (target === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.decide(target.object.type, target.object.ref, target.decision, comment);
      onClose();
      setComment('');
      notify({ message: AP.notifications.decided(target.object.ref) });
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
          onClose();
          setFailure(null);
        }
      }}
      role="alertdialog"
      size="sm"
      title={
        target !== null
          ? decision === 'approved'
            ? D.approveTitle(target.object.ref)
            : D.rejectTitle(target.object.ref)
          : ''
      }
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant={decision === 'approved' ? 'primary' : 'danger'}
            isPending={pending}
            onPress={() => void submit()}
          >
            {pending ? D.saving : decision === 'approved' ? D.confirmApprove : D.confirmReject}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <p className="ath-settings__muted">{D.body}</p>
        <TextField label={D.comment} value={comment} maxLength={2000} onChange={setComment} />
        {impact !== null ? (
          <ImpactPreview title={AP.impact.title}>
            <p>
              {impact.decision === 'approved'
                ? AP.impact.approve(AP.types[impact.type] ?? impact.type, impact.ref)
                : AP.impact.reject(AP.types[impact.type] ?? impact.type, impact.ref)}
            </p>
            <p className="ath-settings__impact-note">{AP.impact.clientNote}</p>
          </ImpactPreview>
        ) : null}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
