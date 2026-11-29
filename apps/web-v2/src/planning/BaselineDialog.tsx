import { useState } from 'react';
import { api, ApiError } from '@athena/web-core';
import { Button, Modal, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { baselineBodyOf } from './planning-model';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * La modale « Figer une baseline » (L46) : fige le planning calculé du projet sous un nom
 * (`POST /v1/projects/:p/baselines`, réservé au responsable du projet — l'appelant ne rend le bouton que pour lui).
 * La baseline créée rejoint le sélecteur du Gantt (`?baseline=<nom>`) via `onCreated`. Sans historique GitLab
 * configuré, le serveur répond 503 : son message est repris dans la modale ; un nom déjà pris (409) aussi.
 */
export function BaselineDialog({
  project,
  open,
  onClose,
  onCreated,
}: {
  project: string;
  open: boolean;
  onClose: () => void;
  onCreated: (name: string) => void;
}) {
  const t = useT();
  const D = t.planning.freeze;
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const body = baselineBodyOf(name);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('POST', `/v1/projects/${enc(project)}/baselines`, body);
      notify({ message: D.created(body.name) });
      setName('');
      onClose();
      onCreated(body.name);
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
      size="sm"
      title={D.title}
      description={D.description}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.creating : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={D.name}
          value={name}
          maxLength={61}
          hint={D.nameHint}
          autoFocus
          onChange={(next) => {
            setName(next);
            if (failure !== null) setFailure(null);
          }}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
