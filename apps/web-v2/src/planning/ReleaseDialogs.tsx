import { useState } from 'react';
import { api, ApiError } from '@athena/web-core';
import { Button, DatePicker, MarkdownView, Modal, Skeleton, TextField } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { bcp47 } from '../ticket/format';
import { notify } from '../shell/toasts';
import { buildReleaseInput, type ReleaseView } from './planning-model';
import { useReleaseNotes } from './use-versions';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * La modale « Créer une version » (L43) : nom, dates de début et de fin, envoyés par `POST /v1/projects/:p/releases`.
 * Réservée au responsable du projet (l'appelant ne rend le bouton que pour lui ; l'API refuse sinon).
 */
export function CreateReleaseDialog({
  project,
  open,
  onClose,
  onCreated,
}: {
  project: string;
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.planning.versions.createDialog;
  const [name, setName] = useState('');
  const [startsOn, setStartsOn] = useState<string | null>(null);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<'name' | 'dates' | 'order' | null>(null);

  const submit = async () => {
    setFailure(null);
    const { body, error } = buildReleaseInput({ name, startsOn, endsOn });
    setFieldError(error);
    if (error !== null) return;
    setPending(true);
    try {
      const created = await api<{ id: string }>(
        'POST',
        `/v1/projects/${enc(project)}/releases`,
        body,
      );
      notify({ message: D.created(body.name) });
      setName('');
      setStartsOn(null);
      setEndsOn(null);
      onClose();
      onCreated(created.id);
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
        if (!next) onClose();
        setFailure(null);
        setFieldError(null);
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
        <TextField
          label={D.name}
          value={name}
          maxLength={100}
          hint={D.nameHint}
          isInvalid={fieldError === 'name'}
          {...(fieldError === 'name' ? { errorMessage: D.errorName } : {})}
          onChange={(next) => {
            setName(next);
            if (fieldError === 'name') setFieldError(null);
          }}
        />
        <DatePicker
          label={D.startsOn}
          value={startsOn}
          locale={bcp47(locale)}
          messages={D.dates}
          isInvalid={fieldError === 'dates' || fieldError === 'order'}
          {...(fieldError === 'dates'
            ? { errorMessage: D.errorDates }
            : fieldError === 'order'
              ? { errorMessage: D.errorOrder }
              : {})}
          onChange={(next) => {
            setStartsOn(next);
            if (fieldError) setFieldError(null);
          }}
        />
        <DatePicker
          label={D.endsOn}
          value={endsOn}
          locale={bcp47(locale)}
          messages={D.dates}
          isInvalid={fieldError === 'dates' || fieldError === 'order'}
          {...(fieldError === 'dates'
            ? { errorMessage: D.errorDates }
            : fieldError === 'order'
              ? { errorMessage: D.errorOrder }
              : {})}
          onChange={(next) => {
            setEndsOn(next);
            if (fieldError) setFieldError(null);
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

/**
 * La modale « Publier » (L43) : aperçu des notes de version (`GET …/releases/:id/notes`) avant la publication
 * (`POST …/releases/:id/publish`), réservée au responsable du projet. Un refus de l'API (409 : approbation
 * requise, version déjà publiée) s'affiche dans la modale.
 */
export function PublishReleaseDialog({
  project,
  release,
  open,
  onClose,
  onPublished,
}: {
  project: string;
  release: ReleaseView;
  open: boolean;
  onClose: () => void;
  onPublished: () => void;
}) {
  const t = useT();
  const D = t.planning.versions.publishDialog;
  const V = t.planning.versions;
  const notes = useReleaseNotes(project, open ? release.id : null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    setFailure(null);
    setPending(true);
    try {
      await api('POST', `/v1/projects/${enc(project)}/releases/${enc(release.id)}/publish`);
      notify({ message: V.detail.publishDone(release.name) });
      onClose();
      onPublished();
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
        if (!next) onClose();
        setFailure(null);
      }}
      size="md"
      title={D.title(release.name)}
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
      <div className="ath-planning__publish-preview">
        {notes.state.status === 'loading' ? (
          <Skeleton label={D.notesLoading} lines={4} />
        ) : notes.state.status !== 'ready' ? (
          <p role="alert">{V.detail.notes.loadError}</p>
        ) : (
          <MarkdownView source={notes.state.value} headingLevel={4} />
        )}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
