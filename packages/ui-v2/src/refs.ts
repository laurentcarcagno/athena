import { useImperativeHandle, useRef, type ForwardedRef, type RefObject } from 'react';

/**
 * Objet de référence interne qui alimente aussi la référence transmise par l'appelant (objet ou fonction). Le composant lit son
 * propre objet (`ref.current`) pour ses effets, l'appelant reçoit le même élément.
 */
export function useForwardedRef<T extends HTMLElement>(forwarded: ForwardedRef<T>): RefObject<T> {
  const ref = useRef<T>(null);
  useImperativeHandle(forwarded, () => ref.current as T, []);
  return ref;
}
