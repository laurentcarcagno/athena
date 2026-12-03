import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, ErrorState, Modal, Select, Skeleton, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { ImpactPreview } from './StatutsView';
import { readableOf, useUsers } from './use-settings';
import { useApprovalFlow } from './use-approval-flow';
import {
  STEPS_MAX,
  STEP_KINDS,
  STEP_NAME_MAX,
  emptyStep,
  flowBodyOf,
  flowDraftOf,
  flowImpactOf,
  flowUnchanged,
  moveStep,
  stepProblems,
  type FlowDraft,
  type FlowView,
  type StepDraft,
} from './approval-flow-model';
import './approval-flow.css';

/**
 * L'onglet Approbation des Paramètres du tracker (lot L77, phase L) : le circuit d'approbation des tickets du
 * tracker (`GET …/approval-flow`). Le responsable du projet et l'administrateur le définissent (`PUT`) : activation,
 * étapes ordonnées (revue ou approbation, personnes nommées ou rôle assurance qualité, nombre de décisions requises),
 * réordonnées au clavier par « Monter » et « Descendre ». L'aperçu, avant « Valider », rappelle que les décisions en
 * cours sur les tickets du tracker sont invalidées.
 */
export function ApprobationView({
  project,
  tracker,
  canManage,
}: {
  project: string;
  tracker: string;
  canManage: boolean;
}) {
  const t = useT();
  const A = t.settings.tracker.approbation;
  const flow = useApprovalFlow(project, tracker);
  const view = flow.state.status === 'ready' ? flow.state.value : null;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-approval-title">
      <h2 className="ath-settings__section-title" id="ath-settings-approval-title">
        {A.title}
      </h2>
      <p className="ath-page__lead">{A.intro(tracker)}</p>
      {flow.state.status === 'loading' ? (
        <Skeleton label={A.loading} lines={4} />
      ) : flow.state.status === 'error' ? (
        <ErrorState
          title={A.loadError.title}
          message={flow.state.message}
          retry={{ label: A.loadError.retry, onPress: flow.reload }}
          headingLevel={3}
        />
      ) : view !== null && canManage ? (
        <FlowEditor tracker={tracker} flow={view} save={flow.save} />
      ) : view !== null ? (
        <FlowReadOnly flow={view} />
      ) : null}
    </section>
  );
}

/** Le circuit en lecture : état puis étapes, dans l'ordre. */
function FlowReadOnly({ flow }: { flow: FlowView }) {
  const t = useT();
  const A = t.settings.tracker.approbation;
  if (!flow.configured) return <p className="ath-settings__empty">{A.none}</p>;
  return (
    <>
      <p>{flow.enabled ? A.enabledState : A.disabledState}</p>
      <ol className="ath-approval__steps">
        {flow.steps.map((step, i) => (
          <li key={`${i}:${step.name}`} className="ath-approval__step">
            <p className="ath-approval__step-title">{A.stepTitle(i + 1, step.name)}</p>
            <p>{A.kinds[step.kind]}</p>
            <p>
              {A.designees(
                step.approvers.map((a) => a.displayName),
                step.qa,
              )}
            </p>
            <p>{A.minLine(step.minApprovals)}</p>
          </li>
        ))}
      </ol>
    </>
  );
}

/** Le circuit modifiable : activation, étapes, « Enregistrer » puis aperçu et « Valider ». */
function FlowEditor({
  tracker,
  flow,
  save,
}: {
  tracker: string;
  flow: FlowView;
  save: ReturnType<typeof useApprovalFlow>['save'];
}) {
  const t = useT();
  const A = t.settings.tracker.approbation;
  const users = useUsers(true);
  const [draft, setDraft] = useState<FlowDraft>(() => flowDraftOf(flow));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const nextId = useRef(draft.steps.length + 1);

  // le formulaire repart du circuit enregistré, à chaque relecture
  useEffect(() => {
    setDraft(flowDraftOf(flow));
  }, [flow]);

  // après un déplacement, le focus suit l'étape déplacée (même bouton, ou l'autre s'il est inactif en bout de liste)
  useEffect(() => {
    if (focusId === null) return;
    document.getElementById(focusId)?.focus();
    setFocusId(null);
  }, [focusId, draft]);

  const userList = users.state.status === 'ready' ? users.state.value : [];
  const nameOf = useMemo(() => {
    const known = new Map<string, string>();
    for (const step of flow.steps)
      for (const a of step.approvers) known.set(a.subject, a.displayName);
    for (const u of userList) known.set(u.subject, u.displayName);
    return (subject: string) => known.get(subject) ?? subject;
  }, [flow, userList]);

  const body = flowBodyOf(draft);
  const unchanged = body !== null && flowUnchanged(flow, body);
  const impact = body === null ? null : flowImpactOf(flow, body);

  const setStep = (id: string, next: Partial<StepDraft>) =>
    setDraft((d) => ({ ...d, steps: d.steps.map((s) => (s.id === id ? { ...s, ...next } : s)) }));
  const move = (index: number, delta: -1 | 1, id: string) => {
    const target = index + delta;
    const last = draft.steps.length - 1;
    // en bout de liste, le bouton du même sens devient inactif : le focus passe sur l'autre
    const button = delta === -1 ? (target === 0 ? 'down' : 'up') : target === last ? 'up' : 'down';
    setDraft((d) => moveStep(d, index, delta));
    setFocusId(`ath-approval-${id}-${button}`);
  };

  const confirm = async () => {
    if (body === null) return;
    setPending(true);
    setFailure(null);
    try {
      await save(body);
      setConfirmOpen(false);
      notify({ message: A.saved(tracker) });
    } catch (error) {
      setFailure(A.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="ath-form">
      {!flow.configured ? <p className="ath-settings__muted">{A.none}</p> : null}
      <Checkbox
        isSelected={draft.enabled}
        onChange={(enabled) => setDraft((d) => ({ ...d, enabled }))}
      >
        {A.enabled}
      </Checkbox>
      <ol className="ath-approval__steps">
        {draft.steps.map((step, index) => {
          const problems = stepProblems(step);
          const available = userList.filter((u) => !step.approvers.includes(u.subject));
          return (
            <li key={step.id} className="ath-approval__step">
              <fieldset className="ath-approval__fieldset">
                <legend className="ath-approval__step-title">
                  {A.stepLegend(index + 1, draft.steps.length)}
                </legend>
                <div className="ath-settings__row2">
                  <TextField
                    label={A.name}
                    value={step.name}
                    maxLength={STEP_NAME_MAX}
                    {...(problems.includes('name') && step.name !== ''
                      ? { errorMessage: A.problems.name }
                      : {})}
                    onChange={(name) => setStep(step.id, { name })}
                  />
                  <Select
                    label={A.kind}
                    value={step.kind}
                    options={STEP_KINDS.map((k) => ({ id: k, label: A.kinds[k] }))}
                    onChange={(kind) => setStep(step.id, { kind: kind as StepDraft['kind'] })}
                  />
                </div>
                <Checkbox isSelected={step.qa} onChange={(qa) => setStep(step.id, { qa })}>
                  {A.qa}
                </Checkbox>
                {step.approvers.length > 0 ? (
                  <ul className="ath-approval__people" aria-label={A.peopleOf(index + 1)}>
                    {step.approvers.map((subject) => (
                      <li key={subject}>
                        <span>{nameOf(subject)}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={A.removePerson(nameOf(subject), index + 1)}
                          onPress={() =>
                            setStep(step.id, {
                              approvers: step.approvers.filter((s) => s !== subject),
                            })
                          }
                        >
                          {A.remove}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="ath-settings__row2 ath-settings__row2--top">
                  {users.state.status === 'error' ? (
                    <p className="ath-settings__muted">{A.usersUnreadable}</p>
                  ) : (
                    <Select
                      label={A.addPerson}
                      value=""
                      options={[
                        { id: '', label: A.choosePerson },
                        ...available.map((u) => ({
                          id: u.subject,
                          label: `${u.displayName} (${u.username})`,
                        })),
                      ]}
                      onChange={(subject) => {
                        if (subject !== '')
                          setStep(step.id, { approvers: [...step.approvers, subject] });
                      }}
                    />
                  )}
                  <TextField
                    label={A.min}
                    hint={A.minHint}
                    mono
                    inputMode="numeric"
                    value={step.minApprovals}
                    maxLength={2}
                    {...(problems.includes('min') ? { errorMessage: A.problems.min } : {})}
                    onChange={(minApprovals) => setStep(step.id, { minApprovals })}
                  />
                </div>
                {problems.includes('designee') ? (
                  <p className="ath-settings__muted">{A.problems.designee}</p>
                ) : null}
                <div className="ath-approval__step-actions">
                  <Button
                    id={`ath-approval-${step.id}-up`}
                    variant="secondary"
                    size="sm"
                    isDisabled={index === 0}
                    aria-label={A.moveUp(index + 1)}
                    onPress={() => move(index, -1, step.id)}
                  >
                    {A.up}
                  </Button>
                  <Button
                    id={`ath-approval-${step.id}-down`}
                    variant="secondary"
                    size="sm"
                    isDisabled={index === draft.steps.length - 1}
                    aria-label={A.moveDown(index + 1)}
                    onPress={() => move(index, 1, step.id)}
                  >
                    {A.down}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    isDisabled={draft.steps.length === 1}
                    aria-label={A.removeStepOf(index + 1)}
                    onPress={() =>
                      setDraft((d) => ({ ...d, steps: d.steps.filter((s) => s.id !== step.id) }))
                    }
                  >
                    {A.removeStep}
                  </Button>
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      <p className="ath-settings__muted" role="status">
        {A.position(draft.steps.map((s) => s.name.trim() || A.unnamed).join(' → '))}
      </p>
      <div className="ath-settings__buttons">
        <Button
          variant="secondary"
          isDisabled={draft.steps.length >= STEPS_MAX}
          onPress={() => {
            const id = `s${(nextId.current += 1)}`;
            setDraft((d) => ({ ...d, steps: [...d.steps, emptyStep(id)] }));
          }}
        >
          {A.addStep}
        </Button>
        <Button
          variant="primary"
          isDisabled={body === null || unchanged}
          onPress={() => {
            setFailure(null);
            setConfirmOpen(true);
          }}
        >
          {A.save}
        </Button>
        <Button variant="secondary" onPress={() => setDraft(flowDraftOf(flow))}>
          {A.reset}
        </Button>
      </div>
      <Modal
        isOpen={confirmOpen}
        onOpenChange={(next) => {
          if (!next) setConfirmOpen(false);
        }}
        size="md"
        title={A.confirmTitle(tracker)}
        closeLabel={A.cancel}
        footer={(dismiss) => (
          <>
            <Button variant="secondary" onPress={dismiss}>
              {A.cancel}
            </Button>
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={body === null}
              onPress={() => void confirm()}
            >
              {pending ? A.saving : A.confirm}
            </Button>
          </>
        )}
      >
        {impact !== null && body !== null ? (
          <ImpactPreview title={A.impact.title}>
            <p>
              {impact.created
                ? A.impact.created(tracker, impact.stepsAfter)
                : A.impact.steps(impact.stepsBefore, impact.stepsAfter)}
            </p>
            {impact.activation !== 'unchanged' ? (
              <p>{impact.activation === 'enabled' ? A.impact.enabled : A.impact.disabled}</p>
            ) : null}
            <ol className="ath-settings__impact-list">
              {body.steps.map((step, i) => (
                <li key={`${i}:${step.name}`}>
                  {A.impact.step(
                    step.name,
                    A.kinds[step.kind],
                    A.designees(step.approvers.map(nameOf), step.role !== null),
                    step.minApprovals,
                  )}
                </li>
              ))}
            </ol>
            <p>{A.impact.invalidates(tracker)}</p>
            <p className="ath-settings__impact-note">{A.impact.audit}</p>
            <p className="ath-settings__impact-note">{A.impact.clientNote}</p>
          </ImpactPreview>
        ) : null}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
