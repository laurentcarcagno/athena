import { Meter } from 'react-aria-components';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import { clampTo, percentOf, spokenValue, TONE_ICON, type GaugeTone } from './measure';

interface CoverageRingBase {
  /** Ce que l'anneau mesure : « Score de couverture ». C'est son nom accessible. */
  label: string;
  /** Valeur mesurée, entre 0 et `max`. */
  value: number;
  /** Valeur pleine. 100 par défaut. */
  max?: number;
  /** La valeur écrite au centre, dans la langue de l'interface (« 87 % ») : l'appelant la formate. */
  valueText: string;
  className?: string;
}

export type CoverageRingProps = CoverageRingBase &
  (
    | { state?: 'neutral'; stateLabel?: undefined }
    | {
        /** Jugement sur la valeur : validé, en cours, à risque ou bloquant. */
        state: GaugeTone;
        /** Le jugement en toutes lettres (« objectif non atteint ») : obligatoire, la teinte ne le porte pas seule. */
        stateLabel: string;
      }
  );

/**
 * Anneau de couverture : une seule mesure, mise en avant (score de couverture de la planche Traçabilité). Le fil de l'anneau part
 * du haut et tourne dans le sens des aiguilles. La valeur est écrite au centre ; un jugement s'ajoute en pictogramme et en texte
 * lu à voix haute. Le tracé est en SVG, ses mesures viennent des jetons `ring.*` (propriétés CSS `r`, `cx`, `cy`).
 */
export function CoverageRing({
  label,
  value,
  max = 100,
  valueText,
  state = 'neutral',
  stateLabel,
  className,
}: CoverageRingProps) {
  const percent = percentOf(value, max);
  const icon = state === 'neutral' ? null : TONE_ICON[state];
  return (
    <Meter
      className={cx('ath-ring', `ath-tone--${state}`, className)}
      value={clampTo(value, max)}
      minValue={0}
      maxValue={max > 0 ? max : 100}
      valueLabel={spokenValue(valueText, stateLabel)}
      aria-label={label}
    >
      {() => (
        <>
          <svg className="ath-ring__svg" aria-hidden="true" focusable="false">
            <circle className="ath-ring__track" />
            {percent > 0 ? (
              <circle
                className="ath-ring__fill"
                pathLength={100}
                strokeDasharray={`${percent} 100`}
              />
            ) : null}
          </svg>
          <span className="ath-ring__readout" aria-hidden="true">
            <span className="ath-ring__value">{valueText}</span>
            {icon ? <Icon name={icon} size="sm" /> : null}
          </span>
        </>
      )}
    </Meter>
  );
}
