import { useSyncExternalStore } from 'react';
import { api } from './api';

/**
 * Interrupteurs de fonctionnalité de l'organisation (`GET /v1/features`). Une clé que l'organisation ne cite pas est active (la liste
 * des modules est fermée côté serveur).
 *
 * Règle 7 du plan, « aucune entrée visible ne mène à un refus » : tant que les interrupteurs ne sont pas connus (chargement) ou n'ont
 * pu être lus (erreur), `useFeature` répond `false` et l'entrée n'est pas montrée. La coque lit `useFeatureState` pour afficher un
 * rail en attente, ou l'erreur avec « Réessayer » (`loadFeatures`), au lieu d'un rail vide qui ne dirait rien. Une route d'un module
 * attend de même la fin du chargement avant de se déclarer introuvable.
 */
export type Features = Record<string, boolean>;

export type FeatureState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly features: Features };

const LOADING: FeatureState = { status: 'loading' };
const FAILED: FeatureState = { status: 'error' };

let current: FeatureState = LOADING;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: FeatureState) => {
  current = next;
  emit();
};

/** Charge les interrupteurs. Un second appel (« Réessayer ») repasse par l'état de chargement seulement après une erreur. */
export async function loadFeatures(): Promise<void> {
  if (current.status === 'error') set(LOADING);
  try {
    const list = await api<Features>('GET', '/v1/features');
    set(list && typeof list === 'object' ? { status: 'ready', features: list } : FAILED);
  } catch {
    set(FAILED);
  }
}

/** Pose les interrupteurs (essais, rechargement après un changement) ; `null` revient à l'état de chargement. */
export function setFeatures(next: Features | null): void {
  set(next === null ? LOADING : { status: 'ready', features: next });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => current;

/** État des interrupteurs : chargement, erreur ou connus. */
export function useFeatureState(): FeatureState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Vrai si la fonctionnalité est active. Faux tant que les interrupteurs ne sont pas connus (règle 7), et en cas d'erreur. */
export function useFeature(key: string): boolean {
  const state = useFeatureState();
  return state.status === 'ready' && state.features[key] !== false;
}
