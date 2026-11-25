import { useSyncExternalStore } from 'react';
import { DEFAULT_SETTINGS, readSettings, type ShortcutSettings } from './model';

/**
 * Les réglages des raccourcis, gardés dans le navigateur (`localStorage`) : une commodité de cet appareil et de ce navigateur, comme
 * le repli du rail. Le compte n'a pas de place pour eux (`Preference_get` a cinq champs fermés) : les ranger côté serveur est le
 * besoin B-11. Tout accès peut échouer (fenêtre privée, stockage bloqué) : les raccourcis marchent alors avec leurs touches d'origine,
 * le réglage tient jusqu'au rechargement.
 */
export const SHORTCUTS_KEY = 'athena.v2.shortcuts';

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()) {
  try {
    const raw = storage?.getItem(SHORTCUTS_KEY);
    return raw ? readSettings(JSON.parse(raw) as unknown) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current: ShortcutSettings | undefined;
const listeners = new Set<() => void>();

const snapshot = (): ShortcutSettings => (current ??= loadSettings());

/** Change les réglages : tous les lecteurs sont prévenus, le stockage est mis à jour (sans erreur s'il refuse). */
export function saveSettings(next: ShortcutSettings): void {
  current = next;
  try {
    safeStorage()?.setItem(SHORTCUTS_KEY, JSON.stringify(next));
  } catch {
    // Stockage plein ou bloqué : le réglage vaut pour cette page.
  }
  listeners.forEach((listener) => listener());
}

/** Relit le stockage (autre onglet, ou test qui l'a vidé). */
export function reloadSettings(): void {
  current = loadSettings();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SHORTCUTS_KEY || event.key === null) reloadSettings();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Les réglages courants ; la page se redessine quand ils changent, ici ou dans un autre onglet. */
export function useShortcutSettings(): ShortcutSettings {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_SETTINGS);
}
