import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Le fil d'Ariane doit rester lisible dans la place que la barre lui laisse. Dans l'ordre :
 *  1. tout tient : rien ne change ;
 *  2. sinon la racine (« Projets ») s'efface, avant que le moindre segment soit raccourci : elle se juge sur la place que le conteneur a
 *     réellement (`rootRoom`), pas sur celle que le champ pourrait encore céder, car en CSS le champ et le fil se rétrécissent ensemble ;
 *  3. sinon les segments parents se raccourcissent (points de suspension), sans descendre sous leur largeur minimale (jeton
 *     `topbar.crumb-min-width`, de quoi garder « E… ⌄ ») ;
 *  4. si même cela ne tient pas, les segments de tête s'effacent un à un, clé du projet comprise : seul le segment courant reste
 *     toujours (D-32 : la clé du projet disparaît dès que le fil ne tient plus avec les deux segments voisins, à peu près sous 1150 px).
 *
 * La mesure se fait dans le document, une fois par fil (le conteneur passe un instant en « mesure » : `data-measure`, segments à leur
 * largeur naturelle), puis chaque redimensionnement ne fait que relire la place disponible : le choix est un calcul pur sur ces
 * largeurs (`chooseHidden`).
 */

/** Largeur d'un segment : naturelle (`full`) et la plus étroite qu'il accepte (`min`), séparateur compris. */
export interface CrumbWidth {
  full: number;
  min: number;
}

/**
 * Nombre de segments de tête à effacer. `sep` : la largeur du séparateur que le premier segment affiché perd ; `gap` : l'écart entre
 * deux segments ; `available` : la place du fil, y compris ce que le champ de recherche peut encore céder (jugement des parents) ;
 * `hasRoot` : le premier segment est la racine « Projets » ; `rootRoom` : la place du conteneur, sans ce que le champ cède (jugement de
 * la racine ; par défaut `available`).
 */
export function chooseHidden(
  widths: readonly CrumbWidth[],
  sep: number,
  gap: number,
  available: number,
  hasRoot: boolean,
  rootRoom: number = available,
): number {
  const n = widths.length;
  const total = (from: number, mode: 'full' | 'min'): number => {
    let sum = 0;
    for (let i = from; i < n; i++)
      sum += (widths[i]?.[mode] ?? 0) - (i === from && from > 0 ? sep : 0);
    return sum + gap * Math.max(0, n - from - 1);
  };
  // Sans tolérance : les largeurs sont arrondies au pixel supérieur et la place au pixel inférieur à la mesure (voir `useHiddenCrumbs`),
  // un fil qui dépasse d'une fraction de pixel ne tient pas (il se coupait).
  const room = available;
  let hidden = hasRoot && n > 2 && total(0, 'full') > rootRoom ? 1 : 0;
  while (hidden < n - 1 && total(hidden, 'min') > room) hidden += 1;
  return hidden;
}

interface Table {
  key: string;
  widths: CrumbWidth[];
  sep: number;
  gap: number;
}

/**
 * `box` : le repère du fil ; son parent (le conteneur de la barre) porte `data-measure` pendant la mesure. `key` : change quand le fil
 * change (adresse, données, langue) : les largeurs sont alors remesurées, tous les segments affichés. Renvoie le nombre de segments de
 * tête à effacer.
 */
export function useHiddenCrumbs(
  box: RefObject<HTMLElement>,
  key: string,
  hasRoot: boolean,
): number {
  // L'état dit pour quel fil il a été jugé : un autre fil (navigation) repart de « tout affiché » sans attendre un nouveau rendu.
  const [state, setState] = useState({ key, hidden: 0 });
  const hidden = state.key === key ? state.hidden : 0;
  const table = useRef<Table | null>(null);
  // Les polices se chargent après le premier rendu : des largeurs mesurées avec la police de repli sont fausses (le fil semble tenir, il
  // se coupe ensuite). À chaque chargement de police on repart de « tout affiché » et on remesure.
  const [version, setVersion] = useState(0);
  useLayoutEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    if (!fonts) return undefined;
    const remeasure = () => {
      table.current = null;
      setState((current) => ({ key: current.key, hidden: 0 }));
      setVersion((v) => v + 1);
    };
    let live = true;
    void fonts.ready.then(() => {
      if (live) remeasure();
    });
    fonts.addEventListener?.('loadingdone', remeasure);
    return () => {
      live = false;
      fonts.removeEventListener?.('loadingdone', remeasure);
    };
  }, []);

  // Ce que le DOM affiche : l'observateur de taille et la remesure des polices s'exécutent entre deux rendus, quand le DOM montre encore
  // le fil raccourci. Mesurer alors la table donnait un fil d'un seul segment, jugé « tout tient » alors que le conteneur n'avait plus
  // que 105 px (segments à leur plancher, racine coupée). Écrit avant l'effet de mesure, qui le lit.
  const shown = useRef(hidden);
  useLayoutEffect(() => {
    shown.current = hidden;
  }, [hidden, key]);

  useLayoutEffect(() => {
    // L'élément mesuré est le conteneur de la barre qui porte le fil (`.ath-topbar__crumbs`), parent du repère donné.
    const element = box.current?.parentElement;
    const judge = (next: number) =>
      setState((current) =>
        current.key === key && current.hidden === next ? current : { key, hidden: next },
      );
    if (!element || typeof ResizeObserver === 'undefined') {
      judge(0);
      return undefined;
    }
    const measureTable = (): Table | null => {
      const list = element.querySelector('ol');
      if (!list) return null;
      element.dataset['measure'] = '';
      const items = [...list.children] as HTMLElement[];
      const widths = items.map((li, index) => {
        const full = Math.ceil(li.getBoundingClientRect().width);
        const text = li.querySelector<HTMLElement>('.ath-breadcrumbs__text');
        const shrinks =
          text !== null &&
          index < items.length - 1 &&
          !text.classList.contains('ath-breadcrumbs__text--mono');
        if (!text || !shrinks) return { full, min: full };
        const floor = Number.parseFloat(getComputedStyle(text).minWidth) || 0;
        return { full, min: full - Math.max(0, text.scrollWidth - floor) };
      });
      const separator = items[1]?.querySelector<HTMLElement>('.ath-breadcrumbs__separator');
      // arrondi une seule fois : la somme du séparateur et de l'écart, et non chacun séparément (deux arrondis de 0,4 px faisaient 1 px)
      const sep = separator
        ? Math.ceil(
            separator.getBoundingClientRect().width +
              (Number.parseFloat(getComputedStyle(items[1]!).columnGap) || 0),
          )
        : 0;
      const gap = Math.ceil(Number.parseFloat(getComputedStyle(list).columnGap) || 0);
      delete element.dataset['measure'];
      return { key, widths, sep, gap };
    };
    // La place du fil, au pixel inférieur : celle du conteneur (`room`), plus ce que le champ de recherche peut encore céder (`slack`, il se
    // rétrécit avec le fil). `clientWidth` arrondit à l'entier le plus proche : 356,64 devenait 357 et un fil de 356,8 « tenait ».
    const room = (): number => Math.floor(element.getBoundingClientRect().width);
    const slack = (): number => {
      const search = element.parentElement?.querySelector<HTMLElement>('.ath-search');
      if (!search) return 0;
      const min = Number.parseFloat(getComputedStyle(search).minWidth) || 0;
      return Math.max(0, Math.floor(search.getBoundingClientRect().width - min));
    };
    const decide = () => {
      // Les largeurs se mesurent une fois par fil, tous les segments affichés : c'est le cas au premier passage d'un nouveau fil.
      // Pas de mesure tant que le DOM n'est pas revenu à « tout affiché » : le prochain rendu rejoue cet effet (`version`, `key`).
      if (table.current?.key !== key) {
        if (shown.current !== 0) return;
        table.current = measureTable();
      }
      const t = table.current;
      if (!t) return;
      const own = room();
      judge(chooseHidden(t.widths, t.sep, t.gap, own + slack(), hasRoot, own));
    };
    decide();
    const observer = new ResizeObserver(decide);
    observer.observe(element);
    return () => observer.disconnect();
  }, [box, key, hasRoot, version]);

  // Le plancher de chaque segment affiché : son contenu minimal (séparateur, texte à son minimum, chevron) en variable CSS. Le navigateur
  // ne le calcule pas seul : le contenu minimal d'un texte qui ne passe pas à la ligne est sa largeur entière, même coupée.
  useLayoutEffect(() => {
    const list = box.current?.querySelector('ol');
    const t = table.current;
    if (!list || !t || t.key !== key) return;
    [...list.children].forEach((li, i) => {
      const width = t.widths[hidden + i];
      if (!width) return;
      // la racine affichée se juge sur sa largeur entière : elle n'a pas de plancher, elle s'efface ou elle est entière
      if (hasRoot && hidden === 0 && i === 0) {
        (li as HTMLElement).style.removeProperty('--crumb-fit-min');
        return;
      }
      // le premier segment affiché a perdu son séparateur
      const floor = width.min - (i === 0 && hidden > 0 ? t.sep : 0);
      (li as HTMLElement).style.setProperty('--crumb-fit-min', `${Math.ceil(floor)}px`);
    });
  }, [box, key, hidden, hasRoot]);

  return hidden;
}
