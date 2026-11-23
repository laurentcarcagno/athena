import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TabPanel, Tabs, orderTabs, type TabItem } from './Tabs';
import { violationsOf } from './test-utils';

const ITEMS: TabItem[] = [
  { id: 'overview', label: 'Aperçu' },
  { id: 'links', label: 'Liens', count: 4, countLabel: '4 liens' },
  { id: 'gear', label: 'Équipement', plugin: 'plugin' },
  { id: 'history', label: 'Historique' },
];

function Example({ onChange }: { onChange?: (id: string) => void }) {
  return (
    <Tabs
      label="Onglets du ticket"
      items={ITEMS}
      defaultSelectedKey="overview"
      {...(onChange ? { onSelectionChange: onChange } : {})}
    >
      <TabPanel id="overview">Panneau aperçu</TabPanel>
      <TabPanel id="links">Panneau liens</TabPanel>
      <TabPanel id="gear">Panneau équipement</TabPanel>
      <TabPanel id="history">Panneau historique</TabPanel>
    </Tabs>
  );
}

describe('orderTabs', () => {
  it('place les onglets de plugin après ceux du système, en gardant l’ordre relatif', () => {
    expect(orderTabs(ITEMS).map((i) => i.id)).toEqual(['overview', 'links', 'history', 'gear']);
    const two: TabItem[] = [
      { id: 'p1', label: 'P1', plugin: 'plugin' },
      { id: 's1', label: 'S1' },
      { id: 'p2', label: 'P2', plugin: 'plugin' },
      { id: 's2', label: 'S2' },
    ];
    expect(orderTabs(two).map((i) => i.id)).toEqual(['s1', 's2', 'p1', 'p2']);
  });

  it('ne modifie pas la liste reçue', () => {
    const copy = [...ITEMS];
    orderTabs(ITEMS);
    expect(ITEMS).toEqual(copy);
  });
});

describe('Tabs', () => {
  it('est une liste d’onglets nommée, avec un onglet sélectionné et son panneau', () => {
    render(<Example />);
    expect(screen.getByRole('tablist', { name: 'Onglets du ticket' })).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(4);
    expect(tabs.filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1);
    expect(screen.getByRole('tabpanel').textContent).toBe('Panneau aperçu');
  });

  it('écrit l’onglet de plugin en dernier, avec sa mention, lue avec son nom', () => {
    render(<Example />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.id.split('-').pop())).toEqual([
      'overview',
      'links',
      'history',
      'gear',
    ]);
    const gear = tabs[3]!;
    expect(gear.textContent).toContain('Équipement');
    expect(gear.textContent).toContain('· plugin');
    expect(screen.getByRole('tab', { name: /Équipement.*plugin/ })).toBe(gear);
  });

  it('écrit le compteur après le libellé, lu comme son texte (« 4 liens »)', () => {
    render(<Example />);
    const links = screen.getByRole('tab', { name: /Liens/ });
    expect(links.textContent).toContain('4');
    expect(screen.getByRole('tab', { name: /4 liens/ })).toBe(links);
  });

  it('un seul arrêt de Tab pour la rangée ; les flèches déplacent et activent, Début et Fin vont aux extrémités', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    await user.tab();
    const tabs = screen.getAllByRole('tab');
    expect(document.activeElement).toBe(tabs[0]);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(tabs[1]);
    expect(onChange).toHaveBeenLastCalledWith('links');
    expect(screen.getByRole('tabpanel').textContent).toBe('Panneau liens');
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(tabs[3]);
    expect(onChange).toHaveBeenLastCalledWith('gear');
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(tabs[0]);
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(tabs[3]);
  });

  it('Tab quitte la rangée pour le panneau (focalisable : il n’a aucun contrôle)', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('tabpanel'));
  });

  it('en activation manuelle, les flèches ne changent que le focus ; Entrée active', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Tabs
        label="Onglets"
        items={ITEMS}
        defaultSelectedKey="overview"
        keyboardActivation="manual"
        onSelectionChange={onChange}
      >
        <TabPanel id="overview">Panneau aperçu</TabPanel>
        <TabPanel id="links">Panneau liens</TabPanel>
      </Tabs>,
    );
    await user.tab();
    await user.keyboard('{ArrowRight}');
    expect(onChange).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('links');
  });

  it('un clic active un onglet', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    expect(onChange).toHaveBeenLastCalledWith('history');
    expect(screen.getByRole('tabpanel').textContent).toBe('Panneau historique');
  });

  it('un onglet inactif est sauté par les flèches', async () => {
    const user = userEvent.setup();
    render(
      <Tabs
        label="Onglets"
        items={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B', isDisabled: true },
          { id: 'c', label: 'C' },
        ]}
        defaultSelectedKey="a"
      >
        <TabPanel id="a">A</TabPanel>
        <TabPanel id="c">C</TabPanel>
      </Tabs>,
    );
    await user.tab();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'C' }));
  });

  it('un onglet à adresse est un lien qui porte le rôle d’onglet', () => {
    render(
      <Tabs
        label="Sections"
        items={[
          { id: 'a', label: 'Tickets', href: '/tickets' },
          { id: 'b', label: 'Carte', href: '/carte' },
        ]}
        defaultSelectedKey="a"
      >
        <TabPanel id="a">Tickets</TabPanel>
        <TabPanel id="b">Carte</TabPanel>
      </Tabs>,
    );
    const tab = screen.getByRole('tab', { name: 'Carte' });
    expect(tab.tagName).toBe('A');
    expect(tab.getAttribute('href')).toBe('/carte');
  });

  it('la taille sm pose sa classe', () => {
    const { container } = render(
      <Tabs label="Relations" items={[{ id: 'a', label: 'A' }]} size="sm">
        <TabPanel id="a">A</TabPanel>
      </Tabs>,
    );
    expect(container.querySelector('.ath-tabs--sm')).toBeTruthy();
  });

  it('l’onglet actif désigne un panneau qui existe (aria-controls)', () => {
    render(<Example />);
    const selected = screen
      .getAllByRole('tab')
      .find((t) => t.getAttribute('aria-selected') === 'true');
    const panel = document.getElementById(selected!.getAttribute('aria-controls')!);
    expect(panel?.getAttribute('role')).toBe('tabpanel');
  });

  it('n’a aucun défaut d’accessibilité détectable', async () => {
    const { container } = render(<Example />);
    expect(await violationsOf(container)).toEqual([]);
  });
});
