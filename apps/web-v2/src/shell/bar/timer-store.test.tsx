// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  changeTimer,
  clearTimer,
  localDay,
  parseTimer,
  readTimer,
  startTracking,
  timerKey,
  useStoredTimer,
  writeTimer,
  type StoredTimer,
} from './timer-store';

const NOW = new Date(2026, 10, 24, 9, 30, 0).getTime();
const TARGET = { project: 'SAT1', ticket: 'SAT1-TSK-0108' };
const stored = (overrides: Partial<StoredTimer> = {}): StoredTimer => ({
  ...TARGET,
  day: '2026-11-24',
  state: { elapsedMs: 0, startedAt: NOW },
  ...overrides,
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('chronomètre : lecture du stockage', () => {
  it('une valeur absente ou illisible n’est pas un chronomètre', () => {
    expect(parseTimer(null)).toBeNull();
    expect(parseTimer('')).toBeNull();
    expect(parseTimer('pas du json')).toBeNull();
    expect(parseTimer('null')).toBeNull();
    expect(parseTimer('42')).toBeNull();
  });

  it('refuse chaque champ qui n’a pas la bonne forme', () => {
    const good = {
      project: 'SAT1',
      ticket: 'SAT1-TSK-0108',
      day: '2026-11-24',
      elapsedMs: 1000,
      startedAt: null,
    };
    expect(parseTimer(JSON.stringify(good))).toEqual({
      project: 'SAT1',
      ticket: 'SAT1-TSK-0108',
      day: '2026-11-24',
      state: { elapsedMs: 1000, startedAt: null },
    });
    for (const bad of [
      { project: '' },
      { project: 3 },
      { ticket: '' },
      { day: '24/11/2026' },
      { day: 20261124 },
      { elapsedMs: -1 },
      { elapsedMs: 'beaucoup' },
      { elapsedMs: null },
      { startedAt: -5 },
      { startedAt: 'maintenant' },
      { startedAt: undefined },
    ])
      expect(parseTimer(JSON.stringify({ ...good, ...bad })), JSON.stringify(bad)).toBeNull();
  });

  it('le chronomètre est gardé sous le nom de la personne', () => {
    writeTimer('ada', stored());
    expect(readTimer('ada')).toEqual(stored());
    expect(readTimer('bob')).toBeNull();
    expect(timerKey('a b')).toBe('athena.v2.timer.a%20b');
  });

  it('un stockage qui échoue n’empêche rien : pas de chronomètre, pas d’erreur', () => {
    const failing = {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
      removeItem: () => {
        throw new Error('bloqué');
      },
    };
    expect(readTimer('ada', failing)).toBeNull();
    expect(() => writeTimer('ada', stored(), failing)).not.toThrow();
    expect(() => writeTimer('ada', null, failing)).not.toThrow();
  });
});

describe('chronomètre : démarrer', () => {
  it('démarre à l’instant donné, avec le jour local', () => {
    const result = startTracking('ada', TARGET, NOW);
    expect(result).toEqual({ started: true, timer: stored() });
    expect(readTimer('ada')).toEqual(stored());
    expect(localDay(NOW)).toBe('2026-11-24');
  });

  it('un autre chronomètre en cours n’est jamais écrasé : l’appelant reçoit le chronomètre existant', () => {
    startTracking('ada', TARGET, NOW);
    const result = startTracking('ada', { project: 'SAT1', ticket: 'SAT1-REQ-0042' }, NOW + 5000);
    expect(result).toEqual({ started: false, current: stored() });
    expect(readTimer('ada')?.ticket).toBe('SAT1-TSK-0108');
  });

  it('le même ticket en pause reprend, le même ticket qui tourne ne change rien', () => {
    const paused = stored({ state: { elapsedMs: 90_000, startedAt: null } });
    writeTimer('ada', paused);
    const resumed = startTracking('ada', TARGET, NOW + 60_000);
    expect(resumed).toMatchObject({
      started: true,
      timer: { state: { elapsedMs: 90_000, startedAt: NOW + 60_000 } },
    });
    const again = startTracking('ada', TARGET, NOW + 120_000);
    expect(again).toMatchObject({ started: true, timer: { state: { startedAt: NOW + 60_000 } } });
  });

  it('pause, reprise et fin', () => {
    startTracking('ada', TARGET, NOW);
    changeTimer('ada', { elapsedMs: 5000, startedAt: null });
    expect(readTimer('ada')?.state).toEqual({ elapsedMs: 5000, startedAt: null });
    clearTimer('ada');
    expect(readTimer('ada')).toBeNull();
    changeTimer('ada', { elapsedMs: 1, startedAt: null });
    expect(readTimer('ada')).toBeNull();
  });
});

describe('useStoredTimer', () => {
  it('suit les changements de la fenêtre, avec une valeur stable entre deux écritures', () => {
    const { result } = renderHook(() => useStoredTimer('ada'));
    expect(result.current).toBeNull();
    act(() => void startTracking('ada', TARGET, NOW));
    const first = result.current;
    expect(first).toEqual(stored());
    const { result: again } = renderHook(() => useStoredTimer('ada'));
    expect(again.current).toBe(first);
    act(() => changeTimer('ada', { elapsedMs: 3000, startedAt: null }));
    expect(result.current?.state).toEqual({ elapsedMs: 3000, startedAt: null });
    act(() => clearTimer('ada'));
    expect(result.current).toBeNull();
  });

  it('suit un autre onglet : l’événement storage relit le stockage', () => {
    const { result } = renderHook(() => useStoredTimer('ada'));
    expect(result.current).toBeNull();
    localStorage.setItem(
      timerKey('ada'),
      JSON.stringify({ ...TARGET, day: '2026-11-24', elapsedMs: 0, startedAt: NOW }),
    );
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: timerKey('ada') }));
    });
    expect(result.current).toEqual(stored());
  });

  it('une autre clé du stockage ne relit rien', () => {
    const { result } = renderHook(() => useStoredTimer('ada'));
    const first = result.current;
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'autre.chose' }));
    });
    expect(result.current).toBe(first);
  });

  it('sans personne connectée : aucun chronomètre', () => {
    writeTimer('', stored());
    const { result } = renderHook(() => useStoredTimer(''));
    expect(result.current).toBeNull();
  });
});
