import {
  ToggleButton as AriaToggleButton,
  type ToggleButtonProps as AriaToggleButtonProps,
} from 'react-aria-components';
import type { ButtonSize } from './Button';
import { cx } from './cx';

export type ToggleButtonProps = Omit<AriaToggleButtonProps, 'className' | 'style'> & {
  /** `md` : `size.control.md` (30). `sm` : `size.control.sm` (24). */
  size?: ButtonSize;
  className?: string;
};

/**
 * Bouton à bascule : il active ou désactive un réglage de la vue (« Chemin critique »). Le lecteur d'écran entend « bouton à
 * bascule, enfoncé » (`aria-pressed`). Enfoncé, il change de fond ET de contour : l'état ne repose pas sur la teinte. Il s'actionne
 * à la souris, à `Entrée` et à `Espace`, et garde la hauteur et la cible de 44 px d'un bouton.
 *
 * Un bouton qui ouvre un menu (« Semaines ») n'est pas une bascule : voir `MenuButton`.
 */
export function ToggleButton({ size, className, ...props }: ToggleButtonProps) {
  return (
    <AriaToggleButton
      {...props}
      className={cx(
        'ath-btn',
        'ath-btn--secondary',
        size === 'sm' && 'ath-btn--sm',
        'ath-toggle',
        className,
      )}
    />
  );
}
