import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TabPanel, Tabs } from './Tabs';
import { ViewBar, type ViewItem } from './ViewBar';
import { violationsOf } from './test-utils';

const VIEWS: ViewItem[] = [
  { id: 'list', label: 'Liste' },
  { id: 'tree', label: 'Arbre' },
  { id: 'board', label: 'Tableau', plugin: 'plugin' },
  { id: 'trace', label: 'Traçabilité', href: '/traçabilité' },
  { id: 'mine', label: 'Mes exigences en revue', count: 12, countLabel: '12 tickets' },
];

function Example({ onAdd, onChange }: { onAdd?: () => void; onChange?: (id: string) => void }) {
  return (
    <ViewBar
      label="Vues du tracker"
      views={VIEWS}
      defaultSelectedKey="list"
      addLabel="Vue"
      addName="Ajouter une vue"
      {...(onAdd ? { onAdd } : {})}
      {...(onChange ? { onSelectionChange: onChange } : {})}
    >
      <TabPanel id="list">Panneau liste</TabPanel>
      <TabPanel id="tree">Panneau arbre</TabPanel>
      <TabPanel id="board">Panneau tableau</TabPanel>
      <TabPanel id="trace">Panneau traçabilité</TabPanel>
      <TabPanel id="mine">Panneau revue</TabPanel>
    </ViewBar>
  );
}

describe('ViewBar', () => {
  it('est une liste d’onglets nommée ; la vue courante est la seule sélectionnée, avec son panneau', () => {
    render(<Example />);
    expect(screen.getByRole('tablist', { name: 'Vues du tracker' })).toBeTruthy();
    const selected = screen
      .getAllByRole('tab')
      .filter((t) => t.getAttribute('aria-selected') === 'true');
    expect(selected.map((t) => t.textContent)).toEqual(['Liste']);
    expect(screen.getByRole('tabpanel').textContent).toBe('Panneau liste');
  });

  it('les vues d’un plugin viennent après celles du système, avec leur mention', () => {
    render(<Example />);
    const labels = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(labels.at(-1)).toContain('Tableau');
    expect(labels.at(-1)).toContain('· plugin');
  });

  it('une vue qui change d’adresse reste un lien ; le compteur se lit avec son nom', () => {
    render(<Example />);
    expect(screen.getByRole('tab', { name: 'Traçabilité' }).getAttribute('href')).toBe(
      '/traçabilité',
    );
    expect(screen.getByRole('tab', { name: /12 tickets/ })).toBeTruthy();
  });

  it('le bouton « + Vue » est hors de la liste d’onglets, nommé « Ajouter une vue » qui contient son texte visible', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<Example onAdd={onAdd} />);
    const add = screen.getByRole('button', { name: 'Ajouter une vue' });
    expect(within(screen.getByRole('tablist')).queryByRole('button')).toBeNull();
    expect(add.textContent).toContain('Vue');
    expect(add.closest('.ath-tabs__bar')).not.toBeNull();
    expect(add.closest('.ath-tabs__trailing')).not.toBeNull();
    expect(add.classList.contains('ath-viewbar__add')).toBe(true);
    expect(screen.getAllByRole('tab')).not.toContain(add);
    await user.click(add);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('Tab passe de la liste d’onglets au bouton d’ajout, et les flèches ne l’atteignent pas', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Liste' }));
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement?.getAttribute('role')).toBe('tab');
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ajouter une vue' }));
  });

  it('le choix d’une vue est annoncé à l’appelant', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    await user.click(screen.getByRole('tab', { name: 'Arbre' }));
    expect(onChange).toHaveBeenCalledWith('tree');
    expect(screen.getByRole('tabpanel').textContent).toBe('Panneau arbre');
  });

  it('sans `addLabel`, la barre ne propose pas d’ajout', () => {
    render(
      <ViewBar label="Vues du tracker" views={VIEWS.slice(0, 2)} defaultSelectedKey="list">
        <TabPanel id="list">Panneau liste</TabPanel>
        <TabPanel id="tree">Panneau arbre</TabPanel>
      </ViewBar>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.querySelector('.ath-tabs__trailing')).toBeNull();
  });

  it('le nom accessible du bouton est son texte visible quand `addName` manque', () => {
    render(
      <ViewBar label="Vues du tracker" views={VIEWS.slice(0, 2)} addLabel="Nouvelle vue">
        <TabPanel id="list">Panneau liste</TabPanel>
        <TabPanel id="tree">Panneau arbre</TabPanel>
      </ViewBar>,
    );
    expect(screen.getByRole('button', { name: 'Nouvelle vue' })).toBeTruthy();
  });

  it('n’a aucun défaut d’accessibilité détectable', async () => {
    const { container } = render(<Example />);
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('Tabs, contenu à la suite des onglets', () => {
  it('`trailing` s’écrit dans la rangée, sous le même filet, et n’est pas un onglet', () => {
    render(
      <Tabs
        label="Onglets"
        items={[{ id: 'a', label: 'A' }]}
        defaultSelectedKey="a"
        trailing={<span>Suite</span>}
      >
        <TabPanel id="a">Panneau</TabPanel>
      </Tabs>,
    );
    const bar = document.querySelector('.ath-tabs__bar') as HTMLElement;
    expect(bar.querySelector('.ath-tabs__list')).not.toBeNull();
    expect(within(bar).getByText('Suite').closest('.ath-tabs__trailing')).not.toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(1);
  });
});
