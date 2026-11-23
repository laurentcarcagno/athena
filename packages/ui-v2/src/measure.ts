import type { IconName } from './icons/paths';
import type { SemanticState } from './Pill';

/**
 * Teinte d'une mesure (jauge, anneau, part d'une barre empilée) : l'un des cinq états sémantiques, ou `neutral` (gris : « à faire »,
 * mesure sans jugement). Les teintes de statut du tracker ne servent pas ici : une mesure dit un état, pas un statut.
 */
export type MeasureTone = 'neutral' | SemanticState;

/** Teinte d'une jauge ou d'un anneau : un jugement sur la valeur, sans « lien suspect » qui ne qualifie pas un taux. */
export type GaugeTone = Exclude<MeasureTone, 'neutral' | 'suspect'>;

/**
 * Pictogramme qui double la teinte : la couleur ne porte jamais seule le jugement (WCAG 1.4.1). La forme dit l'état (coche, horloge,
 * triangle, cercle), le nom accessible le répète en toutes lettres (`stateLabel`).
 */
export const TONE_ICON: Record<GaugeTone, IconName> = {
  validated: 'check',
  'in-progress': 'clock',
  'at-risk': 'alert-triangle',
  blocking: 'alert-circle',
};

/** Part de `value` dans `max`, bornée à 0 et 100 (une valeur absente, négative ou une borne nulle donnent 0). */
export function percentOf(value: number, max = 100): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(100, Math.max(0, (value / max) * 100));
}

/** Valeur ramenée dans [0, max], pour l'attribut `aria-valuenow`. */
export function clampTo(value: number, max = 100): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(max, Math.max(0, value));
}

/** Texte lu par un lecteur d'écran : la valeur, puis l'état en toutes lettres quand il y en a un. */
export function spokenValue(valueText: string, stateLabel?: string): string {
  return stateLabel ? `${valueText}, ${stateLabel}` : valueText;
}
