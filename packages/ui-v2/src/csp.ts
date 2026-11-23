/**
 * CSP de production : `style-src 'self'`, sans nonce (plan, constat C3). React Aria injecte pourtant une balise `<style>` au
 * premier composant pressable (`touch-action`, pour éviter le délai du double toucher). Elle est ignorée si un élément portant
 * son identifiant existe déjà dans le document : on le pose avant tout rendu (une balise `<meta>`, sans effet), et la règle
 * qu'elle aurait écrite est dans `styles/base.css` (`[data-react-aria-pressable]`).
 *
 * Reste connu : `usePreventScroll` (modale, tiroir, liste déroulante) injecte son `<style>` sur iOS seulement, sans
 * identifiant à réserver. Il sera refusé par la CSP sur iOS : l'effet perdu est `overscroll-behavior: contain` (le défilement
 * de la page peut suivre celui d'une liste). Voir D-17 et `csp.test.ts`, qui échoue si une autre injection apparaît.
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
