import { useState, type FormEvent } from 'react';
import { ApiError, errorMessage } from '@athena/web-core';
import { Button, Modal, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { syncSource, writebackSource } from './use-documents';

/**
 * Les actions d'administration d'une source documentaire (« Synchroniser la source… », « Réécrire dans la source…»),
 * rendues seulement pour un administrateur : les deux points d'écriture de l'API (`POST …/docs/:source/sync` et
 * `…/writeback`) sont réservés au rôle `athena-admin` (« selon les droits »). La synchronisation récupère et indexe les
 * fichiers `.sdoc` d'un dépôt GitLab ; la réécriture (writeback) reporte les liens saisis dans Athena par une merge
 * request, jamais une écriture directe.
 */
export function SourceActions({
  project,
  source,
  onDone,
}: {
  project: string;
  source: string;
  /** Appelé après une action réussie (l'écran relit ses données). */
  onDone: () => void;
}) {
  const t = useT().docs;
  const [dialog, setDialog] = useState<'sync' | 'writeback' | null>(null);
  return (
    <div className="ath-docs__source-actions">
      <Button variant="ghost" size="sm" onPress={() => setDialog('sync')}>
        {t.source.sync}
      </Button>
      <Button variant="ghost" size="sm" onPress={() => setDialog('writeback')}>
        {t.source.writeback}
      </Button>
      {dialog === 'sync' ? (
        <SourceDialog
          kind="sync"
          project={project}
          source={source}
          onClose={() => setDialog(null)}
          onDone={onDone}
        />
      ) : dialog === 'writeback' ? (
        <SourceDialog
          kind="writeback"
          project={project}
          source={source}
          onClose={() => setDialog(null)}
          onDone={onDone}
        />
      ) : null}
    </div>
  );
}

function SourceDialog({
  kind,
  project,
  source,
  onClose,
  onDone,
}: {
  kind: 'sync' | 'writeback';
  project: string;
  source: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT().docs;
  const sync = t.syncDialog;
  const wb = t.writebackDialog;
  const d = kind === 'sync' ? sync : wb;
  const [repo, setRepo] = useState('');
  const [ref, setRef] = useState('main');
  const [path, setPath] = useState('');
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; mrUrl: string | null } | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (running || repo.trim() === '') return;
    setRunning(true);
    setFailure(null);
    const input = {
      repo: repo.trim(),
      ref: ref.trim() || 'main',
      ...(kind === 'sync' && path.trim() !== '' ? { path: path.trim() } : {}),
    };
    const call =
      kind === 'sync'
        ? syncSource(project, source, input).then((r) => ({
            message: sync.done(r.files ?? r.nodes, r.nodes, r.sha ?? null),
            mrUrl: null as string | null,
          }))
        : writebackSource(project, source, input).then((r) =>
            r.mergeRequest === null
              ? { message: wb.doneNone, mrUrl: null as string | null }
              : {
                  message: wb.done(r.mergeRequest.iid, r.updatedNodes),
                  mrUrl: r.mergeRequest.webUrl,
                },
          );
    call
      .then((outcome) => {
        setResult(outcome);
        notify({ message: outcome.message });
        onDone();
      })
      .catch((error: unknown) => {
        const message = error instanceof ApiError ? error.readable : errorMessage(error);
        setFailure(d.failed(message));
      })
      .finally(() => setRunning(false));
  };

  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="sm"
      title={d.title(source)}
      description={d.description}
      closeLabel={d.close}
      footer={
        result !== null ? (
          <Button variant="primary" onPress={onClose}>
            {d.close}
          </Button>
        ) : (
          <>
            <Button variant="ghost" onPress={onClose} isDisabled={running}>
              {d.cancel}
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="ath-docs-source-form"
              isDisabled={running || repo.trim() === ''}
            >
              {running ? d.running : d.submit}
            </Button>
          </>
        )
      }
    >
      {result !== null ? (
        <div className="ath-docs__dialog-result" role="status">
          <p>{result.message}</p>
          {result.mrUrl !== null ? (
            <p>
              <a
                className="ath-docs__link"
                href={result.mrUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {result.mrUrl}
              </a>
            </p>
          ) : null}
        </div>
      ) : (
        <form id="ath-docs-source-form" className="ath-docs__form" onSubmit={(e) => void submit(e)}>
          <TextField
            label={d.repo}
            placeholder={d.repoPlaceholder}
            value={repo}
            onChange={setRepo}
            isRequired
            autoFocus
            mono
          />
          <TextField label={d.ref} value={ref} onChange={setRef} mono />
          {kind === 'sync' ? (
            <TextField
              label={sync.path}
              placeholder={sync.pathPlaceholder}
              value={path}
              onChange={setPath}
              mono
            />
          ) : null}
          {failure !== null ? (
            <p className="ath-docs__dialog-error" role="alert">
              {failure}
            </p>
          ) : null}
        </form>
      )}
    </Modal>
  );
}
