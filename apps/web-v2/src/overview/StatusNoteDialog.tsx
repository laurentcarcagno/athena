import { useState } from 'react';
import { api, ApiError } from '@athena/web-core';
import { Button, Modal, Select, TextArea } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { NOTE_LEVELS, type NoteLevel, type StatusNoteInput } from './overview-model';

const enc = encodeURIComponent;

const AXES = ['schedule', 'scope', 'risk', 'resources', 'cost'] as const;
type Axis = (typeof AXES)[number];

/**
 * La modale « Écrire une note de statut » (L41) : les trois axes obligatoires (délai, périmètre, risque), les deux
 * facultatifs (ressources, coût) et un commentaire, envoyés par `POST /v1/projects/:p/status-notes`. Réservée au chef du
 * projet et à l'administrateur (l'appelant ne rend le bouton que pour ces rôles ; l'API refuse sinon).
 */
export function StatusNoteDialog({
  project,
  open,
  onClose,
  onWritten,
}: {
  project: string;
  open: boolean;
  onClose: () => void;
  onWritten: () => void;
}) {
  const t = useT();
  const D = t.overview.note.dialog;
  const O = t.overview.note;
  const [levels, setLevels] = useState<Record<Axis, NoteLevel | null>>({
    schedule: 'ok',
    scope: 'ok',
    risk: 'ok',
    resources: null,
    cost: null,
  });
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const options = NOTE_LEVELS.map((level) => ({ id: level, label: O.levels[level] }));

  const submit = async () => {
    setPending(true);
    setFailure(null);
    const body: StatusNoteInput = {
      schedule: levels.schedule ?? 'ok',
      scope: levels.scope ?? 'ok',
      risk: levels.risk ?? 'ok',
      resources: levels.resources,
      cost: levels.cost,
      comment: comment.trim(),
    };
    try {
      await api('POST', `/v1/projects/${enc(project)}/status-notes`, body);
      notify({ message: O.written });
      setComment('');
      setLevels({ schedule: 'ok', scope: 'ok', risk: 'ok', resources: null, cost: null });
      onClose();
      onWritten();
    } catch (error) {
      setFailure(
        O.writeFailed(
          error instanceof ApiError
            ? error.readable
            : error instanceof Error
              ? error.message
              : String(error),
        ),
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
        setFailure(null);
      }}
      size="md"
      title={D.title}
      description={D.description}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.submitting : D.submit}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        {AXES.map((axis) => (
          <Select
            key={axis}
            label={O.axes[axis]}
            options={options}
            value={levels[axis]}
            {...(axis === 'resources' || axis === 'cost' ? { placeholder: D.notSet } : {})}
            onChange={(id) =>
              setLevels((l) => ({
                ...l,
                [axis]: NOTE_LEVELS.includes(id as NoteLevel) ? (id as NoteLevel) : null,
              }))
            }
          />
        ))}
        <TextArea label={D.comment} value={comment} maxLength={2000} onChange={setComment} />
        {failure ? (
          <p role="alert" className="ath-form__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
