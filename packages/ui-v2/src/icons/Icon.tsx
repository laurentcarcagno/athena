import { cx } from '../cx';
import { ICON_PATHS, type IconName } from './paths';

export type { IconName };

export type IconSize = 'sm' | 'md' | 'lg';

export interface IconProps {
  name: IconName;
  /** `sm` 14, `md` 16 (défaut), `lg` 24 : les jetons `size.icon.*`. */
  size?: IconSize;
  /**
   * Nom accessible. Sans lui l'icône est décorative (`aria-hidden`) : un bouton ou un lien porte alors son propre libellé.
   * Une icône qui seule porte un sens (état, alerte) doit avoir un `label`.
   */
  label?: string;
  className?: string;
}

/** Icône SVG locale : la grille est de 24, la taille affichée vient des jetons, la couleur du texte courant. */
export function Icon({ name, size = 'md', label, className }: IconProps) {
  return (
    <svg
      className={cx('ath-icon', size !== 'md' && `ath-icon--${size}`, className)}
      viewBox="0 0 24 24"
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
