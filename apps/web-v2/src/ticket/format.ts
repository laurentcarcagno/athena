import type { Locale } from '@athena/web-core';

/** Les formats de dates et de nombres de la fiche, dans la langue de l'interface. */
const BCP47: Record<Locale, string> = { fr: 'fr-FR', en: 'en-GB' };
export const bcp47 = (locale: Locale): string => BCP47[locale];

/** `AAAA-MM-JJ` lu comme un jour local (jamais décalé par le fuseau) ; `null` si ce n'est pas une date. */
export function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** « mer. 25 nov. » ; l'année s'ajoute quand ce n'est pas celle de `now`. Une valeur qui n'est pas une date se lit telle quelle. */
export function formatDay(value: string, locale: Locale, now: Date = new Date()): string {
  const date = parseDay(value);
  if (!date) return value;
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(bcp47(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
}

export const formatNumber = (value: number, locale: Locale): string =>
  new Intl.NumberFormat(bcp47(locale), { maximumFractionDigits: 6 }).format(value);

const UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** « il y a 2 h » : l'écart à `now` dans la plus grande unité entière ; moins d'une minute, « à l'instant » (`justNow`). */
export function relativeTime(at: string, locale: Locale, now: number, justNow: string): string {
  const time = Date.parse(at);
  if (Number.isNaN(time)) return '';
  const seconds = Math.round((time - now) / 1000);
  const format = new Intl.RelativeTimeFormat(bcp47(locale), { numeric: 'auto', style: 'short' });
  for (const [unit, size] of UNITS)
    if (Math.abs(seconds) >= size) return format.format(Math.trunc(seconds / size), unit);
  return justNow;
}

/** L'heure d'un instant, « 14:32 ». */
export const formatTime = (at: number, locale: Locale): string =>
  new Intl.DateTimeFormat(bcp47(locale), { hour: '2-digit', minute: '2-digit' }).format(at);

/** « mer. 19 nov. · 10:00 » : jour et heure d'un instant ISO (décision horodatée) ; la valeur telle quelle si illisible. */
export function formatDateTime(value: string, locale: Locale, now: Date = new Date()): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  const sameYear = new Date(time).getFullYear() === now.getFullYear();
  const day = new Intl.DateTimeFormat(bcp47(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(time);
  return `${day} · ${formatTime(time, locale)}`;
}
