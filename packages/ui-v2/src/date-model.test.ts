import { BuddhistCalendar, CalendarDate, toCalendar } from '@internationalized/date';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORKING_WEEKDAYS,
  createIsWorkingDay,
  dateErrorMessage,
  firstDayOf,
  isoWeekday,
  parseIso,
  toIso,
  type IsoWeekday,
} from './date-model';

const day = (iso: string) => {
  const parsed = parseIso(iso);
  if (!parsed) throw new Error(`date de test invalide : ${iso}`);
  return parsed;
};

describe('parseIso et toIso', () => {
  it('lit AAAA-MM-JJ et le réécrit à l’identique', () => {
    expect(toIso(day('2026-11-24'))).toBe('2026-11-24');
    expect(toIso(day('2024-02-29'))).toBe('2024-02-29');
  });

  it('refuse tout ce qui n’est pas une date du calendrier : vide, mal formé, impossible', () => {
    for (const bad of [
      null,
      undefined,
      '',
      '24/11/2026',
      '2026-1-5',
      '2026-02-30',
      '2026-13-01',
      'demain',
    ])
      expect(parseIso(bad), String(bad)).toBeNull();
  });

  it('toIso garde null et n’imprime que du grégorien', () => {
    expect(toIso(null)).toBeNull();
    expect(toIso(undefined)).toBeNull();
    // 2026-11-24 écrit dans un autre calendrier (bouddhiste : année 2569) revient en grégorien.
    expect(toIso(toCalendar(new CalendarDate(2026, 11, 24), new BuddhistCalendar()))).toBe(
      '2026-11-24',
    );
  });
});

describe('isoWeekday', () => {
  it('compte de 1 (lundi) à 7 (dimanche), le dimanche n’étant pas 0', () => {
    const week: [string, IsoWeekday][] = [
      ['2026-11-23', 1],
      ['2026-11-24', 2],
      ['2026-11-25', 3],
      ['2026-11-26', 4],
      ['2026-11-27', 5],
      ['2026-11-28', 6],
      ['2026-11-29', 7],
    ];
    for (const [iso, expected] of week) expect(isoWeekday(day(iso)), iso).toBe(expected);
  });
});

describe('createIsWorkingDay', () => {
  it('sans calendrier, tous les jours sont permis', () => {
    const working = createIsWorkingDay();
    expect(working(day('2026-11-28'))).toBe(true);
    expect(working(day('2026-11-29'))).toBe(true);
  });

  it('par défaut, du lundi au vendredi', () => {
    expect(DEFAULT_WORKING_WEEKDAYS).toEqual([1, 2, 3, 4, 5]);
    const working = createIsWorkingDay({});
    expect(working(day('2026-11-27'))).toBe(true);
    expect(working(day('2026-11-28'))).toBe(false);
    expect(working(day('2026-11-29'))).toBe(false);
    expect(working(day('2026-11-30'))).toBe(true);
  });

  it('les jours travaillés sont ceux de l’organisation : une semaine du dimanche au jeudi', () => {
    const working = createIsWorkingDay({ workingWeekdays: [7, 1, 2, 3, 4] });
    expect(working(day('2026-11-29'))).toBe(true);
    expect(working(day('2026-11-27'))).toBe(false);
    expect(working(day('2026-11-28'))).toBe(false);
  });

  it('une date chômée (férié, absence) l’emporte sur un jour travaillé ; une autre date n’est pas touchée', () => {
    const working = createIsWorkingDay({ nonWorkingDates: ['2026-12-25', '2026-11-26'] });
    expect(working(day('2026-12-25'))).toBe(false);
    expect(working(day('2026-11-26'))).toBe(false);
    expect(working(day('2026-11-25'))).toBe(true);
  });

  it('une date chômée mal écrite est ignorée', () => {
    const working = createIsWorkingDay({ nonWorkingDates: ['25/12/2026', '', '2026-02-30'] });
    expect(working(day('2026-12-25'))).toBe(true);
  });

  it('une date chômée un jour non travaillé reste non ouvrée', () => {
    const working = createIsWorkingDay({ nonWorkingDates: ['2026-11-28'] });
    expect(working(day('2026-11-28'))).toBe(false);
  });
});

describe('dateErrorMessage', () => {
  const messages = { unavailable: 'Jour non ouvré', beforeMin: 'Trop tôt', afterMax: 'Trop tard' };
  it('une borne, un jour refusé, ou le texte de React Aria pour toute autre erreur', () => {
    expect(dateErrorMessage({ rangeUnderflow: true }, ['x'], messages)).toBe('Trop tôt');
    expect(dateErrorMessage({ rangeOverflow: true }, ['x'], messages)).toBe('Trop tard');
    expect(dateErrorMessage({ badInput: true }, ['x'], messages)).toBe('Jour non ouvré');
    // Une erreur qui n'est ni une borne ni un jour refusé ne se fait pas passer pour un jour non ouvré.
    expect(dateErrorMessage({}, ['Value is required.', 'Autre'], messages)).toBe(
      'Value is required. Autre',
    );
  });
});

describe('firstDayOf', () => {
  it('traduit le jour ISO en nom de React Aria, et laisse la langue décider sans réglage', () => {
    expect(firstDayOf({ firstDayOfWeek: 1 })).toBe('mon');
    expect(firstDayOf({ firstDayOfWeek: 7 })).toBe('sun');
    expect(firstDayOf({})).toBeUndefined();
    expect(firstDayOf(undefined)).toBeUndefined();
  });
});
