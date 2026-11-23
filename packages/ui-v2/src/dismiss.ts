import { useEffect, useRef, type RefObject } from 'react';

/** Classe commune des panneaux flottants (liste du sélecteur, menu, popover) : un appui dedans n'est jamais « à l'extérieur ». */
export const OVERLAY_CLASS = 'ath-popover';

/**
 * Ferme un panneau flottant non modal à tout appui hors de lui et de son déclencheur.
 *
 * Un popover non modal n'appelle pas `usePreventScroll` (qui injecte sur iOS une balise `<style>` refusée par la CSP de
 * production, voir `csp.ts`), mais il perd aussi la fermeture « au clic à côté » de React Aria : elle ne reste que sur la perte de
 * focus, qui n'a pas lieu quand l'appui tombe sur une zone non focalisable. On écoute donc `pointerdown` sur le document, à la
 * capture, avant les gestionnaires de la page.
 *
 * - `inside` : le panneau et son déclencheur. L'appui sur le déclencheur est laissé à son propre gestionnaire (sinon on fermerait
 *   avant lui, et son appui rouvrirait le panneau).
 * - Un appui dans un autre panneau flottant n'est pas « à l'extérieur » : un menu ou une liste ouverts depuis un popover vivent
 *   dans leur propre portail, hors du DOM du popover. Limite : l'appui sur le corps d'un popover n'est pas vu comme extérieur pour
 *   un panneau ouvert depuis lui, c'est la perte de focus qui le ferme alors (le corps d'un popover est focalisable).
 * - Effet de bord assumé : poser le doigt sur la page pour la faire défiler ferme le panneau (une liste ouverte ne suit pas la page).
 */
export function useDismissOnOutsidePress(
  isOpen: boolean,
  onDismiss: () => void,
  inside: readonly RefObject<Element | null>[],
): void {
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== 'function') return;
      if (inside.some((ref) => ref.current?.contains(target))) return;
      if (target.closest(`.${OVERLAY_CLASS}`)) return;
      dismiss.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
    // `inside` ne contient que des références stables : l'écouteur ne se recrée qu'à l'ouverture et à la fermeture.
  }, [isOpen]);
}

/**
 * Réglage de `usePopover` que le type de `Popover` de React Aria Components n'expose pas, mais qu'il transmet (`{...props}`) : la
 * perte du focus au profit du déclencheur ne ferme pas le panneau.
 *
 * Sans lui, un appui sur le bouton d'un panneau ouvert déplace le focus sur le bouton (`pointerdown`), ce qui ferme le panneau,
 * puis l'appui se termine (`pointerup`) et rouvre ce que la perte du focus vient de fermer : le panneau ne se referme jamais par
 * son bouton. Le bouton garde ainsi sa bascule, comme `useDismissOnOutsidePress`, qui laisse lui aussi l'appui au déclencheur.
 */
export function keepOpenForTrigger(trigger: RefObject<Element | null>): Record<string, unknown> {
  return {
    shouldCloseOnInteractOutside: (target: Element) => !trigger.current?.contains(target),
  };
}
