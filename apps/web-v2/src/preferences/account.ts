import { api } from '@athena/web-core';
import {
  isLocale,
  isModeSetting,
  type AccountPreferences,
  type OrganizationAppearance,
} from './model';

/** Préférences et apparence, telles que l'API les rend ; `null` : la réponse manque (refus, panne) ou n'a pas la forme attendue. */
export interface AccountSettings {
  preferences: AccountPreferences | null;
  appearance: OrganizationAppearance | null;
}

const orNull = <T>(value: unknown, test: (v: unknown) => v is T): T | null =>
  test(value) ? value : null;

const isDensity = (v: unknown): v is NonNullable<AccountPreferences['density']> =>
  v === 'normal' || v === 'compact' || v === 'comfortable';
const isHome = (v: unknown): v is NonNullable<AccountPreferences['home']> =>
  v === 'work' || v === 'projects';
const isName = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** Lit la réponse de `Preference_get` ; une valeur inconnue devient « aucune préférence ». */
export function readPreferences(raw: unknown): AccountPreferences | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  return {
    home: orNull(o['home'], isHome),
    locale: orNull(o['locale'], isLocale),
    theme: orNull(o['theme'], isModeSetting),
    density: orNull(o['density'], isDensity),
    family: orNull(o['family'], isName),
  };
}

/** Lit la réponse de `Appearance_get`. */
export function readAppearance(raw: unknown): OrganizationAppearance | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const allowed = o['allowedThemes'];
  return {
    defaultTheme: isName(o['defaultTheme']) ? o['defaultTheme'] : '',
    allowedThemes: Array.isArray(allowed) ? allowed.filter(isName) : [],
  };
}

/**
 * Charge les deux réponses, chacune pour son compte : un rôle qui n'a pas le droit de lire les préférences (finance seul, B-04)
 * reçoit un 403 sans que l'apparence de l'organisation soit perdue. Une 401 a déjà été traitée par la session.
 */
export async function loadAccountSettings(): Promise<AccountSettings> {
  const [preferences, appearance] = await Promise.allSettled([
    api<unknown>('GET', '/v1/me/preferences'),
    api<unknown>('GET', '/v1/appearance'),
  ]);
  return {
    preferences: preferences.status === 'fulfilled' ? readPreferences(preferences.value) : null,
    appearance: appearance.status === 'fulfilled' ? readAppearance(appearance.value) : null,
  };
}
