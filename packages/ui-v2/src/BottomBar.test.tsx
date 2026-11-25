import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BottomBar, type BottomBarItem } from './BottomBar';
import { applyTokens, violationsOf } from './test-utils';

const items = (onSearch = () => undefined): BottomBarItem[] => [
  { id: 'work', label: 'Mon travail', icon: 'user', href: '/', current: true },
  { id: 'projects', label: 'Projets', icon: 'folder', href: '/projets' },
  { id: 'search', label: 'Chercher', icon: 'search', hasPopup: 'dialog', onPress: onSearch },
];

beforeEach(() => applyTokens('encre', 'light', 'normal'));

describe('BottomBar', () => {
  it('est un repère de navigation nommé, avec une liste : un lien par adresse, un bouton par fenêtre', () => {
    render(<BottomBar label="Navigation mobile" items={items()} />);
    const nav = screen.getByRole('navigation', { name: 'Navigation mobile' });
    expect(within(nav).getAllByRole('listitem')).toHaveLength(3);
    expect(within(nav).getByRole('link', { name: 'Projets' }).getAttribute('href')).toBe(
      '/projets',
    );
    expect(
      within(nav).getByRole('button', { name: 'Chercher' }).getAttribute('aria-haspopup'),
    ).toBe('dialog');
  });

  it('dit la page courante par aria-current, une seule, et jamais sur une action', () => {
    render(<BottomBar label="Navigation mobile" items={items()} />);
    expect(document.querySelectorAll('[aria-current]')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Mon travail' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('link', { name: 'Projets' }).hasAttribute('aria-current')).toBe(false);
  });

  it('une action ouvre sa fenêtre au clic et au clavier', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(<BottomBar label="Navigation mobile" items={items(onSearch)} />);
    await user.click(screen.getByRole('button', { name: 'Chercher' }));
    expect(onSearch).toHaveBeenCalledTimes(1);
    screen.getByRole('button', { name: 'Chercher' }).focus();
    await user.keyboard('{Enter}');
    expect(onSearch).toHaveBeenCalledTimes(2);
  });

  it('annonce l’état ouvert d’une action quand l’appelant le dit', () => {
    render(
      <BottomBar
        label="Navigation mobile"
        items={[
          {
            id: 'menu',
            label: 'Menu',
            icon: 'menu',
            hasPopup: 'dialog',
            isExpanded: true,
            onPress: () => undefined,
          },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Menu' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('les pictogrammes sont décoratifs : le nom de chaque entrée est son libellé', () => {
    const { container } = render(<BottomBar label="Navigation mobile" items={items()} />);
    for (const svg of container.querySelectorAll('svg'))
      expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('axe : aucun défaut', async () => {
    const { container } = render(<BottomBar label="Navigation mobile" items={items()} />);
    expect(await violationsOf(container)).toEqual([]);
  });
});
