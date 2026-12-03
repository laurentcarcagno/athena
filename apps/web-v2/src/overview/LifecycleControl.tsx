import { useState } from 'react';
import { Button, Modal, Select, TextArea } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { relativeTime } from '../ticket/format';
import { notify } from '../shell/toasts';
import { ImpactPreview } from '../settings/StatutsView';
import { readableOf } from '../settings/use-settings';
import { useLifecycle, useLifecycleTransition } from '../settings/use-project-general';
import {
  LIFECYCLE_REASON_MAX,
  transitionBodyOf,
  type LifecycleView,
} from '../settings/project-general-model';
import '../settings/settings.css';

/**
 * L'état du cycle de vie du projet dans l'en-tête de la vue d'ensemble (lot L75, phase L) : l'état courant
 * (`GET /v1/projects/:p/lifecycle`) et, pour qui a une transition permise, « Changer l'état » : état cible, motif
 * (obligatoire vers un état d'annulation), aperçu avant « Valider », `POST …/lifecycle/transition`.
 */
export function LifecycleControl({ project }: { project: string }) {
  const t = useT();
  const L = t.overview.lifecycle;
  const lifecycle = useLifecycle(project);
  const [open, setOpen] = useState(false);
  const view = lifecycle.state.status === 'ready' ? lifecycle.state.value : null;
  if (view === null) return null;
  const permitted = view.next.filter((n) => n.permitted);
  return (
    <span className="ath-overview__lifecycle">
      <span>{L.state(view.state.name)}</span>
      {permitted.length > 0 ? (
        <Button variant="secondary" size="sm" onPress={() => setOpen(true)}>
          {L.change}
        </Button>
      ) : null}
      {open ? (
        <TransitionDialog
          project={project}
          view={view}
          onClose={() => setOpen(false)}
          reload={lifecycle.reload}
        />
      ) : null}
    </span>
  );
}

function TransitionDialog({
  project,
  view,
  onClose,
  reload,
}: {
  project: string;
  view: LifecycleView;
  onClose: () => void;
  reload: () => void;
}) {
  const t = useT();
  const L = t.overview.lifecycle;
  const locale = useLocale();
  const transition = useLifecycleTransition(project, reload);
  const permitted = view.next.filter((n) => n.permitted);
  const [to, setTo] = useState(permitted[0]?.to ?? '');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const target = permitted.find((n) => n.to === to) ?? null;
  const body = transitionBodyOf(view, to, reason);
  const last = view.history.at(-1) ?? null;

  const confirm = async () => {
    if (body === null || target === null) return;
    setPending(true);
    setFailure(null);
    try {
      await transition(body);
      onClose();
      notify({ message: L.done(project, target.name) });
    } catch (error) {
      setFailure(L.failed(readableOf(error)));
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
      title={L.title(project)}
      closeLabel={L.cancel}
      footer={(dismiss) => (
        <>
          <Button variant="secondary" onPress={dismiss}>
            {L.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void confirm()}
          >
            {pending ? L.saving : L.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <Select
          label={L.target}
          value={to}
          options={permitted.map((n) => ({ id: n.to, label: n.name }))}
          onChange={setTo}
        />
        <TextArea
          label={target?.reasonRequired ? L.reasonRequired : L.reason}
          rows={3}
          value={reason}
          maxLength={LIFECYCLE_REASON_MAX}
          {...(target?.reasonRequired && reason.trim() === '' ? { hint: L.reasonHint } : {})}
          onChange={setReason}
        />
        <ImpactPreview title={L.impact.title}>
          {target === null ? (
            <p className="ath-settings__impact-note">{L.impact.pending}</p>
          ) : (
            <>
              <p>{L.impact.move(project, view.state.name, target.name)}</p>
              {target.reasonRequired ? <p>{L.impact.cancelled}</p> : null}
              <p className="ath-settings__impact-note">{L.impact.history}</p>
              {last !== null ? (
                <p className="ath-settings__impact-note">
                  {L.impact.last(relativeTime(last.at, locale, Date.now(), L.impact.justNow))}
                </p>
              ) : null}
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
