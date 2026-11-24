import type { ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './icons/Icon';
import { Tabs, type TabItem } from './Tabs';

/** Une vue du tracker : une liste, un arbre, une matrice… ou une vue enregistrée, ou celle d'un plugin. */
export type ViewItem = TabItem;

export interface ViewBarProps {
  /** Nom de la rangée de vues (« Vues du tracker »). */
  label: string;
  /**
   * Les vues, dans l'ordre. Les vues apportées par un plugin (`plugin: 'plugin'`) viennent toujours après celles du système :
   * l'emplacement des plugins ne bouge pas. Une vue qui change d'adresse (`href`, la matrice de traçabilité) reste un lien.
   */
  views: readonly ViewItem[];
  selectedKey?: string;
  defaultSelectedKey?: string;
  onSelectionChange?: (id: string) => void;
  /** Texte du bouton qui crée une vue, derrière le « + » (« Vue »). Sans lui, la barre n'en propose pas. */
  addLabel?: string;
  /** Nom accessible du bouton (« Ajouter une vue ») : il contient le texte visible (WCAG 2.5.3). Par défaut, `addLabel`. */
  addName?: string;
  onAdd?: () => void;
  /** Les panneaux : un `TabPanel` par vue, de même `id`. Une barre qui change de page enveloppe la page dans le `TabPanel`. */
  children: ReactNode;
  className?: string;
}

/**
 * Barre de vues d'un tracker : des onglets soulignés (un par vue) suivis d'un bouton « + Vue » dans la même rangée. La vue
 * courante est la seule à se lire comme onglet actif ; le bouton d'ajout n'est pas un onglet, il vient après la liste des vues
 * dans l'ordre de `Tab`, et il garde le ton des onglets au repos (planche Tracker : gris atténué, même police) pour ne pas passer
 * devant eux (`viewbar.add-*`). Les filtres et le bouton « Enregistrer la vue » vivent sous la barre, dans l'écran.
 */
export function ViewBar({
  label,
  views,
  addLabel,
  addName,
  onAdd,
  children,
  ...tabs
}: ViewBarProps) {
  return (
    <Tabs
      label={label}
      items={views}
      {...tabs}
      trailing={
        addLabel ? (
          <Button
            variant="ghost"
            size="sm"
            className="ath-viewbar__add"
            aria-label={addName ?? addLabel}
            onPress={() => onAdd?.()}
          >
            <Icon name="plus" size="sm" />
            {addLabel}
          </Button>
        ) : undefined
      }
    >
      {children}
    </Tabs>
  );
}
