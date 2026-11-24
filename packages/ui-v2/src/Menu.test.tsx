import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MenuButton, type ChoiceEntry, type MenuEntry } from './Menu';
import { violationsOf } from './test-utils';

const ENTRIES: MenuEntry[] = [
  { id: 'open', label: 'Ouvrir', shortcut: 'Entrée' },
  { id: 'copy', label: 'Copier le lien', description: 'Dans le presse-papiers' },
  { type: 'separator' },
  {
    type: 'section',
    id: 'danger',
    label: 'Zone sensible',
    items: [
      { id: 'archive', label: 'Archiver', isDisabled: true },
      { id: 'delete', label: 'Supprimer', tone: 'danger' },
    ],
  },
];

const trigger = () => screen.getByRole('button', { name: /Actions/ });

describe('MenuButton, menu d’actions', () => {
  it('est fermé au départ, et le bouton annonce un menu', () => {
    render(<MenuButton label="Actions" items={ENTRIES} />);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger().getAttribute('aria-haspopup')).toBe('true');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('s’ouvre au clic, à Entrée, à Espace et à ↓ ; ↑ ouvre sur la dernière entrée active', async () => {
    const user = userEvent.setup();
    render(<MenuButton label="Actions" items={ENTRIES} />);
    for (const key of ['{Enter}', ' ', '{ArrowDown}']) {
      trigger().focus();
      await user.keyboard(key);
      await screen.findByRole('menu');
      expect(trigger().getAttribute('aria-expanded')).toBe('true');
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    }
    trigger().focus();
    await user.keyboard('{ArrowUp}');
    await screen.findByRole('menu');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Supprimer' })),
    );
  });

  it('Échap ferme le menu et rend le focus au bouton', async () => {
    const user = userEvent.setup();
    render(<MenuButton label="Actions" items={ENTRIES} />);
    await user.click(trigger());
    await screen.findByRole('menu');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it('les flèches déplacent le focus, Entrée actionne l’entrée, le menu se ferme et le focus revient', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(<MenuButton label="Actions" items={ENTRIES} onAction={onAction} />);
    trigger().focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: /Ouvrir/ })),
    );
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: /Copier le lien/ }));
    await user.keyboard('{Enter}');
    expect(onAction).toHaveBeenCalledExactlyOnceWith('copy');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it('un clic sur une entrée l’actionne ; une entrée inactive n’est pas actionnée', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(<MenuButton label="Actions" items={ENTRIES} onAction={onAction} />);
    await user.click(trigger());
    await user.click(await screen.findByRole('menuitem', { name: 'Archiver' }));
    expect(onAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole('menuitem', { name: 'Supprimer' }));
    expect(onAction).toHaveBeenCalledExactlyOnceWith('delete');
  });

  it('un appui sur le bouton d’un menu ouvert le referme, puis un autre le rouvre', async () => {
    const user = userEvent.setup();
    render(<MenuButton label="Actions" items={ENTRIES} />);
    await user.click(trigger());
    await screen.findByRole('menu');
    await user.click(trigger());
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(trigger());
    await screen.findByRole('menu');
  });

  it('la frappe d’une lettre va à l’entrée qui commence par elle', async () => {
    const user = userEvent.setup();
    render(<MenuButton label="Actions" items={ENTRIES} />);
    await user.click(trigger());
    await screen.findByRole('menu');
    await user.keyboard('s');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Supprimer' }));
  });

  it('écrit le raccourci et la description, lus avec le libellé ; l’entrée dangereuse reste nommée', async () => {
    const user = userEvent.setup();
    render(<MenuButton label="Actions" items={ENTRIES} />);
    await user.click(trigger());
    const open = await screen.findByRole('menuitem', { name: /Ouvrir/ });
    expect(open.textContent).toContain('Entrée');
    const copy = screen.getByRole('menuitem', { name: /Copier le lien/ });
    const described = copy.getAttribute('aria-describedby');
    expect(described).toBeTruthy();
    expect(document.getElementById(described!)?.textContent).toBe('Dans le presse-papiers');
    const del = screen.getByRole('menuitem', { name: 'Supprimer' });
    expect(del.className).toContain('ath-menu__item--danger');
    expect(del.textContent).toBe('Supprimer');
  });

  it('groupe les entrées sous un titre nommé et sépare par un filet', async () => {
    const user = userEvent.setup();
    render(<MenuButton label="Actions" items={ENTRIES} />);
    await user.click(trigger());
    const group = await screen.findByRole('group', { name: 'Zone sensible' });
    expect(group.querySelectorAll('[role="menuitem"]')).toHaveLength(2);
    expect(screen.getByRole('separator')).toBeTruthy();
  });

  it('une entrée à adresse est un lien', async () => {
    const user = userEvent.setup();
    render(
      <MenuButton label="Actions" items={[{ id: 'doc', label: 'Documentation', href: '/aide' }]} />,
    );
    await user.click(trigger());
    const item = await screen.findByRole('menuitem', { name: 'Documentation' });
    expect(item.tagName).toBe('A');
    expect(item.getAttribute('href')).toBe('/aide');
  });

  it('en bouton carré, le nom du bouton est son libellé et le pictogramme est décoratif', async () => {
    const user = userEvent.setup();
    render(<MenuButton iconOnly label="Plus d’actions" items={ENTRIES} />);
    const button = screen.getByRole('button', { name: 'Plus d’actions' });
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await user.click(button);
    await screen.findByRole('menu');
  });

  it('un clic hors du menu le ferme sans rien actionner', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <>
        <MenuButton label="Actions" items={ENTRIES} onAction={onAction} />
        <p>Ailleurs</p>
      </>,
    );
    await user.click(trigger());
    const menu = await screen.findByRole('menu');
    await user.click(screen.getByText('Ailleurs'));
    await waitFor(() => expect(menu.isConnected).toBe(false));
    expect(onAction).not.toHaveBeenCalled();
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
      render(<MenuButton label="Actions" items={ENTRIES} />);
      const before = document.querySelectorAll('style').length;
      await user.click(trigger());
      await screen.findByRole('menu');
      expect(document.querySelectorAll('style').length).toBe(before);
      expect(document.documentElement.style.overflow).not.toBe('hidden');
    } finally {
      platform.mockRestore();
      agent.mockRestore();
    }
  });

  it('le nom calculé du menu est `menuLabel` quand il est donné, sinon le libellé du bouton', async () => {
    const user = userEvent.setup();
    const named = render(
      <MenuButton label="Actions" menuLabel="Actions du ticket" items={ENTRIES} />,
    );
    await user.click(trigger());
    // `getByRole(…, { name })` calcule le nom accessible : `aria-labelledby` ne cite que le menu, le nom reste `aria-label`.
    await screen.findByRole('menu', { name: 'Actions du ticket' });
    expect(screen.queryByRole('menu', { name: 'Actions' })).toBeNull();
    named.unmount();
    render(<MenuButton label="Actions" items={ENTRIES} />);
    await user.click(trigger());
    await screen.findByRole('menu', { name: 'Actions' });
  });

  it('n’a aucun défaut d’accessibilité détectable, fermé puis ouvert', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MenuButton label="Actions" menuLabel="Actions du ticket" items={ENTRIES} />,
    );
    expect(await violationsOf(container)).toEqual([]);
    await user.click(trigger());
    await screen.findByRole('menu', { name: 'Actions du ticket' });
    expect(await violationsOf(document.body)).toEqual([]);
  });
});

const noop = () => undefined;

describe('MenuButton, mode choix', () => {
  it('refuse une entrée dangereuse, seule ou dans une section : elle n’est jamais cochée', () => {
    // Les erreurs de rendu attendues se taisent : React les relaie à la console et jsdom les remonte à la fenêtre (pile « Uncaught »).
    const swallow = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', swallow);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const danger: MenuEntry = { id: 'delete', label: 'Supprimer', tone: 'danger' };
      // Le type refuse déjà l'entrée dangereuse d'un menu à choix ; le garde d'exécution protège l'appelant en JavaScript.
      expect(() =>
        render(
          // @ts-expect-error `tone: 'danger'` est refusé en mode choix
          <MenuButton
            label="Échelle"
            items={[danger]}
            selectedKey="delete"
            onSelectionChange={noop}
          />,
        ),
      ).toThrow(/dangereuse/);
      expect(() =>
        render(
          // @ts-expect-error `tone: 'danger'` est refusé en mode choix, section comprise
          <MenuButton
            label="Échelle"
            items={[{ type: 'section', id: 's', label: 'S', items: [danger] }]}
            selectedKey={null}
            onSelectionChange={noop}
          />,
        ),
      ).toThrow(/dangereuse/);
      // En mode actions, l'entrée dangereuse reste permise.
      expect(() => render(<MenuButton label="Actions" items={[danger]} />)).not.toThrow();
    } finally {
      window.removeEventListener('error', swallow);
      quiet.mockRestore();
    }
  });

  const CHOICES: ChoiceEntry[] = [
    { id: 'weeks', label: 'Semaines' },
    { id: 'months', label: 'Mois' },
    { id: 'quarters', label: 'Trimestres' },
  ];

  function Controlled({ onPick }: { onPick?: (id: string) => void }) {
    const [value, setValue] = useState('months');
    return (
      <MenuButton
        label="Échelle"
        items={CHOICES}
        selectedKey={value}
        onSelectionChange={(id) => {
          setValue(id);
          onPick?.(id);
        }}
      />
    );
  }

  it('coche le choix courant (aria-checked) et le dit par une coche visible', async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    await user.click(screen.getByRole('button', { name: /Échelle/ }));
    const items = await screen.findAllByRole('menuitemradio');
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(items[1]!.querySelector('.ath-menu__check')).toBeTruthy();
  });

  it('un choix est transmis, le menu se ferme, le focus revient au bouton et le choix est coché au prochain', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<Controlled onPick={onPick} />);
    const button = screen.getByRole('button', { name: /Échelle/ });
    await user.click(button);
    await user.click(await screen.findByRole('menuitemradio', { name: 'Trimestres' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith('quarters');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
    await user.click(button);
    const items = await screen.findAllByRole('menuitemradio');
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
  });

  it('n’a aucun défaut d’accessibilité détectable, ouvert', async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    await user.click(screen.getByRole('button', { name: /Échelle/ }));
    await screen.findByRole('menu');
    expect(await violationsOf(document.body)).toEqual([]);
  });
});
