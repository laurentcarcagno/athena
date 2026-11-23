/**
 * CSP de production : `style-src 'self'`, sans nonce (plan, constat C3). React Aria injecte pourtant une balise `<style>` au
 * premier composant pressable (`touch-action`, pour éviter le délai du double toucher). Elle est ignorée si un élément portant
 * son identifiant existe déjà dans le document : on le pose avant tout rendu (une balise `<meta>`, sans effet), et la règle
 * qu'elle aurait écrite est dans `styles/base.css` (`[data-react-aria-pressable]`).
 *
 * `usePreventScroll` (popover modal, modale, tiroir) injecte aussi son `<style>` sur iOS, sans identifiant à réserver : la CSP le
 * refuserait. Le `Select`, le `MenuButton` et le `Popover` n'y passent pas (ce sont des popovers non modaux, voir `Select.tsx`, `Menu.tsx` et `Popover.tsx`, testés en simulant iOS). Les
 * composants modaux à venir (modale, tiroir, L12b) devront l'éviter de même ou être traités un à un. `csp.test.ts` échoue si une
 * autre injection apparaît dans la version installée de React Aria.
 */
export const PRESSABLE_STYLE_ID = 'react-aria-pressable-style';

/** Réserve les identifiants de style de React Aria. Idempotent ; sans effet hors du navigateur. */
export function claimInjectedStyles(doc: Document | undefined = globalThis.document): void {
  if (!doc?.head || doc.getElementById(PRESSABLE_STYLE_ID)) return;
  const marker = doc.createElement('meta');
  marker.id = PRESSABLE_STYLE_ID;
  doc.head.append(marker);
}

claimInjectedStyles();
