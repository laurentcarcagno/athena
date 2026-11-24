import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Le fil d'Ariane doit rester entier : quand il ne tient pas dans la place que la barre lui laisse, la racine (« Projets ») s'efface
 * avant que le moindre segment soit raccourci. Elle revient dès que tout tient de nouveau.
 *
 * La mesure se fait dans le document : le conteneur passe un instant en « mesure » (`data-measure` : segments sans retrait ni points
 * de suspension), on lit la largeur naturelle de la liste, puis il reprend son état, sans qu'aucune image soit peinte entre-temps.
 */

/** Vrai si la racine doit s'effacer : le fil ne tient pas (`natural` > `available`), racine visible. */
export const mustHideRoot = (natural: number, available: number): boolean =>
  natural > available + 0.5;

/** Vrai si la racine, effacée, tient de nouveau : le fil sans elle, plus sa largeur et son écart, tient. */
export const mayShowRoot = (
  naturalWithout: number,
  rootWidth: number,
  gap: number,
  available: number,
): boolean => naturalWithout + rootWidth + gap <= available + 0.5;

/**
 * `box` : le repère du fil ; son parent (le conteneur de la barre) porte `data-measure` pendant la mesure. `key` : change quand le fil change (adresse, données) : la
 * racine est alors remise, puis jugée de nouveau. Renvoie vrai quand la racine doit être effacée.
 */
export function useHiddenRoot(box: RefObject<HTMLElement>, key: string, hasRoot: boolean): boolean {
  const [hidden, setHidden] = useState(false);
  const rootWidth = useRef(0);
  const last = useRef(key);

  useLayoutEffect(() => {
    if (last.current !== key) {
      last.current = key;
      setHidden(false);
      return undefined;
    }
    // L'élément mesuré est le conteneur de la barre qui porte le fil (`.ath-topbar__crumbs`), parent du repère donné.
    const element = box.current?.parentElement;
    if (!element || typeof ResizeObserver === 'undefined' || !hasRoot) {
      setHidden(false);
      return undefined;
    }
    const measure = () => {
      const list = element.querySelector('ol');
      if (!list) return;
      const available = element.clientWidth;
      element.dataset['measure'] = '';
      const natural = list.scrollWidth;
      const first = list.firstElementChild as HTMLElement | null;
      const width = first?.offsetWidth ?? 0;
      delete element.dataset['measure'];
      const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
      setHidden((current) => {
        if (!current) {
          if (width > 0) rootWidth.current = width;
          return mustHideRoot(natural, available);
        }
        return !mayShowRoot(natural, rootWidth.current, gap, available);
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [box, key, hasRoot, hidden]);

  return hidden;
}
