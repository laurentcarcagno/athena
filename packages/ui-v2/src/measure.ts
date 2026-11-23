import type { IconName } from './icons/paths';
import type { SemanticState, StatusTone } from './Pill';

/**
 * Teinte d'une part de mesure (barre empilée, légende) : `neutral` (gris, mesure sans jugement), l'un des cinq états sémantiques, ou
 * l'une des 12 teintes de statut (`color.hue.*`). Une part d'état de workflow (« En revue ») prend la teinte de son statut, pas
 * celle d'un état de risque (plan, § 2, règle « Ambre »).
 */
export type MeasureTone = 'neutral' | SemanticState | StatusTone;

/** Teinte d'une jauge ou d'un anneau : un jugement sur la valeur (validé, en cours, à risque, bloquant), jamais une teinte de statut. */
export type GaugeTone = 'validated' | 'in-progress' | 'at-risk' | 'blocking';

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

/** Nombre de couleurs du système distinctes que les couleurs forcées donnent aux parts d'une barre empilée (voir `gauge.css`). */
export const FORCED_SLOTS = 4;

/**
 * Rang d'une part en couleurs forcées, de 1 à `FORCED_SLOTS`. Le système n'offre que quatre couleurs sûres sur la page : au-delà de
 * quatre parts les rangs se répètent (la cinquième reprend le rang 1). Deux parts voisines n'ont donc jamais le même rang, et la barre
 * garde sa légende et sa description pour dire qui est qui : la couleur ne porte jamais seule la part. Une part vide, qui ne se
 * dessine pas, garde son rang : la légende, qui les liste toutes, reste d'accord avec la barre.
 */
export function forcedSlot(index: number): number {
  if (!Number.isInteger(index) || index < 0)
    throw new RangeError(`Rang de part invalide : ${index}`);
  return (index % FORCED_SLOTS) + 1;
}
