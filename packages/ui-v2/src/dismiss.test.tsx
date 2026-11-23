import { fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { OVERLAY_CLASS, useDismissOnOutsidePress } from './dismiss';

function Probe({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePress(open, onDismiss, [trigger, panel]);
  return (
    <>
      <button ref={trigger} type="button">
        Déclencheur
      </button>
      <div ref={panel}>
        <span>Dans le panneau</span>
      </div>
      <div className={OVERLAY_CLASS}>
        <span>Autre panneau flottant</span>
      </div>
      <p>Dehors</p>
    </>
  );
}

describe('useDismissOnOutsidePress', () => {
  it('ferme à un appui hors du déclencheur et du panneau', () => {
    const onDismiss = vi.fn();
    render(<Probe open onDismiss={onDismiss} />);
    fireEvent.pointerDown(screen.getByText('Dehors'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it('ne ferme pas à un appui sur le déclencheur, dans le panneau ou dans un autre panneau flottant', () => {
    const onDismiss = vi.fn();
    render(<Probe open onDismiss={onDismiss} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Déclencheur' }));
    fireEvent.pointerDown(screen.getByText('Dans le panneau'));
    fireEvent.pointerDown(screen.getByText('Autre panneau flottant'));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('n’écoute rien tant que le panneau est fermé', () => {
    const onDismiss = vi.fn();
    render(<Probe open={false} onDismiss={onDismiss} />);
    fireEvent.pointerDown(screen.getByText('Dehors'));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('cesse d’écouter à la fermeture et au démontage', () => {
    const onDismiss = vi.fn();
    const { rerender, unmount } = render(<Probe open onDismiss={onDismiss} />);
    rerender(<Probe open={false} onDismiss={onDismiss} />);
    fireEvent.pointerDown(document.body);
    expect(onDismiss).not.toHaveBeenCalled();
    rerender(<Probe open onDismiss={onDismiss} />);
    unmount();
    fireEvent.pointerDown(document.body);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('appelle toujours la dernière fonction reçue, sans réécouter', () => {
    const first = vi.fn();
    const second = vi.fn();
    const add = vi.spyOn(document, 'addEventListener');
    const { rerender } = render(<Probe open onDismiss={first} />);
    const listens = add.mock.calls.filter(([type]) => type === 'pointerdown').length;
    rerender(<Probe open onDismiss={second} />);
    expect(add.mock.calls.filter(([type]) => type === 'pointerdown').length).toBe(listens);
    fireEvent.pointerDown(document.body);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });
});
