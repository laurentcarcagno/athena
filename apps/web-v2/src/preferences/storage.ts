import { isLocale, isModeSetting, isTheme, type Setting, type Stored } from './model';

/**
 * Dernier réglage connu, gardé dans le navigateur (`localStorage`) pour que le prochain démarrage pose le bon thème avant le
 * premier rendu. Commodité de la personne et de son navigateur : le compte reste la source. `public/theme-boot.js` lit la même clé
 * et la même forme ; `boot.test.ts` les compare. Tout accès peut échouer (fenêtre privée, stockage bloqué) : l'application
 * fonctionne sans.
 */
export const STORAGE_KEY = 'athena.v2.preferences';

const isDensity = (value: unknown): value is Setting['density'] =>
  value === 'normal' || value === 'compact';

export function readStored(
  storage: Pick<Storage, 'getItem'> | undefined = safeStorage(),
): Stored | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    if (!value || typeof value !== 'object') return null;
    const { family, mode, density, locale } = value;
    if (!isTheme(family) || !isModeSetting(mode) || !isDensity(density) || !isLocale(locale))
      return null;
    return { family, mode, density, locale };
  } catch {
    return null;
  }
}

export function writeStored(
  setting: Setting,
  storage: Pick<Storage, 'setItem'> | undefined = safeStorage(),
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(setting));
  } catch {
    // Stockage plein ou bloqué : le réglage se relit depuis le compte au prochain démarrage.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
