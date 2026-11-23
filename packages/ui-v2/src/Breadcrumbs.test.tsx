import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs';
import { violationsOf } from './test-utils';

const TRACKERS = [
  { id: 'req', label: 'Exigences', href: '/projets/sat1/exigences' },
  { id: 'risk', label: 'Risques', href: '/projets/sat1/risques' },
  { id: 'test', label: 'Cas de test', href: '/projets/sat1/tests' },
];

const ITEMS: BreadcrumbItem[] = [
  { id: 'projects', label: 'Projets', href: '/projets' },
  { id: 'sat1', label: 'SAT1', href: '/projets/sat1' },
  {
    id: 'req',
    label: 'Exigences',
    href: '/projets/sat1/exigences',
    siblings: TRACKERS,
    siblingsLabel: 'Changer de tracker',
  },
  { id: 'ticket', label: 'SAT1-REQ-0042', mono: true },
];

const nav = () => screen.getByRole('navigation', { name: 'Fil d’Ariane' });

describe('Breadcrumbs', () => {
  it('est un repère de navigation nommé qui porte une liste ordonnée de segments', () => {
    render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    const list = within(nav()).getByRole('list');
    expect(list.tagName).toBe('OL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
  });

  it('les parents sont des liens ; le dernier segment est la page courante, sans lien', () => {
    render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    const links = within(nav()).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/projets',
      '/projets/sat1',
      '/projets/sat1/exigences',
    ]);
    const current = nav().querySelector('[aria-current="page"]') as HTMLElement;
    expect(current.textContent).toBe('SAT1-REQ-0042');
    expect(current.tagName).toBe('SPAN');
    expect(current.closest('a')).toBeNull();
    expect(nav().querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it('un identifiant de ticket est écrit en chasse fixe, un libellé ordinaire non', () => {
    render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    expect(
      screen.getByText('SAT1-REQ-0042').classList.contains('ath-breadcrumbs__text--mono'),
    ).toBe(true);
    expect(screen.getByText('Projets').classList.contains('ath-breadcrumbs__text--mono')).toBe(
      false,
    );
  });

  it('un parent sans adresse s’écrit en texte, sans lien', () => {
    render(
      <Breadcrumbs
        label="Fil d’Ariane"
        items={[
          { id: 'a', label: 'Portefeuille' },
          { id: 'b', label: 'Programme' },
        ]}
      />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Portefeuille')).toBeTruthy();
  });

  it('les séparateurs sont décoratifs : aucun n’est annoncé', () => {
    render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    const separators = nav().querySelectorAll('.ath-breadcrumbs__separator');
    expect(separators).toHaveLength(3);
    for (const s of separators) expect(s.getAttribute('aria-hidden')).toBe('true');
  });

  it('un segment sans frères n’a aucun bouton', () => {
    render(
      <Breadcrumbs
        label="Fil d’Ariane"
        items={[
          { id: 'a', label: 'Projets', href: '/projets' },
          { id: 'b', label: 'SAT1' },
        ]}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Breadcrumbs, sélecteur de frères', () => {
  it('sur un parent, un bouton chevron nommé suit le lien ; il offre ses frères, la page courante cochée', async () => {
    const user = userEvent.setup();
    render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    const trigger = within(nav()).getByRole('button', { name: 'Changer de tracker' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    await user.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'Changer de tracker' });
    const entries = within(menu).getAllByRole('menuitemradio');
    expect(entries.map((e) => e.textContent)).toEqual(['Exigences', 'Risques', 'Cas de test']);
    expect(entries.map((e) => e.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(entries.map((e) => e.getAttribute('href'))).toEqual(TRACKERS.map((t) => t.href));
  });

  it('sur le segment courant, le libellé lui-même ouvre le menu et reste la page courante', async () => {
    const user = userEvent.setup();
    render(
      <Breadcrumbs
        label="Fil d’Ariane"
        items={[
          { id: 'projects', label: 'Projets', href: '/projets' },
          {
            id: 'list',
            label: 'Mes exigences en revue',
            siblings: [
              { id: 'list', label: 'Mes exigences en revue', href: '/vues/revue' },
              { id: 'all', label: 'Toutes les exigences', href: '/vues/toutes' },
            ],
            siblingsLabel: 'Changer de vue',
          },
        ]}
      />,
    );
    const trigger = within(nav()).getByRole('button', { name: /Mes exigences en revue/ });
    expect(trigger.getAttribute('aria-current')).toBe('page');
    await user.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'Changer de vue' });
    expect(
      within(menu)
        .getByRole('menuitemradio', { name: 'Toutes les exigences' })
        .getAttribute('href'),
    ).toBe('/vues/toutes');
  });

  it('s’ouvre au clavier, Échap le ferme et rend le focus au bouton', async () => {
    const user = userEvent.setup();
    render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    const trigger = within(nav()).getByRole('button', { name: 'Changer de tracker' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('l’ordre de Tab suit celui de la lecture : lien du segment puis son sélecteur', async () => {
    const user = userEvent.setup();
    render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    const stops: string[] = [];
    for (let i = 0; i < 4; i++) {
      await user.tab();
      stops.push(
        document.activeElement?.getAttribute('aria-label') ??
          document.activeElement?.textContent ??
          '',
      );
    }
    expect(stops).toEqual(['Projets', 'SAT1', 'Exigences', 'Changer de tracker']);
  });
});

describe('Breadcrumbs, accessibilité', () => {
  it('n’a aucun défaut détectable, fermé puis menu ouvert', async () => {
    const user = userEvent.setup();
    const { container } = render(<Breadcrumbs label="Fil d’Ariane" items={ITEMS} />);
    expect(await violationsOf(container)).toEqual([]);
    await user.click(within(nav()).getByRole('button', { name: 'Changer de tracker' }));
    await screen.findByRole('menu');
    expect(await violationsOf(document.body)).toEqual([]);
  });
});
