import { describe, expect, it } from 'vitest';
import {
  MS_PER_SECOND,
  elapsedAt,
  formatElapsed,
  isRunning,
  msToNextSecond,
  pauseTimer,
  resumeTimer,
  splitElapsed,
  startTimer,
  toggleTimer,
  type TimerState,
} from './timer-model';

const SECOND = MS_PER_SECOND;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const T0 = 1_000_000;

describe('formatElapsed', () => {
  it('écrit h:mm:ss, les heures sans zéro initial (planche Main : 1:24:10)', () => {
    expect(formatElapsed(HOUR + 24 * MINUTE + 10 * SECOND)).toBe('1:24:10');
    expect(formatElapsed(0)).toBe('0:00:00');
    expect(formatElapsed(5 * MINUTE + 3 * SECOND)).toBe('0:05:03');
  });

  it('ne compte que les secondes terminées', () => {
    expect(formatElapsed(SECOND - 1)).toBe('0:00:00');
    expect(formatElapsed(SECOND)).toBe('0:00:01');
    expect(formatElapsed(59 * SECOND + 999)).toBe('0:00:59');
  });

  it('passe aux heures à 60 minutes pile et allonge le nombre d’heures au-delà de 99', () => {
    expect(formatElapsed(HOUR - SECOND)).toBe('0:59:59');
    expect(formatElapsed(HOUR)).toBe('1:00:00');
    expect(formatElapsed(123 * HOUR)).toBe('123:00:00');
  });

  it('une durée négative ou absurde s’écrit zéro', () => {
    expect(formatElapsed(-5 * SECOND)).toBe('0:00:00');
  });
});

describe('splitElapsed', () => {
  it('donne les heures, minutes et secondes entières', () => {
    expect(splitElapsed(HOUR + 24 * MINUTE + 10 * SECOND + 500)).toEqual({
      hours: 1,
      minutes: 24,
      seconds: 10,
    });
  });
});

describe('état du chronomètre', () => {
  it('démarre à l’instant donné, tourne, et cumule la durée', () => {
    const state = startTimer(T0);
    expect(isRunning(state)).toBe(true);
    expect(elapsedAt(state, T0)).toBe(0);
    expect(elapsedAt(state, T0 + 90 * SECOND)).toBe(90 * SECOND);
  });

  it('la pause fige la durée : l’horloge ne la fait plus avancer', () => {
    const paused = pauseTimer(startTimer(T0), T0 + 10 * SECOND);
    expect(isRunning(paused)).toBe(false);
    expect(paused).toEqual({ elapsedMs: 10 * SECOND, startedAt: null });
    expect(elapsedAt(paused, T0 + HOUR)).toBe(10 * SECOND);
  });

  it('la reprise repart de la durée cumulée, sans compter le temps de pause', () => {
    const paused = pauseTimer(startTimer(T0), T0 + 10 * SECOND);
    const resumed = resumeTimer(paused, T0 + 100 * SECOND);
    expect(isRunning(resumed)).toBe(true);
    expect(elapsedAt(resumed, T0 + 100 * SECOND)).toBe(10 * SECOND);
    expect(elapsedAt(resumed, T0 + 130 * SECOND)).toBe(40 * SECOND);
  });

  it('pause et reprise sont sans effet répété (même objet) : on ne compte jamais deux fois', () => {
    const running = startTimer(T0);
    expect(resumeTimer(running, T0 + SECOND)).toBe(running);
    const paused = pauseTimer(running, T0 + SECOND);
    expect(pauseTimer(paused, T0 + 10 * SECOND)).toBe(paused);
  });

  it('toggleTimer met en pause un chronomètre en cours et reprend un chronomètre en pause', () => {
    const running = startTimer(T0);
    const paused = toggleTimer(running, T0 + 5 * SECOND);
    expect(isRunning(paused)).toBe(false);
    expect(elapsedAt(paused, T0 + 60 * SECOND)).toBe(5 * SECOND);
    const again = toggleTimer(paused, T0 + 60 * SECOND);
    expect(isRunning(again)).toBe(true);
    expect(elapsedAt(again, T0 + 61 * SECOND)).toBe(6 * SECOND);
  });

  it('une horloge qui recule ne donne jamais une durée négative ni ne retranche du cumul', () => {
    const running: TimerState = { elapsedMs: 5 * SECOND, startedAt: T0 };
    expect(elapsedAt(running, T0 - HOUR)).toBe(5 * SECOND);
    expect(pauseTimer(running, T0 - HOUR).elapsedMs).toBe(5 * SECOND);
    expect(elapsedAt({ elapsedMs: -SECOND, startedAt: null }, T0)).toBe(0);
  });

  it('l’état se sauvegarde et se restaure tel quel : deux nombres', () => {
    const saved = JSON.stringify(pauseTimer(startTimer(T0), T0 + 42 * SECOND));
    const restored = JSON.parse(saved) as TimerState;
    expect(elapsedAt(restored, T0 + HOUR)).toBe(42 * SECOND);
  });
});

describe('msToNextSecond', () => {
  it('vise la prochaine seconde entière de la durée, pas un intervalle fixe', () => {
    const state = startTimer(T0);
    expect(msToNextSecond(state, T0)).toBe(SECOND);
    expect(msToNextSecond(state, T0 + 250)).toBe(750);
    expect(msToNextSecond(state, T0 + SECOND - 1)).toBe(1);
    expect(msToNextSecond(state, T0 + SECOND)).toBe(SECOND);
  });

  it('tient compte du cumul d’avant la reprise', () => {
    const resumed: TimerState = { elapsedMs: 400, startedAt: T0 };
    expect(msToNextSecond(resumed, T0)).toBe(600);
  });
});
