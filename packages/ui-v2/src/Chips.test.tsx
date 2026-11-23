import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Avatar, initialsOf } from './Avatar';
import { AddFilterChip, FilterChip } from './FilterChip';
import { KeyChip } from './KeyChip';
import { violationsOf } from './test-utils';

describe('KeyChip', () => {
  it('écrit la clé telle quelle, sans traduction', () => {
    const { container } = render(<KeyChip>SAT1-REQ-0042</KeyChip>);
    const key = container.querySelector('.ath-key');
    expect(key?.textContent).toBe('SAT1-REQ-0042');
    expect(key?.getAttribute('translate')).toBe('no');
  });

  it('variantes : texte seul, encadrée, petite taille, discrète', () => {
    const { container } = render(
      <>
        <KeyChip>SAT1</KeyChip>
        <KeyChip variant="boxed">SAT1</KeyChip>
        <KeyChip size="sm" quiet>
          SAT1-TSK-0140
        </KeyChip>
      </>,
    );
    const [plain, boxed, small] = Array.from(container.querySelectorAll('.ath-key'));
    expect(plain?.className).toBe('ath-key');
    expect(boxed?.className).toContain('ath-key--boxed');
    expect(small?.className).toContain('ath-key--sm');
    expect(small?.className).toContain('ath-key--quiet');
  });

  it('la couleur discrète ne s’applique pas à la clé encadrée', () => {
    const { container } = render(
      <KeyChip variant="boxed" quiet>
        SAT1
      </KeyChip>,
    );
    expect(container.querySelector('.ath-key--quiet')).toBeNull();
  });

  it('n’a aucune violation axe', async () => {
    const { container } = render(
      <p>
        Voir <KeyChip>SAT1-REQ-0042</KeyChip>
      </p>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('initialsOf', () => {
  it('première lettre du premier et du dernier mot', () => {
    expect(initialsOf('Laurent Carcagno')).toBe('LC');
    expect(initialsOf('Anne de la Tour')).toBe('AT');
    expect(initialsOf('  chloé   roux ')).toBe('CR');
  });

  it('un mot seul : ses deux premières lettres', () => {
    expect(initialsOf('Madonna')).toBe('MA');
    expect(initialsOf('X')).toBe('X');
  });

  it('le trait d’union et l’apostrophe séparent les mots, les chiffres sont ignorés', () => {
    expect(initialsOf('Jean-Pierre Dupont')).toBe('JD');
    expect(initialsOf('Conan O’Brien')).toBe('CB');
    expect(initialsOf('Bot 2')).toBe('BO');
  });

  it('garde une lettre accentuée ou hors du plan de base entière', () => {
    expect(initialsOf('Élodie Œuvre')).toBe('ÉŒ');
    expect(initialsOf('𠮷田 太郎')).toBe('𠮷太');
  });

  it('un nom sans lettre ne donne rien', () => {
    expect(initialsOf('')).toBe('');
    expect(initialsOf('  42 ')).toBe('');
  });
});

describe('Avatar', () => {
  it('est une image nommée par le nom complet, avec les initiales dedans', () => {
    render(<Avatar name="Laurent Carcagno" />);
    const avatar = screen.getByRole('img', { name: 'Laurent Carcagno' });
    expect(avatar.textContent).toBe('LC');
  });

  it('décoratif : ignoré des lecteurs d’écran, le nom est écrit à côté', () => {
    const { container } = render(
      <p>
        <Avatar name="Laurent Carcagno" decorative /> Laurent Carcagno
      </p>,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('.ath-avatar')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('trois tailles et une variante forte', () => {
    const { container } = render(
      <>
        <Avatar name="A B" size="sm" />
        <Avatar name="A B" />
        <Avatar name="A B" size="lg" tone="strong" />
      </>,
    );
    const [sm, md, lg] = Array.from(container.querySelectorAll('.ath-avatar'));
    expect(sm?.className).toContain('ath-avatar--sm');
    expect(md?.className).toBe('ath-avatar');
    expect(lg?.className).toContain('ath-avatar--lg');
    expect(lg?.className).toContain('ath-avatar--strong');
  });

  it('sans initiales (nom sans lettre), montre une icône de personne, le nom reste lu', () => {
    const { container } = render(<Avatar name="42" />);
    expect(container.querySelector('svg')).toBeTruthy();
    expect(screen.getByRole('img', { name: '42' })).toBeTruthy();
  });

  it('n’a aucune violation axe', async () => {
    const { container } = render(
      <ul>
        <li>
          <Avatar name="Laurent Carcagno" />
        </li>
        <li>
          <Avatar name="Bruno Tessier" size="sm" decorative /> Bruno Tessier
        </li>
      </ul>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('FilterChip', () => {
  const chip = (props: Partial<React.ComponentProps<typeof FilterChip>> = {}) => (
    <FilterChip
      label="État : En revue"
      removeLabel="Retirer le filtre État : En revue"
      onRemove={() => undefined}
      {...props}
    />
  );

  it('sans action sur le libellé : du texte, et un seul bouton, celui qui retire', () => {
    render(chip());
    expect(screen.getByText('État : En revue')).toBeTruthy();
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Retirer le filtre État : En revue');
  });

  it('avec une action : le libellé modifie, la croix retire, chacun a son nom', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    const onRemove = vi.fn();
    render(chip({ onPress, onRemove }));
    await user.click(screen.getByRole('button', { name: 'État : En revue' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onRemove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Retirer le filtre État : En revue' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('le bouton du libellé se nomme « modifier » quand l’appelant le dit, avec le libellé visible dedans', () => {
    render(chip({ onPress: () => undefined, editLabel: 'Modifier le filtre État : En revue' }));
    const edit = screen.getByRole('button', { name: 'Modifier le filtre État : En revue' });
    expect(edit.textContent).toBe('État : En revue');
    expect(edit.getAttribute('aria-label')).toContain(edit.textContent ?? '');
  });

  it('annonce le sélecteur qu’il ouvre : aria-haspopup et aria-expanded', () => {
    const { rerender } = render(
      chip({ onPress: () => undefined, popup: 'listbox', isExpanded: false }),
    );
    const edit = screen.getByRole('button', { name: 'État : En revue' });
    expect(edit.getAttribute('aria-haspopup')).toBe('listbox');
    expect(edit.getAttribute('aria-expanded')).toBe('false');
    rerender(chip({ onPress: () => undefined, popup: 'listbox', isExpanded: true }));
    expect(
      screen.getByRole('button', { name: 'État : En revue' }).getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('sans ces propriétés, aucun attribut de menu n’est posé', () => {
    render(chip({ onPress: () => undefined }));
    const edit = screen.getByRole('button', { name: 'État : En revue' });
    expect(edit.hasAttribute('aria-haspopup')).toBe(false);
    expect(edit.hasAttribute('aria-expanded')).toBe(false);
  });

  it('au clavier : Tab atteint le libellé puis la croix, Entrée et Espace retirent', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    render(chip({ onPress: () => undefined, onRemove }));
    await user.tab();
    expect(document.activeElement?.textContent).toBe('État : En revue');
    await user.tab();
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Retirer le filtre État : En revue',
    );
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onRemove).toHaveBeenCalledTimes(2);
  });

  it('la croix est décorative : le bouton se nomme par removeLabel', () => {
    render(chip());
    const button = screen.getByRole('button');
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('n’a aucune violation axe', async () => {
    const { container } = render(chip({ onPress: () => undefined }));
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('AddFilterChip', () => {
  it('est un bouton nommé par son libellé, avec un plus décoratif', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(<AddFilterChip onPress={onPress}>Filtre</AddFilterChip>);
    const button = screen.getByRole('button', { name: 'Filtre' });
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await user.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('s’active à Entrée et à Espace', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(<AddFilterChip onPress={onPress}>Filtre</AddFilterChip>);
    await user.tab();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it('transmet aria-haspopup et aria-expanded au bouton (il ouvre un sélecteur)', () => {
    render(
      <AddFilterChip aria-haspopup="menu" aria-expanded={false}>
        Filtre
      </AddFilterChip>,
    );
    const button = screen.getByRole('button', { name: 'Filtre' });
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('n’a aucune violation axe', async () => {
    const { container } = render(<AddFilterChip>Filtre</AddFilterChip>);
    expect(await violationsOf(container)).toEqual([]);
  });
});
