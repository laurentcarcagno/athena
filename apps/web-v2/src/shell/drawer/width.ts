import { useCallback, useState } from 'react';

/**
 * La largeur du tiroir, gardée dans le navigateur d'une ouverture à l'autre (commodité de cet appareil, comme le repli du rail). Le
 * composant la borne entre `drawer.width` et `drawer.width-max` ; ici on ne garde qu'un nombre. Tout accès peut échouer.
 */
export const WIDTH_KEY = 'athena.v2.drawer-width';

function read(): number | undefined {
  try {
    const raw = localStorage.getItem(WIDTH_KEY);
    const value = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

export function useDrawerWidth(): [number | undefined, (width: number) => void] {
  const [width, setWidth] = useState(read);
  const change = useCallback((next: number) => {
    setWidth(next);
    try {
      localStorage.setItem(WIDTH_KEY, String(Math.round(next)));
    } catch {
      // Stockage bloqué : la largeur vaut jusqu'au rechargement.
    }
  }, []);
  return [width, change];
}
