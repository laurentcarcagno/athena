import { forwardRef } from 'react';
import {
  Button as AriaButton,
  Link as AriaLink,
  type ButtonProps as AriaButtonProps,
  type LinkProps as AriaLinkProps,
} from 'react-aria-components';
import { cx } from './cx';
import { Icon, type IconSize } from './icons/Icon';
import { useKeyShortcuts } from './key-shortcuts';
import { useForwardedRef } from './refs';
import type { IconName } from './icons/paths';
import { Tooltip } from './Tooltip';

/** Principal (une action par écran, aplat d'encre), secondaire (contour), discret (sans cadre), danger (aplat rouge). */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
/** `md` : `size.control.md` (30). `sm` : `size.control.sm` (24). */
export type ButtonSize = 'md' | 'sm';

interface Look {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  className?: string | undefined;
}

const classes = (look: Look, extra?: string) =>
  cx(
    'ath-btn',
    `ath-btn--${look.variant ?? 'secondary'}`,
    look.size === 'sm' && 'ath-btn--sm',
    extra,
    look.className,
  );

export type ButtonProps = Omit<AriaButtonProps, 'className' | 'style'> &
  Look & {
    /** Touche qui active l'action, au format de `aria-keyshortcuts` (`N`, `Control+K`). Elle est annoncée, pas écoutée. */
    keyShortcuts?: string;
  };

/**
 * Bouton. Il est actionné au pointeur, à `Entrée` et à `Espace`. Un raccourci se montre en y glissant un `<Kbd>` ; le contrôle qui
 * l'active porte `aria-keyshortcuts`. Sans libellé visible (icône seule), utiliser `IconButton`.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, className, keyShortcuts, ...props },
  forwardedRef,
) {
  const ref = useForwardedRef(forwardedRef);
  useKeyShortcuts(ref, keyShortcuts);
  return <AriaButton {...props} ref={ref} className={classes({ variant, size, className })} />;
});

export type ButtonLinkProps = Omit<AriaLinkProps, 'className' | 'style'> & Look;

/** Lien qui a l'apparence d'un bouton : une navigation reste un `<a href>`, jamais un bouton qui change d'adresse. */
export function ButtonLink({ variant, size, className, ...props }: ButtonLinkProps) {
  return <AriaLink {...props} className={classes({ variant, size, className })} />;
}

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'aria-label'> {
  icon: IconName;
  /** Nom accessible et texte de l'info-bulle (obligatoire : il n'y a pas d'autre libellé). */
  label: string;
  /** Raccourci écrit dans l'info-bulle (`N`, `Ctrl K`, `Échap`) : un texte pour les yeux, dans la langue de l'interface. L'attribut `aria-keyshortcuts` vient de `keyShortcuts`. */
  shortcut?: string;
  iconSize?: IconSize;
  /** `false` : pas d'info-bulle (le contrôle est déjà expliqué à côté). */
  tooltip?: boolean;
}

/** Bouton carré, icône seule : le nom accessible et l'info-bulle viennent de `label`, le raccourci de `shortcut`. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    icon,
    label,
    shortcut,
    keyShortcuts,
    iconSize,
    tooltip = true,
    variant,
    size,
    className,
    ...props
  },
  forwardedRef,
) {
  const ref = useForwardedRef(forwardedRef);
  // Le texte de l'info-bulle (`shortcut`, traduit : « Échap ») n'est pas la valeur de l'attribut (noms standards : `Escape`).
  useKeyShortcuts(ref, keyShortcuts);
  const button = (
    <AriaButton
      {...props}
      ref={ref}
      aria-label={label}
      // L'info-bulle répète le nom accessible : React Aria la poserait en `aria-describedby` et le lecteur d'écran lirait deux fois
      // le même texte. Une valeur vide l'emporte sur celle de l'info-bulle ; l'appelant peut toujours poser la sienne.
      {...(tooltip ? { 'aria-describedby': props['aria-describedby'] ?? '' } : {})}
      className={classes({ variant: variant ?? 'ghost', size, className }, 'ath-btn--icon')}
    >
      <Icon name={icon} {...(iconSize ? { size: iconSize } : {})} />
    </AriaButton>
  );
  return tooltip ? (
    <Tooltip label={label} {...(shortcut ? { shortcut } : {})}>
      {button}
    </Tooltip>
  ) : (
    button
  );
});
