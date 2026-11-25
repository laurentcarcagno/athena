import { useRef, type ReactNode } from 'react';
import { Button as AriaButton, Link as AriaLink } from 'react-aria-components';
import { Avatar } from './Avatar';
import { Button, IconButton } from './Button';
import { Counter } from './Counter';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import { Kbd } from './Kbd';
import { MenuShell, type ActionMenuProps } from './Menu';
import { useKeyShortcuts } from './key-shortcuts';
import { Popover } from './Popover';
import { Skeleton, PartialNotice } from './StateView';

/**
 * Barre haute : le fil d'Ariane à gauche, les contrôles à droite (champ qui ouvre la palette, chronomètre, Créer, cloche, profil).
 * Ce composant ne fait que la mise en page ; `AppShell` le pose dans son `<header>`, après le bouton de menu des petits écrans.
 */
export interface TopBarProps {
  /**
   * Le fil d'Ariane (`Breadcrumbs`). Il prend la place qui reste et ne passe jamais à la ligne. Sous `breakpoint.narrow` il a sa
   * propre rangée, sous les contrôles.
   */
  crumbs: ReactNode;
  /** Les contrôles, dans l'ordre où ils se lisent. */
  children: ReactNode;
}

export function TopBar({ crumbs, children }: TopBarProps) {
  return (
    <>
      <div className="ath-topbar__crumbs">{crumbs}</div>
      <div className="ath-topbar__actions">{children}</div>
    </>
  );
}

export interface SearchTriggerProps {
  /** Texte d'invite (« Rechercher ou agir… »), nom du bouton. Sous `breakpoint.rail-overlay` il n'est plus écrit, il reste lu. */
  label: string;
  /** Le raccourci écrit dans le champ (`Ctrl K`). */
  shortcut: string;
  /** Au format de `aria-keyshortcuts` (`Control+K Meta+K`). Il est annoncé, pas écouté : l'écoute est celle de la coque. */
  keyShortcuts?: string;
  onPress: () => void;
  className?: string;
}

/**
 * Le champ de la barre : il a l'allure d'un champ de recherche mais c'est un bouton qui ouvre la palette de commandes (`CommandPalette`).
 * La saisie se fait dans la palette, pas ici : un champ qui s'écrit et un autre qui s'ouvre au même endroit se disputeraient le focus.
 */
export function SearchTrigger({
  label,
  shortcut,
  keyShortcuts,
  onPress,
  className,
}: SearchTriggerProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useKeyShortcuts(ref, keyShortcuts);
  return (
    <AriaButton
      ref={ref}
      className={cx('ath-search', className)}
      aria-haspopup="dialog"
      onPress={onPress}
    >
      <Icon name="search" size="sm" />
      <span className="ath-search__label">{label}</span>
      {/* Le raccourci s'annonce par `aria-keyshortcuts` : le répéter dans le nom du bouton l'alourdirait. */}
      <span className="ath-search__kbd" aria-hidden="true">
        <Kbd>{shortcut}</Kbd>
      </span>
    </AriaButton>
  );
}

export interface CreateButtonProps {
  /** « Créer ». Sous `breakpoint.narrow` il n'est plus écrit (le « + » reste), il reste lu. */
  label: string;
  /**
   * La touche qui active l'action (`N`), écrite dans le bouton et annoncée par `aria-keyshortcuts`. Absente quand la touche n'agit
   * pas (raccourcis désactivés) : on n'affiche pas une touche qui ne répond pas.
   */
  shortcut?: string;
  /** Valeur de `aria-keyshortcuts` (nom standard : `N`, `Shift+?`) ; par défaut, la touche écrite. */
  keyShortcuts?: string;
  onPress: () => void;
}

/** « Créer » : l'action principale de la barre, partout. Une seule par écran : aplat d'encre. */
export function CreateButton({ label, shortcut, keyShortcuts, onPress }: CreateButtonProps) {
  return (
    <Button
      variant="primary"
      className="ath-topbar__create"
      onPress={onPress}
      {...(shortcut ? { keyShortcuts: keyShortcuts ?? shortcut } : {})}
    >
      <Icon name="plus" size="sm" />
      <span className="ath-topbar__create-label">{label}</span>
      {/* Décorative : le nom du bouton reste « Créer », la touche est annoncée par `aria-keyshortcuts`. */}
      {shortcut ? (
        <span className="ath-topbar__create-kbd" aria-hidden="true">
          <Kbd>{shortcut}</Kbd>
        </span>
      ) : null}
    </Button>
  );
}

export interface NotificationBellProps {
  /** Nom du bouton, avec le nombre : « Notifications, 5 non lues ». La pastille est décorative, le nombre est dans le nom. */
  label: string;
  /** Nombre de notifications non lues ; 0 : pas de pastille. */
  count: number;
  /** Nom du panneau (« Notifications »). */
  panelLabel: string;
  /** Ouverture et fermeture du panneau : l'appelant recharge la liste à l'ouverture. */
  onOpenChange?: (isOpen: boolean) => void;
  children: ReactNode | ((close: () => void) => ReactNode);
}

/** La cloche : un bouton avec la pastille des non lus, et le panneau des dernières notifications. */
export function NotificationBell({
  label,
  count,
  panelLabel,
  onOpenChange,
  children,
}: NotificationBellProps) {
  return (
    <span className="ath-bell">
      <Popover
        trigger={<IconButton icon="bell" label={label} />}
        label={panelLabel}
        placement="bottom end"
        className="ath-bell__popover"
        {...(onOpenChange ? { onOpenChange } : {})}
      >
        {children}
      </Popover>
      {count > 0 ? (
        <span className="ath-bell__count" aria-hidden="true">
          <Counter value={count} tone="strong" />
        </span>
      ) : null}
    </span>
  );
}

/** Une ligne du panneau des notifications. */
export interface NotificationRow {
  id: string;
  /** La phrase : « Alice a commenté SAT1-REQ-0042 ». */
  text: string;
  /** La clé de ticket (ou de projet) que la phrase contient : écrite en police à chasse fixe, d'un seul tenant. */
  identifier?: string;
  /** Le complément, déjà écrit : « il y a 12 min », « SAT1 ». */
  meta: string;
  unread: boolean;
  /** Où mène la ligne. Absente : une ligne non lue se marque lue d'un appui, une ligne lue n'est que du texte. */
  href?: string;
}

export interface NotificationPanelProps {
  /** Titre du panneau (« Notifications »). */
  title: string;
  status: 'loading' | 'error' | 'ready';
  rows: readonly NotificationRow[];
  messages: {
    loading: string;
    error: string;
    retry: string;
    /** Aucune notification : dit que tout est à jour (« Aucune notification pour le moment. »). */
    empty: string;
    /** Lu avant le texte d'une ligne non lue (« Non lue »). */
    unread: string;
    /** Lu après le texte d'une ligne non lue sans adresse (« Marquer comme lue »). */
    markRead: string;
    markAll: string;
  };
  /** Marque une ligne comme lue (un appui, ou l'ouverture de son lien). */
  onRead: (id: string) => void;
  onMarkAll: () => void;
  onRetry: () => void;
  /** Lien vers la boîte de réception ; absent tant que l'écran n'existe pas. */
  footer?: { label: string; href: string };
}

/** La phrase d'une ligne, avec sa clé en police à chasse fixe, sans coupure possible. */
function sentenceOf(row: NotificationRow): ReactNode {
  const { text, identifier } = row;
  const at = identifier ? text.lastIndexOf(identifier) : -1;
  if (!identifier || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="ath-bell__key" translate="no">
        {identifier}
      </span>
      {text.slice(at + identifier.length)}
    </>
  );
}

function RowBody({
  row,
  messages,
}: {
  row: NotificationRow;
  messages: NotificationPanelProps['messages'];
}) {
  return (
    <>
      <span
        className="ath-bell__dot"
        aria-hidden="true"
        data-unread={row.unread ? '' : undefined}
      />
      <span className="ath-bell__body">
        <span className="ath-bell__text">
          {row.unread ? <span className="ath-visually-hidden">{messages.unread} </span> : null}
          {sentenceOf(row)}
        </span>
        <span className="ath-bell__meta">{row.meta}</span>
        {row.unread && !row.href ? (
          <span className="ath-visually-hidden">{messages.markRead}</span>
        ) : null}
      </span>
    </>
  );
}

/**
 * Le contenu du panneau de la cloche : le titre, « Tout marquer comme lu », les dernières notifications, puis le lien vers la boîte
 * de réception. Trois états (chargement, panne avec « Réessayer », prêt) : une panne ne cache pas le nombre de non lus de la cloche.
 */
export function NotificationPanel({
  title,
  status,
  rows,
  messages,
  onRead,
  onMarkAll,
  onRetry,
  footer,
}: NotificationPanelProps) {
  const anyUnread = rows.some((row) => row.unread);
  return (
    <div className="ath-bell__panel">
      <div className="ath-bell__header">
        <h2 className="ath-bell__title">{title}</h2>
        {status === 'ready' && anyUnread ? (
          <Button variant="ghost" size="sm" onPress={onMarkAll}>
            {messages.markAll}
          </Button>
        ) : null}
      </div>
      {status === 'loading' ? <Skeleton label={messages.loading} lines={3} /> : null}
      {status === 'error' ? (
        <PartialNotice
          message={messages.error}
          retry={{ label: messages.retry, onPress: onRetry }}
        />
      ) : null}
      {status === 'ready' && rows.length === 0 ? (
        <p className="ath-bell__empty">{messages.empty}</p>
      ) : null}
      {status === 'ready' && rows.length > 0 ? (
        <ul className="ath-bell__list">
          {rows.map((row) => (
            <li key={row.id} className="ath-bell__item">
              {row.href ? (
                <AriaLink
                  className="ath-bell__row"
                  href={row.href}
                  onPress={() => {
                    if (row.unread) onRead(row.id);
                  }}
                >
                  <RowBody row={row} messages={messages} />
                </AriaLink>
              ) : row.unread ? (
                <AriaButton className="ath-bell__row" onPress={() => onRead(row.id)}>
                  <RowBody row={row} messages={messages} />
                </AriaButton>
              ) : (
                <div className="ath-bell__row ath-bell__row--static">
                  <RowBody row={row} messages={messages} />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {footer ? (
        <AriaLink className="ath-bell__footer" href={footer.href}>
          {footer.label}
        </AriaLink>
      ) : null}
    </div>
  );
}

export interface ProfileMenuProps {
  /** Nom de la personne : initiales de l'avatar. */
  name: string;
  /** Nom du bouton (« Menu du profil de Ada »). */
  label: string;
  items: ActionMenuProps['items'];
  onAction: (id: string) => void;
}

/** Le menu du profil : l'avatar de la personne connectée ouvre un menu d'actions. */
export function ProfileMenu({ name, label, items, onAction }: ProfileMenuProps) {
  return (
    <MenuShell
      items={items}
      onAction={onAction}
      menuLabel={label}
      placement="bottom end"
      renderTrigger={(ref) => (
        <AriaButton ref={ref} className="ath-profile" aria-label={label}>
          <Avatar name={name} tone="strong" decorative />
        </AriaButton>
      )}
    />
  );
}
