import { useId, useRef, useState, type FormEvent } from 'react';
import { Button, DatePicker, Modal, TextField } from '@athena/ui-v2';
import {
  api,
  errorMessage,
  formatDuration,
  parseDuration,
  MAX_DAY_MINUTES,
} from '@athena/web-core';
import { useLocale, useT } from '../../i18n';
import { notify } from '../toasts';
import { clearTimer, localDay, readTimer, type StoredTimer } from './timer-store';
import { notifyWorklogChanged } from './worklog-signal';

/**
 * « Terminer le chronomètre » : la durée écoulée, le jour et un commentaire, puis `Worklog_add` (temps passé, en minutes entières, un
 * ticket, un jour). Fermer la fenêtre garde le chronomètre ; seuls « Enregistrer » et « Abandonner » le retirent. Un échec de
 * l'enregistrement le garde aussi : le temps n'est jamais perdu en silence.
 */
export interface StopTimerDialogProps {
  user: string;
  timer: StoredTimer;
  /** Durée écoulée à l'ouverture, en millisecondes. */
  elapsedMs: number;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/** Minutes à enregistrer pour une durée écoulée : arrondie à la minute au-dessus, au moins une. */
export const minutesOf = (elapsedMs: number): number =>
  Math.min(MAX_DAY_MINUTES, Math.max(1, Math.ceil(elapsedMs / 60_000)));

export function StopTimerDialog({
  user,
  timer,
  elapsedMs,
  isOpen,
  onOpenChange,
}: StopTimerDialogProps) {
  const t = useT().shell.bar.timer;
  const formId = useId();
  const [pending, setPending] = useState(false);
  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="sm"
      title={t.dialog.title}
      description={t.dialog.description(timer.ticket)}
      closeLabel={t.dialog.close}
      footer={(close) => (
        <>
          <Button
            variant="secondary"
            isDisabled={pending}
            onPress={() => {
              clearTimer(user);
              notify({ message: t.abandoned });
              close();
            }}
          >
            {t.dialog.abandon}
          </Button>
          <Button variant="primary" type="submit" form={formId} isDisabled={pending}>
            {t.dialog.save}
          </Button>
        </>
      )}
    >
      {(close) => (
        <StopForm
          id={formId}
          user={user}
          timer={timer}
          elapsedMs={elapsedMs}
          onPending={setPending}
          onDone={close}
        />
      )}
    </Modal>
  );
}

function StopForm({
  id,
  user,
  timer,
  elapsedMs,
  onPending,
  onDone,
}: {
  id: string;
  user: string;
  timer: StoredTimer;
  elapsedMs: number;
  onPending: (pending: boolean) => void;
  onDone: () => void;
}) {
  const t = useT().shell.bar.timer;
  const locale = useLocale();
  const [duration, setDuration] = useState(() => formatDuration(minutesOf(elapsedMs)));
  const [day, setDay] = useState<string | null>(timer.day);
  const [comment, setComment] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Un envoi à la fois : pendant qu'il court, ni un second appui ni `Entrée` dans un champ n'en lancent un autre.
  const sending = useRef(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    const minutes = parseDuration(duration);
    if (minutes === null || minutes < 1 || minutes > MAX_DAY_MINUTES || !day) {
      setInvalid(minutes === null || minutes < 1 || minutes > MAX_DAY_MINUTES);
      return;
    }
    setInvalid(false);
    setFailure(null);
    // Le chronomètre a pu être terminé ou remplacé dans un autre onglet depuis l'ouverture de la fenêtre : on le relit avant d'écrire.
    const current = readTimer(user);
    if (!current) {
      // Terminé ou abandonné dans un autre onglet : rien n'est écrit, et la personne en est prévenue.
      notify({ message: t.gone });
      onDone();
      return;
    }
    if (
      current.project !== timer.project ||
      current.ticket !== timer.ticket ||
      current.state.startedAt !== timer.state.startedAt
    ) {
      setFailure(t.changed);
      return;
    }
    sending.current = true;
    onPending(true);
    try {
      await api(
        'POST',
        `/v1/projects/${encodeURIComponent(timer.project)}/artifacts/${encodeURIComponent(timer.ticket)}/worklog`,
        { day, minutes, comment: comment.trim() },
      );
      clearTimer(user);
      // le temps passé du ticket change : la fiche ouverte sur ce ticket le relit (onglet Temps, bloc Temps)
      notifyWorklogChanged({ project: timer.project, ticket: timer.ticket });
      notify({ message: t.saved(formatDuration(minutes), timer.ticket) });
      onDone();
    } catch (error) {
      // L'API dit pourquoi (ticket fermé, jour refusé) ; sinon le message général. Le chronomètre reste.
      setFailure(`${t.failed} ${errorMessage(error)}`);
    } finally {
      sending.current = false;
      onPending(false);
    }
  };

  return (
    <form id={id} className="ath-form" onSubmit={(event) => void submit(event)} noValidate>
      <TextField
        label={t.dialog.duration}
        hint={t.dialog.durationHint}
        value={duration}
        onChange={setDuration}
        autoFocus
        {...(invalid ? { errorMessage: t.dialog.durationInvalid } : {})}
      />
      <DatePicker
        label={t.dialog.day}
        value={day}
        onChange={setDay}
        max={localDay(Date.now())}
        locale={locale === 'fr' ? 'fr-FR' : 'en-GB'}
        messages={t.dialog.dateMessages}
      />
      <TextField label={t.dialog.comment} value={comment} onChange={setComment} />
      {failure ? (
        <p role="alert" className="ath-form__error">
          {failure}
        </p>
      ) : null}
    </form>
  );
}
