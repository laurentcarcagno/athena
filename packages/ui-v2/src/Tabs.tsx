import type { ReactNode } from 'react';
import {
  Tab as AriaTab,
  TabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type Key,
  type TabPanelProps as AriaTabPanelProps,
} from 'react-aria-components';
import { Counter } from './Counter';
import { cx } from './cx';

/** Un onglet de la rangée. */
export interface TabItem {
  id: string;
  label: string;
  /** Nombre affiché après le libellé (liens, discussions…) : texte, chiffres tabulaires, `99+` au-delà de 99. */
  count?: number;
  /** Texte lu à la place du nombre (« 4 liens »). Sans lui le nombre est lu tel quel, après le libellé. */
  countLabel?: string;
  /**
   * Onglet apporté par un plugin : le texte donné (« plugin ») s'écrit après le libellé (« Équipement · plugin »). Les onglets de
   * plugin viennent toujours après ceux du système, quel que soit l'ordre de `items`.
   */
  plugin?: string;
  /** Onglet qui change d'adresse (`<a href role="tab">`) : la navigation reste un lien. */
  href?: string;
  isDisabled?: boolean;
}

export interface TabsProps {
  /** Nom de la rangée d'onglets (« Onglets du ticket »). */
  label: string;
  items: readonly TabItem[];
  selectedKey?: string;
  defaultSelectedKey?: string;
  onSelectionChange?: (id: string) => void;
  /** `sm` : onglets de 30 px et de 12 px de texte (relations d'un tiroir). */
  size?: 'md' | 'sm';
  /**
   * `automatic` (défaut) : l'onglet focalisé par les flèches est activé. `manual` : les flèches déplacent le focus, `Entrée` ou
   * `Espace` active (à préférer quand l'ouverture d'un onglet charge des données).
   */
  keyboardActivation?: 'automatic' | 'manual';
  /**
   * Contenu posé à la suite des onglets, dans la même rangée et sous le même filet (« + Vue » de la barre de vues). Il n'est pas un
   * onglet : il reste hors de la liste, un arrêt de `Tab` de plus après elle.
   */
  trailing?: ReactNode;
  /**
   * Les panneaux : un `TabPanel` par onglet, de même `id`. Obligatoires : l'onglet actif désigne son panneau par `aria-controls`, un
   * panneau absent laisse une référence vide. Une rangée qui change de page enveloppe le contenu de la page dans le `TabPanel`.
   */
  children: ReactNode;
  className?: string;
}

/** Onglets du système d'abord, onglets de plugin ensuite : l'emplacement des plugins ne bouge pas. Ordre relatif conservé. */
export function orderTabs(items: readonly TabItem[]): TabItem[] {
  return [...items.filter((i) => !i.plugin), ...items.filter((i) => i.plugin)];
}

/**
 * Onglets soulignés. `←` et `→` déplacent le focus (`Début` et `Fin` aux extrémités), la rangée est un seul arrêt de `Tab`, le
 * panneau suit. Le compteur et la mention « plugin » sont du texte : l'onglet actif se reconnaît à son trait, pas seulement à sa
 * teinte.
 */
export function Tabs({
  label,
  items,
  selectedKey,
  defaultSelectedKey,
  onSelectionChange,
  size = 'md',
  keyboardActivation,
  trailing,
  children,
  className,
}: TabsProps) {
  return (
    <AriaTabs
      className={cx('ath-tabs', size === 'sm' && 'ath-tabs--sm', className)}
      {...(selectedKey !== undefined ? { selectedKey } : {})}
      {...(defaultSelectedKey !== undefined ? { defaultSelectedKey } : {})}
      {...(keyboardActivation ? { keyboardActivation } : {})}
      onSelectionChange={(key: Key) => onSelectionChange?.(String(key))}
    >
      <div className="ath-tabs__bar">
        <TabList aria-label={label} className="ath-tabs__list">
          {orderTabs(items).map((item) => (
            <AriaTab
              key={item.id}
              id={item.id}
              className="ath-tab"
              {...(item.href ? { href: item.href } : {})}
              {...(item.isDisabled ? { isDisabled: true } : {})}
            >
              {/* Les espaces entre les éléments ne s'affichent pas (flex) mais séparent les mots du nom accessible. */}
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <>
                  {' '}
                  <Counter
                    value={item.count}
                    tone="quiet"
                    {...(item.countLabel ? { label: item.countLabel } : {})}
                  />
                </>
              ) : null}
              {item.plugin ? (
                <>
                  {' '}
                  <span className="ath-tab__plugin">{`· ${item.plugin}`}</span>
                </>
              ) : null}
            </AriaTab>
          ))}
        </TabList>
        {trailing ? <div className="ath-tabs__trailing">{trailing}</div> : null}
      </div>
      {children}
    </AriaTabs>
  );
}

export type TabPanelProps = Omit<AriaTabPanelProps, 'className' | 'style'> & { className?: string };

/** Panneau d'un onglet : il porte l'`id` de son onglet. Focalisable tant qu'il ne contient aucun contrôle focalisable. */
export function TabPanel({ className, ...props }: TabPanelProps) {
  return <AriaTabPanel {...props} className={cx('ath-tabpanel', className)} />;
}
