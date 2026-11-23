import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkingBanner } from './MarkingBanner';
import {
  TOAST_ACTION_TIMEOUT,
  TOAST_TIMEOUT,
  ToastRegion,
  createToastQueue,
  showToast,
} from './Toast';
import { violationsOf } from './test-utils';

afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  const queue = createToastQueue();
  const view = render(<ToastRegion queue={queue} label="Notifications" closeLabel="Fermer" />);
  return { queue, ...view };
}

describe('ToastRegion', () => {
  it('n’existe pas tant qu’aucun toast n’est affiché', () => {
    setup();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('est une région nommée, et le message est annoncé par une région vive (role alert)', () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: '3 tickets passés à « Validé »' });
    });
    const region = screen.getByRole('region', { name: 'Notifications' });
    const alert = within(region).getByRole('alert');
    expect(alert.textContent).toBe('3 tickets passés à « Validé »');
    expect(alert.getAttribute('aria-atomic')).toBe('true');
  });

  it('le toast est un dialogue d’alerte non modal, nommé par son message', () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé' });
    });
    const toast = screen.getByRole('alertdialog', { name: 'Ticket supprimé' });
    expect(toast.getAttribute('aria-modal')).toBe('false');
  });

  it('l’action est un bouton nommé : elle s’exécute puis ferme le toast', async () => {
    const user = userEvent.setup();
    const { queue } = setup();
    const onAction = vi.fn();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler', onAction });
    });
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('l’action s’active au clavier, avec Entrée', async () => {
    const user = userEvent.setup();
    const { queue } = setup();
    const onAction = vi.fn();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler', onAction });
    });
    screen.getByRole('button', { name: 'Annuler' }).focus();
    await user.keyboard('{Enter}');
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('l’action n’est pas dans la région vive : son nom n’est pas relu à chaque annonce', () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
    });
    const alert = screen.getByRole('alert');
    expect(within(alert).queryByRole('button')).toBeNull();
  });

  it('un toast sans action n’a pas de bouton, et disparaît seul après sa durée', () => {
    vi.useFakeTimers();
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Enregistré' });
    });
    expect(screen.queryByRole('button')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOAST_TIMEOUT - 1);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('un toast qui propose une action reste plus longtemps affiché', () => {
    vi.useFakeTimers();
    const { queue } = setup();
    expect(TOAST_ACTION_TIMEOUT).toBeGreaterThan(TOAST_TIMEOUT);
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_TIMEOUT + 1);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOAST_ACTION_TIMEOUT);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('un toast persistant porte un bouton de fermeture nommé, et ne disparaît pas seul', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { queue } = setup();
    const onClose = vi.fn();
    act(() => {
      showToast(queue, { message: 'Connexion perdue' }, { persistent: true, onClose });
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_ACTION_TIMEOUT * 3);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('au plus trois toasts sont affichés ; le suivant attend', () => {
    const { queue } = setup();
    act(() => {
      for (const n of [1, 2, 3, 4]) showToast(queue, { message: `Message ${n}` });
    });
    expect(screen.getAllByRole('alertdialog')).toHaveLength(3);
  });

  it('n’injecte aucune balise <style> et n’écrit aucun attribut style hors du conteneur de liste de React Aria', () => {
    const before = document.querySelectorAll('style').length;
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
    });
    expect(document.querySelectorAll('style').length).toBe(before);
    const toast = screen.getByRole('alertdialog');
    expect(toast.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('axe : aucun défaut, avec action et avec fermeture', async () => {
    const { queue } = setup();
    act(() => {
      showToast(queue, { message: 'Ticket supprimé', actionLabel: 'Annuler' });
      showToast(queue, { message: 'Connexion perdue' }, { persistent: true });
    });
    expect(await violationsOf(document.body)).toEqual([]);
  });
});

describe('MarkingBanner', () => {
  it('écrit le marquage tel que reçu dans le DOM (la casse affichée est celle du jeton), et le détail du haut', () => {
    render(
      <MarkingBanner detail="niveau le plus élevé affiché à l’écran">
        Diffusion restreinte
      </MarkingBanner>,
    );
    const note = screen.getByRole('note');
    expect(note.textContent).toBe('Diffusion restreinteniveau le plus élevé affiché à l’écran');
    expect(note.querySelector('.ath-marking__text')?.textContent).toBe('Diffusion restreinte');
  });

  it('le bandeau du bas est une copie visuelle : il est masqué aux technologies d’assistance et sans détail', () => {
    const { container } = render(
      <MarkingBanner edge="bottom" detail="ignoré">
        DIFFUSION RESTREINTE
      </MarkingBanner>,
    );
    const banner = container.querySelector('.ath-marking--bottom');
    expect(banner?.getAttribute('aria-hidden')).toBe('true');
    expect(banner?.getAttribute('role')).toBeNull();
    expect(banner?.querySelector('.ath-marking__detail')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('n’a ni bouton ni contrôle : il n’est pas masquable', () => {
    const { container } = render(<MarkingBanner>DIFFUSION RESTREINTE</MarkingBanner>);
    expect(container.querySelectorAll('button, a, [tabindex], input')).toHaveLength(0);
  });

  it('axe : aucun défaut, bandeaux du haut et du bas', async () => {
    const { container } = render(
      <>
        <MarkingBanner detail="contrôle export : non">DIFFUSION RESTREINTE</MarkingBanner>
        <MarkingBanner edge="bottom">DIFFUSION RESTREINTE</MarkingBanner>
      </>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
