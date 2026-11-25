import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, ButtonLink, IconButton } from './Button';
import { Kbd } from './Kbd';
import { violationsOf } from './test-utils';

describe('Button', () => {
  it('est un bouton natif de type button, secondaire et de hauteur normale par défaut', () => {
    render(<Button>Enregistrer</Button>);
    const button = screen.getByRole('button', { name: 'Enregistrer' });
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.className).toContain('ath-btn--secondary');
    expect(button.className).not.toContain('ath-btn--sm');
  });

  for (const variant of ['primary', 'secondary', 'ghost', 'danger'] as const)
    it(`porte la classe de la variante ${variant}`, () => {
      render(<Button variant={variant}>Action</Button>);
      expect(screen.getByRole('button').className).toContain(`ath-btn--${variant}`);
    });

  it('prend la petite hauteur avec size="sm"', () => {
    render(<Button size="sm">Action</Button>);
    expect(screen.getByRole('button').className).toContain('ath-btn--sm');
  });

  it('s’active au clic, à Entrée et à Espace', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(<Button onPress={onPress}>Créer</Button>);
    await user.click(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
    screen.getByRole('button').blur();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button'));
    await user.keyboard('{Enter}');
    expect(onPress).toHaveBeenCalledTimes(2);
    await user.keyboard(' ');
    expect(onPress).toHaveBeenCalledTimes(3);
  });

  it('inactif : n’agit pas, n’entre pas dans l’ordre de tabulation et le dit aux lecteurs d’écran', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(
      <Button isDisabled onPress={onPress}>
        Supprimer
      </Button>,
    );
    const button = screen.getByRole('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await user.click(button);
    await user.tab();
    expect(onPress).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(button);
  });

  it('IconButton : le texte de l’info-bulle n’est pas la valeur de aria-keyshortcuts', () => {
    render(<IconButton icon="close" label="Fermer" shortcut="Échap" keyShortcuts="Escape" />);
    expect(screen.getByRole('button').getAttribute('aria-keyshortcuts')).toBe('Escape');
    render(<IconButton icon="plus" label="Créer" shortcut="Ctrl K" />);
    expect(screen.getByRole('button', { name: 'Créer' }).hasAttribute('aria-keyshortcuts')).toBe(
      false,
    );
  });

  it('montre un raccourci avec Kbd dans son libellé', () => {
    render(
      <Button variant="primary" keyShortcuts="N">
        Créer <Kbd>N</Kbd>
      </Button>,
    );
    const button = screen.getByRole('button');
    expect(button.querySelector('kbd')?.textContent).toBe('N');
    expect(button.getAttribute('aria-keyshortcuts')).toBe('N');
  });

  it('ButtonLink est un lien <a href> qui a l’apparence d’un bouton', () => {
    render(
      <ButtonLink href="/projets" variant="primary">
        Revenir
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Revenir' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/projets');
    expect(link.className).toContain('ath-btn--primary');
  });

  it('n’a aucun défaut d’accessibilité détectable', async () => {
    const { container } = render(
      <div>
        <Button variant="primary">Principal</Button>
        <Button>Secondaire</Button>
        <Button variant="ghost">Discret</Button>
        <Button variant="danger">Supprimer</Button>
        <Button isDisabled>Inactif</Button>
        <ButtonLink href="/">Lien</ButtonLink>
        <IconButton icon="search" label="Rechercher" tooltip={false} />
      </div>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('IconButton', () => {
  it('prend son nom accessible de label et cache l’icône aux lecteurs d’écran', () => {
    render(<IconButton icon="close" label="Fermer" />);
    const button = screen.getByRole('button', { name: 'Fermer' });
    expect(button.className).toContain('ath-btn--icon');
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('est discret par défaut, carré, et déclare son raccourci', () => {
    render(<IconButton icon="plus" label="Créer" shortcut="N" keyShortcuts="N" />);
    const button = screen.getByRole('button', { name: 'Créer' });
    expect(button.className).toContain('ath-btn--ghost');
    expect(button.getAttribute('aria-keyshortcuts')).toBe('N');
  });

  it('montre une info-bulle avec le raccourci au focus clavier, et Échap la ferme', async () => {
    const user = userEvent.setup();
    render(<IconButton icon="plus" label="Créer un ticket" shortcut="N" />);
    await user.tab();
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Créer un ticket');
    expect(tooltip.querySelector('kbd')?.textContent).toBe('N');
    // Le nom accessible est déjà le texte de l'info-bulle : elle ne doit pas être relue comme description.
    const describedby = screen.getByRole('button').getAttribute('aria-describedby') ?? '';
    expect(describedby.split(/\s+/)).not.toContain(tooltip.id);
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('Créer un ticket');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });

  it('sans info-bulle quand tooltip vaut false', async () => {
    const user = userEvent.setup();
    render(<IconButton icon="plus" label="Créer" tooltip={false} />);
    await user.tab();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
