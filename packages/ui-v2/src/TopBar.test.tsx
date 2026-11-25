import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  CreateButton,
  NotificationBell,
  NotificationPanel,
  ProfileMenu,
  SearchTrigger,
  TopBar,
  type NotificationPanelProps,
} from './TopBar';
import { violationsOf } from './test-utils';

const MESSAGES: NotificationPanelProps['messages'] = {
  loading: 'Chargement des notifications',
  error: 'Les notifications n’ont pas pu être chargées.',
  retry: 'Réessayer',
  empty: 'Aucune notification pour le moment.',
  unread: 'Non lue',
  markRead: 'Marquer comme lue',
  markAll: 'Tout marquer comme lu',
};

const ROWS = [
  { id: 'a', text: 'Alice a commenté SAT1-REQ-0042', meta: 'il y a 12 min', unread: true },
  {
    id: 'b',
    text: 'Bruno a changé l’état de SAT1-TSK-0108',
    meta: 'il y a 2 h',
    unread: true,
    href: '/p/SAT1/a/SAT1-TSK-0108',
  },
  { id: 'c', text: 'Chloé vous a mentionné', meta: 'hier', unread: false },
];

function panel(overrides: Partial<NotificationPanelProps> = {}) {
  const props: NotificationPanelProps = {
    title: 'Notifications',
    status: 'ready',
    rows: ROWS,
    messages: MESSAGES,
    onRead: vi.fn(),
    onMarkAll: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<NotificationPanel {...props} />) };
}

describe('TopBar', () => {
  it('pose le fil d’Ariane à gauche et les contrôles à droite', () => {
    const { container } = render(
      <TopBar crumbs={<nav aria-label="Fil d’Ariane">SAT1</nav>}>
        <button type="button">Un contrôle</button>
      </TopBar>,
    );
    const crumbs = container.querySelector('.ath-topbar__crumbs');
    const actions = container.querySelector('.ath-topbar__actions');
    expect(crumbs?.contains(screen.getByRole('navigation', { name: 'Fil d’Ariane' }))).toBe(true);
    expect(actions?.contains(screen.getByRole('button', { name: 'Un contrôle' }))).toBe(true);
  });
});

describe('SearchTrigger', () => {
  it('ressemble à un champ mais ouvre la palette : un bouton, qui annonce sa boîte de dialogue et son raccourci', async () => {
    const onPress = vi.fn();
    render(
      <SearchTrigger
        label="Rechercher ou agir…"
        shortcut="Ctrl K"
        keyShortcuts="Control+K Meta+K"
        onPress={onPress}
      />,
    );
    const button = screen.getByRole('button', { name: 'Rechercher ou agir…' });
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Control+K Meta+K');
    expect(within(button).getByText('Ctrl K').tagName).toBe('KBD');
    await userEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('s’active aussi au clavier', async () => {
    const onPress = vi.fn();
    render(<SearchTrigger label="Rechercher ou agir…" shortcut="Ctrl K" onPress={onPress} />);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('CreateButton', () => {
  it('est l’action principale : un bouton plein avec son libellé et la touche N', async () => {
    const onPress = vi.fn();
    render(<CreateButton label="Créer" shortcut="N" onPress={onPress} />);
    const button = screen.getByRole('button', { name: /Créer/ });
    expect(button.className).toContain('ath-btn--primary');
    // La touche se voit (planche) sans entrer dans le nom du bouton ; elle est annoncée par `aria-keyshortcuts`.
    expect(within(button).getByText('N').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Créer' })).toBe(button);
    expect(button.getAttribute('aria-keyshortcuts')).toBe('N');
    await userEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('sans touche (raccourcis désactivés) : ni touche écrite ni aria-keyshortcuts', () => {
    render(<CreateButton label="Créer" onPress={() => undefined} />);
    const button = screen.getByRole('button', { name: 'Créer' });
    expect(button.querySelector('kbd')).toBeNull();
    expect(button.hasAttribute('aria-keyshortcuts')).toBe(false);
  });
});

describe('NotificationBell', () => {
  it('montre la pastille des non lus, décorative : le nombre est dans le nom du bouton', () => {
    const { container } = render(
      <NotificationBell label="Notifications, 5 non lues" count={5} panelLabel="Notifications">
        <p>Contenu</p>
      </NotificationBell>,
    );
    expect(screen.getByRole('button', { name: 'Notifications, 5 non lues' })).toBeTruthy();
    const count = container.querySelector('.ath-bell__count');
    expect(count?.getAttribute('aria-hidden')).toBe('true');
    expect(count?.textContent).toBe('5');
  });

  it('sans non lue : pas de pastille', () => {
    const { container } = render(
      <NotificationBell label="Notifications" count={0} panelLabel="Notifications">
        <p>Contenu</p>
      </NotificationBell>,
    );
    expect(container.querySelector('.ath-bell__count')).toBeNull();
  });

  it('plafonne la pastille à 99+', () => {
    const { container } = render(
      <NotificationBell label="Notifications, 140 non lues" count={140} panelLabel="Notifications">
        <p>Contenu</p>
      </NotificationBell>,
    );
    expect(container.querySelector('.ath-bell__count')?.textContent).toBe('99+');
  });

  it('ouvre le panneau nommé, annonce qu’il s’ouvre, et prévient l’appelant', async () => {
    const onOpenChange = vi.fn();
    render(
      <NotificationBell
        label="Notifications"
        count={0}
        panelLabel="Dernières notifications"
        onOpenChange={onOpenChange}
      >
        <p>Contenu du panneau</p>
      </NotificationBell>,
    );
    const bell = screen.getByRole('button', { name: 'Notifications' });
    expect(bell.getAttribute('aria-haspopup')).toBe('dialog');
    await userEvent.click(bell);
    expect(await screen.findByRole('dialog', { name: 'Dernières notifications' })).toBeTruthy();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(bell));
  });
});

describe('NotificationPanel', () => {
  it('liste les notifications : la non lue est dite avant son texte, le point est décoratif', () => {
    const { container } = panel();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]!.textContent).toContain('Non lue');
    expect(items[0]!.textContent).toContain('Alice a commenté SAT1-REQ-0042');
    expect(items[2]!.textContent).not.toContain('Non lue');
    expect(container.querySelectorAll('.ath-bell__dot[data-unread]')).toHaveLength(2);
    for (const dot of container.querySelectorAll('.ath-bell__dot'))
      expect(dot.getAttribute('aria-hidden')).toBe('true');
  });

  it('la clé de ticket de la phrase est en police à chasse fixe, sans traduction ni coupure possible', () => {
    const { container } = panel({
      rows: [
        {
          id: 'k',
          text: 'Bruno Tessier vous a mentionné sur SAT1-TSK-0108',
          identifier: 'SAT1-TSK-0108',
          meta: 'il y a 2 h',
          unread: false,
        },
      ],
    });
    const key = container.querySelector('.ath-bell__key');
    expect(key?.textContent).toBe('SAT1-TSK-0108');
    expect(key?.getAttribute('translate')).toBe('no');
    // la phrase entière reste lue d'une traite
    expect(container.querySelector('.ath-bell__text')?.textContent).toBe(
      'Bruno Tessier vous a mentionné sur SAT1-TSK-0108',
    );
  });

  it('une ligne qui a une adresse est un lien et se marque lue à l’ouverture', async () => {
    const { props } = panel();
    const link = screen.getByRole('link', { name: /Bruno a changé/ });
    expect(link.getAttribute('href')).toBe('/p/SAT1/a/SAT1-TSK-0108');
    // jsdom ne navigue pas : le clic suit son cours sans erreur de console.
    link.addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(link);
    expect(props.onRead).toHaveBeenCalledWith('b');
  });

  it('une non lue sans adresse est un bouton qui la marque lue, une lue n’est que du texte', async () => {
    const { props } = panel();
    const row = screen.getByRole('button', { name: /Alice a commenté.*Marquer comme lue/ });
    await userEvent.click(row);
    expect(props.onRead).toHaveBeenCalledWith('a');
    expect(screen.queryByRole('button', { name: /Chloé/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Chloé/ })).toBeNull();
  });

  it('« Tout marquer comme lu » n’existe que s’il reste une non lue', async () => {
    const { props, unmount } = panel();
    await userEvent.click(screen.getByRole('button', { name: 'Tout marquer comme lu' }));
    expect(props.onMarkAll).toHaveBeenCalledTimes(1);
    unmount();
    panel({ rows: ROWS.map((row) => ({ ...row, unread: false })) });
    expect(screen.queryByRole('button', { name: 'Tout marquer comme lu' })).toBeNull();
  });

  it('vide : dit que tout est à jour', () => {
    panel({ rows: [] });
    expect(screen.getByText('Aucune notification pour le moment.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('en chargement : une attente nommée, sans liste', () => {
    panel({ status: 'loading', rows: [] });
    expect(screen.getByText('Chargement des notifications')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('en panne : le message et « Réessayer »', async () => {
    const { props } = panel({ status: 'error', rows: [] });
    expect(screen.getByText(MESSAGES.error)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it('le lien vers la boîte de réception n’est écrit que s’il est donné', () => {
    const { unmount } = panel();
    expect(screen.queryByRole('link', { name: 'Ouvrir la boîte de réception' })).toBeNull();
    unmount();
    panel({ footer: { label: 'Ouvrir la boîte de réception', href: '/notifications' } });
    expect(
      screen.getByRole('link', { name: 'Ouvrir la boîte de réception' }).getAttribute('href'),
    ).toBe('/notifications');
  });

  it('n’a aucune violation d’accessibilité', async () => {
    const { container } = panel({
      footer: { label: 'Ouvrir la boîte de réception', href: '/notifications' },
    });
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('ProfileMenu', () => {
  it('l’avatar est le bouton, nommé ; le menu offre ses actions', async () => {
    const onAction = vi.fn();
    render(
      <ProfileMenu
        name="Ada Lovelace"
        label="Menu du profil de Ada Lovelace"
        onAction={onAction}
        items={[{ id: 'logout', label: 'Se déconnecter', icon: 'arrow-right' }]}
      />,
    );
    const button = screen.getByRole('button', { name: 'Menu du profil de Ada Lovelace' });
    expect(button.textContent).toBe('AL');
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Se déconnecter' }));
    expect(onAction).toHaveBeenCalledWith('logout');
  });
});
