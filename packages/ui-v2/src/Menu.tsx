import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Header,
  Keyboard,
  Menu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Popover,
  Separator,
  Text,
  type Key,
  type PopoverProps,
} from 'react-aria-components';
import { Button, IconButton, type ButtonSize, type ButtonVariant } from './Button';
import { cx } from './cx';
import { keepOpenForTrigger, useDismissOnOutsidePress, useTriggerToggle } from './dismiss';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/paths';

/** Une entrée du menu : une action, ou un choix quand le menu est en mode « choix ». */
export interface MenuItemSpec {
  type?: 'item';
  id: string;
  label: string;
  /** Une ligne d'explication sous le libellé, lue avec lui. */
  description?: string;
  icon?: IconName;
  /** Touche qui déclenche la même action ailleurs (`Ctrl D`). Elle est écrite et annoncée, pas écoutée. */
  shortcut?: string;
  /** `danger` : l'entrée supprime ou détruit. Le rouge s'ajoute au libellé, il ne le remplace pas. */
  tone?: 'danger';
  isDisabled?: boolean;
  /** Une entrée qui change d'adresse est un lien (`<a href>`), jamais une action qui navigue. */
  href?: string;
}

export interface MenuSeparatorSpec {
  type: 'separator';
}

/** Un groupe d'entrées sous un titre. */
export interface MenuSectionSpec {
  type: 'section';
  id: string;
  /** Titre du groupe, écrit au-dessus et lu comme son nom. */
  label: string;
  items: readonly MenuItemSpec[];
}

export type MenuEntry = MenuItemSpec | MenuSeparatorSpec | MenuSectionSpec;

/**
 * Entrées d'un menu à choix : comme `MenuItemSpec`, sans `tone`. Une entrée dangereuse n'est jamais cochée, le type le dit
 * (`tone?: never`) et `assertNoDangerChoice` le garde pour l'appelant en JavaScript.
 */
export type ChoiceItemSpec = Omit<MenuItemSpec, 'tone'> & { tone?: never };
export type ChoiceSectionSpec = Omit<MenuSectionSpec, 'items'> & {
  items: readonly ChoiceItemSpec[];
};
export type ChoiceEntry = ChoiceItemSpec | MenuSeparatorSpec | ChoiceSectionSpec;

/** Menu d'actions : une entrée est actionnée (pointeur, `Entrée` ou `Espace`), `onAction` reçoit son `id`. Le menu se ferme. */
export interface ActionMenuProps {
  items: readonly MenuEntry[];
  onAction?: (id: string) => void;
  selectedKey?: undefined;
  onSelectionChange?: undefined;
}

/**
 * Mode « choix » : une entrée est cochée (`aria-checked`, coche visible), `onSelectionChange` reçoit l'`id` choisi. Le menu se
 * ferme au choix. Les entrées ne peuvent pas être dangereuses (voir `ChoiceItemSpec`).
 */
export interface ChoiceMenuProps {
  items: readonly ChoiceEntry[];
  onAction?: (id: string) => void;
  selectedKey: string | null;
  onSelectionChange: (id: string) => void;
}

export type MenuModeProps = ActionMenuProps | ChoiceMenuProps;

interface MenuCommonProps {
  placement?: PopoverProps['placement'];
  /** Nom du menu quand le libellé du bouton ne suffit pas. */
  menuLabel?: string;
}

export type MenuButtonProps = MenuModeProps &
  MenuCommonProps & {
    /** Libellé du bouton. Avec `iconOnly`, il devient le nom accessible et le texte de l'info-bulle. */
    label: string;
    /** Pictogramme avant le libellé. Obligatoire avec `iconOnly`. */
    icon?: IconName;
    /** Bouton carré, sans libellé visible (« Plus d'actions »). */
    iconOnly?: boolean;
    variant?: ButtonVariant;
    size?: ButtonSize;
    isDisabled?: boolean;
    className?: string;
  };

function ItemView({ item, choice }: { item: MenuItemSpec; choice: boolean }) {
  return (
    <MenuItem
      id={item.id}
      textValue={item.label}
      className={cx('ath-menu__item', item.tone === 'danger' && 'ath-menu__item--danger')}
      {...(item.isDisabled ? { isDisabled: true } : {})}
      {...(item.href ? { href: item.href } : {})}
    >
      {item.icon ? <Icon name={item.icon} /> : null}
      <span className="ath-menu__text">
        <Text slot="label">{item.label}</Text>
        {item.description ? (
          <Text slot="description" className="ath-menu__description">
            {item.description}
          </Text>
        ) : null}
      </span>
      {item.shortcut ? <Keyboard className="ath-kbd">{item.shortcut}</Keyboard> : null}
      {choice ? <Icon name="check" className="ath-menu__check" /> : null}
    </MenuItem>
  );
}

function renderEntry(entry: MenuEntry | ChoiceEntry, index: number, choice: boolean): ReactNode {
  if (entry.type === 'separator')
    return <Separator key={`separator-${index}`} className="ath-menu__separator" />;
  if (entry.type === 'section')
    return (
      <MenuSection key={entry.id} className="ath-menu__section">
        <Header className="ath-menu__heading">{entry.label}</Header>
        {entry.items.map((item) => (
          <ItemView key={item.id} item={item} choice={choice} />
        ))}
      </MenuSection>
    );
  return <ItemView key={entry.id} item={entry} choice={choice} />;
}

/**
 * Une entrée dangereuse n'est jamais cochée : `menu.item-fg-danger` n'est pas mesuré sur `menu.item-bg-selected` (6,87:1 pour 7:1
 * en encre-contraste clair, voir `exempt` de `contrast/pairs.json`). En mode choix, `tone: 'danger'` est donc refusé.
 */
export function assertNoDangerChoice(items: readonly (MenuEntry | ChoiceEntry)[]): void {
  for (const entry of items) {
    if (entry.type === 'separator') continue;
    const list = entry.type === 'section' ? entry.items : [entry];
    for (const item of list)
      if (item.tone === 'danger')
        throw new Error(
          `MenuButton : l'entrée « ${item.id} » est dangereuse, ce qu'un menu à choix ne permet pas (une entrée dangereuse n'est jamais cochée).`,
        );
  }
}

/** Le menu sans son bouton : déclencheur fourni par l'appelant (bouton, sélecteur d'un fil d'Ariane). */
export type MenuShellProps = MenuModeProps &
  MenuCommonProps & {
    /** Rend le déclencheur : il doit poser `ref` sur le bouton (le menu y rend le focus et ignore ses appuis comme « extérieurs »). */
    renderTrigger: (ref: RefObject<HTMLButtonElement>) => ReactNode;
  };

/**
 * Menu d'actions ou de choix, sans bouton imposé : ouverture, fermeture à l'extérieur, bascule du déclencheur, mode choix.
 * `MenuButton` et le sélecteur de frères du fil d'Ariane s'appuient dessus.
 */
export function MenuShell({
  renderTrigger,
  items,
  onAction,
  selectedKey,
  onSelectionChange,
  placement,
  menuLabel,
}: MenuShellProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLElement>(null);
  useDismissOnOutsidePress(open, () => setOpen(false), [triggerRef, popoverRef]);
  const choice = selectedKey !== undefined;
  if (choice) assertNoDangerChoice(items);
  const menuId = useId();
  // Un appui sur le bouton d'un menu ouvert le referme (React Aria ne ferme jamais à l'appui) : voir `useTriggerToggle`.
  const mayChange = useTriggerToggle(triggerRef, open, setOpen);
  const onOpenChange = (next: boolean) => {
    if (mayChange(next)) setOpen(next);
  };
  return (
    <MenuTrigger isOpen={open} onOpenChange={onOpenChange}>
      <span className="ath-popover__anchor">{renderTrigger(triggerRef)}</span>
      <Popover
        ref={popoverRef}
        className="ath-popover ath-popover--menu"
        isNonModal
        {...keepOpenForTrigger(triggerRef)}
        {...(placement ? { placement } : {})}
      >
        <Menu
          className="ath-menu"
          {...(menuLabel ? { id: menuId, 'aria-label': menuLabel, 'aria-labelledby': menuId } : {})}
          {...(onAction ? { onAction: (key: Key) => onAction(String(key)) } : {})}
          {...(choice
            ? {
                selectionMode: 'single' as const,
                disallowEmptySelection: true,
                selectedKeys: selectedKey === null ? [] : [selectedKey],
                onSelectionChange: (keys: 'all' | Set<Key>) => {
                  if (keys === 'all') return;
                  const [next] = keys;
                  if (next !== undefined) onSelectionChange?.(String(next));
                },
              }
            : {})}
        >
          {items.map((entry, index) => renderEntry(entry, index, choice))}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

/**
 * Menu d'actions ou de choix, ouvert par un bouton. `Entrée`, `Espace` ou `↓` l'ouvrent (`↑` ouvre sur la dernière entrée), les
 * flèches et la frappe d'une lettre déplacent le choix, `Entrée` valide, `Échap` ferme et rend le focus au bouton.
 *
 * Le menu est un `Popover` non modal, comme la liste du `Select` : un popover modal appelle `usePreventScroll`, qui injecte sur
 * iOS une balise `<style>` refusée par la CSP de production (voir `csp.ts`). La page n'est donc pas masquée aux lecteurs d'écran
 * pendant qu'il est ouvert, et l'appui à l'extérieur est écouté par le composant (`useDismissOnOutsidePress`).
 */
export function MenuButton({
  label,
  icon,
  iconOnly,
  variant,
  size,
  isDisabled,
  className,
  ...menu
}: MenuButtonProps) {
  return (
    <MenuShell
      {...menu}
      renderTrigger={(ref) =>
        iconOnly ? (
          <IconButton
            ref={ref}
            icon={icon ?? 'more'}
            label={label}
            variant={variant ?? 'ghost'}
            {...(size ? { size } : {})}
            {...(isDisabled ? { isDisabled } : {})}
            {...(className ? { className } : {})}
          />
        ) : (
          <Button
            ref={ref}
            variant={variant ?? 'secondary'}
            {...(size ? { size } : {})}
            {...(isDisabled ? { isDisabled } : {})}
            {...(className ? { className } : {})}
          >
            {icon ? <Icon name={icon} /> : null}
            {label}
            <Icon name="chevron-down" size="sm" className="ath-menu__chevron" />
          </Button>
        )
      }
    />
  );
}
