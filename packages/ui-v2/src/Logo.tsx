import { cx } from './cx';
import { LOGO_PATH, LOGO_VIEW_BOX } from './logo-path';

export interface LogoProps {
  /** Nom accessible. Sans lui le logo est décoratif (le nom de l'application l'accompagne). */
  label?: string;
  className?: string;
}

/**
 * Logo d'Athena. Le tracé est rempli avec `currentColor`, que la feuille de style fixe à `logo.fg` : encre sur papier en thème
 * clair, papier sur nuit en thème sombre. Hauteur : `size.logo`, largeur d'après la proportion du tracé.
 */
export function Logo({ label, className }: LogoProps) {
  return (
    <svg
      className={cx('ath-logo', className)}
      viewBox={LOGO_VIEW_BOX}
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <path fillRule="evenodd" d={LOGO_PATH} />
    </svg>
  );
}
