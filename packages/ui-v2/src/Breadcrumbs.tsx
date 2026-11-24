import { Button as AriaButton, Link as AriaLink } from 'react-aria-components';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import { MenuShell, type ChoiceItemSpec } from './Menu';

/** Un frère du segment : une autre page du même niveau (un autre projet, un autre tracker, une autre vue). */
export interface BreadcrumbSibling {
  id: string;
  label: string;
  /** Un frère est un lien : choisir change d'adresse. */
  href: string;
}

interface BreadcrumbBase {
  id: string;
  label: string;
  /** Adresse du segment. Absente, un segment qui n'est pas le dernier s'écrit en texte, sans lien. */
  href?: string;
  /** Identifiant de ticket (`SAT1-REQ-0042`) : écrit en chasse fixe. */
  mono?: boolean;
}

/**
 * Un segment peut offrir ses frères : un menu de choix, une entrée par page voisine, celle de la page courante cochée. Le menu a
 * alors un nom (`siblingsLabel`, « Changer de tracker ») : sans lui le lecteur d'écran ne dirait pas à quoi sert le chevron.
 */
export type BreadcrumbItem = BreadcrumbBase &
  (
    | { siblings?: undefined; siblingsLabel?: undefined }
    | { siblings: readonly BreadcrumbSibling[]; siblingsLabel: string }
  );

export interface BreadcrumbsProps {
  /** Nom du repère de navigation (« Fil d'Ariane »). */
  label: string;
  /** Du plus général au plus précis. Le dernier segment est la page courante : il n'est jamais un lien. */
  items: readonly BreadcrumbItem[];
  className?: string;
}

const asMenuItems = (siblings: readonly BreadcrumbSibling[]): ChoiceItemSpec[] =>
  siblings.map((s) => ({ id: s.id, label: s.label, href: s.href }));

/**
 * Fil d'Ariane : un repère de navigation (`<nav>`) qui porte une liste ordonnée. Les segments parents sont des liens, le dernier
 * est la page courante (`aria-current="page"`, sans lien). Un segment peut offrir un sélecteur de frères : sur le segment courant,
 * le libellé lui-même ouvre le menu (`Liste · Mes exigences en revue ▾`) ; sur un parent, un bouton chevron suit le lien.
 *
 * Les segments passent à la ligne plutôt que d'être tronqués : un libellé coupé cacherait où l'on est.
 */
export function Breadcrumbs({ label, items, className }: BreadcrumbsProps) {
  return (
    <nav aria-label={label} className={cx('ath-breadcrumbs', className)}>
      <ol className="ath-breadcrumbs__list">
        {items.map((item, index) => {
          const isCurrent = index === items.length - 1;
          const mono = item.mono ? 'ath-breadcrumbs__text--mono' : undefined;
          const menu = item.siblings
            ? {
                items: asMenuItems(item.siblings),
                selectedKey: item.id,
                onSelectionChange: () => undefined,
                menuLabel: item.siblingsLabel,
                placement: 'bottom start' as const,
              }
            : null;
          return (
            <li className="ath-breadcrumbs__item" key={item.id}>
              {index > 0 ? (
                <Icon name="chevron-right" size="sm" className="ath-breadcrumbs__separator" />
              ) : null}
              {isCurrent && menu ? (
                <MenuShell
                  {...menu}
                  renderTrigger={(ref) => (
                    <AriaButton
                      ref={ref}
                      aria-current="page"
                      className={cx(
                        'ath-breadcrumbs__trigger',
                        'ath-breadcrumbs__current',
                        'ath-breadcrumbs__text',
                        mono,
                      )}
                    >
                      {item.label}
                      <Icon name="chevron-down" size="sm" />
                    </AriaButton>
                  )}
                />
              ) : isCurrent ? (
                <span
                  aria-current="page"
                  className={cx('ath-breadcrumbs__current', 'ath-breadcrumbs__text', mono)}
                >
                  {item.label}
                </span>
              ) : item.href ? (
                <AriaLink
                  href={item.href}
                  className={cx('ath-breadcrumbs__link', 'ath-breadcrumbs__text', mono)}
                >
                  {item.label}
                </AriaLink>
              ) : (
                <span className={cx('ath-breadcrumbs__text', mono)}>{item.label}</span>
              )}
              {!isCurrent && menu ? (
                <MenuShell
                  {...menu}
                  renderTrigger={(ref) => (
                    <AriaButton
                      ref={ref}
                      aria-label={menu.menuLabel}
                      className="ath-breadcrumbs__trigger"
                    >
                      <Icon name="chevron-down" size="sm" />
                    </AriaButton>
                  )}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
