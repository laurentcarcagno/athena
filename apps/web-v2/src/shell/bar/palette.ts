import { useEffect, useRef, useState } from 'react';

/**
 * L'ouverture de la palette de commandes : l'état, et `Ctrl K` (`⌘ K` sur Mac) qui la bascule de partout, y compris depuis un champ de
 * saisie (c'est une combinaison avec `Ctrl`, pas une touche seule : WCAG 2.1.4 ne s'y applique pas). Le registre de raccourcis de la
 * coque (L20) reprendra cette écoute avec les autres.
 */
type KeyLike = Pick<
  KeyboardEvent,
  | 'key'
  | 'ctrlKey'
  | 'metaKey'
  | 'altKey'
  | 'shiftKey'
  | 'repeat'
  | 'isComposing'
  | 'defaultPrevented'
>;

/**
 * La combinaison de la palette. Une touche qui se répète (maintenue), une saisie en cours de composition (méthode de saisie) et un
 * événement déjà traité par un autre écouteur ne l'ouvrent pas.
 */
export function isPaletteKey(event: KeyLike): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.repeat &&
    !event.isComposing &&
    !event.defaultPrevented &&
    event.key.toLowerCase() === 'k'
  );
}

/**
 * Une fenêtre modale (autre que la palette) est ouverte : la page derrière elle ne reçoit pas de raccourci. Le rail en superposition
 * (`.ath-shell__overlay`) est une couche modale aussi, mais c'est de la navigation : elle ne bloque pas la recherche.
 */
export const otherModalOpen = (): boolean =>
  typeof document !== 'undefined' &&
  document.querySelector('[aria-modal="true"]:not(.ath-shell__overlay)') !== null;

export function usePaletteOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  const isOpen = useRef(open);
  isOpen.current = open;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isPaletteKey(event)) return;
      // La palette ouverte se referme ; une autre fenêtre modale (Terminer le chronomètre…) ne se laisse pas recouvrir.
      if (!isOpen.current && otherModalOpen()) return;
      // La combinaison est celle de la barre d'adresse de certains navigateurs : la page la prend.
      event.preventDefault();
      setOpen(!isOpen.current);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return [open, setOpen];
}
