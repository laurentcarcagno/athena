import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from './event-stream';
import { useStreamEvent, useStreamStatus } from './stream-hooks';
import { useLockChanges, useTicketChanges } from './ticket-events';

/** Un seul `EventSource` simulé : le flux partagé de la fenêtre. */
const sources: Array<{
  emit: (type: string, payload: unknown) => void;
  open: () => void;
  closed: boolean;
}> = [];

class FakeEventSource {
  readyState = 0;
  closed = false;
  private readonly listeners = new Map<string, Array<(event: { data?: unknown }) => void>>();
  constructor() {
    const self = this;
    sources.push({
      emit: (type, payload) =>
        self.listeners.get(type)?.forEach((l) => l({ data: JSON.stringify(payload) })),
      open: () => self.listeners.get('open')?.forEach((l) => l({})),
      get closed() {
        return self.closed;
      },
    });
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close(): void {
    this.closed = true;
  }
}

const change = (project: string, key = `${project}-T-0001`) => ({
  id: '1',
  event: 'artifact.updated',
  key,
  project,
  fields: ['title'],
});

beforeEach(() => {
  sources.length = 0;
  vi.stubGlobal('EventSource', FakeEventSource);
});
afterEach(() => {
  resetSharedEventStream();
  vi.unstubAllGlobals();
});

describe('changements de tickets', () => {
  it('ne réveille que les pages du projet concerné et se désabonne au démontage', () => {
    const handler = vi.fn();
    const { unmount } = renderHook(() => useTicketChanges('ARI', handler));
    expect(sources).toHaveLength(1);
    act(() => sources[0]!.emit('ticket', change('NOVA')));
    expect(handler).not.toHaveBeenCalled();
    act(() => sources[0]!.emit('ticket', change('ARI')));
    expect(handler).toHaveBeenCalledTimes(1);
    unmount();
    expect(sources[0]!.closed).toBe(true);
    act(() => sources[0]!.emit('ticket', change('ARI')));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('sans projet, tous les changements arrivent', () => {
    const handler = vi.fn();
    renderHook(() => useTicketChanges(undefined, handler));
    act(() => sources[0]!.emit('ticket', change('NOVA')));
    act(() => sources[0]!.emit('ticket', change('ARI')));
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('plusieurs écrans et plusieurs types partagent une seule connexion', () => {
    const tickets = vi.fn();
    const unread = vi.fn();
    const a = renderHook(() => useTicketChanges('ARI', tickets));
    const b = renderHook(() => useTicketChanges('NOVA', tickets));
    renderHook(() => useStreamEvent('unread', unread));
    expect(sources).toHaveLength(1);
    act(() => sources[0]!.emit('unread', { count: 2 }));
    expect(unread).toHaveBeenCalledWith({ count: 2 });
    a.unmount();
    expect(sources[0]!.closed).toBe(false);
    b.unmount();
    expect(sources[0]!.closed).toBe(false); // l'abonné « unread » reste
  });

  it('le dernier gestionnaire est toujours appelé, sans réabonnement', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ handler }) => useTicketChanges('ARI', handler), {
      initialProps: { handler: first },
    });
    rerender({ handler: second });
    expect(sources).toHaveLength(1);
    act(() => sources[0]!.emit('ticket', change('ARI')));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('état du flux', () => {
  it('se met à jour sans ouvrir le flux', () => {
    const { result } = renderHook(() => useStreamStatus());
    expect(result.current).toBe('idle');
    expect(sources).toHaveLength(0);
    renderHook(() => useStreamEvent('unread', () => undefined));
    expect(result.current).toBe('connecting');
    act(() => sources[0]!.open());
    expect(result.current).toBe('open');
  });
});

describe('verrous d’édition', () => {
  const lockChange = (project: string, event = 'taken') => ({
    id: '7',
    event,
    key: `${project}-T-0001`,
    project,
    holder: 'u-alice',
    holderName: 'Alice Martin',
    since: '2026-11-26T10:00:00.000Z',
    expiresAt: '2026-11-26T10:05:00.000Z',
  });

  it('remet les événements `lock` du projet, avec le titulaire, et ignore ceux des autres projets', () => {
    const handler = vi.fn();
    const { unmount } = renderHook(() => useLockChanges('ARI', handler));
    act(() => sources[0]!.emit('lock', lockChange('NOVA')));
    expect(handler).not.toHaveBeenCalled();
    act(() => sources[0]!.emit('lock', lockChange('ARI', 'taken_over')));
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'taken_over',
        key: 'ARI-T-0001',
        holderName: 'Alice Martin',
      }),
    );
    unmount();
    expect(sources[0]!.closed).toBe(true);
  });

  it('un événement `lock` ne réveille pas les abonnés aux changements de tickets', () => {
    const tickets = vi.fn();
    renderHook(() => useTicketChanges('ARI', tickets));
    act(() => sources[0]!.emit('lock', lockChange('ARI')));
    expect(tickets).not.toHaveBeenCalled();
  });
});
