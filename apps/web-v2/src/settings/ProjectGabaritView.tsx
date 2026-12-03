import { useState } from 'react';
import { Button, DatePicker, ErrorState, KeyChip, Modal, Skeleton } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { bcp47, formatDay } from '../ticket/format';
import { notify } from '../shell/toasts';
import { ImpactPreview } from './StatutsView';
import { readableOf } from './use-settings';
import { usePhaseDatesWrite, useTemplatePhases } from './use-project-general';
import {
  phaseChangesOf,
  phaseDatesBodyOf,
  phaseDraftOf,
  type PhaseDatesDraft,
  type PhaseView,
} from './project-general-model';
import './project-general.css';

/**
 * La section Gabarit de `/p/:p/parametres/gabarit` (lot L75, phase L) : le gabarit du projet et sa version, puis ses
 * phases avec leurs dates (`GET /v1/projects/:p/template`) — début et fin prévus, revue prévue, revue tenue, décision.
 * Le chef du projet et l'administrateur modifient les dates prévues d'une phase (`PUT …/template/phases/:phase`),
 * aperçu avant « Valider ». Les dates d'un projet sans version épinglée ne se modifient pas (l'API le refuse).
 */
export function ProjectGabaritView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const G = t.settings.gabarit;
  const locale = useLocale();
  const phases = useTemplatePhases(project);
  const save = usePhaseDatesWrite(project, phases.reload);
  const [editing, setEditing] = useState<PhaseView | null>(null);
  const day = (value: string | null) => (value === null ? G.empty : formatDay(value, locale));
  const view = phases.state.status === 'ready' ? phases.state.value : null;
  const editable = canWrite && view !== null && view.version !== null;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-gabarit-title">
      <h2 className="ath-settings__section-title" id="ath-settings-gabarit-title">
        {G.title}
      </h2>
      {phases.state.status === 'loading' ? (
        <Skeleton label={G.loading} lines={4} />
      ) : phases.state.status === 'error' ? (
        <ErrorState
          title={G.loadError.title}
          message={phases.state.message}
          retry={{ label: G.loadError.retry, onPress: phases.reload }}
          headingLevel={3}
        />
      ) : view === null || view.templateKey === null ? (
        <p className="ath-settings__empty">{G.none(project)}</p>
      ) : (
        <>
          <p className="ath-page__lead">
            {G.intro(view.templateKey, view.version)} {view.version === null ? G.noVersion : null}
          </p>
          {view.phases.length === 0 ? (
            <p className="ath-settings__empty">{G.noPhase}</p>
          ) : (
            <div className="ath-project-phases">
              <table>
                <caption>{G.table.caption(project)}</caption>
                <thead>
                  <tr>
                    <th scope="col">{G.table.phase}</th>
                    <th scope="col">{G.table.start}</th>
                    <th scope="col">{G.table.end}</th>
                    <th scope="col">{G.table.review}</th>
                    <th scope="col">{G.table.held}</th>
                    <th scope="col">{G.table.decision}</th>
                    {editable ? <th scope="col">{G.table.actions}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {view.phases.map((phase) => (
                    <tr key={phase.key}>
                      <th scope="row">
                        <span className="ath-project-phases__name">
                          <KeyChip variant="plain" size="sm">
                            {phase.key}
                          </KeyChip>
                          <span>{phase.name}</span>
                          {phase.key === view.phase ? (
                            <span className="ath-project-phases__current">{G.current}</span>
                          ) : null}
                          {phase.offTemplate ? (
                            <span className="ath-project-phases__current">{G.offTemplate}</span>
                          ) : null}
                        </span>
                      </th>
                      <td>{day(phase.plannedStart)}</td>
                      <td>{day(phase.plannedEnd)}</td>
                      <td>{phase.review === '' ? G.empty : day(phase.reviewPlannedOn)}</td>
                      <td>{day(phase.reviewHeldOn)}</td>
                      <td>
                        {phase.decision === null
                          ? G.empty
                          : (G.decisions[phase.decision as keyof typeof G.decisions] ??
                            phase.decision)}
                      </td>
                      {editable ? (
                        <td>
                          {phase.offTemplate ? null : (
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={G.editOf(phase.name)}
                              onPress={() => setEditing(phase)}
                            >
                              {G.edit}
                            </Button>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {editing !== null ? (
        <PhaseDatesDialog
          phase={editing}
          onClose={() => setEditing(null)}
          save={save}
          day={day}
          locale={bcp47(locale)}
        />
      ) : null}
    </section>
  );
}

/** Les dates prévues d'une phase, aperçu avant « Valider ». */
function PhaseDatesDialog({
  phase,
  onClose,
  save,
  day,
  locale,
}: {
  phase: PhaseView;
  onClose: () => void;
  save: (phase: string, body: Partial<PhaseDatesDraft>) => Promise<void>;
  day: (value: string | null) => string;
  locale: string;
}) {
  const t = useT();
  const G = t.settings.gabarit;
  const [draft, setDraft] = useState<PhaseDatesDraft>(phaseDraftOf(phase));
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const body = phaseDatesBodyOf(phase, draft);
  const order = draft.plannedStart && draft.plannedEnd && draft.plannedEnd < draft.plannedStart;
  const changes = body === null ? [] : phaseChangesOf(phase, body);

  const confirm = async () => {
    if (body === null) return;
    setPending(true);
    setFailure(null);
    try {
      await save(phase.key, body);
      onClose();
      notify({ message: G.saved(phase.name) });
    } catch (error) {
      setFailure(G.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="md"
      title={G.dialogTitle(phase.name)}
      closeLabel={G.cancel}
      footer={(dismiss) => (
        <>
          <Button variant="secondary" onPress={dismiss}>
            {G.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void confirm()}
          >
            {pending ? G.saving : G.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <div className="ath-settings__row2">
          <DatePicker
            label={G.table.start}
            value={draft.plannedStart}
            locale={locale}
            messages={G.dates}
            onChange={(plannedStart) => setDraft((d) => ({ ...d, plannedStart }))}
          />
          <DatePicker
            label={G.table.end}
            value={draft.plannedEnd}
            locale={locale}
            messages={G.dates}
            {...(order ? { errorMessage: G.order } : {})}
            onChange={(plannedEnd) => setDraft((d) => ({ ...d, plannedEnd }))}
          />
        </div>
        {phase.review !== '' ? (
          <DatePicker
            label={G.table.review}
            value={draft.reviewPlannedOn}
            locale={locale}
            messages={G.dates}
            onChange={(reviewPlannedOn) => setDraft((d) => ({ ...d, reviewPlannedOn }))}
          />
        ) : null}
        <ImpactPreview title={G.impact.title}>
          {changes.length === 0 ? (
            <p className="ath-settings__impact-note">{G.impact.pending}</p>
          ) : (
            <>
              <ul className="ath-settings__impact-list">
                {changes.map((change) => (
                  <li key={change.field}>
                    {G.impact.change(
                      G.impact.fields[change.field],
                      day(change.from),
                      day(change.to),
                    )}
                  </li>
                ))}
              </ul>
              {changes.some((c) => c.historized) ? (
                <p className="ath-settings__impact-note">{G.impact.history}</p>
              ) : null}
              <p className="ath-settings__impact-note">{G.impact.clientNote}</p>
            </>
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
