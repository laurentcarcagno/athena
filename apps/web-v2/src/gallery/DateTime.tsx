import { useState } from 'react';
import {
  Button,
  DatePicker,
  Timer,
  formatElapsed,
  elapsedAt,
  startTimer,
  type DatePickerMessages,
  type TimerState,
  type WorkingCalendar,
} from '@athena/ui-v2';
import { useLocale } from '../i18n';
import { GALLERY_MESSAGES, type GalleryMessages } from './messages';

/**
 * Sélecteur de dates et chronomètre de `@athena/ui-v2` (lot L14b). Aucune planche ne montre le sélecteur : le champ et le
 * calendrier reprennent les jetons de champ et de panneau. Le chronomètre est celui de la barre haute de Main et de MonTravail
 * (« SAT1-TSK-0108 1:24:10 »). Les textes sont ceux de la galerie, jamais ceux de l'application.
 */
type Messages = GalleryMessages['components'];

const LANGUAGE_TAG = { fr: 'fr-FR', en: 'en-GB' } as const;
/** Une absence (jeudi 26 novembre 2026) en plus des week-ends : le calendrier d'un projet de la planche Planning. */
const WORKING: WorkingCalendar = { nonWorkingDates: ['2026-11-26'] };
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

export function DatesDemo({ m }: { m: Messages }) {
  const t = m.dates;
  const locale = useLocale();
  const other = locale === 'fr' ? 'en' : 'fr';
  const [start, setStart] = useState<string | null>('2026-11-24');
  const [end, setEnd] = useState<string | null>(null);
  const otherMessages: DatePickerMessages = GALLERY_MESSAGES[other].components.dates.messages;
  return (
    <div className="gal__stack">
      <div className="gal__row gal__row--top">
        <div className="gal__date">
          <DatePicker
            label={t.start}
            hint={t.hint}
            locale={LANGUAGE_TAG[locale]}
            messages={t.messages}
            workingCalendar={WORKING}
            value={start}
            onChange={setStart}
          />
        </div>
        <div className="gal__date">
          <DatePicker
            label={t.end}
            hint={t.hint}
            locale={LANGUAGE_TAG[locale]}
            messages={t.messages}
            workingCalendar={WORKING}
            {...(start ? { min: start } : {})}
            value={end}
            onChange={setEnd}
          />
        </div>
        <div className="gal__date">
          <DatePicker
            label={t.otherLabel}
            locale={LANGUAGE_TAG[other]}
            messages={otherMessages}
            defaultValue="2026-12-18"
          />
        </div>
      </div>
      <p className="gal__note" aria-live="polite">
        {t.status} : {t.value(start ?? t.empty, end ?? t.empty)}
      </p>
    </div>
  );
}

export function TimerDemo({ m }: { m: Messages }) {
  const t = m.timer;
  // Les départs sont posés au montage : « 1:24:10 » est la durée de la planche, un état en pause en montre une autre.
  const [running, setRunning] = useState<TimerState>(() => ({
    elapsedMs: 0,
    startedAt: Date.now() - (HOUR + 24 * MINUTE + 10 * SECOND),
  }));
  const [paused, setPaused] = useState<TimerState>({
    elapsedMs: 42 * MINUTE + 18 * SECOND,
    startedAt: null,
  });
  const [own, setOwn] = useState<TimerState | null>(null);
  const [last, setLast] = useState<string | null>(null);

  const report = (before: TimerState, after: TimerState) => {
    const time = formatElapsed(elapsedAt(after, Date.now()));
    setLast(before.startedAt === null ? t.resumedAt(time) : t.pausedAt(time));
  };
  const change = (current: TimerState, set: (next: TimerState) => void) => (next: TimerState) => {
    report(current, next);
    set(next);
  };
  return (
    <div className="gal__stack">
      <div className="gal__row">
        <Timer
          ticketKey={t.ticketKey}
          state={running}
          messages={t.messages}
          onChange={change(running, setRunning)}
        />
        <Timer
          ticketKey={t.otherKey}
          state={paused}
          messages={t.messages}
          onChange={change(paused, setPaused)}
        />
      </div>
      <div className="gal__row">
        {own ? (
          <>
            <Timer
              ticketKey={t.ticketKey}
              state={own}
              messages={t.messages}
              onChange={change(own, setOwn)}
            />
            <Button size="sm" onPress={() => setOwn(null)}>
              {t.stop}
            </Button>
          </>
        ) : (
          <Button onPress={() => setOwn(startTimer(Date.now()))}>{t.start}</Button>
        )}
      </div>
      <p className="gal__note" aria-live="polite">
        {t.status} : {last ?? t.none}
      </p>
    </div>
  );
}
