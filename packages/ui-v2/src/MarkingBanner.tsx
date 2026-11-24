import { cx } from './cx';

export interface MarkingBannerProps {
  /**
   * Le marquage tel que l'instance le décide (« Diffusion restreinte »). Le texte du DOM reste celui reçu ; la casse affichée vient du
   * jeton `font.transform.label` (capitales dans les planches, casse de phrase si un thème le décide).
   */
  children: string;
  /** Précision après le marquage : « niveau le plus élevé affiché à l'écran ». */
  detail?: string;
  className?: string;
}

/**
 * Bandeau de marquage d'une instance (Défense : « Diffusion restreinte »). Il se pose en haut de la fenêtre seulement (décision de
 * l'utilisateur à la validation de L16, point 23) : lu par les lecteurs d'écran en début de page, il n'a ni bouton de fermeture ni état
 * replié, et reste imprimé : il est donc rendu même en impression, avec ses couleurs. Il n'est jamais porté par la couleur seule :
 * le texte du marquage est toujours affiché.
 */
export function MarkingBanner({ children, detail, className }: MarkingBannerProps) {
  return (
    <div className={cx('ath-marking', className)} role="note">
      <span className="ath-marking__text">{children}</span>
      {detail ? <span className="ath-marking__detail">{detail}</span> : null}
    </div>
  );
}
