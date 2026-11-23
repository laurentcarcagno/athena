import type { ReactNode } from 'react';
import { cx } from './cx';

export interface KbdProps {
  children: ReactNode;
  className?: string;
}

/** Touche ou raccourci en police à chasse fixe (`Ctrl K`, `N`). Dans un bouton ou une info-bulle, il reprend la couleur du texte. */
export function Kbd({ children, className }: KbdProps) {
  return <kbd className={cx('ath-kbd', className)}>{children}</kbd>;
}
