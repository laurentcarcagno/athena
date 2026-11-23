import { useId, type CSSProperties } from 'react';
import { cx } from './cx';
import { forcedSlot, type MeasureTone } from './measure';

export interface StackedBarPart {
  /** Clé stable de la part (le statut ou l'état qu'elle compte). */
  key: string;
  /** Nom de la part, dans la langue de l'interface : « Validé ». Il est lu avec sa valeur. */
  label: string;
  /** Nombre de tickets de la part. Une valeur nulle, négative ou illisible ne dessine rien. */
  value: number;
  tone: MeasureTone;
}

export interface StackedBarProps {
  /** Ce que la barre décompte : « Exigences logicielles ». C'est son nom accessible. */
  label: string;
  parts: readonly StackedBarPart[];
  className?: string;
}

const countable = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

/**
 * Barre empilée : un tout (les tickets d'un tracker) réparti par état. Les largeurs sont proportionnelles aux valeurs ; un intervalle
 * de la couleur de la surface sépare les parts. La barre est une image : son nom donne le tout, sa description chaque part avec sa
 * valeur, dans l'ordre. La teinte seule ne désigne pas une part : la légende (`StackedBarLegend`) et la description la nomment.
 *
 * Couleurs forcées : la couleur du système vient du rang de la part (`forcedSlot`), le même pour la part et son carré de légende.
 * Il y a quatre rangs ; au-delà de quatre parts ils se répètent, deux parts voisines ayant toujours des couleurs différentes.
 */
export function StackedBar({ label, parts, className }: StackedBarProps) {
  const describedBy = useId();
  const shown = parts.filter((p) => countable(p.value) > 0);
  const description = parts.map((p) => `${p.label} ${countable(p.value)}`).join(', ');
  return (
    <span className={cx('ath-stack', className)}>
      <span className="ath-stack__bar" role="img" aria-label={label} aria-describedby={describedBy}>
        {shown.map((p) => (
          <span
            key={p.key}
            className={cx('ath-stack__part', `ath-tone--${p.tone}`)}
            data-slot={forcedSlot(parts.indexOf(p))}
            style={{ '--stack-share': countable(p.value) } as CSSProperties}
          />
        ))}
      </span>
      <span id={describedBy} className="ath-visually-hidden">
        {description}
      </span>
    </span>
  );
}

export interface StackedBarLegendItem {
  key: string;
  label: string;
  tone: MeasureTone;
}

export interface StackedBarLegendProps {
  items: readonly StackedBarLegendItem[];
  /** Nom de la légende pour un lecteur d'écran (« Légende des états »). */
  label: string;
  className?: string;
}

/** Légende d'une ou plusieurs barres empilées : un carré de la teinte, puis le nom, dans l'ordre des parts. */
export function StackedBarLegend({ items, label, className }: StackedBarLegendProps) {
  return (
    <ul className={cx('ath-legend', className)} aria-label={label}>
      {items.map((item, index) => (
        <li key={item.key} className="ath-legend__item">
          <span
            className={cx('ath-legend__swatch', `ath-tone--${item.tone}`)}
            data-slot={forcedSlot(index)}
            aria-hidden="true"
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
