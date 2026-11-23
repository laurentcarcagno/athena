import type { CSSProperties } from 'react';
import { Label, Meter } from 'react-aria-components';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import { clampTo, percentOf, spokenValue, TONE_ICON, type GaugeTone } from './measure';

export type GaugeSize = 'sm' | 'md' | 'lg';

interface GaugeBase {
  /** Ce que la jauge mesure : « Exigences vérifiées par un test ». C'est son nom accessible, qu'il soit affiché ou non. */
  label: string;
  /** Valeur mesurée, entre 0 et `max` (au-delà, la jauge est pleine). */
  value: number;
  /** Valeur pleine. 100 par défaut. */
  max?: number;
  /**
   * La valeur écrite, dans la langue de l'interface (« 91 % »). Elle est affichée avec la jauge et lue par les lecteurs d'écran ;
   * l'appelant la formate (`Intl.NumberFormat`), la jauge ne contient aucun texte.
   */
  valueText: string;
  /** Épaisseur : 4 px (`sm`, carte de synthèse), 6 px (`md`, défaut), 10 px (`lg`). */
  size?: GaugeSize;
  /**
   * `stack` : libellé et valeur sur une ligne, la piste dessous. `inline` : libellé, piste de largeur fixe et valeur sur une seule
   * ligne, pour une liste de règles dont les pistes s'alignent (Traçabilité).
   */
  layout?: 'stack' | 'inline';
  /** Affiche le libellé. Faux quand le nom est écrit à côté (titre d'une carte) : il reste le nom accessible. */
  showLabel?: boolean;
  /**
   * Affiche la valeur écrite. Faux seulement quand un grand nombre la porte juste à côté (carte de synthèse) : la valeur reste lue
   * par les lecteurs d'écran, mais l'état, lui, n'est alors visible que par la teinte, à l'appelant de l'écrire.
   */
  showValue?: boolean;
  className?: string;
}

export type GaugeProps = GaugeBase &
  (
    | { state?: 'neutral'; stateLabel?: undefined }
    | {
        /** Jugement sur la valeur : validé, en cours, à risque ou bloquant. */
        state: GaugeTone;
        /** Le jugement en toutes lettres (« objectif atteint », « à risque ») : obligatoire, la teinte ne le porte pas seule. */
        stateLabel: string;
      }
  );

/**
 * Jauge linéaire : une mesure contre sa valeur pleine (couverture d'une règle, avancement). Elle porte le rôle `meter`. La valeur
 * est toujours écrite (`valueText`), et une teinte de jugement s'accompagne d'un pictogramme et d'un libellé lu à voix haute :
 * la couleur ne porte jamais seule l'information.
 */
export function Gauge({
  label,
  value,
  max = 100,
  valueText,
  size = 'md',
  layout = 'stack',
  showLabel = true,
  showValue = true,
  state = 'neutral',
  stateLabel,
  className,
}: GaugeProps) {
  const percent = percentOf(value, max);
  const icon = state === 'neutral' ? null : TONE_ICON[state];
  return (
    <Meter
      className={cx(
        'ath-gauge',
        `ath-gauge--${size}`,
        `ath-gauge--${layout}`,
        `ath-tone--${state}`,
        className,
      )}
      value={clampTo(value, max)}
      minValue={0}
      maxValue={max > 0 ? max : 100}
      valueLabel={spokenValue(valueText, stateLabel)}
      {...(showLabel ? {} : { 'aria-label': label })}
    >
      {() => (
        <>
          {showLabel ? <Label className="ath-gauge__label">{label}</Label> : null}
          <span className="ath-gauge__track" aria-hidden="true">
            <span
              className="ath-gauge__fill"
              style={{ '--gauge-percent': `${percent}%` } as CSSProperties}
            />
          </span>
          {showValue ? (
            <span className="ath-gauge__value" aria-hidden="true">
              {icon ? <Icon name={icon} size="sm" /> : null}
              {valueText}
            </span>
          ) : null}
        </>
      )}
    </Meter>
  );
}
