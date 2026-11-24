import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Drawer } from './Drawer';
import { MenuButton } from './Menu';
import { Modal, type ModalProps } from './Modal';
import { Select } from './Select';
import { ToastRegion, createToastQueue, showToast } from './Toast';
import { violationsOf } from './test-utils';

type Overrides = Pick<ModalProps, 'size' | 'placement' | 'role' | 'isDismissable'> & {
  children?: ReactNode;
};

/** Une page avec son bouton d'ouverture, hors de la modale : l'état est tenu ici, comme le fait l'appelant. */
function Example({
  onOpenChange,
  startOpen = false,
  ...overrides
}: Overrides & { onOpenChange?: (open: boolean) => void; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <main>
        <h1>Tracker</h1>
        <Button onPress={() => setOpen(true)}>Créer un ticket</Button>
        <p>Ailleurs</p>
      </main>
      <Modal
        title="Créer un ticket"
        description="Le ticket rejoint le tracker courant."
        closeLabel="Fermer"
        isOpen={open}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange?.(next);
        }}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              Annuler
            </Button>
            <Button variant="primary" onPress={close}>
              Créer
            </Button>
          </>
        )}
        {...overrides}
      >
        {overrides.children ?? (
          <label>
            Titre <input type="text" />
          </label>
        )}
      </Modal>
    </>
  );
}

const opener = () => screen.getByRole('button', { name: 'Créer un ticket' });
const openIt = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(opener());
  return screen.findByRole('dialog');
};

describe('Modal', () => {
  it('est fermée au départ : rien dans le document, et la page n’est pas bloquée', () => {
    render(<Example />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.documentElement.hasAttribute('data-ath-scroll-locked')).toBe(false);
  });

  it('s’ouvre en boîte de dialogue modale, nommée par son titre et décrite par son texte d’aide', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const dialog = await openIt(user);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByRole('dialog', { name: 'Créer un ticket' })).toBe(dialog);
    const described = dialog.getAttribute('aria-describedby');
    expect(document.getElementById(described ?? '')?.textContent).toBe(
      'Le ticket rejoint le tracker courant.',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Créer un ticket' })).toBeTruthy();
  });

  it('le focus entre dans la modale à l’ouverture', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const dialog = await openIt(user);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  });

  it('Tab et Maj Tab bouclent dans la modale, sans jamais atteindre la page', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const dialog = await openIt(user);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    // Fermer, Titre, Annuler, Créer : quatre arrêts. Dix appuis dépassent plusieurs tours.
    for (let i = 0; i < 10; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement), `Tab ${i + 1}`).toBe(true);
    }
    for (let i = 0; i < 10; i++) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement), `Maj Tab ${i + 1}`).toBe(true);
    }
  });

  it('Échap ferme la modale et rend le focus au bouton qui l’avait ouverte', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    opener().focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(document.activeElement).toBe(opener()));
  });

  it('le bouton Fermer et les boutons du pied ferment, et le focus revient au bouton', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await openIt(user);
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener()));
    await openIt(user);
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener()));
  });

  it('l’appui sur le voile ferme ; l’appui dans le panneau ne ferme pas', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const dialog = await openIt(user);
    await user.click(screen.getByLabelText('Titre'));
    await user.click(screen.getByRole('heading', { level: 2 }));
    expect(screen.queryByRole('dialog')).toBe(dialog);
    const scrim = dialog.parentElement as HTMLElement;
    expect(scrim.classList.contains('ath-layer')).toBe(true);
    await user.click(scrim);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un appui sur le voile ne prend pas le focus : le panneau garde `Échap`', async () => {
    const user = userEvent.setup();
    render(<Example isDismissable={false} />);
    const dialog = await openIt(user);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    // `fireEvent.mouseDown` n'atteint pas le voile (React Aria intercepte l'événement sous jsdom) : user-event applique, lui,
    // l'action par défaut de l'appui, qui déplace le focus sauf si `mousedown` est annulé.
    await user.pointer({ keys: '[MouseLeft>]', target: dialog.parentElement as HTMLElement });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('`isDismissable` à faux : le voile ne ferme pas, Échap ferme encore', async () => {
    const user = userEvent.setup();
    render(<Example isDismissable={false} />);
    const dialog = await openIt(user);
    await user.click(dialog.parentElement as HTMLElement);
    expect(screen.queryByRole('dialog')).toBe(dialog);
    // L'appui sur le voile peut avoir pris le focus (jsdom) : `Échap` est envoyé au panneau, qui l'écoute.
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('une boîte d’alerte est un `alertdialog` décrit par son texte, que le voile ne ferme pas', async () => {
    const user = userEvent.setup();
    render(
      <Example role="alertdialog" size="sm">
        <p>Les liens du ticket sont perdus.</p>
      </Example>,
    );
    await user.click(opener());
    const dialog = await screen.findByRole('alertdialog', { name: 'Créer un ticket' });
    expect(dialog.classList.contains('ath-modal--sm')).toBe(true);
    await user.click(dialog.parentElement as HTMLElement);
    expect(screen.queryByRole('alertdialog')).toBe(dialog);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('sans texte d’aide, une boîte d’alerte est décrite par son corps', async () => {
    const user = userEvent.setup();
    render(
      <Modal
        role="alertdialog"
        title="Supprimer ce ticket ?"
        closeLabel="Fermer"
        isOpen
        onOpenChange={() => undefined}
      >
        <p>Les liens du ticket sont perdus.</p>
      </Modal>,
    );
    await user.tab();
    const dialog = await screen.findByRole('alertdialog', { name: 'Supprimer ce ticket ?' });
    const body = document.getElementById(dialog.getAttribute('aria-describedby') ?? '');
    expect(body?.textContent).toBe('Les liens du ticket sont perdus.');
  });

  it('sans titre, la modale est nommée par `label` et l’appelant dessine l’intérieur', async () => {
    render(
      <Modal label="Palette de commandes" isOpen onOpenChange={() => undefined}>
        <input aria-label="Commande" />
      </Modal>,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Palette de commandes' });
    expect(dialog.classList.contains('ath-modal--bare')).toBe(true);
    expect(dialog.querySelector('header')).toBeNull();
    expect(screen.getByLabelText('Commande')).toBeTruthy();
  });

  it('une fonction en enfant reçoit `close`', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Modal label="Réglages" isOpen onOpenChange={onOpenChange}>
        {(close) => <Button onPress={close}>Terminer</Button>}
      </Modal>,
    );
    await user.click(await screen.findByRole('button', { name: 'Terminer' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('placée en haut, la couche porte la classe de placement', async () => {
    const user = userEvent.setup();
    render(<Example placement="top" />);
    const dialog = await openIt(user);
    expect(dialog.parentElement?.classList.contains('ath-layer--top')).toBe(true);
  });
});

describe('Modal, reste de la page', () => {
  it('masque la page aux lecteurs d’écran tant qu’elle est ouverte, puis lève le masque', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const page = screen.getByRole('main').parentElement as HTMLElement;
    expect(page.getAttribute('aria-hidden')).toBeNull();
    const dialog = await openIt(user);
    // La page (et tout ce qui est hors de la modale) est masquée : le texte « Ailleurs » n'est plus dans l'arbre d'accessibilité.
    await waitFor(() =>
      expect(screen.getByRole('main', { hidden: true }).closest('[aria-hidden]')).not.toBeNull(),
    );
    expect(screen.queryByRole('main')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Créer un ticket' })).toBeNull();
    // La modale, elle, reste visible et nommée.
    expect(dialog.closest('[aria-hidden="true"]')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Créer un ticket' })).toBeTruthy();
    expect(document.querySelectorAll('[aria-hidden="true"]').length).toBe(0);
  });

  it('bloque le défilement par un attribut de la racine, sans style en ligne, et le lève à la fermeture', async () => {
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

  it('plusieurs couches empilées : la page reste bloquée tant qu’il en reste une', async () => {
    function Stack({ second }: { second: boolean }) {
      return (
        <Modal label="Première" isOpen onOpenChange={() => undefined}>
          <Modal label="Seconde" isOpen={second} onOpenChange={() => undefined}>
            <p>Texte</p>
          </Modal>
        </Modal>
      );
    }
    const { rerender } = render(<Stack second />);
    await screen.findByRole('dialog', { name: 'Seconde' });
    expect(document.documentElement.hasAttribute('data-ath-scroll-locked')).toBe(true);
    rerender(<Stack second={false} />);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Seconde' })).toBeNull());
    expect(document.documentElement.hasAttribute('data-ath-scroll-locked')).toBe(true);
    rerender(<></>);
    expect(document.documentElement.hasAttribute('data-ath-scroll-locked')).toBe(false);
  });
});

describe('Modal, ce qui s’ouvre depuis la modale', () => {
  const Inside = ({ onOpenChange }: { onOpenChange: (open: boolean) => void }) => (
    <Modal label="Réglages" isOpen onOpenChange={onOpenChange}>
      <Select
        label="Priorité"
        options={[
          { id: 'low', label: 'Basse' },
          { id: 'high', label: 'Haute' },
        ]}
      />
      <MenuButton label="Actions" items={[{ id: 'copy', label: 'Copier le lien' }]} />
    </Modal>
  );

  it('la liste d’un Select reste lisible : elle est dans la couche, non masquée', async () => {
    const user = userEvent.setup();
    render(<Inside onOpenChange={() => undefined} />);
    await user.click(await screen.findByRole('button', { name: /Priorité/ }));
    const list = await screen.findByRole('listbox');
    expect(list.closest('[aria-hidden="true"]')).toBeNull();
    expect(list.closest('.ath-layer')).not.toBeNull();
  });

  it('choisir une option ne ferme pas la modale ; Échap ferme la liste d’abord, puis la modale', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Inside onOpenChange={onOpenChange} />);
    await user.click(await screen.findByRole('button', { name: /Priorité/ }));
    await user.click(await screen.findByRole('option', { name: 'Haute' }));
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Priorité/ }));
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('un menu ouvert dans la modale reste lisible, et un appui sur une entrée ne ferme pas la modale', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Inside onOpenChange={onOpenChange} />);
    await user.click(await screen.findByRole('button', { name: /Actions/ }));
    const menu = await screen.findByRole('menu');
    expect(menu.closest('[aria-hidden="true"]')).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Copier le lien' }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('une seconde modale, ouverte depuis la première, la masque, et la première reparaît à sa fermeture', async () => {
    const user = userEvent.setup();
    function Nested() {
      const [inner, setInner] = useState(false);
      return (
        <Modal label="Première" isOpen onOpenChange={() => undefined}>
          <Button onPress={() => setInner(true)}>Supprimer</Button>
          <Modal
            role="alertdialog"
            title="Supprimer ce ticket ?"
            closeLabel="Fermer"
            size="sm"
            isOpen={inner}
            onOpenChange={setInner}
            footer={(close) => <Button onPress={close}>Garder</Button>}
          >
            <p>Les liens du ticket sont perdus.</p>
          </Modal>
        </Modal>
      );
    }
    render(<Nested />);
    await user.click(await screen.findByRole('button', { name: 'Supprimer' }));
    await screen.findByRole('alertdialog');
    expect(screen.queryByRole('dialog', { name: 'Première' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Garder' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Première' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Supprimer' })),
    );
  });
});

describe('Modal, toasts', () => {
  it('un toast émis pendant que la modale est ouverte reste lisible (région « top layer »), hors du masque', async () => {
    const queue = createToastQueue();
    render(
      <>
        <ToastRegion queue={queue} label="Notifications" closeLabel="Fermer le message" />
        <Modal label="Réglages" isOpen onOpenChange={() => undefined}>
          <Button>Enregistrer</Button>
        </Modal>
      </>,
    );
    await screen.findByRole('dialog');
    act(() => {
      showToast(queue, {
        message: 'Ticket créé',
        actionLabel: 'Annuler',
        onAction: () => undefined,
      });
    });
    const region = await screen.findByRole('region', { name: 'Notifications' });
    expect(region.getAttribute('data-react-aria-top-layer')).not.toBeNull();
    expect(region.closest('[aria-hidden="true"]')).toBeNull();
    expect(within(region).getByRole('alert').textContent).toContain('Ticket créé');
    expect(within(region).getByRole('button', { name: 'Annuler' })).toBeTruthy();
    // Le reste de la page, lui, est bien masqué.
    expect(document.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
  });

  it('atteignable au clavier : F6 (point de repère) mène du panneau au toast, que le piège de focus laisse faire', async () => {
    const user = userEvent.setup();
    const queue = createToastQueue();
    render(
      <>
        <ToastRegion queue={queue} label="Notifications" closeLabel="Fermer le message" />
        <Modal label="Réglages" isOpen onOpenChange={() => undefined}>
          <Button>Enregistrer</Button>
        </Modal>
      </>,
    );
    await screen.findByRole('dialog');
    act(() => {
      showToast(queue, {
        message: 'Ticket créé',
        actionLabel: 'Annuler',
        onAction: () => undefined,
      });
    });
    const region = await screen.findByRole('region', { name: 'Notifications' });
    await user.keyboard('{F6}');
    await waitFor(() => expect(region.contains(document.activeElement)).toBe(true));
    // Le piège de focus ne ramène pas le focus au panneau.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(region.contains(document.activeElement)).toBe(true);
  });

  it('F6 ou Maj F6 depuis la région des toasts rend le focus à ce qui l’avait dans le panneau', async () => {
    const user = userEvent.setup();
    const queue = createToastQueue();
    render(
      <>
        <ToastRegion queue={queue} label="Notifications" closeLabel="Fermer le message" />
        <Modal label="Réglages" isOpen onOpenChange={() => undefined}>
          <Button>Premier</Button>
          <Button>Enregistrer</Button>
        </Modal>
      </>,
    );
    await screen.findByRole('dialog');
    act(() => {
      showToast(queue, {
        message: 'Ticket créé',
        actionLabel: 'Annuler',
        onAction: () => undefined,
      });
    });
    const region = await screen.findByRole('region', { name: 'Notifications' });
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    save.focus();
    await user.keyboard('{F6}');
    await waitFor(() => expect(region.contains(document.activeElement)).toBe(true));
    await user.keyboard('{F6}');
    await waitFor(() => expect(document.activeElement).toBe(save));
    await user.keyboard('{F6}');
    await waitFor(() => expect(region.contains(document.activeElement)).toBe(true));
    await user.keyboard('{Shift>}{F6}{/Shift}');
    await waitFor(() => expect(document.activeElement).toBe(save));
  });
});

describe('Layer, F6 avec un tiroir et une modale empilés', () => {
  it('seule la couche du dessus reprend le focus : F6 depuis les toasts rend le focus à la modale, pas au tiroir', async () => {
    const user = userEvent.setup();
    const queue = createToastQueue();
    // jsdom ne lit pas la feuille de style du paquet : les bornes que le tiroir mesure sont posées ici.
    const tokens = document.createElement('style');
    tokens.textContent =
      '*{--ath-drawer-width:480px;--ath-drawer-width-max:720px;--ath-drawer-resize-step:16px}';
    document.head.append(tokens);
    function Stacked() {
      const [confirm, setConfirm] = useState(false);
      return (
        <>
          <ToastRegion queue={queue} label="Notifications" closeLabel="Fermer le message" />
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
              footer={() => <Button>Garder</Button>}
            >
              <Button>Confirmer</Button>
            </Modal>
          </Drawer>
        </>
      );
    }
    const { unmount } = render(<Stacked />);
    try {
      await user.click(await screen.findByRole('button', { name: 'Supprimer' }));
      await screen.findByRole('alertdialog', { name: 'Supprimer ce ticket ?' });
      act(() => {
        showToast(queue, {
          message: 'Ticket créé',
          actionLabel: 'Annuler',
          onAction: () => undefined,
        });
      });
      const region = await screen.findByRole('region', { name: 'Notifications' });
      const confirm = screen.getByRole('button', { name: 'Confirmer' });
      confirm.focus();
      await user.keyboard('{F6}');
      await waitFor(() => expect(region.contains(document.activeElement)).toBe(true));
      // Aucune couche ne tire le focus à elle pendant que la région le garde.
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(region.contains(document.activeElement)).toBe(true);
      await user.keyboard('{F6}');
      await waitFor(() => expect(document.activeElement).toBe(confirm));
      // Le focus n'a jamais été donné au tiroir : son bouton reste hors de la couche active.
      expect(
        screen
          .getByRole('alertdialog', { name: 'Supprimer ce ticket ?' })
          .contains(document.activeElement),
      ).toBe(true);
      await user.keyboard('{Shift>}{F6}{/Shift}');
      await waitFor(() => expect(region.contains(document.activeElement)).toBe(true));
      await user.keyboard('{Shift>}{F6}{/Shift}');
      await waitFor(() => expect(document.activeElement).toBe(confirm));
    } finally {
      unmount();
      tokens.remove();
    }
  });
});

describe('Modal, accessibilité', () => {
  it('n’a aucun défaut détectable, avec titre, en boîte d’alerte et sans titre', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Example />);
    await openIt(user);
    expect(await violationsOf(document.body)).toEqual([]);
    unmount();

    render(
      <Modal
        role="alertdialog"
        title="Supprimer ce ticket ?"
        closeLabel="Fermer"
        size="sm"
        isOpen
        onOpenChange={() => undefined}
      >
        <p>Les liens du ticket sont perdus.</p>
      </Modal>,
    );
    await screen.findByRole('alertdialog');
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('sans titre : aucun défaut détectable', async () => {
    render(
      <Modal label="Palette de commandes" isOpen onOpenChange={() => undefined}>
        <input aria-label="Commande" />
      </Modal>,
    );
    await screen.findByRole('dialog');
    expect(await violationsOf(document.body)).toEqual([]);
  });
});
