import { cx } from './cx';

export interface CounterProps {
  /** Nombre à afficher : entier, zéro ou plus (une valeur négative ou non entière est ramenée à l'entier le plus proche, au moins 0). */
  value: number;
  /** Au-delà, le compteur affiche `99+` (la valeur de `max` suivie de `+`). 99 par défaut. */
  max?: number;
  /** `strong` : pastille pleine (non lus). `quiet` : nombre seul (colonne de board, onglet). */
  tone?: 'strong' | 'quiet';
  /**
   * Texte lu par un lecteur d'écran à la place du nombre (« 5 non lus », « 4 tickets »). Sans lui le nombre est lu tel quel, donc il
   * doit suivre un libellé qui le nomme.
   */
  label?: string;
  className?: string;
}

/** Texte affiché : le nombre, ou `max+` au-delà du plafond. */
export function counterText(value: number, max = 99): string {
  const whole = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return whole > max ? `${max}+` : String(whole);
}

/** Compteur : un nombre entier court. Il ne dépend pas de la couleur pour être lu, et ses chiffres sont tabulaires. */
export function Counter({ value, max, tone = 'strong', label, className }: CounterProps) {
  const text = counterText(value, max);
  return (
    <span className={cx('ath-counter', `ath-counter--${tone}`, className)}>
      {label ? (
        <>
          <span aria-hidden="true">{text}</span>
          <span className="ath-visually-hidden">{label}</span>
        </>
      ) : (
        text
      )}
    </span>
  );
}
