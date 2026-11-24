import { useCallback, useState } from 'react';

/**
 * Le repli du rail est une commodité de la personne et de son navigateur : `localStorage`, jamais le compte. Tout accès peut échouer
 * (fenêtre privée, stockage bloqué) : le rail est alors déplié, et la bascule fonctionne quand même pour la session.
 */
export const COLLAPSE_KEY = 'athena.v2.rail';

export function readCollapsed(
  storage: Pick<Storage, 'getItem'> | undefined = safeStorage(),
): boolean {
  try {
    return storage?.getItem(COLLAPSE_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

export function writeCollapsed(
  collapsed: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = safeStorage(),
): void {
  try {
    if (collapsed) storage?.setItem(COLLAPSE_KEY, 'collapsed');
    else storage?.removeItem(COLLAPSE_KEY);
  } catch {
    // Stockage plein ou bloqué : l'état ne survit pas au rechargement, rien d'autre.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** L'état replié du rail et sa bascule ; la valeur initiale est lue une fois, chaque changement est gardé. */
export function useRailCollapsed(): [boolean, (collapsed: boolean) => void] {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const change = useCallback((next: boolean) => {
    setCollapsed(next);
    writeCollapsed(next);
  }, []);
  return [collapsed, change];
}
