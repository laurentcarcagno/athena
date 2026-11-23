import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  MAX_DAY_MINUTES,
  parseDuration,
  splitMinutes,
  toMinutes,
} from './duration';

describe('durées en heures et minutes', () => {
  it('découpe et recompose sans arrondi', () => {
    expect(splitMinutes(468)).toEqual({ hours: 7, minutes: 48 });
    expect(toMinutes(7, 48)).toBe(468);
    expect(splitMinutes(0)).toEqual({ hours: 0, minutes: 0 });
    expect(MAX_DAY_MINUTES).toBe(24 * 60);
  });

  it('affiche les minutes sur deux chiffres', () => {
    expect(formatDuration(468)).toBe('7 h 48');
    expect(formatDuration(480)).toBe('8 h 00');
    expect(formatDuration(45)).toBe('0 h 45');
    expect(formatDuration(-5)).toBe('0 h 00');
    expect(formatDuration(59.6)).toBe('1 h 00');
  });

  it('lit les formes saisies au clavier', () => {
    const cases: Array<[string, number]> = [
      ['7 h 48', 468],
      ['7h48', 468],
      ['7:48', 468],
      ['  7 H  05 ', 425],
      ['7 h', 420],
      ['7 heures', 420],
      ['1 heure', 60],
      ['45 min', 45],
      ['45mn', 45],
      ['90 minutes', 90],
      ['7,5 h', 450],
      ['7.25 h', 435],
      ['0,5 heure', 30],
    ];
    for (const [text, minutes] of cases) expect(parseDuration(text), text).toBe(minutes);
  });

  it('refuse ce qui n’est pas une durée', () => {
    for (const text of ['', 'abc', '7 h 60', '7:99', '-1 h', '7 h 5 min', '12345 h', '1,234 h'])
      expect(parseDuration(text), text).toBeNull();
  });

  it('relit ce qu’il affiche', () => {
    for (const minutes of [0, 1, 59, 60, 468, 1440])
      expect(parseDuration(formatDuration(minutes))).toBe(minutes);
  });
});
