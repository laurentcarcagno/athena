import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button, IconButton } from './Button';
import { DockedDrawer, Drawer, type DrawerProps } from './Drawer';
import { Modal } from './Modal';
import { violationsOf } from './test-utils';

/** jsdom ne lit pas la feuille de style du paquet : les jetons que le tiroir mesure sont posés ici, comme le thème le ferait. */
let tokens: HTMLStyleElement;
const BOUNDS =
  '--ath-drawer-width:480px;--ath-drawer-width-max:720px;--ath-drawer-resize-step:16px';
beforeEach(() => {
  tokens = document.createElement('style');
  tokens.textContent = `*{${BOUNDS}}`;
  document.head.append(tokens);
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});
afterEach(() => tokens.remove());

function Example(props: Partial<DrawerProps> & { startOpen?: boolean }) {
  const { startOpen = false, onOpenChange, ...rest } = props;
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <main>
        <Button onPress={() => setOpen(true)}>Ouvrir le détail</Button>
      </main>
      <Drawer
        label="Détail de SAT1-REQ-0042"
        closeLabel="Fermer"
        resizeLabel="Largeur du tiroir"
        header={<span>SAT1-REQ-0042</span>}
        actions={<IconButton icon="maximize" label="Ouvrir en pleine page" />}
        isOpen={open}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange?.(next);
        }}
        {...rest}
      >
        <label>
          Titre <input type="text" />
        </label>
      </Drawer>
    </>
  );
}

const opener = () => screen.getByRole('button', { name: 'Ouvrir le détail' });
const handle = () => screen.getByRole('separator', { name: 'Largeur du tiroir' });
const panel = () => screen.getByRole('dialog', { name: 'Détail de SAT1-REQ-0042' });
const liveWidth = () => panel().style.getPropertyValue('--drawer-live-width');
const openIt = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(opener());
  return screen.findByRole('dialog');
};

describe('Drawer, modal', () => {
  it('est fermé au départ ; ouvert, c’est une boîte de dialogue modale nommée', async () => {
    const user = userEvent.setup();
    render(<Example />);
    expect(screen.queryByRole('dialog')).toBeNull();
    const dialog = await openIt(user);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(panel()).toBe(dialog);
    expect(dialog.classList.contains('ath-drawer')).toBe(true);
    expect(dialog.parentElement?.classList.contains('ath-layer--drawer')).toBe(true);
  });

  it('écrit l’en-tête, les actions et le bouton Fermer ; le contenu est dans le corps', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const dialog = await openIt(user);
    expect(dialog.querySelector('.ath-drawer__header')?.textContent).toContain('SAT1-REQ-0042');
    expect(screen.getByRole('button', { name: 'Ouvrir en pleine page' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy();
    expect(
      dialog.querySelector('.ath-drawer__body')?.contains(screen.getByLabelText('Titre')),
    ).toBe(true);
  });

  it('le focus entre dans le tiroir et Tab boucle sans atteindre la page', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const dialog = await openIt(user);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    for (let i = 0; i < 12; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement), `Tab ${i + 1}`).toBe(true);
    }
    for (let i = 0; i < 12; i++) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement), `Maj Tab ${i + 1}`).toBe(true);
    }
  });

  it('Échap ferme le tiroir et le focus revient au bouton qui l’avait ouvert', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    opener().focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener()));
  });

  it('le bouton Fermer ferme et rend le focus', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await openIt(user);
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener()));
  });

  it('l’appui sur le voile ferme ; `isDismissable` à faux l’en empêche', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Example />);
    const dialog = await openIt(user);
    await user.click(screen.getByLabelText('Titre'));
    expect(screen.queryByRole('dialog')).toBe(dialog);
    await user.click(dialog.parentElement as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    unmount();

    render(<Example startOpen isDismissable={false} />);
    const again = await screen.findByRole('dialog');
    await user.click(again.parentElement as HTMLElement);
    expect(screen.queryByRole('dialog')).toBe(again);
  });

  it('masque la page aux lecteurs d’écran tant qu’il est ouvert, puis lève le masque', async () => {
    const user = userEvent.setup();
    render(<Example />);
    expect(screen.getByRole('main')).toBeTruthy();
    const dialog = await openIt(user);
    expect(screen.queryByRole('main')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ouvrir le détail' })).toBeNull();
    expect(dialog.closest('[aria-hidden="true"]')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('main')).toBeTruthy();
    expect(document.querySelectorAll('[aria-hidden="true"]').length).toBe(0);
  });

  it('bloque le défilement de la page par un attribut, sans style en ligne', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await openIt(user);
    expect(document.documentElement.hasAttribute('data-ath-scroll-locked')).toBe(true);
    expect(document.documentElement.style.overflow).toBe('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.documentElement.hasAttribute('data-ath-scroll-locked')).toBe(false);
  });

  it('n’injecte aucune balise <style>, même en simulant iOS (CSP de production)', async () => {
    const user = userEvent.setup();
    const platform = vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('iPhone');
    const agent = vi
      .spyOn(window.navigator, 'userAgent', 'get')
      .mockReturnValue(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      );
    try {
      render(<Example />);
      const before = document.querySelectorAll('style').length;
      await openIt(user);
      expect(document.querySelectorAll('style').length).toBe(before);
      expect(document.documentElement.style.overflow).not.toBe('hidden');
    } finally {
      platform.mockRestore();
      agent.mockRestore();
    }
  });

  it('une modale ouverte depuis le tiroir passe devant lui ; à sa fermeture le focus revient dans le tiroir', async () => {
    const user = userEvent.setup();
    function WithConfirm() {
      const [confirm, setConfirm] = useState(false);
      return (
        <Drawer
          label="Détail"
          closeLabel="Fermer"
          resizeLabel="Largeur du tiroir"
          isOpen
          onOpenChange={() => undefined}
        >
          <Button onPress={() => setConfirm(true)}>Supprimer</Button>
          <Modal
            role="alertdialog"
            title="Supprimer ce ticket ?"
            closeLabel="Fermer la confirmation"
            size="sm"
            isOpen={confirm}
            onOpenChange={setConfirm}
            footer={(close) => <Button onPress={close}>Garder</Button>}
          >
            <p>Les liens du ticket sont perdus.</p>
          </Modal>
        </Drawer>
      );
    }
    render(<WithConfirm />);
    await user.click(await screen.findByRole('button', { name: 'Supprimer' }));
    await screen.findByRole('alertdialog');
    expect(screen.queryByRole('dialog', { name: 'Détail' })).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Détail' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Supprimer' })),
    );
  });

  it('une fonction en enfant reçoit `close`', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Drawer
        label="Détail"
        closeLabel="Fermer"
        resizeLabel="Largeur du tiroir"
        isOpen
        onOpenChange={onOpenChange}
      >
        {(close) => <Button onPress={close}>Terminer</Button>}
      </Drawer>,
    );
    await user.click(await screen.findByRole('button', { name: 'Terminer' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});

describe('Drawer, largeur', () => {
  it('la poignée est un séparateur vertical nommé, de 480 à 720, à 480 au départ', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await openIt(user);
    const h = handle();
    expect(h.getAttribute('aria-orientation')).toBe('vertical');
    expect(h.getAttribute('aria-valuemin')).toBe('480');
    expect(h.getAttribute('aria-valuemax')).toBe('720');
    expect(h.getAttribute('aria-valuenow')).toBe('480');
    expect(h.getAttribute('tabindex')).toBe('0');
    // Sans largeur demandée, le tiroir garde celle du jeton : rien n'est écrit sur le panneau.
    expect(liveWidth()).toBe('');
  });

  it('← élargit et → rétrécit d’un pas ; Début et Fin vont aux bornes ; les bornes ne sont pas dépassées', async () => {
    const user = userEvent.setup();
    const onWidthChange = vi.fn();
    render(<Example onWidthChange={onWidthChange} />);
    await openIt(user);
    handle().focus();
    await user.keyboard('{ArrowLeft}');
    expect(handle().getAttribute('aria-valuenow')).toBe('496');
    expect(liveWidth()).toBe('496px');
    expect(onWidthChange).toHaveBeenLastCalledWith(496);
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(handle().getAttribute('aria-valuenow')).toBe('528');
    await user.keyboard('{ArrowRight}');
    expect(handle().getAttribute('aria-valuenow')).toBe('512');
    await user.keyboard('{End}');
    expect(handle().getAttribute('aria-valuenow')).toBe('720');
    expect(liveWidth()).toBe('720px');
    await user.keyboard('{ArrowLeft}');
    expect(handle().getAttribute('aria-valuenow')).toBe('720');
    await user.keyboard('{Home}');
    expect(handle().getAttribute('aria-valuenow')).toBe('480');
    await user.keyboard('{ArrowRight}');
    expect(handle().getAttribute('aria-valuenow')).toBe('480');
  });

  it('au pointeur, glisser vers la gauche élargit et vers la droite rétrécit, bornes comprises', async () => {
    const user = userEvent.setup();
    render(<Example defaultWidth={600} />);
    await openIt(user);
    const h = handle();
    expect(h.getAttribute('aria-valuenow')).toBe('600');
    // jsdom n'a pas `PointerEvent` : React Aria lit alors les événements de la souris, sur la fenêtre pour les déplacements.
    fireEvent.mouseDown(h, { button: 0, clientX: 500 });
    fireEvent.mouseMove(window, { button: 0, clientX: 460 });
    expect(handle().getAttribute('aria-valuenow')).toBe('640');
    fireEvent.mouseMove(window, { button: 0, clientX: 100 });
    expect(handle().getAttribute('aria-valuenow')).toBe('720');
    fireEvent.mouseMove(window, { button: 0, clientX: 700 });
    expect(handle().getAttribute('aria-valuenow')).toBe('480');
    fireEvent.mouseUp(window, { button: 0, clientX: 700 });
    fireEvent.mouseMove(window, { button: 0, clientX: 300 });
    expect(handle().getAttribute('aria-valuenow')).toBe('480');
  });

  it('la largeur demandée (`width`) est celle du tiroir, ramenée entre les bornes', async () => {
    const { rerender } = render(<Example startOpen width={600} />);
    await screen.findByRole('dialog');
    expect(handle().getAttribute('aria-valuenow')).toBe('600');
    expect(liveWidth()).toBe('600px');
    rerender(<Example startOpen width={900} />);
    expect(handle().getAttribute('aria-valuenow')).toBe('720');
    rerender(<Example startOpen width={100} />);
    expect(handle().getAttribute('aria-valuenow')).toBe('480');
  });

  it('un écran plus étroit que 720 borne le maximum ; plus étroit que 480, il n’y a plus de poignée', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 600, configurable: true });
    const { unmount } = render(<Example startOpen />);
    await screen.findByRole('dialog');
    expect(handle().getAttribute('aria-valuemax')).toBe('600');
    unmount();

    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    render(<Example startOpen />);
    await screen.findByRole('dialog');
    expect(screen.queryByRole('separator')).toBeNull();
    expect(liveWidth()).toBe('');
  });

  it('suit le redimensionnement de la fenêtre', async () => {
    render(<Example startOpen />);
    await screen.findByRole('dialog');
    expect(handle().getAttribute('aria-valuemax')).toBe('720');
    Object.defineProperty(window, 'innerWidth', { value: 640, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(handle().getAttribute('aria-valuemax')).toBe('640');
  });

  it('sans les jetons (aucun thème chargé), le tiroir n’est pas redimensionnable', async () => {
    tokens.textContent = '';
    render(<Example startOpen />);
    await screen.findByRole('dialog');
    expect(screen.queryByRole('separator')).toBeNull();
  });
});

describe('Drawer, accessibilité', () => {
  it('n’a aucun défaut détectable', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await openIt(user);
    expect(await violationsOf(document.body)).toEqual([]);
  });
});

describe('DockedDrawer, fixé à côté de la page', () => {
  function Docked({ onClose = () => undefined }: { onClose?: () => void }) {
    return (
      <>
        <main>
          <button type="button">Ligne de la liste</button>
        </main>
        <aside aria-label="Détail de SAT1-REQ-0042">
          <DockedDrawer
            closeLabel="Fermer"
            closeShortcut="Échap"
            closeKeyShortcuts="Escape"
            resizeLabel="Largeur du tiroir"
            header={<span>SAT1-REQ-0042</span>}
            actions={<IconButton icon="maximize" label="Ouvrir en pleine page" />}
            onClose={onClose}
          >
            <p>Corps du ticket</p>
          </DockedDrawer>
        </aside>
      </>
    );
  }

  it('n’est pas modal : pas de voile, pas de dialogue, la page reste accessible et au clavier', async () => {
    const user = userEvent.setup();
    render(<Docked />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.ath-layer')).toBeNull();
    expect(screen.getByText('Corps du ticket')).toBeTruthy();
    // la liste voisine reste atteignable : le focus n'est pas piégé dans le tiroir
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ligne de la liste' }));
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Ouvrir en pleine page' }),
    );
  });

  it('le bouton Fermer appelle onClose, avec la touche dans son info-bulle ; Échap relève de la coque, pas du composant', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Docked onClose={onClose} />);
    const close = screen.getByRole('button', { name: 'Fermer' });
    // Le texte de l'info-bulle est traduit, l'attribut garde le nom standard.
    expect(close.getAttribute('aria-keyshortcuts')).toBe('Escape');
    await user.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
    onClose.mockClear();
    screen.getByText('Corps du ticket').focus();
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a la poignée de largeur du tiroir modal, bornée par les mêmes jetons ; Début et Fin vont aux bornes', async () => {
    const user = userEvent.setup();
    const widths: number[] = [];
    render(
      <DockedDrawer
        closeLabel="Fermer"
        resizeLabel="Largeur du tiroir"
        onClose={() => undefined}
        onWidthChange={(w) => widths.push(w)}
      >
        <p>Corps</p>
      </DockedDrawer>,
    );
    const separator = screen.getByRole('separator', { name: 'Largeur du tiroir' });
    expect(separator.getAttribute('aria-valuemin')).toBe('480');
    expect(separator.getAttribute('aria-valuemax')).toBe('720');
    separator.focus();
    await user.keyboard('{End}');
    expect(widths.at(-1)).toBe(720);
    await user.keyboard('{Home}');
    expect(widths.at(-1)).toBe(480);
  });

  it('prend le focus à la demande (ref), et jamais de lui-même', () => {
    const ref = { current: null as HTMLDivElement | null };
    render(
      <DockedDrawer ref={ref} closeLabel="Fermer" resizeLabel="Largeur" onClose={() => undefined}>
        <p>Corps</p>
      </DockedDrawer>,
    );
    expect(document.activeElement).toBe(document.body);
    ref.current?.focus();
    expect(document.activeElement).toBe(ref.current);
  });

  it('axe : aucun défaut', async () => {
    const { container } = render(<Docked />);
    expect(await violationsOf(container)).toEqual([]);
  });
});
