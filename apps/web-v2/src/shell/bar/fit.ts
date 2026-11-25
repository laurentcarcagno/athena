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
  // L'état dit pour quel fil il a été jugé : un autre fil (navigation) repart de « racine visible » sans attendre un nouveau rendu,
  // et la mesure ci-dessous, rejouée à chaque changement de `key`, recrée l'observateur.
  const [state, setState] = useState({ key, hidden: false });
  const hidden = hasRoot && state.key === key && state.hidden;
  const rootWidth = useRef(0);

  useLayoutEffect(() => {
    // L'élément mesuré est le conteneur de la barre qui porte le fil (`.ath-topbar__crumbs`), parent du repère donné.
    const element = box.current?.parentElement;
    const judge = (next: boolean) =>
      setState((current) =>
        current.key === key && current.hidden === next ? current : { key, hidden: next },
      );
    if (!element || typeof ResizeObserver === 'undefined' || !hasRoot) {
      judge(false);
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
      if (!hidden) {
        if (width > 0) rootWidth.current = width;
        judge(mustHideRoot(natural, available));
      } else judge(!mayShowRoot(natural, rootWidth.current, gap, available));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [box, key, hasRoot, hidden]);

  return hidden;
}
