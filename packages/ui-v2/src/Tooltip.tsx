import type { ReactElement } from 'react';
import { Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';
import { Kbd } from './Kbd';

export interface TooltipProps {
  /** Texte de l'info-bulle : il complète le nom du contrôle, il ne le remplace pas. */
  label: string;
  /** Raccourci affiché après le texte (`N`, `Ctrl K`). L'attribut `aria-keyshortcuts` reste à poser sur le contrôle. */
  shortcut?: string;
  placement?: 'top' | 'bottom' | 'start' | 'end';
  /** Attente avant l'ouverture, en millisecondes. React Aria applique son délai par défaut si elle est omise. */
  delay?: number;
  /** Un seul contrôle focalisable de React Aria (`Button`, `ButtonLink`, `Checkbox`…). */
  children: ReactElement;
}

/**
 * Info-bulle avec raccourci. Elle s'ouvre au survol et au focus clavier, se ferme avec `Échap`, et reste atteignable au pointeur
 * (WCAG 1.4.13). Son texte est rattaché au contrôle (`aria-describedby`).
 */
export function Tooltip({ label, shortcut, placement = 'top', delay, children }: TooltipProps) {
  return (
    <TooltipTrigger {...(delay !== undefined ? { delay } : {})}>
      {children}
      <AriaTooltip className="ath-tooltip" placement={placement}>
        <span>{label}</span>
        {shortcut ? <Kbd className="ath-tooltip__kbd">{shortcut}</Kbd> : null}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
