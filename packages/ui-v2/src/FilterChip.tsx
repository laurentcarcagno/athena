import type { ReactNode } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { cx } from './cx';
import { Icon } from './icons/Icon';

export interface FilterChipProps {
  /** Le filtre appliqué, tel qu'il se lit : « État : En revue ». */
  label: string;
  /** Retire le filtre. */
  onRemove: () => void;
  /** Nom accessible du bouton de retrait, avec le filtre : « Retirer le filtre État : En revue ». */
  removeLabel: string;
  /** Modifie le filtre (ouvre son sélecteur). Sans elle, le libellé est du texte et seul le retrait est un bouton. */
  onPress?: () => void;
  /**
   * Nom accessible du bouton qui modifie le filtre : « Modifier le filtre État : En revue ». Il doit contenir le libellé visible
   * (WCAG 2.5.3). Sans lui, le bouton porte le libellé seul et un lecteur d'écran ne sait pas que l'appui modifie le filtre.
   */
  editLabel?: string;
  /** Nature de ce que le bouton ouvre (`aria-haspopup`) : `listbox` pour une liste de valeurs, `dialog` pour un panneau. */
  popup?: 'menu' | 'listbox' | 'dialog';
  /** Le sélecteur du filtre est ouvert (`aria-expanded`). À fournir avec `popup`. */
  isExpanded?: boolean;
  className?: string;
}

/**
 * Puce d'un filtre actif : le libellé (qui modifie le filtre s'il est actionnable) et la croix qui le retire sont deux boutons, pour
 * que chaque action ait son nom au clavier et au lecteur d'écran. Le filtre n'est jamais porté par la couleur seule.
 */
export function FilterChip({
  label,
  onRemove,
  removeLabel,
  onPress,
  editLabel,
  popup,
  isExpanded,
  className,
}: FilterChipProps) {
  return (
    <span className={cx('ath-chip', className)}>
      {onPress ? (
        <AriaButton
          className="ath-chip__body"
          onPress={onPress}
          {...(editLabel ? { 'aria-label': editLabel } : {})}
          {...(popup ? { 'aria-haspopup': popup } : {})}
          {...(isExpanded !== undefined ? { 'aria-expanded': isExpanded } : {})}
        >
          {label}
        </AriaButton>
      ) : (
        <span className="ath-chip__label">{label}</span>
      )}
      <AriaButton className="ath-chip__remove" aria-label={removeLabel} onPress={onRemove}>
        <Icon name="close" size="sm" />
      </AriaButton>
    </span>
  );
}

export type AddFilterChipProps = Omit<AriaButtonProps, 'className' | 'style' | 'children'> & {
  /** Libellé après le signe plus : « Filtre ». */
  children: ReactNode;
  className?: string;
};

/** Puce « + Filtre » (bordure en tirets) : ajoute un filtre. C'est un bouton, il ouvre le sélecteur de champ. */
export function AddFilterChip({ children, className, ...props }: AddFilterChipProps) {
  return (
    <AriaButton {...props} className={cx('ath-chip', 'ath-chip--add', className)}>
      <Icon name="plus" size="sm" />
      {children}
    </AriaButton>
  );
}
