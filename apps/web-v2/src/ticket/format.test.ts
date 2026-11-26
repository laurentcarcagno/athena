import { describe, expect, it } from 'vitest';
import { excerpt, formatDay, formatNumber, formatTime, parseDay, relativeTime } from './format';

/** Intl écrit des espaces insécables (fines ou non) : le test les compare comme des espaces. */
const plain = (text: string): string => text.replace(/\s/g, ' ');

describe('formats de la fiche', () => {
  it('lit un jour comme un jour local, jamais décalé', () => {
    const day = parseDay('2026-11-25');
    expect([day?.getFullYear(), day?.getMonth(), day?.getDate()]).toEqual([2026, 10, 25]);
    expect(parseDay('25/11/2026')).toBeNull();
    expect(parseDay('')).toBeNull();
  });

  it('écrit un jour dans la langue ; l’année s’ajoute quand ce n’est pas celle de maintenant', () => {
    const now = new Date(2026, 10, 26);
    expect(plain(formatDay('2026-11-25', 'fr', now))).toMatch(/mer\.? 25 nov\.?/);
    expect(plain(formatDay('2026-11-25', 'en', now))).toMatch(/Wed,? 25 Nov/);
    expect(formatDay('2025-03-02', 'fr', now)).toContain('2025');
    expect(formatDay('pas une date', 'fr', now)).toBe('pas une date');
  });

  it('écrit un nombre dans la langue', () => {
    expect(formatNumber(3.5, 'fr')).toBe('3,5');
    expect(formatNumber(3.5, 'en')).toBe('3.5');
  });

  it('dit l’écart dans la plus grande unité entière, « à l’instant » en dessous d’une minute', () => {
    const now = Date.parse('2026-11-26T12:00:00Z');
    const at = (ms: number) => new Date(now - ms).toISOString();
    expect(plain(relativeTime(at(2 * 3600_000), 'fr', now, 'à l’instant'))).toBe('il y a 2 h');
    expect(plain(relativeTime(at(12 * 60_000), 'fr', now, 'à l’instant'))).toBe('il y a 12 min');
    expect(plain(relativeTime(at(3 * 86_400_000), 'en', now, 'just now'))).toBe('3 days ago');
    expect(relativeTime(at(10_000), 'fr', now, 'à l’instant')).toBe('à l’instant');
    expect(relativeTime('pas une date', 'fr', now, 'x')).toBe('');
  });

  it('écrit l’heure sur deux chiffres', () => {
    expect(formatTime(new Date(2026, 10, 26, 9, 5).getTime(), 'fr')).toBe('09:05');
  });
});

describe('extrait d’une saisie', () => {
  it('ramène les espaces à un seul et coupe un texte trop long', () => {
    expect(excerpt('  une\n\nsaisie   courte ')).toBe('une saisie courte');
    expect(excerpt('abcdefghij', 5)).toBe('abcde…');
    expect(excerpt('abcde', 5)).toBe('abcde');
  });
});
