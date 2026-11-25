import { Button as AriaButton, Link as AriaLink } from 'react-aria-components';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/paths';

/** Une entrée de la barre basse : un lien (elle change d'adresse) ou une action (elle ouvre une fenêtre, comme « Chercher » et « Menu »). */
export type BottomBarItem = {
  id: string;
  label: string;
  icon: IconName;
  /** La page courante : `aria-current="page"`, un repère en haut de l'entrée et une graisse plus forte (la teinte ne la porte pas seule). */
  current?: boolean;
} & (
  | { href: string; onPress?: undefined; hasPopup?: undefined; isExpanded?: undefined }
  | {
      href?: undefined;
      onPress: () => void;
      /** La fenêtre qu'ouvre l'action : annoncée au bouton (`aria-haspopup`). */
      hasPopup: 'dialog' | 'menu';
      /** La fenêtre est ouverte (`aria-expanded`). */
      isExpanded?: boolean;
    }
);

export interface BottomBarProps {
  /** Nom du repère de navigation (« Navigation mobile ») : le rail s'appelle « Navigation principale ». */
  label: string;
  items: readonly BottomBarItem[];
  className?: string;
}

/**
 * Barre basse des petits écrans (prompt § 8.1, point 5) : Mon travail, Projets, Chercher, Menu. Chaque entrée est un pictogramme sur
 * son libellé, sur toute la hauteur de la barre (`size.bottom-bar`, jamais moins de `size.target-min` au doigt). Les entrées qui
 * ouvrent une fenêtre sont des boutons, les autres des liens ; la page courante se dit par `aria-current`. Un libellé trop long est
 * coupé, jamais passé à la ligne : la barre garde sa hauteur.
 *
 * Le composant ne décide ni de sa place ni de sa visibilité : `AppShell` la pose sous la colonne de la page et la montre sous
 * `breakpoint.narrow`. Une entrée qu'une personne n'a pas le droit d'ouvrir n'est pas passée par l'appelant (plan, règle 7).
 */
export function BottomBar({ label, items, className }: BottomBarProps) {
  return (
    <nav aria-label={label} className={cx('ath-bottom-bar', className)}>
      <ul className="ath-bottom-bar__list">
        {items.map((item) => (
          <li className="ath-bottom-bar__cell" key={item.id}>
            {item.href !== undefined ? (
              <AriaLink
                href={item.href}
                className="ath-bottom-bar__item"
                {...(item.current ? { 'aria-current': 'page' as const } : {})}
              >
                <Icon name={item.icon} size="lg" />
                <span className="ath-bottom-bar__label">{item.label}</span>
              </AriaLink>
            ) : (
              <AriaButton
                className="ath-bottom-bar__item"
                aria-haspopup={item.hasPopup}
                {...(item.isExpanded !== undefined ? { 'aria-expanded': item.isExpanded } : {})}
                onPress={item.onPress}
              >
                <Icon name={item.icon} size="lg" />
                <span className="ath-bottom-bar__label">{item.label}</span>
              </AriaButton>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
