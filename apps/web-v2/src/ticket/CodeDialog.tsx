import { useEffect, useRef, useState } from 'react';
import { Button, Modal, Select } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { BRANCH_TYPES, type BranchType, type CodeRepo } from './code-model';

const enc = encodeURIComponent;

/**
 * « Créer une branche » (`Integrations_createBranch`) et « Créer une merge request » (`Integrations_createMergeRequest`) depuis le ticket.
 * Le serveur choisit le dépôt quand le projet n'en a qu'un ; avec plusieurs, la fenêtre le demande (le serveur refuse sinon). La merge
 * request s'ouvre en brouillon, vers la branche par défaut du dépôt : la fenêtre ne demande que le dépôt. Le serveur dit pourquoi un refus
 * (GitLab non relié, branche existante, droits) : la fenêtre le répète et reste ouverte.
 */
export type CodeAction = { kind: 'branch' } | { kind: 'mr'; branch: string };

export interface CodeDialogProps {
  /** `null` : fermée. */
  action: CodeAction | null;
  onClose: () => void;
  project: string;
  ticket: string;
  repos: readonly CodeRepo[];
  /** Le type de branche proposé d'abord (selon le type du tracker). */
  defaultType: BranchType;
  /** La branche ou la merge request est créée : la fiche relit le code. */
  onDone: () => void;
}

export function CodeDialog({
  action,
  onClose,
  project,
  ticket,
  repos,
  defaultType,
  onDone,
}: CodeDialogProps) {
  const t = useT().ticket;
  const D = t.branchDialog;
  const [type, setType] = useState<BranchType>(defaultType);
  const [repo, setRepo] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);

  // La fenêtre repart de zéro à chaque ouverture.
  const open = action !== null;
  useEffect(() => {
    if (!open) return;
    setType(defaultType);
    setRepo(repos[0]?.path ?? '');
    setFailure(null);
    setPending(false);
    sending.current = false;
  }, [open, defaultType, repos]);

  const submit = async () => {
    if (sending.current || action === null) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    const base = `/v1/projects/${enc(project)}/artifacts/${enc(ticket)}`;
    const target = repos.length > 1 && repo !== '' ? { repo } : {};
    try {
      if (action.kind === 'branch') {
        const created = await api<{ branch?: string }>('POST', `${base}/branch`, {
          type,
          ...target,
        });
        notify({ message: D.created(created.branch ?? ticket) });
      } else {
        const created = await api<{ iid?: number | string }>('POST', `${base}/merge-request`, {
          branch: action.branch,
          ...target,
        });
        notify({ message: t.mrDialog.created(String(created.iid ?? ''), action.branch) });
      }
      onDone();
      onClose();
    } catch (error) {
      const message = error instanceof ApiError ? error.readable : errorMessage(error);
      setFailure(action.kind === 'branch' ? D.failed(message) : t.mrDialog.failed(message));
      sending.current = false;
      setPending(false);
    }
  };

  const mr = action?.kind === 'mr';
  return (
    <Modal
      isOpen={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      size="sm"
      title={mr ? t.codeTab.newMrLabel(action.branch) : D.title(ticket)}
      description={mr ? t.mrDialog.description : D.description}
      closeLabel={D.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.creating : mr ? t.codeTab.newMr : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-ticket__link-form">
        {mr ? null : (
          <Select
            label={D.type}
            options={BRANCH_TYPES.map((id) => ({ id, label: D.types[id] }))}
            value={type}
            onChange={(id) => setType(id as BranchType)}
          />
        )}
        {repos.length > 1 ? (
          <Select
            label={D.repo}
            options={repos.map((r) => ({ id: r.path, label: r.path }))}
            value={repo}
            onChange={setRepo}
          />
        ) : null}
        {failure ? (
          <p role="alert" className="ath-ticket__field-error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
