import { cx } from './cx';

export interface MarkingBannerProps {
  /**
   * Le marquage tel que l'instance le décide (« Diffusion restreinte »). Le texte du DOM reste celui reçu ; la casse affichée vient du
   * jeton `font.transform.label` (capitales dans les planches, casse de phrase si un thème le décide).
   */
  children: string;
  /** Précision après le marquage : « niveau le plus élevé affiché à l'écran ». Seul le bandeau du haut la porte. */
  detail?: string;
  /**
   * `top` : bandeau d'en-tête, lu par les lecteurs d'écran en début de page. `bottom` : bandeau de pied, copie visuelle masquée aux
   * technologies d'assistance (le marquage est déjà annoncé une fois).
   */
  edge?: 'top' | 'bottom';
  className?: string;
}

/**
 * Bandeau de marquage d'une instance (Défense : « Diffusion restreinte »). Il se pose en haut et en bas de la fenêtre, n'a ni
 * bouton de fermeture ni état replié, et reste imprimé : il est donc rendu même en impression, avec ses couleurs. Il n'est jamais
 * porté par la couleur seule : le texte du marquage est toujours affiché.
 */
export function MarkingBanner({ children, detail, edge = 'top', className }: MarkingBannerProps) {
  return (
    <div
      className={cx('ath-marking', `ath-marking--${edge}`, className)}
      {...(edge === 'top' ? { role: 'note' } : { 'aria-hidden': true })}
    >
      <span className="ath-marking__text">{children}</span>
      {edge === 'top' && detail ? <span className="ath-marking__detail">{detail}</span> : null}
    </div>
  );
}
