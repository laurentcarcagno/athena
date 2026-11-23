import { cx } from './cx';

export interface KeyChipProps {
  /** Clé de ticket (`SAT1-REQ-0042`) ou de projet (`SAT1`). Elle s'affiche telle quelle, sans retour à la ligne. */
  children: string;
  /** `plain` : texte seul (cellule, titre). `boxed` : encadrée sur un fond neutre (clé de projet dans l'en-tête de page). */
  variant?: 'plain' | 'boxed';
  /** `md` : 12 px. `sm` : 11 px (carte de board). */
  size?: 'md' | 'sm';
  /** Couleur discrète (carte de board) ; sans effet sur `boxed`. */
  quiet?: boolean;
  className?: string;
}

/**
 * Puce de clé : un identifiant en police à chasse fixe. Le texte est le seul porteur du sens, il n'est pas traduit
 * (`translate="no"`) et reste d'un seul tenant.
 */
export function KeyChip({
  children,
  variant = 'plain',
  size = 'md',
  quiet,
  className,
}: KeyChipProps) {
  return (
    <span
      translate="no"
      className={cx(
        'ath-key',
        variant === 'boxed' && 'ath-key--boxed',
        size === 'sm' && 'ath-key--sm',
        quiet && variant === 'plain' && 'ath-key--quiet',
        className,
      )}
    >
      {children}
    </span>
  );
}
