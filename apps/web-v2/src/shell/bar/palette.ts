import { useEffect, useState } from 'react';

/**
 * L'ouverture de la palette de commandes : l'état, et `Ctrl K` (`⌘ K` sur Mac) qui la bascule de partout, y compris depuis un champ de
 * saisie (c'est une combinaison avec `Ctrl`, pas une touche seule : WCAG 2.1.4 ne s'y applique pas). Le registre de raccourcis de la
 * coque (L20) reprendra cette écoute avec les autres.
 */
export function isPaletteKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === 'k'
  );
}

export function usePaletteOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isPaletteKey(event)) return;
      // La combinaison est celle de la barre d'adresse de certains navigateurs : la page la prend.
      event.preventDefault();
      setOpen((current) => !current);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return [open, setOpen];
}
