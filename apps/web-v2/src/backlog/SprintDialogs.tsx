import { useMemo, useState } from 'react';
import { api, ApiError } from '@athena/web-core';
import { Button, DatePicker, Modal, Select, TextArea, TextField } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { bcp47, formatDay } from '../ticket/format';
import { notify } from '../shell/toasts';
import { buildSprintInput, closeBodyOf, plannedSprintsOf, type SprintRow } from './backlog-model';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * La modale « Créer un sprint » (L42) : nom, objectif facultatif, dates de début et de fin, envoyés par
 * `POST /v1/projects/:p/sprints`. Réservée au responsable du projet (l'appelant ne rend le bouton que pour lui ; l'API refuse sinon).
 */
export function CreateSprintDialog({
  project,
  open,
  onClose,
  onCreated,
}: {
  project: string;
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.backlog.createDialog;
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startsOn, setStartsOn] = useState<string | null>(null);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<'name' | 'dates' | 'order' | null>(null);

  const submit = async () => {
    setFailure(null);
    const { body, error } = buildSprintInput({ name, goal, startsOn, endsOn });
    setFieldError(error);
    if (error !== null) return;
    setPending(true);
    try {
      await api('POST', `/v1/projects/${enc(project)}/sprints`, body);
      notify({ message: D.created(body.name) });
      setName('');
      setGoal('');
      setStartsOn(null);
      setEndsOn(null);
      onClose();
      onCreated();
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
          maxLength={200}
          hint={D.nameHint}
          isInvalid={fieldError === 'name'}
          {...(fieldError === 'name' ? { errorMessage: D.errorName } : {})}
          onChange={(next) => {
            setName(next);
            if (fieldError === 'name') setFieldError(null);
          }}
        />
        <TextArea label={D.goal} value={goal} maxLength={1000} onChange={setGoal} />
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
        {failure ? (
          <p role="alert" className="ath-form__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * La modale « Clôturer le sprint » (L42) : choisit, parmi les sprints planifiés du projet, celui qui reçoit les tickets
 * non terminés (`POST …/sprints/:id/close { moveTo }`), ou le retour au backlog. Réservée au responsable du projet.
 */
export function CloseSprintDialog({
  project,
  sprint,
  sprints,
  open,
  onClose,
  onClosed,
}: {
  project: string;
  sprint: SprintRow;
  sprints: readonly SprintRow[];
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.backlog.closeDialog;
  const [moveTo, setMoveTo] = useState<string>('backlog');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const options = useMemo(() => {
    const planned = plannedSprintsOf(sprints).filter((s) => s.id !== sprint.id);
    return [
      { id: 'backlog', label: D.backlogOption },
      ...planned.map((s) => ({
        id: s.id,
        label: `${s.name} (${s.startsOn ? formatDay(s.startsOn, locale) : ''}${s.endsOn ? ` – ${formatDay(s.endsOn, locale)}` : ''})`,
      })),
    ];
  }, [sprints, sprint.id, D.backlogOption, locale]);

  const submit = async () => {
    setPending(true);
    setFailure(null);
    try {
      const raw = await api<unknown>(
        'POST',
        `/v1/projects/${enc(project)}/sprints/${enc(sprint.id)}/close`,
        closeBodyOf(moveTo === 'backlog' ? null : moveTo),
      );
      const returned = Array.isArray((raw as { returned?: unknown[] }).returned)
        ? ((raw as { returned: unknown[] }).returned as unknown[]).length
        : 0;
      notify({ message: t.backlog.sprints.closeDone(sprint.name, returned) });
      onClose();
      onClosed();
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
      title={D.title(sprint.name)}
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
        <Select
          label={D.moveTo}
          options={options}
          value={moveTo}
          onChange={(id) => setMoveTo(String(id))}
        />
        {failure ? (
          <p role="alert" className="ath-form__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
