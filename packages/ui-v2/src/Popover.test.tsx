import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Popover } from './Popover';
import { violationsOf } from './test-utils';

function Example({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  return (
    <>
      <Popover
        label="Filtrer par état"
        trigger={<Button>Filtrer</Button>}
        {...(onOpenChange ? { onOpenChange } : {})}
      >
        {(close) => (
          <>
            <label>
              Mot-clé <input type="text" />
            </label>
            <Button onPress={close}>Appliquer</Button>
          </>
        )}
      </Popover>
      <p>Ailleurs</p>
    </>
  );
}

const trigger = () => screen.getByRole('button', { name: 'Filtrer' });

describe('Popover', () => {
  it('est fermé au départ ; le bouton annonce son état', () => {
    render(<Example />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('le bouton annonce une boîte de dialogue (aria-haspopup), avant comme pendant l’ouverture', async () => {
    const user = userEvent.setup();
    render(<Example />);
    expect(trigger().getAttribute('aria-haspopup')).toBe('dialog');
    await user.click(trigger());
    await screen.findByRole('dialog');
    expect(trigger().getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('s’ouvre au clic et au clavier ; la boîte porte le nom donné', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    trigger().focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Filtrer par état' })).toBeTruthy();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it('Échap ferme le panneau et rend le focus au bouton', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(trigger());
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it('le contenu libre se saisit, et `close` ferme le panneau en rendant le focus', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(trigger());
    const input = await screen.findByLabelText('Mot-clé');
    await user.type(input, 'retard');
    expect((input as HTMLInputElement).value).toBe('retard');
    await user.click(screen.getByRole('button', { name: 'Appliquer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it('un clic hors du panneau le ferme', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(trigger());
    const dialog = await screen.findByRole('dialog');
    await user.click(screen.getByText('Ailleurs'));
    await waitFor(() => expect(dialog.isConnected).toBe(false));
  });

  it('un clic dans le panneau ne le ferme pas', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(trigger());
    const input = await screen.findByLabelText('Mot-clé');
    await user.click(input);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('le clic sur le bouton d’un panneau ouvert le referme (une seule bascule)', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(trigger());
    await screen.findByRole('dialog');
    await user.click(trigger());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('ouvert depuis l’extérieur (isOpen), il se montre et suit onOpenChange', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Popover
        label="Réglages"
        trigger={<Button>Réglages</Button>}
        isOpen
        onOpenChange={onOpenChange}
      >
        <p>Contenu</p>
      </Popover>,
    );
    expect(await screen.findByRole('dialog', { name: 'Réglages' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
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
      await user.click(trigger());
      await screen.findByRole('dialog');
      expect(document.querySelectorAll('style').length).toBe(before);
      expect(document.documentElement.style.overflow).not.toBe('hidden');
    } finally {
      platform.mockRestore();
      agent.mockRestore();
    }
  });

  it('n’a aucun défaut d’accessibilité détectable, fermé puis ouvert', async () => {
    const user = userEvent.setup();
    const { container } = render(<Example />);
    expect(await violationsOf(container)).toEqual([]);
    await user.click(trigger());
    await screen.findByRole('dialog');
    expect(await violationsOf(document.body)).toEqual([]);
  });
});
