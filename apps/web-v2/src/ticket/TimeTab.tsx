import { useEffect, useId, useRef, useState, type FormEvent, type MutableRefObject } from 'react';
import { Button, DatePicker, Modal, Skeleton, TextField } from '@athena/ui-v2';
import { elapsedAt } from '@athena/ui-v2';
import {
  ApiError,
  MAX_DAY_MINUTES,
  api,
  errorMessage,
  formatDuration,
  parseDuration,
} from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { StopTimerDialog } from '../shell/bar/StopTimerDialog';
import { localDay, useStoredTimer } from '../shell/bar/timer-store';
import { notifyWorklogChanged } from '../shell/bar/worklog-signal';
import { notify } from '../shell/toasts';
import { bcp47, formatDay } from './format';
import { canRemoveEntry, totalsByPerson, type WorklogEntry } from './time-model';
import type { TicketTime } from './use-ticket-time';

const enc = encodeURIComponent;

/**
 * Une demande de focus sur le champ « Durée » (touche `H`, « Saisir du temps ») : `token` change à chaque demande, `handled` garde la
 * dernière traitée. L'onglet peut ne pas être monté quand la touche est pressée : il traite la demande à son montage, une seule fois.
 */
export interface FocusRequest {
  token: number;
  handled: MutableRefObject<number>;
}

/**
 * L'onglet Temps d'un ticket : le chronomètre (démarrer ici, terminer et enregistrer), la saisie de temps (une durée, un jour, un
 * commentaire : `Worklog_add`), puis le temps passé, saisie par saisie et par personne (`Worklog_forTicket`). On supprime ses propres
 * saisies, l'administration toutes (règle du serveur). La saisie du temps n'écrit pas le ticket : elle reste permise quand une autre
 * personne tient le verrou d'édition.
 *
 * Le chronomètre est celui de la barre haute (un seul à la fois, gardé dans le navigateur) : l'onglet le démarre et le termine par la même
 * fenêtre, et relit le temps passé quand elle enregistre (`worklog-signal.ts`).
 */
export interface TimeTabProps {
  project: string;
  ticketKey: string;
  time: TicketTime;
  /** Rôle qui peut saisir du temps. */
  canLog: boolean;
  user: { id: string; username: string; roles: readonly string[] };
  /** Démarre le chronomètre de ce ticket (le même geste que le bouton de l'en-tête de la fiche). */
  onStartTimer: () => void;
  focus: FocusRequest;
}

export function TimeTab({
  project,
  ticketKey,
  time,
  canLog,
  user,
  onStartTimer,
  focus,
}: TimeTabProps) {
  const t = useT().ticket;
  const L = t.timeTab;
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const durationBox = useRef<HTMLDivElement>(null);
  const formId = useId();
  const dateMessages = useT().shell.bar.timer.dialog.dateMessages;

  const [duration, setDuration] = useState('');
  const [day, setDay] = useState<string | null>(() => localDay(Date.now()));
  const [comment, setComment] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);

  const [removing, setRemoving] = useState<WorklogEntry | null>(null);
  const [removeFailure, setRemoveFailure] = useState<string | null>(null);
  const wantFocus = useRef(false);
  const closing = useRef(false);

  const focusDuration = () => durationBox.current?.querySelector<HTMLElement>('input')?.focus();

  // `H` : le champ « Durée » prend le focus, une fois par demande, que l'onglet fût déjà ouvert ou qu'il vienne de s'ouvrir.
  useEffect(() => {
    if (focus.token === 0 || focus.token === focus.handled.current || !canLog) return;
    focus.handled.current = focus.token;
    focusDuration();
  }, [focus.token, focus.handled, canLog]);

  // Après la suppression d'une saisie, la ligne disparaît au retour de la relecture : le focus l'attend et n'est repris que s'il se serait perdu.
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    const active = document.activeElement;
    const leaving = closing.current && active?.closest('[role="alertdialog"]') != null;
    closing.current = false;
    const lost =
      active === null ||
      active === document.body ||
      root.current?.contains(active) === true ||
      leaving;
    if (!lost) return;
    if (list.current) list.current.focus();
    else focusDuration();
  }, [time.load]);

  // — chronomètre
  const timer = useStoredTimer(user.username);
  const timing = timer !== null && timer.project === project && timer.ticket === ticketKey;
  const elsewhere = timer !== null && !timing;
  const [finishing, setFinishing] = useState(false);
  const [elapsedAtOpen, setElapsedAtOpen] = useState(0);
  const hasTimer = timer !== null;
  useEffect(() => {
    // le chronomètre est terminé ou abandonné (ici ou dans un autre onglet) : la fenêtre se ferme et ne se rouvre pas au suivant
    if (!hasTimer) setFinishing(false);
  }, [hasTimer]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    const minutes = parseDuration(duration);
    const valid = minutes !== null && minutes >= 1 && minutes <= MAX_DAY_MINUTES;
    setInvalid(!valid);
    if (!valid || !day) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    try {
      await api('POST', `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}/worklog`, {
        day,
        minutes,
        comment: comment.trim(),
      });
      notify({ message: L.saved(formatDuration(minutes), ticketKey) });
      setDuration('');
      setComment('');
      notifyWorklogChanged({ project, ticket: ticketKey });
      focusDuration();
    } catch (error) {
      // le serveur dit pourquoi (ticket fermé, jour refusé, droits) ; la saisie est gardée
      setFailure(L.saveFailed(error instanceof ApiError ? error.readable : errorMessage(error)));
    } finally {
      sending.current = false;
      setPending(false);
    }
  };

  const remove = async (entry: WorklogEntry) => {
    setRemoveFailure(null);
    try {
      await api('DELETE', `/v1/projects/${enc(project)}/worklog/${enc(entry.id)}`);
      notify({ message: L.removed(formatDuration(entry.minutes)) });
      wantFocus.current = true;
      notifyWorklogChanged({ project, ticket: ticketKey });
    } catch (error) {
      closing.current = false;
      setRemoveFailure(
        L.removeFailed(error instanceof ApiError ? error.readable : errorMessage(error)),
      );
    }
  };

  const { load } = time;
  const today = localDay(Date.now());

  return (
    <div ref={root} className="ath-time">
      {canLog ? (
        <>
          <section className="ath-time__chrono" aria-label={L.chronoTitle}>
            <p className="ath-ticket__hint" role="status">
              {timing ? L.chronoHere : elsewhere ? L.chronoElsewhere(timer.ticket) : L.chronoNone}
            </p>
            {timing ? (
              <Button
                variant="secondary"
                size="sm"
                onPress={() => {
                  setElapsedAtOpen(elapsedAt(timer.state, Date.now()));
                  setFinishing(true);
                }}
              >
                {L.chronoFinish}
              </Button>
            ) : (
              <Button variant="secondary" size="sm" isDisabled={elsewhere} onPress={onStartTimer}>
                {t.actions.timerStart}
              </Button>
            )}
            {timing && timer ? (
              <StopTimerDialog
                user={user.username}
                timer={timer}
                elapsedMs={elapsedAtOpen}
                isOpen={finishing}
                onOpenChange={setFinishing}
              />
            ) : null}
          </section>

          <form
            id={formId}
            className="ath-time__form"
            aria-label={L.formTitle}
            onSubmit={(event) => void submit(event)}
            noValidate
          >
            <div ref={durationBox} className="ath-time__duration">
              <TextField
                label={L.duration}
                hint={L.durationHint}
                value={duration}
                onChange={(next) => {
                  setDuration(next);
                  setInvalid(false);
                }}
                mono
                {...(invalid ? { errorMessage: L.durationInvalid } : {})}
              />
            </div>
            <DatePicker
              label={L.day}
              value={day}
              onChange={setDay}
              max={today}
              locale={bcp47(locale)}
              messages={dateMessages}
            />
            <div className="ath-time__comment">
              <TextField label={L.comment} value={comment} onChange={setComment} />
            </div>
            <Button variant="primary" type="submit" isPending={pending}>
              {pending ? L.saving : L.save}
            </Button>
            {failure ? (
              <p role="alert" className="ath-ticket__field-error ath-time__failure">
                {failure}
              </p>
            ) : null}
          </form>
        </>
      ) : null}

      {load.status === 'loading' ? (
        <Skeleton label={L.loading} lines={3} />
      ) : load.status === 'error' ? (
        <div role="alert" className="ath-ticket__notice ath-ticket__notice--error">
          <p>{L.failed(load.message)}</p>
          <Button variant="secondary" size="sm" onPress={time.reload}>
            {L.retry}
          </Button>
        </div>
      ) : load.rows.length === 0 ? (
        <p className="ath-ticket__hint">{L.empty}</p>
      ) : (
        <>
          <p className="ath-time__total" role="status">
            {L.total(formatDuration(load.totalMinutes), load.rows.length)}
          </p>
          {totalsByPerson(load.rows).length > 1 ? (
            <ul className="ath-time__people" aria-label={L.byPersonLabel}>
              {totalsByPerson(load.rows).map((person) => (
                <li key={person.subject}>
                  {person.person}{' '}
                  <span className="ath-time__amount">{formatDuration(person.minutes)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <ul ref={list} tabIndex={-1} className="ath-links__list" aria-label={L.listLabel}>
            {load.rows.map((row) => (
              <li key={row.id} className="ath-links__row">
                <span className="ath-links__relation">{formatDay(row.day, locale)}</span>
                <span className="ath-time__amount">{formatDuration(row.minutes)}</span>
                <span className="ath-time__person">{row.person}</span>
                <span className="ath-links__title">{row.comment}</span>
                {canLog && canRemoveEntry(row, user.id, user.roles) ? (
                  <span className="ath-links__actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={L.removeLabel(row.person, row.day, formatDuration(row.minutes))}
                      onPress={() => setRemoving(row)}
                    >
                      {L.remove}
                    </Button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
      {removeFailure ? (
        <p role="alert" className="ath-ticket__field-error">
          {removeFailure}
        </p>
      ) : null}

      <Modal
        role="alertdialog"
        size="sm"
        title={
          removing
            ? L.removeTitle(formatDuration(removing.minutes), formatDay(removing.day, locale))
            : ''
        }
        closeLabel={L.close}
        isOpen={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {L.removeCancel}
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                const target = removing;
                closing.current = true;
                close();
                if (target) void remove(target);
              }}
            >
              {L.removeConfirm}
            </Button>
          </>
        )}
      >
        <p>{L.removeText}</p>
      </Modal>
    </div>
  );
}
