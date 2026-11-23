import { useEffect, type RefObject } from 'react';

/**
 * Pose `aria-keyshortcuts` sur l'élément : React Aria Components ne laisse pas passer cet attribut aux boutons. Il annonce la
 * touche qui active le contrôle ; la commande elle-même (écoute du clavier) appartient à l'écran, pas au bouton.
 */
export function useKeyShortcuts(
  ref: RefObject<HTMLElement | null>,
  keys: string | undefined,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (keys) el.setAttribute('aria-keyshortcuts', keys);
    else el.removeAttribute('aria-keyshortcuts');
  }, [ref, keys]);
}
