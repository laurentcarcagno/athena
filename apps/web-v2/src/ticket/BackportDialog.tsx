import { useEffect, useRef, useState } from 'react';
import { Button, Modal, TextArea } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { BACKPORT_MAX, backportInput } from './code-model';

const enc = encodeURIComponent;

/**
 * « Rétroporter… » (`Integrations_planBackports`) : les branches de maintenance où le ticket doit aussi arriver. On tape la version
 * (`1.2` devient `release/1.2`) ; chaque branche est contrôlée comme le fait le serveur, et une erreur est nommée avant l'envoi.
 * Le suivi (en attente, fait) et l'annulation sont dans l'onglet Code.
 */
export interface BackportDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  project: string;
  ticket: string;
  /** Les rétroportages sont planifiés : la fiche relit le code. */
  onDone: () => void;
}

export function BackportDialog({
  isOpen,
  onOpenChange,
  project,
  ticket,
  onDone,
}: BackportDialogProps) {
  const t = useT().ticket;
  const D = t.backportDialog;
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setText('');
    setProblem(null);
    setFailure(null);
    setPending(false);
    sending.current = false;
  }, [isOpen]);

  const submit = async () => {
    if (sending.current) return;
    const input = backportInput(text);
    if (!input.ok) {
      setProblem(
        input.reason === 'empty'
          ? D.empty
          : input.reason === 'many'
            ? D.many(BACKPORT_MAX)
            : D.invalid(input.invalid.join(', ')),
      );
      return;
    }
    sending.current = true;
    setProblem(null);
    setFailure(null);
    setPending(true);
    try {
      await api('POST', `/v1/projects/${enc(project)}/artifacts/${enc(ticket)}/backports`, {
        branches: input.branches,
      });
      notify({ message: D.planned(input.branches.length) });
      onDone();
      onOpenChange(false);
    } catch (error) {
      setFailure(D.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="sm"
      title={D.title(ticket)}
      description={D.description}
      closeLabel={D.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.planning : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-ticket__link-form">
        <TextArea
          label={D.branches}
          hint={D.hint}
          value={text}
          onChange={(next) => {
            setText(next);
            setProblem(null);
          }}
          rows={3}
          mono
          autoFocus
          {...(problem ? { errorMessage: problem } : {})}
        />
        {failure ? (
          <p role="alert" className="ath-ticket__field-error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
