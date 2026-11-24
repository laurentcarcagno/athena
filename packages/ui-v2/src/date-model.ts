import {
  GregorianCalendar,
  parseDate,
  toCalendar,
  toCalendarDate,
  type CalendarDate,
  type DateValue,
} from '@internationalized/date';

/**
 * Dates du sélecteur : modèle pur, sans rendu.
 *
 * Une date circule en texte `AAAA-MM-JJ` (la forme de l'API) ; le composant la convertit en `CalendarDate` pour React Aria. Le
 * calendrier ouvré de l'organisation se décrit par les jours de la semaine travaillés et par une liste de dates chômées (jours
 * fériés, fermetures, absences) : c'est à l'appelant de la remplir, le composant ne connaît ni l'organisation ni l'API.
 */

/** Jour de la semaine à la norme ISO 8601 : 1 lundi, 7 dimanche. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface WorkingCalendar {
  /** Jours travaillés. Défaut : du lundi au vendredi. */
  workingWeekdays?: readonly IsoWeekday[];
  /** Dates chômées (`AAAA-MM-JJ`) : jours fériés, fermetures, absences déduites. */
  nonWorkingDates?: readonly string[];
}

export const DEFAULT_WORKING_WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `AAAA-MM-JJ` vers une date du calendrier grégorien. Un texte vide, mal formé ou impossible (`2026-02-30`) donne `null`. */
export function parseIso(value: string | null | undefined): CalendarDate | null {
  if (!value || !ISO_DATE.test(value)) return null;
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

/** Date de React Aria vers `AAAA-MM-JJ` (toujours en calendrier grégorien, quelle que soit la langue) ; `null` reste `null`. */
export function toIso(date: DateValue | null | undefined): string | null {
  return date ? toCalendar(toCalendarDate(date), new GregorianCalendar()).toString() : null;
}

/**
 * Jour de la semaine ISO d'une date, quel que soit le calendrier de la langue (grégorien, bouddhiste, hégirien…) : la date est
 * ramenée à un instant UTC, dont le jour de la semaine ne dépend pas du fuseau de l'appareil.
 */
export function isoWeekday(date: DateValue): IsoWeekday {
  const day = date.toDate('UTC').getUTCDay();
  return (day === 0 ? 7 : day) as IsoWeekday;
}

/**
 * Prédicat « ce jour est ouvré » pour un calendrier. Sans calendrier, tous les jours le sont. Une date chômée l'emporte sur un
 * jour de semaine travaillé ; une date mal écrite dans la liste est ignorée (elle ne peut désigner aucun jour).
 */
export function createIsWorkingDay(calendar?: WorkingCalendar): (date: DateValue) => boolean {
  if (!calendar) return () => true;
  const weekdays = new Set<number>(calendar.workingWeekdays ?? DEFAULT_WORKING_WEEKDAYS);
  const off = new Set((calendar.nonWorkingDates ?? []).filter((d) => parseIso(d) !== null));
  return (date) => weekdays.has(isoWeekday(date)) && !off.has(toIso(date) ?? '');
}
