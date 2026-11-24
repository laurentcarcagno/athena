import { cloneElement, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  Dialog,
  DialogTrigger,
  Popover as AriaPopover,
  type PopoverProps as AriaPopoverProps,
} from 'react-aria-components';
import { cx } from './cx';
import { keepOpenForTrigger, useDismissOnOutsidePress } from './dismiss';

export interface PopoverProps {
  /**
   * Le contrôle qui ouvre le panneau : un bouton de React Aria (`Button`, `IconButton`, `AddFilterChip`…). Il reçoit
   * `aria-expanded`, `aria-controls` (React Aria) et `aria-haspopup="dialog"` (posé ici).
   */
  trigger: ReactElement;
  /** Nom du panneau, lu à l'ouverture (« Filtrer par état »). Obligatoire : un panneau sans nom ne dit pas où l'on est. */
  label: string;
  /** Contenu libre. Une fonction reçoit `close` pour un bouton « Appliquer » ou « Fermer ». */
  children: ReactNode | ((close: () => void) => ReactNode);
  placement?: AriaPopoverProps['placement'];
  /** Ouverture contrôlée. Sans elle, le composant garde son état (`defaultOpen` pour le départ). */
  isOpen?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  className?: string;
}

/**
 * Popover : un panneau flottant à contenu libre, ouvert par un bouton. `Échap` le ferme et rend le focus au bouton, comme la
 * perte du focus (`Tab` hors du panneau) et un appui à l'extérieur.
 *
 * Il est non modal, comme la liste du `Select` : un popover modal appelle `usePreventScroll`, qui injecte sur iOS une balise
 * `<style>` refusée par la CSP de production (voir `csp.ts`). Conséquences : la page n'est ni masquée aux lecteurs d'écran ni
 * bloquée au défilement pendant qu'il est ouvert, et le focus n'y est pas piégé (le piège est réservé à la modale et au tiroir,
 * L12b). L'appui à l'extérieur est écouté par le composant (`useDismissOnOutsidePress`).
 */
export function Popover({
  trigger,
  label,
  children,
  placement,
  isOpen,
  defaultOpen = false,
  onOpenChange,
  className,
}: PopoverProps) {
  const [inner, setInner] = useState(defaultOpen);
  const open = isOpen ?? inner;
  const anchorRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLElement>(null);
  const change = (next: boolean) => {
    setInner(next);
    onOpenChange?.(next);
  };
  useDismissOnOutsidePress(open, () => change(false), [anchorRef, popoverRef]);
  return (
    <DialogTrigger isOpen={open} onOpenChange={change}>
      <span className="ath-popover__anchor" ref={anchorRef}>
        {/* React Aria ne pose pas `aria-haspopup` : le panneau est une boîte de dialogue, le bouton l'annonce. */}
        {cloneElement(trigger, { 'aria-haspopup': 'dialog' })}
      </span>
      <AriaPopover
        ref={popoverRef}
        className={cx('ath-popover', 'ath-popover--panel', className)}
        isNonModal
        {...keepOpenForTrigger(anchorRef)}
        {...(placement ? { placement } : {})}
      >
        <Dialog aria-label={label} className="ath-popover__panel">
          {({ close }) => (typeof children === 'function' ? children(close) : children)}
        </Dialog>
      </AriaPopover>
    </DialogTrigger>
  );
}
