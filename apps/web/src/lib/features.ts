import { useEffect, useSyncExternalStore } from 'react';
import { api } from '../api';
import { keepsLegacy, leaveToV2, v2Address, V2_FEATURE } from './ui-switch';

/**
 * Interrupteurs de fonctionnalité de l'organisation (`GET /v1/features`). Tant qu'ils ne sont pas connus, `useFeature` répond `true` :
 * l'interface n'efface jamais une entrée sur une simple attente ; la route côté serveur reste, elle, protégée (404).
 */
export type Features = Record<string, boolean>;

let current: Features | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function loadFeatures(): Promise<void> {
  try {
    const list = await api<Features>('GET', '/v1/features');
    current = list && typeof list === 'object' ? list : null;
  } catch { current = null; }
  emit();
}
export function setFeatures(next: Features | null): void { current = next; emit(); }

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => current;

/**
 * Renvoie vers la nouvelle interface quand l'organisation l'a activée (`ui.v2` vaut `true`, B-01). Contrairement aux autres
 * interrupteurs, une clé absente ou un état inconnu ne renvoie nulle part : on ne quitte cette interface que sur un « oui » explicite.
 */
export function useRedirectToV2(where: { pathname: string; search?: string; hash?: string }): void {
  const features = useSyncExternalStore(subscribe, snapshot, snapshot);
  const active = features?.[V2_FEATURE] === true;
  const { pathname, search = '', hash = '' } = where;
  useEffect(() => {
    if (!active) return;
    // Les pages d'administration restent ici (sortie de secours) ; toute autre page, ouverte à la main ou par un lien de la page, part.
    if (keepsLegacy(pathname)) return;
    const address = v2Address({ pathname, search, hash });
    if (address) leaveToV2(address);
  }, [active, pathname, search, hash]);
}

/** Vrai si la fonctionnalité est active (ou si l'état n'est pas encore connu). */
export function useFeature(key: string): boolean {
  const features = useSyncExternalStore(subscribe, snapshot, snapshot);
  return features === null ? true : features[key] !== false;
}
