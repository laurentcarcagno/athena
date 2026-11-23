import { useId } from 'react';
import { Link } from 'react-aria-components';
import { Counter } from './Counter';
import { cx } from './cx';

export interface SectionNavItem {
  id: string;
  label: string;
  href: string;
  /** Nombre à droite du libellé (demandes en attente). Texte, jamais la seule marque de l'entrée. */
  count?: number;
  /** Texte lu à la place du nombre (« 3 demandes en attente »). */
  countLabel?: string;
}

export interface SectionNavGroup {
  id: string;
  /** Titre du groupe, au-dessus de ses entrées. Il nomme la liste. */
  label: string;
  items: readonly SectionNavItem[];
}

export interface SectionNavProps {
  /** Nom de la navigation (« Paramètres du projet »). */
  label: string;
  groups: readonly SectionNavGroup[];
  /** `id` de la page courante : son entrée porte `aria-current="page"`. */
  currentId?: string;
  className?: string;
}

/**
 * Navigation de section verticale, groupée : Paramètres du projet, Administration, Portefeuille. Chaque entrée est un lien
 * (`<a href>`), la page courante est dite par `aria-current="page"` et se voit à son fond et à sa graisse. Les entrées qu'une
 * personne n'a pas le droit d'ouvrir ne sont pas passées par l'appelant : aucune entrée ne mène à un refus.
 *
 * Au-delà de six entrées, des onglets ne tiennent plus : c'est le seuil qui impose cette navigation (revue L04).
 */
export function SectionNav({ label, groups, currentId, className }: SectionNavProps) {
  const prefix = useId();
  return (
    <nav aria-label={label} className={cx('ath-section-nav', className)}>
      {groups.map((group) => {
        const titleId = `${prefix}-${group.id}`;
        return (
          <div className="ath-section-nav__group" key={group.id}>
            <p className="ath-section-nav__title" id={titleId}>
              {group.label}
            </p>
            <ul className="ath-section-nav__list" aria-labelledby={titleId}>
              {group.items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="ath-section-nav__link"
                    {...(item.id === currentId ? { 'aria-current': 'page' as const } : {})}
                  >
                    <span>{item.label}</span>
                    {item.count !== undefined ? (
                      <>
                        {' '}
                        <Counter
                          value={item.count}
                          tone="quiet"
                          {...(item.countLabel ? { label: item.countLabel } : {})}
                        />
                      </>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
