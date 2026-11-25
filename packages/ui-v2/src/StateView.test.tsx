import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ICON_PATHS } from './icons/paths';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  OfflineBanner,
  OfflineState,
  PartialNotice,
  Skeleton,
} from './StateView';
import { violationsOf } from './test-utils';

/** Le tracé du pictogramme de la première icône d'un nœud. */
const shapeOf = (root: Element) => root.querySelector('svg path')?.getAttribute('d');

describe('Skeleton', () => {
  it('annonce ce qui se charge et masque ses formes', () => {
    const { container } = render(<Skeleton label="Chargement des tickets" />);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Chargement des tickets');
    const shapes = container.querySelectorAll('.ath-skeleton__shape');
    expect(shapes).toHaveLength(3);
    for (const shape of shapes) expect(shape.getAttribute('aria-hidden')).toBe('true');
  });

  it('dessine le nombre de lignes demandé, borné de 1 à 12', () => {
    const count = (lines: number) => {
      const { container, unmount } = render(<Skeleton label="x" lines={lines} />);
      const n = container.querySelectorAll('.ath-skeleton__shape--line').length;
      unmount();
      return n;
    };
    expect(count(5)).toBe(5);
    expect(count(0)).toBe(1);
    expect(count(-3)).toBe(1);
    expect(count(40)).toBe(12);
    expect(count(2.6)).toBe(3);
    expect(count(Number.NaN)).toBe(3);
  });

  it('a une forme de bloc et une forme de disque', () => {
    const { container, rerender } = render(<Skeleton label="x" shape="block" />);
    expect(container.querySelectorAll('.ath-skeleton__shape--block')).toHaveLength(1);
    expect(container.querySelectorAll('.ath-skeleton__shape--line')).toHaveLength(0);
    rerender(<Skeleton label="x" shape="circle" />);
    expect(container.querySelectorAll('.ath-skeleton__shape--circle')).toHaveLength(1);
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(<Skeleton label="Chargement des jalons" />);
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('EmptyState', () => {
  it('dit ce qui est vide et propose l’action nommée qui le remplit', async () => {
    const onPress = vi.fn();
    render(
      <EmptyState
        title="Aucun ticket ne correspond"
        message="Retirez un filtre ou créez le ticket."
        action={{ label: 'Créer un ticket', onPress }}
      />,
    );
    expect(screen.getByText('Aucun ticket ne correspond')).toBeTruthy();
    expect(screen.getByText('Retirez un filtre ou créez le ticket.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Créer un ticket' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('l’action peut être un lien', () => {
    render(
      <EmptyState
        title="Aucun document"
        action={{ label: 'Importer un document', href: '/documents/new' }}
      />,
    );
    expect(screen.getByRole('link', { name: 'Importer un document' }).getAttribute('href')).toBe(
      '/documents/new',
    );
  });

  it('le titre est un paragraphe, ou un intertitre si on le demande', () => {
    const { rerender } = render(
      <EmptyState title="Vide" action={{ label: 'Créer', onPress: () => undefined }} />,
    );
    expect(screen.queryByRole('heading')).toBeNull();
    rerender(
      <EmptyState
        title="Vide"
        headingLevel={3}
        action={{ label: 'Créer', onPress: () => undefined }}
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Vide' })).toBeTruthy();
  });

  it('n’est pas une région vivante : on la trouve en lisant la page', () => {
    render(<EmptyState title="Vide" action={{ label: 'Créer', onPress: () => undefined }} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('la version compacte a des boutons discrets', () => {
    const { container } = render(
      <EmptyState compact title="Vide" action={{ label: 'Créer', onPress: () => undefined }} />,
    );
    expect(container.querySelector('.ath-state--compact')).not.toBeNull();
    expect(screen.getByRole('button').className).toContain('ath-btn--sm');
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <EmptyState
        title="Aucun ticket"
        message="Créez le premier."
        action={{ label: 'Créer un ticket', onPress: () => undefined }}
      />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('ErrorState', () => {
  it('est annoncée à son apparition et propose de réessayer', async () => {
    const onPress = vi.fn();
    render(
      <ErrorState
        title="Chargement impossible"
        message="Le serveur n’a pas répondu. Réessayez dans un instant."
        retry={{ label: 'Réessayer le chargement', onPress }}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Chargement impossible')).toBeTruthy();
    await userEvent.click(within(alert).getByRole('button', { name: 'Réessayer le chargement' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('donne la référence au support, en police à chasse fixe', () => {
    render(
      <ErrorState
        title="Chargement impossible"
        reference={{ label: 'Référence', value: '7f3a-91c2' }}
      />,
    );
    const code = screen.getByText('7f3a-91c2');
    expect(code.tagName).toBe('CODE');
    expect(code.parentElement?.textContent).toBe('Référence 7f3a-91c2');
  });

  it('sans action, aucun bouton', () => {
    render(<ErrorState title="Chargement impossible" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <ErrorState
        title="Chargement impossible"
        message="Réessayez."
        retry={{ label: 'Réessayer', onPress: () => undefined }}
        reference={{ label: 'Référence', value: 'abc' }}
      />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('ForbiddenState', () => {
  it('nomme qui peut agir', () => {
    render(
      <ForbiddenState
        title="Vous n’avez pas accès aux finances"
        message="Ce module est réservé."
        whoLabel="Qui peut agir"
        whoCanAct={['Chef de projet', 'Alice Martin']}
      />,
    );
    const list = screen.getByRole('list', { name: 'Qui peut agir' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Chef de projet', 'Alice Martin']);
  });

  it('propose de demander l’accès quand l’application sait le faire', async () => {
    const onPress = vi.fn();
    render(
      <ForbiddenState
        title="Accès refusé"
        whoLabel="Qui peut agir"
        whoCanAct={['Administrateur']}
        request={{ label: 'Demander l’accès', onPress }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Demander l’accès' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('sans demande possible, aucun bouton : la liste est la suite', () => {
    render(
      <ForbiddenState
        title="Accès refusé"
        whoLabel="Qui peut agir"
        whoCanAct={['Administrateur']}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('exige au moins une personne ou un rôle', () => {
    // @ts-expect-error une liste vide n’est pas « qui peut agir »
    const empty: readonly [string, ...string[]] = [];
    expect(empty).toHaveLength(0);
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <ForbiddenState
        title="Accès refusé"
        message="Vous ne pouvez pas ouvrir cette page."
        whoLabel="Qui peut agir"
        whoCanAct={['Chef de projet', 'Administrateur']}
        request={{ label: 'Demander l’accès', onPress: () => undefined }}
      />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('OfflineState', () => {
  it('est annoncé poliment, dit d’où viennent les données et propose de réessayer', async () => {
    const onPress = vi.fn();
    render(
      <OfflineState
        title="Vous êtes hors ligne"
        message="Les données affichées sont celles du dernier chargement."
        lastSync="Données du 24 nov. à 09:12"
        retry={{ label: 'Réessayer la connexion', onPress }}
      />,
    );
    const status = screen.getByRole('status');
    expect(within(status).getByText('Données du 24 nov. à 09:12')).toBeTruthy();
    await userEvent.click(within(status).getByRole('button', { name: 'Réessayer la connexion' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <OfflineState title="Vous êtes hors ligne" message="Réessayez." />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('PartialNotice', () => {
  it('dit ce qui manque et recharge le reste', async () => {
    const onPress = vi.fn();
    render(
      <PartialNotice
        message="3 cartes sur 4 chargées. Les jalons n’ont pas répondu."
        retry={{ label: 'Recharger les jalons', onPress }}
      />,
    );
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('3 cartes sur 4 chargées');
    await userEvent.click(within(status).getByRole('button', { name: 'Recharger les jalons' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(<PartialNotice message="Une partie manque." />);
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('OfflineBanner', () => {
  it('dit que le réseau manque et ce qui reste vrai, annoncé poliment, sans titre ni alerte', () => {
    render(
      <OfflineBanner
        title="Vous êtes hors ligne depuis 09:12."
        message="Les données affichées sont celles du dernier chargement."
      />,
    );
    const status = screen.getByRole('status');
    expect(status.textContent).toBe(
      'Vous êtes hors ligne depuis 09:12. Les données affichées sont celles du dernier chargement.',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('avec announce={false}, aucune région : l’appelant en tient une autre, toujours présente dans la page', () => {
    const { container } = render(
      <div role="status" data-testid="region">
        <OfflineBanner title="Hors ligne." message="Dernier chargement." announce={false} />
      </div>,
    );
    // une seule région vive, celle de l'appelant ; le bandeau ne pose ni `role` ni `aria-live` lui-même
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByTestId('region').textContent).toBe('Hors ligne. Dernier chargement.');
    const banner = container.querySelector('.ath-banner')!;
    expect(banner.hasAttribute('role')).toBe(false);
    expect(banner.hasAttribute('aria-live')).toBe(false);
    expect(banner.querySelector('[role], [aria-live]')).toBeNull();
  });

  it('le pictogramme est devant le texte, sur la même ligne, et décoratif', () => {
    const { container } = render(<OfflineBanner title="Hors ligne." />);
    const line = container.querySelector('.ath-banner__body')!;
    expect(line.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(line.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(shapeOf(container)).toBe(ICON_PATHS['wifi-off']);
  });

  it('propose de réessayer quand l’appelant sait le faire', async () => {
    const onPress = vi.fn();
    render(<OfflineBanner title="Hors ligne." retry={{ label: 'Réessayer', onPress }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('n’a aucun défaut d’accessibilité', async () => {
    const { container } = render(
      <OfflineBanner title="Hors ligne." message="Dernier chargement." />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe('PartialNotice, mise en page', () => {
  it('le pictogramme et le texte sont dans la même rangée : à court de place, l’action passe dessous', () => {
    const { container } = render(
      <PartialNotice
        message="Une partie manque."
        retry={{ label: 'Recharger', onPress: () => undefined }}
      />,
    );
    const line = container.querySelector('.ath-notice__line')!;
    expect(line.querySelector(':scope > svg')).toBeTruthy();
    expect(line.querySelector(':scope > .ath-notice__text')?.textContent).toBe(
      'Une partie manque.',
    );
    expect(container.querySelector('.ath-notice > button')).toBeTruthy();
  });
});

describe('la famille', () => {
  it('chaque état a un pictogramme de forme propre : la couleur ne porte jamais seule le sens', () => {
    const noop = () => undefined;
    const views = [
      <EmptyState key="e" title="a" action={{ label: 'b', onPress: noop }} />,
      <ErrorState key="r" title="a" />,
      <ForbiddenState key="f" title="a" whoLabel="w" whoCanAct={['x']} />,
      <OfflineState key="o" title="a" />,
      <PartialNotice key="p" message="a" />,
    ];
    const shapes = views.map((view) => {
      const { container, unmount } = render(view);
      const d = shapeOf(container);
      unmount();
      return d;
    });
    expect(shapes.every(Boolean)).toBe(true);
    expect(new Set(shapes).size).toBe(views.length);
  });

  it('le pictogramme est décoratif : le titre dit déjà l’état', () => {
    const { container } = render(<ErrorState title="Chargement impossible" />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('les tracés utilisés existent dans le jeu d’icônes', () => {
    for (const name of ['inbox', 'alert-circle', 'alert-triangle', 'lock', 'wifi-off'] as const)
      expect(ICON_PATHS[name], name).toBeTruthy();
  });
});
