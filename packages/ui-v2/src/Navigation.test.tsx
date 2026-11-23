import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SectionNav, type SectionNavGroup } from './SectionNav';
import { violationsOf } from './test-utils';
import { ToggleButton } from './ToggleButton';

describe('ToggleButton', () => {
  it('est un bouton à bascule : aria-pressed suit l’état, au clic, à Entrée et à Espace', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ToggleButton onChange={onChange}>Chemin critique</ToggleButton>);
    const button = screen.getByRole('button', { name: 'Chemin critique' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await user.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(onChange).toHaveBeenLastCalledWith(true);
    button.focus();
    await user.keyboard('{Enter}');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await user.keyboard(' ');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('se commande de l’extérieur (isSelected)', () => {
    const { rerender } = render(<ToggleButton isSelected={false}>Jalons</ToggleButton>);
    const button = screen.getByRole('button', { name: 'Jalons' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    rerender(<ToggleButton isSelected>Jalons</ToggleButton>);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.hasAttribute('data-selected')).toBe(true);
  });

  it('prend les classes d’un bouton secondaire, et sm la petite hauteur', () => {
    render(<ToggleButton size="sm">Jalons</ToggleButton>);
    const { className } = screen.getByRole('button', { name: 'Jalons' });
    expect(className).toContain('ath-btn');
    expect(className).toContain('ath-btn--secondary');
    expect(className).toContain('ath-btn--sm');
    expect(className).toContain('ath-toggle');
  });

  it('inactif : non focalisable et sans effet', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ToggleButton isDisabled onChange={onChange}>
        Jalons
      </ToggleButton>,
    );
    await user.tab();
    expect(document.activeElement).toBe(document.body);
    await user.click(screen.getByRole('button', { name: 'Jalons' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('n’a aucun défaut d’accessibilité détectable, au repos et enfoncé', async () => {
    const { container } = render(
      <>
        <ToggleButton>Chemin critique</ToggleButton>
        <ToggleButton defaultSelected>Jalons</ToggleButton>
      </>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

const GROUPS: SectionNavGroup[] = [
  {
    id: 'general',
    label: 'Général',
    items: [
      { id: 'summary', label: 'Résumé', href: '/p/summary' },
      { id: 'members', label: 'Membres', href: '/p/members' },
    ],
  },
  {
    id: 'workflow',
    label: 'Flux de travail',
    items: [
      { id: 'states', label: 'États', href: '/p/states' },
      {
        id: 'requests',
        label: 'Demandes',
        href: '/p/requests',
        count: 3,
        countLabel: '3 demandes en attente',
      },
    ],
  },
];

describe('SectionNav', () => {
  it('est une navigation nommée, en groupes nommés, dont chaque entrée est un lien', () => {
    render(<SectionNav label="Paramètres du projet" groups={GROUPS} currentId="members" />);
    expect(screen.getByRole('navigation', { name: 'Paramètres du projet' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Général' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Flux de travail' })).toBeTruthy();
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/p/summary',
      '/p/members',
      '/p/states',
      '/p/requests',
    ]);
  });

  it('la page courante porte aria-current="page", elle seule, et l’état de style correspondant', () => {
    render(<SectionNav label="Paramètres du projet" groups={GROUPS} currentId="members" />);
    const current = screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current'));
    expect(current).toHaveLength(1);
    expect(current[0]!.getAttribute('aria-current')).toBe('page');
    expect(current[0]!.textContent).toBe('Membres');
    expect(current[0]!.hasAttribute('data-current')).toBe(true);
  });

  it('sans page courante, aucune entrée ne la porte', () => {
    render(<SectionNav label="Paramètres du projet" groups={GROUPS} />);
    expect(screen.getAllByRole('link').some((l) => l.hasAttribute('aria-current'))).toBe(false);
  });

  it('le compteur est lu comme son texte', () => {
    render(<SectionNav label="Paramètres du projet" groups={GROUPS} />);
    expect(screen.getByRole('link', { name: /3 demandes en attente/ })).toBeTruthy();
  });

  it('chaque entrée est un arrêt de Tab, dans l’ordre de lecture', async () => {
    const user = userEvent.setup();
    render(<SectionNav label="Paramètres du projet" groups={GROUPS} />);
    const links = screen.getAllByRole('link');
    for (const link of links) {
      await user.tab();
      expect(document.activeElement).toBe(link);
    }
  });

  it('deux navigations ne partagent pas les identifiants de leurs titres', () => {
    render(
      <>
        <SectionNav label="Paramètres" groups={GROUPS} />
        <SectionNav label="Administration" groups={GROUPS} />
      </>,
    );
    const ids = [...document.querySelectorAll('.ath-section-nav__title')].map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('n’a aucun défaut d’accessibilité détectable', async () => {
    const { container } = render(
      <SectionNav label="Paramètres du projet" groups={GROUPS} currentId="states" />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
