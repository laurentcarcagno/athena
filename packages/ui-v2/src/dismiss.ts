import { useCallback, useEffect, useRef, type RefObject } from 'react';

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

/**
 * Bascule du bouton d'un panneau flottant (menu, liste, calendrier) : un appui sur le bouton d'un panneau ouvert le referme.
 *
 * React Aria ouvre ces panneaux sans jamais les refermer : à l'appui (`onPressStart` de `useMenuTrigger`, menu et liste) ou au
 * relâchement (`onPress` du bouton du calendrier). Le panneau ouvert resterait ouvert, ou serait refermé par la perte du focus
 * puis rouvert par l'appui. On ferme donc à l'appui, avant React Aria, par un écouteur natif posé à la capture sur le bouton, et
 * toute ouverture demandée jusqu'au relâchement du même appui est écartée (`guardOpen`). Le relâchement est suivi d'une tâche
 * avant de lever l'écart : le `onPress` de React Aria se joue pendant le relâchement (au doigt, c'est lui qui ouvre). Seul l'appui
 * principal bascule (`button === 0`, ce que fait aussi le doigt). Au clavier, il n'y a pas d'appui du pointeur : rien ne change.
 * `setOpen` doit aussi prévenir le parent (`onOpenChange(false)`), comme toute autre fermeture. Le `Popover` n'en a pas besoin (`DialogTrigger` bascule seul).
 *
 * @returns `guardOpen`, à poser devant `onOpenChange` du déclencheur React Aria : `false` pour l'ouverture du même appui.
 */
export function useTriggerToggle(
  trigger: RefObject<Element | null>,
  isOpen: boolean,
  setOpen: (open: boolean) => void,
): (next: boolean) => boolean {
  const skipOpen = useRef(false);
  /** Vrai pendant tout l'appui du pointeur sur le déclencheur, jusqu'à la tâche qui suit le relâchement. */
  const pressing = useRef(false);
  const open = useRef(isOpen);
  open.current = isOpen;
  const close = useRef(setOpen);
  close.current = setOpen;
  useEffect(() => {
    const element = trigger.current;
    if (!element) return undefined;
    const release = () => {
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
      setTimeout(() => {
        skipOpen.current = false;
        pressing.current = false;
      }, 0);
    };
    const onPointerDown = (event: Event) => {
      // Seul l'appui principal (bouton principal de la souris, doigt, stylet) bascule : un clic droit ou du milieu n'ouvre pas ce que
      // React Aria ouvre au bouton principal seulement, il ne doit donc pas non plus fermer.
      if ((event as PointerEvent).button !== 0) return;
      pressing.current = true;
      document.addEventListener('pointerup', release, true);
      document.addEventListener('pointercancel', release, true);
      if (!open.current) return;
      skipOpen.current = true;
      close.current(false);
    };
    element.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      element.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
    };
    // Le déclencheur est une référence stable : l'écouteur ne se recrée pas avec l'état.
  }, [trigger]);
  return useCallback((next: boolean) => {
    // Pendant l'appui qui vient d'ouvrir le panneau (le relâchement n'est pas encore passé à la tâche suivante, le `click` est
    // encore dans la même tâche), React Aria peut demander une fermeture parasite : le panneau s'est ouvert au `pointerdown`, le
    // focus a basculé au `mousedown` (bouton → panneau → bouton), et la perte de focus du panneau au `click` tente de le fermer.
    // Cette fermeture est ignorée ; l'appui suivant bascule normalement.
    if (!next && pressing.current) return false;
    return !(next && skipOpen.current);
  }, []);
}
