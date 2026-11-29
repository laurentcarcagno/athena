import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import {
  AriaLink,
  Button,
  DashboardGrid,
  ErrorState,
  Icon,
  KeyChip,
  Skeleton,
} from '@athena/ui-v2';
import { errorMessage, formatDuration } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { bcp47 } from '../ticket/format';
import { notify } from '../shell/toasts';
import { submitSheetChanges, useSuspectCount, useWorkdayMinutes, useWorkSheet } from './use-work';
import {
  cellMinutesOf,
  changesOf,
  dayTotalOf,
  formatHM,
  grandTotalOf,
  isInvalidCell,
  rowTotalOf,
  suspectHrefOf,
  todayISO,
} from './work-model';
import './work.css';

/**
 * Les sections fixes de Mon travail (L38, maquette MonTravail) que le moteur de cartes ne rend pas : la feuille de temps
 * hebdomadaire (saisie au clavier en h:mm, soumission) et les liens suspects qui concernent la personne. Elles sont posées sous
 * la grille du tableau de bord, en largeur 8 et 4 comme la planche.
 */

export function WorkSections() {
  return (
    <DashboardGrid className="ath-work__sections">
      <TimesheetSection />
      <SuspectSection />
    </DashboardGrid>
  );
}

/** La feuille de temps de la semaine : une ligne par ticket ouvert, une case par jour ouvré, saisie en h:mm. */
function TimesheetSection() {
  const t = useT();
  const W = t.work.sheet;
  const locale = useLocale();
  const bcp = bcp47(locale);
  const titleId = useId();
  const { state, reload } = useWorkSheet();
  const { state: dayState } = useWorkdayMinutes();
  const sheet = state.status === 'ready' ? state.value : null;
  const days = useMemo(() => (sheet ? sheet.days : []), [sheet]);
  const today = todayISO(Date.now());
  const workdayMinutes = dayState.status === 'ready' ? dayState.value.workdayMinutes : null;

  // brouillon des cases (texte saisi), réinitialisé à chaque lecture de la feuille
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!sheet) return;
    const next: Record<string, string> = {};
    for (const row of sheet.rows)
      for (const day of sheet.days) {
        const minutes = cellMinutesOf(row, day);
        next[`${row.key}|${day}`] = minutes > 0 ? formatHM(minutes) : '';
      }
    setDraft(next);
  }, [sheet]);

  const { changes, invalid } = useMemo(
    () => (sheet ? changesOf(sheet, draft) : { changes: [], invalid: [] }),
    [sheet, draft],
  );
  const [submitting, setSubmitting] = useState(false);
  const cellRefs = useRef(new Map<string, HTMLInputElement>());

  const submit = async () => {
    if (!sheet || submitting) return;
    if (invalid.length > 0) {
      notify({ message: W.invalid });
      return;
    }
    if (changes.length === 0) return;
    setSubmitting(true);
    try {
      await submitSheetChanges(changes);
      notify({ message: W.submitted(changes.length) });
      reload();
    } catch (error) {
      notify({ message: W.submitFailed(errorMessage(error)) });
    } finally {
      setSubmitting(false);
    }
  };

  const setCell = (id: string, text: string) =>
    setDraft((d) => (d[id] === text ? d : { ...d, [id]: text }));

  /** Flèches entre les cases : droite/gauche dans la ligne, haut/bas dans la colonne. */
  const onCellKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    dayIndex: number,
  ) => {
    const rows = sheet?.rows ?? [];
    let target: [number, number] | null = null;
    if (event.key === 'ArrowRight' && dayIndex + 1 < days.length) target = [rowIndex, dayIndex + 1];
    else if (event.key === 'ArrowLeft' && dayIndex - 1 >= 0) target = [rowIndex, dayIndex - 1];
    else if (event.key === 'ArrowDown' && rowIndex + 1 < rows.length)
      target = [rowIndex + 1, dayIndex];
    else if (event.key === 'ArrowUp' && rowIndex - 1 >= 0) target = [rowIndex - 1, dayIndex];
    if (!target) return;
    event.preventDefault();
    const row = rows[target[0]];
    const cell = row && cellRefs.current.get(`${row.key}|${days[target[1]]}`);
    cell?.focus();
    cell?.select();
  };

  const weekLabel = useMemo(() => {
    if (days.length === 0) return '';
    return new Intl.DateTimeFormat(bcp, { day: 'numeric', month: 'short' }).format(
      new Date(`${days[0]}T12:00:00Z`),
    );
  }, [bcp, days]);
  const dayHeader = (iso: string) =>
    new Intl.DateTimeFormat(bcp, { weekday: 'short', day: 'numeric' }).format(
      new Date(`${iso}T12:00:00Z`),
    );
  const dayLong = (iso: string) =>
    new Intl.DateTimeFormat(bcp, { weekday: 'long' }).format(new Date(`${iso}T12:00:00Z`));

  return (
    <section
      className="ath-card ath-work__section"
      style={{ '--card-span': 8 } as CSSProperties}
      role="group"
      aria-labelledby={titleId}
    >
      <div className="ath-card__header">
        <h2 className="ath-card__title" id={titleId}>
          {W.title}
        </h2>
        <div className="ath-card__action">
          <Button
            variant="primary"
            size="sm"
            onPress={() => void submit()}
            isDisabled={submitting || changes.length === 0}
          >
            {submitting ? W.submitting : W.submit}
          </Button>
        </div>
        <p className="ath-card__subtitle">
          {W.subtitle(weekLabel, workdayMinutes !== null ? formatDuration(workdayMinutes) : '—')}
        </p>
      </div>
      <div className="ath-card__body">
        {state.status === 'loading' ? (
          <Skeleton label={t.dashboard.card.loading} lines={4} />
        ) : state.status === 'error' ? (
          <ErrorState
            compact
            title={t.dashboard.card.error.title}
            retry={{ label: t.dashboard.card.error.retry, onPress: reload }}
          />
        ) : sheet && sheet.rows.length === 0 ? (
          <p className="ath-work__empty">{W.empty}</p>
        ) : (
          sheet && (
            <div className="ath-work__scroll">
              <div role="table" aria-label={W.tableLabel} className="ath-work__table">
                {/* chaque ligne est une grille de même gabarit : les colonnes s'alignent */}
                <div role="row" className="ath-work__row ath-work__row--head">
                  <span role="columnheader" className="ath-work__ticket-col">
                    {W.ticketColumn}
                  </span>
                  {days.map((day) => (
                    <span
                      key={day}
                      role="columnheader"
                      className={`ath-work__day${day === today ? ' ath-work__day--today' : ''}`}
                      {...(day === today ? { 'aria-current': 'date' as const } : {})}
                    >
                      {dayHeader(day)}
                    </span>
                  ))}
                  <span role="columnheader" className="ath-work__total-col">
                    {W.totalColumn}
                  </span>
                </div>
                {sheet.rows.map((row, rowIndex) => (
                  <div role="row" className="ath-work__row" key={row.key}>
                    <span role="rowheader" className="ath-work__ticket-col">
                      <AriaLink
                        className="ath-work__ticket"
                        href={`/p/${encodeURIComponent(row.project)}/a/${encodeURIComponent(row.key)}`}
                        aria-label={W.openTicket(row.key)}
                      >
                        <KeyChip size="sm" quiet>
                          {row.key}
                        </KeyChip>
                        <span className="ath-work__ticket-title">{row.title}</span>
                      </AriaLink>
                    </span>
                    {days.map((day, dayIndex) => {
                      const id = `${row.key}|${day}`;
                      const text = draft[id] ?? '';
                      return (
                        <span role="cell" className="ath-work__cell-col" key={day}>
                          <input
                            ref={(node) => {
                              if (node) cellRefs.current.set(id, node);
                              else cellRefs.current.delete(id);
                            }}
                            className={`ath-work__cell${day === today ? ' ath-work__cell--today' : ''}${
                              isInvalidCell(text) ? ' ath-work__cell--invalid' : ''
                            }`}
                            aria-label={W.cellLabel(dayLong(day), row.key)}
                            aria-invalid={isInvalidCell(text) ? true : undefined}
                            inputMode="text"
                            autoComplete="off"
                            spellCheck={false}
                            value={text}
                            onChange={(event) => setCell(id, event.target.value)}
                            onKeyDown={(event) => onCellKeyDown(event, rowIndex, dayIndex)}
                          />
                        </span>
                      );
                    })}
                    <span role="cell" className="ath-work__total-col ath-work__row-total">
                      {formatHM(rowTotalOf(row, days))}
                    </span>
                  </div>
                ))}
                <div role="row" className="ath-work__row ath-work__row--foot">
                  <span role="rowheader" className="ath-work__ticket-col ath-work__muted">
                    {W.dayTotal}
                  </span>
                  {days.map((day) => {
                    const total = dayTotalOf(sheet.rows, day);
                    const over = workdayMinutes !== null && total > workdayMinutes && total > 0;
                    return (
                      <span
                        role="cell"
                        key={day}
                        className={`ath-work__day-total${over ? ' ath-work__day-total--over' : ''}`}
                      >
                        {formatHM(total)}
                      </span>
                    );
                  })}
                  <span role="cell" className="ath-work__total-col ath-work__grand-total">
                    {formatHM(grandTotalOf(sheet.rows, days))}
                  </span>
                </div>
              </div>
            </div>
          )
        )}
        <p className="ath-work__hint">{W.hint}</p>
      </div>
    </section>
  );
}

/** Les liens suspects qui concernent la personne : le compte et le lien « Revoir » vers la recherche complète. */
function SuspectSection() {
  const t = useT();
  const S = t.work.suspects;
  const titleId = useId();
  const { state, reload } = useSuspectCount();
  const total = state.status === 'ready' ? state.value : null;
  return (
    <section
      className="ath-card ath-work__section"
      style={{ '--card-span': 4 } as CSSProperties}
      role="group"
      aria-labelledby={titleId}
    >
      <div className="ath-card__header">
        <h2 className="ath-card__title" id={titleId}>
          {S.title}
        </h2>
      </div>
      <div className="ath-card__body">
        {state.status === 'loading' ? (
          <Skeleton label={t.dashboard.card.loading} lines={2} />
        ) : state.status === 'error' ? (
          <ErrorState
            compact
            title={t.dashboard.card.error.title}
            retry={{ label: t.dashboard.card.error.retry, onPress: reload }}
          />
        ) : total === null || total === 0 ? (
          <p className="ath-work__empty">{S.empty}</p>
        ) : (
          <AriaLink className="ath-work__suspect" href={suspectHrefOf()} aria-label={S.open}>
            <span className="ath-work__suspect-count" aria-hidden="true">
              {total}
            </span>
            <span className="ath-visually-hidden">{S.countLabel(total)}</span>
            <span className="ath-work__suspect-text">{S.onMyTickets(total)}</span>
            <span className="ath-work__suspect-review">
              {S.review}
              <Icon name="arrow-right" size="sm" aria-hidden="true" />
            </span>
          </AriaLink>
        )}
      </div>
    </section>
  );
}
