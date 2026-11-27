import { useState, type FormEvent } from 'react';
import { Button, Skeleton, StatePill, TextArea } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { notify } from '../shell/toasts';
import { formatDateTime } from './format';
import { approvalsOf, type ApprovalStep, type DecisionKind } from './approval-model';
import type { TicketApproval } from './use-ticket-approval';

/**
 * L'onglet Approbation d'un ticket (planche Ticket, bloc « Approbation » de la colonne) : le circuit défini sur le tracker, étape
 * par étape, avec les décisions **nominatives et horodatées** de chaque personne désignée. Quand la personne connectée est désignée
 * à l'étape courante (`canDecide`), elle peut approuver ou refuser, avec un commentaire facultatif. Une modification du contenu
 * du ticket invalide les décisions en cours : l'onglet le dit.
 */
export interface ApprovalTabProps {
  project: string;
  ticketKey: string;
  approval: TicketApproval;
}

const STEP_PILL: Record<ApprovalStep['state'], 'validated' | 'in-progress' | 'blocking' | null> = {
  done: 'validated',
  current: 'in-progress',
  waiting: null,
  rejected: 'blocking',
};

export function ApprovalTab({ approval }: ApprovalTabProps) {
  const t = useT().ticket;
  const L = t.approvalTab;
  const locale = useLocale();
  const [comment, setComment] = useState('');
  const [deciding, setDeciding] = useState<DecisionKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: DecisionKind) => {
    if (deciding !== null) return;
    setDeciding(decision);
    setError(null);
    const result = await approval.decide(decision, comment.trim());
    setDeciding(null);
    if (result.ok) {
      notify({ message: L.decided(decision) });
      setComment('');
    } else {
      setError(L.decideFailed(result.message));
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void decide('approved');
  };

  const view = approval.load.status === 'ready' ? approval.load.view : null;

  return (
    <div className="ath-approval">
      {approval.load.status === 'loading' ? (
        <Skeleton label={L.loading} lines={4} />
      ) : approval.load.status === 'error' ? (
        <div role="alert" className="ath-ticket__notice ath-ticket__notice--error">
          <p>{L.failed(approval.load.message)}</p>
          <Button variant="secondary" size="sm" onPress={approval.reload}>
            {L.retry}
          </Button>
        </div>
      ) : view === null || !view.configured ? (
        <p className="ath-ticket__hint">{L.notConfigured}</p>
      ) : (
        <>
          <div className="ath-approval__state">
            <StatePill
              state={
                view.state === 'approved'
                  ? 'validated'
                  : view.state === 'rejected'
                    ? 'blocking'
                    : view.state === 'pending'
                      ? 'in-progress'
                      : 'in-progress'
              }
              label={L.state(view.state)}
            />
            {view.invalidated ? (
              <p role="status" className="ath-ticket__hint">
                {L.invalidated(view.invalidated.version)}
              </p>
            ) : null}
          </div>
          <ol className="ath-approval__steps" aria-label={L.stepsLabel}>
            {view.steps.map((step) => (
              <li className="ath-approval__step" key={step.id}>
                <div className="ath-approval__step-head">
                  <strong className="ath-approval__step-name">
                    {step.position}. {step.name}
                  </strong>
                  <span className="ath-approval__step-kind">
                    {step.kind === 'review' ? L.kindReview : L.kindApproval}
                  </span>
                  {STEP_PILL[step.state] ? (
                    <StatePill state={STEP_PILL[step.state]!} label={L.stepState(step.state)} />
                  ) : (
                    <span className="ath-approval__step-kind">{L.stepState(step.state)}</span>
                  )}
                  <span className="ath-approval__step-count">
                    {L.approvals(approvalsOf(step), step.minApprovals)}
                  </span>
                </div>
                <ul className="ath-approval__approvers">
                  {step.approvers.map((approver) => {
                    const decision = step.decisions.find((d) => d.approver === approver.subject);
                    return (
                      <li className="ath-approval__approver" key={approver.subject}>
                        <span aria-hidden="true" className="ath-approval__mark">
                          {decision ? (decision.decision === 'approved' ? '✓' : '✗') : '○'}
                        </span>
                        <span className="ath-approval__who">{approver.displayName}</span>
                        <span className="ath-approval__when">
                          {decision
                            ? L.decidedOn(
                                decision.decision === 'approved' ? L.approved : L.rejected,
                                decision.decidedAt !== ''
                                  ? formatDateTime(decision.decidedAt, locale)
                                  : '',
                              )
                            : L.pending}
                        </span>
                      </li>
                    );
                  })}
                  {step.role ? (
                    <li className="ath-approval__approver">
                      <span aria-hidden="true" className="ath-approval__mark">
                        ○
                      </span>
                      <span className="ath-approval__who">{L.roleQa}</span>
                      <span className="ath-approval__when">{L.pending}</span>
                    </li>
                  ) : null}
                </ul>
                {step.decisions.length > 0 ? (
                  <ul className="ath-approval__decisions">
                    {step.decisions.map((decision, index) => (
                      <li key={`${decision.approver}:${index}`}>
                        <strong>{decision.approverName}</strong>{' '}
                        {decision.decision === 'approved' ? L.approved : L.rejected}
                        {decision.decidedAt !== ''
                          ? ` · ${formatDateTime(decision.decidedAt, locale)}`
                          : ''}
                        {decision.comment !== '' ? (
                          <blockquote className="ath-approval__comment">
                            {decision.comment}
                          </blockquote>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
          {view.canDecide && view.state === 'pending' ? (
            <form className="ath-approval__form" aria-label={L.formLabel} onSubmit={onSubmit}>
              <TextArea
                label={L.commentLabel}
                value={comment}
                rows={3}
                onChange={(next) => {
                  setComment(next);
                  setError(null);
                }}
              />
              <div className="ath-approval__actions">
                <Button
                  variant="secondary"
                  size="sm"
                  isPending={deciding === 'rejected'}
                  onPress={() => void decide('rejected')}
                >
                  {L.reject}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  type="submit"
                  isPending={deciding === 'approved'}
                >
                  {L.approve}
                </Button>
              </div>
              {error ? (
                <p role="alert" className="ath-ticket__field-error">
                  {error}
                </p>
              ) : null}
            </form>
          ) : null}
        </>
      )}
    </div>
  );
}
