// @vitest-environment jsdom
import { render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { TicketSequenceProvider, useNeighbors, useTicketSequence } from './sequence';

const wrap = ({ children }: { children: ReactNode }) => (
  <TicketSequenceProvider>{children}</TicketSequenceProvider>
);

function List({ keys }: { keys: readonly string[] | null }) {
  useTicketSequence(keys);
  return null;
}

const KEYS = ['SAT1-REQ-0001', 'SAT1-REQ-0002', 'SAT1-REQ-0003'];

describe('ordre des tickets de la liste', () => {
  it('sans liste, le ticket n’a ni suivant ni précédent', () => {
    const { result } = renderHook(() => useNeighbors('SAT1-REQ-0002'), { wrapper: wrap });
    expect(result.current).toEqual({ previous: null, next: null });
  });

  it('les voisins sont ceux de la liste montrée ; aux bords, il en manque un', () => {
    const { result } = renderHook(
      () => {
        useTicketSequence(KEYS);
        return [
          useNeighbors('SAT1-REQ-0001'),
          useNeighbors('SAT1-REQ-0002'),
          useNeighbors('SAT1-REQ-0003'),
        ];
      },
      { wrapper: wrap },
    );
    expect(result.current).toEqual([
      { previous: null, next: 'SAT1-REQ-0002' },
      { previous: 'SAT1-REQ-0001', next: 'SAT1-REQ-0003' },
      { previous: 'SAT1-REQ-0002', next: null },
    ]);
  });

  it('un ticket qui n’est pas dans la liste n’a pas de voisin', () => {
    const { result } = renderHook(
      () => {
        useTicketSequence(KEYS);
        return useNeighbors('SAT1-REQ-0099');
      },
      { wrapper: wrap },
    );
    expect(result.current).toEqual({ previous: null, next: null });
  });

  it('la liste suit les clés quand elles changent, et disparaît avec l’écran', () => {
    const seen: ReturnType<typeof useNeighbors>[] = [];
    function Probe() {
      seen.push(useNeighbors('SAT1-REQ-0002'));
      return null;
    }
    const { rerender } = render(
      <TicketSequenceProvider>
        <List keys={KEYS} />
        <Probe />
      </TicketSequenceProvider>,
    );
    expect(seen.at(-1)).toEqual({ previous: 'SAT1-REQ-0001', next: 'SAT1-REQ-0003' });
    rerender(
      <TicketSequenceProvider>
        <List keys={['SAT1-REQ-0002', 'SAT1-REQ-0009']} />
        <Probe />
      </TicketSequenceProvider>,
    );
    expect(seen.at(-1)).toEqual({ previous: null, next: 'SAT1-REQ-0009' });
    rerender(
      <TicketSequenceProvider>
        <Probe />
      </TicketSequenceProvider>,
    );
    expect(seen.at(-1)).toEqual({ previous: null, next: null });
  });

  it('la dernière liste déclarée l’emporte ; la retirer rend la précédente', () => {
    const seen: ReturnType<typeof useNeighbors>[] = [];
    function Probe() {
      seen.push(useNeighbors('SAT1-REQ-0002'));
      return null;
    }
    const { rerender } = render(
      <TicketSequenceProvider>
        <List keys={KEYS} />
        <List keys={['SAT1-REQ-0002', 'SAT1-REQ-0005']} />
        <Probe />
      </TicketSequenceProvider>,
    );
    expect(seen.at(-1)).toEqual({ previous: null, next: 'SAT1-REQ-0005' });
    rerender(
      <TicketSequenceProvider>
        <List keys={KEYS} />
        <Probe />
      </TicketSequenceProvider>,
    );
    expect(seen.at(-1)).toEqual({ previous: 'SAT1-REQ-0001', next: 'SAT1-REQ-0003' });
  });

  it('un nouveau tableau de même contenu ne redéclare rien', () => {
    let renders = 0;
    function Probe() {
      renders += 1;
      useNeighbors('SAT1-REQ-0002');
      return null;
    }
    const { rerender } = render(
      <TicketSequenceProvider>
        <List keys={[...KEYS]} />
        <Probe />
      </TicketSequenceProvider>,
    );
    const before = renders;
    rerender(
      <TicketSequenceProvider>
        <List keys={[...KEYS]} />
        <Probe />
      </TicketSequenceProvider>,
    );
    // un seul rendu de plus : celui de la relecture, pas une nouvelle déclaration
    expect(renders - before).toBe(1);
  });
});
