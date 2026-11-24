import { ApiError, api } from '@athena/web-core';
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
  /** Vrai si l'une des deux lectures a échoué par une panne (pas un refus du rôle) : le compte n'a pas répondu en entier. */
  outage: boolean;
  /**
   * La panne, lecture par lecture : une panne de l'apparence de l'organisation ne fait pas ignorer des préférences bien lues, ni
   * l'inverse (revue de L08).
   */
  preferencesOutage: boolean;
  appearanceOutage: boolean;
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
 * Charge les deux réponses, chacune pour son compte. Deux issues sont distinguées :
 *  - un **refus** (403 : le rôle n'a pas le droit de lire les préférences, finance seul, B-04) est une réponse : la valeur vaut `null`
 *    et l'autre réponse reste utilisable (thème de l'organisation, puis valeurs par défaut) ;
 *  - une **panne** (5xx, réseau coupé, réponse illisible) ne dit rien du compte : `outage` est vrai et l'appelant garde le dernier
 *    réglage connu sans le réécrire. Une 401 a déjà été traitée par la session.
 */
export async function loadAccountSettings(): Promise<AccountSettings> {
  const [preferences, appearance] = await Promise.allSettled([
    api<unknown>('GET', '/v1/me/preferences'),
    api<unknown>('GET', '/v1/appearance'),
  ]);
  const read = <T>(
    result: PromiseSettledResult<unknown>,
    parse: (raw: unknown) => T | null,
  ): { value: T | null; outage: boolean } => {
    if (result.status === 'rejected') return { value: null, outage: !isRefusal(result.reason) };
    const value = parse(result.value);
    return { value, outage: value === null };
  };
  const prefs = read(preferences, readPreferences);
  const look = read(appearance, readAppearance);
  return {
    preferences: prefs.value,
    appearance: look.value,
    outage: prefs.outage || look.outage,
    preferencesOutage: prefs.outage,
    appearanceOutage: look.outage,
  };
}

/** Refus du rôle : le serveur a répondu 403, ce n'est pas une panne. */
const isRefusal = (error: unknown): boolean => error instanceof ApiError && error.status === 403;
