import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Timer, type TimerMessages } from './Timer';
import { startTimer, type TimerState } from './timer-model';
import { violationsOf } from './test-utils';

const KEY = 'SAT1-TSK-0108';
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const messages: TimerMessages = {
  running: (key) => `Chronomètre en cours sur ${key}, mettre en pause`,
  paused: (key) => `Chronomètre en pause sur ${key}, reprendre`,
  spoken: ({ hours, minutes, seconds }) => `${hours} h ${minutes} min ${seconds} s`,
};

/** L'appelant garde l'état, comme dans l'application. */
function Harness({
  initial,
  onChange,
  now,
}: {
  initial: TimerState;
  onChange?: (next: TimerState) => void;
  now?: () => number;
}) {
  const [state, setState] = useState(initial);
  return (
    <Timer
      ticketKey={KEY}
      state={state}
      messages={messages}
      onChange={(next) => {
        setState(next);
        onChange?.(next);
      }}
      {...(now ? { now } : {})}
    />
  );
}

const pill = () => screen.getByRole('button');
const time = () => pill().querySelector('.ath-timer__time')?.textContent;

describe('Timer', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-11-24T08:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('en cours : la clé, la durée, le pictogramme de pause et le nom qui dit l’état et l’action', () => {
    const start = Date.now() - (HOUR + 24 * MINUTE + 10 * SECOND);
    render(<Harness initial={{ elapsedMs: 0, startedAt: start }} />);
    expect(pill().getAttribute('aria-label')).toBe(
      'Chronomètre en cours sur SAT1-TSK-0108, mettre en pause',
    );
    expect(pill().textContent).toContain(KEY);
    expect(time()).toBe('1:24:10');
    expect(pill().className).not.toContain('ath-timer--paused');
    expect(pill().querySelector('.ath-icon path')?.getAttribute('d')).toBe('M8 5v14 M16 5v14');
  });

  it('avance chaque seconde, à la seconde entière, sans dérive', () => {
    render(<Harness initial={startTimer(Date.now())} />);
    expect(time()).toBe('0:00:00');
    act(() => vi.advanceTimersByTime(SECOND));
    expect(time()).toBe('0:00:01');
    act(() => vi.advanceTimersByTime(59 * SECOND));
    expect(time()).toBe('0:01:00');
    act(() => vi.advanceTimersByTime(HOUR));
    expect(time()).toBe('1:01:00');
  });

  it('se cale sur la seconde de la durée même quand elle démarre au milieu d’une seconde', () => {
    render(<Harness initial={{ elapsedMs: 400, startedAt: Date.now() }} />);
    expect(time()).toBe('0:00:00');
    act(() => vi.advanceTimersByTime(599));
    expect(time()).toBe('0:00:00');
    act(() => vi.advanceTimersByTime(1));
    expect(time()).toBe('0:00:01');
  });

  it('un appui met en pause : la durée se fige, l’état change de nom, de pictogramme et de forme', () => {
    const onChange = vi.fn();
    render(<Harness initial={startTimer(Date.now())} onChange={onChange} />);
    act(() => vi.advanceTimersByTime(5 * SECOND));
    fireEvent.click(pill());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toEqual({ elapsedMs: 5 * SECOND, startedAt: null });
    expect(pill().getAttribute('aria-label')).toBe(
      'Chronomètre en pause sur SAT1-TSK-0108, reprendre',
    );
    expect(pill().className).toContain('ath-timer--paused');
    expect(pill().querySelector('.ath-icon path')?.getAttribute('d')).toBe('M7 4l13 8-13 8z');
    act(() => vi.advanceTimersByTime(HOUR));
    expect(time()).toBe('0:00:05');
  });

  it('en pause, aucune minuterie ne tourne (rien à redessiner)', () => {
    render(<Harness initial={{ elapsedMs: 5 * SECOND, startedAt: null }} />);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('une reprise repart de la durée cumulée, sans compter la pause', () => {
    render(<Harness initial={{ elapsedMs: 5 * SECOND, startedAt: null }} />);
    act(() => vi.advanceTimersByTime(10 * MINUTE));
    fireEvent.click(pill());
    expect(pill().getAttribute('aria-label')).toContain('en cours');
    expect(time()).toBe('0:00:05');
    act(() => vi.advanceTimersByTime(3 * SECOND));
    expect(time()).toBe('0:00:08');
  });

  it('s’actionne au clavier : Entrée et Espace', () => {
    const onChange = vi.fn();
    render(<Harness initial={startTimer(Date.now())} onChange={onChange} />);
    pill().focus();
    for (const key of ['Enter', ' ']) {
      fireEvent.keyDown(pill(), { key });
      fireEvent.keyUp(pill(), { key });
    }
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(pill().getAttribute('aria-label')).toContain('en cours');
  });

  it('le nom ne contient pas la durée (il ne change pas chaque seconde) ; la durée se lit à la demande, hors région live', () => {
    render(<Harness initial={{ elapsedMs: HOUR + 24 * MINUTE + 10 * SECOND, startedAt: null }} />);
    expect(pill().getAttribute('aria-label')).not.toMatch(/\d:\d\d/);
    const describedBy = pill().getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const spoken = document.getElementById(describedBy ?? '');
    expect(spoken?.textContent).toBe('1 h 24 min 10 s');
    expect(pill().closest('[aria-live]')).toBeNull();
    expect(pill().querySelector('[aria-live], [role="status"], [role="timer"]')).toBeNull();
  });

  it('lit l’horloge donnée à la place de Date.now', () => {
    let clock = 5_000_000;
    render(<Harness initial={startTimer(5_000_000)} now={() => clock} />);
    expect(time()).toBe('0:00:00');
    clock += 65 * SECOND;
    act(() => vi.advanceTimersByTime(SECOND));
    expect(time()).toBe('0:01:05');
  });

  it('rend la main à l’heure retardée d’un onglet en arrière-plan : la durée se recalcule, elle ne s’additionne pas', () => {
    render(<Harness initial={startTimer(Date.now())} />);
    // L'onglet dort : l'horloge avance de dix minutes, aucune minuterie n'a tourné.
    vi.setSystemTime(Date.now() + 10 * MINUTE);
    act(() => vi.advanceTimersByTime(SECOND));
    expect(time()).toBe('0:10:01');
  });

  it('démonté, il n’y a plus de minuterie', () => {
    const { unmount } = render(<Harness initial={startTimer(Date.now())} />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('n’a aucun défaut d’accessibilité détectable, en cours et en pause', async () => {
    vi.useRealTimers();
    const { container, unmount } = render(<Harness initial={startTimer(Date.now())} />);
    expect(await violationsOf(container)).toEqual([]);
    unmount();
    const paused = render(<Harness initial={{ elapsedMs: 5 * SECOND, startedAt: null }} />);
    expect(await violationsOf(paused.container)).toEqual([]);
  });
});
