import { DEFAULTS, THEMES, type Density, type Mode, type ThemeId } from '@athena/tokens-v2';
import type { Locale } from '@athena/web-core';

/**
 * Réglages d'apparence et de langue, et leur résolution (plan, constat C10). Aucun accès au navigateur ici : les fonctions sont
 * pures, l'application et le script de démarrage (`public/theme-boot.js`) leur donnent les entrées.
 */

/** Mode choisi par la personne ; `system` suit le réglage du système. */
export type ModeSetting = 'system' | 'light' | 'dark';

/** Préférences du compte (`GET /v1/me/preferences`) : chaque valeur est facultative, `null` : aucune préférence. */
export interface AccountPreferences {
  home: 'work' | 'projects' | null;
  locale: Locale | null;
  theme: ModeSetting | null;
  density: 'normal' | 'compact' | 'comfortable' | null;
  family: string | null;
}

/** Apparence de l'organisation (`GET /v1/appearance`). Liste vide : tous les thèmes sont proposés. */
export interface OrganizationAppearance {
  defaultTheme: string;
  allowedThemes: string[];
}

// — Écriture des préférences (`PUT /v1/me/preferences`, écran Profil L70) ————————

export const HOME_CHOICES = ['work', 'projects'] as const;
export type HomeChoice = (typeof HOME_CHOICES)[number];

/** Un patch de préférences : chaque clé est facultative, `null` efface la préférence. */
export interface PreferencePatch {
  home?: HomeChoice | null;
  locale?: Locale | null;
  theme?: ModeSetting | null;
  density?: 'normal' | 'compact' | 'comfortable' | null;
  family?: string | null;
}

/** `PreferenceInput.family` de l'API : `^[a-z][a-z0-9-]{1,30}$`. */
export const FAMILY_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

const isHome = (v: unknown): v is HomeChoice => v === 'work' || v === 'projects';
const isThemeSetting = (v: unknown): v is ModeSetting =>
  v === 'system' || v === 'light' || v === 'dark';
const isDensityPref = (v: unknown): v is 'normal' | 'compact' | 'comfortable' =>
  v === 'normal' || v === 'compact' || v === 'comfortable';

/**
 * Le corps du `PUT /v1/me/preferences` : schéma strict de l'API (`PreferenceInput`), seules les clés présentes
 * sont gardées, `null` est transmis (efface la préférence), une valeur invalide vaut `null`. `null` : aucune
 * clé transmise, aucun appel à faire.
 */
export function preferenceBodyOf(patch: PreferencePatch): Record<string, unknown> | null {
  const body: Record<string, unknown> = {};
  if (patch.home !== undefined)
    body['home'] = patch.home === null ? null : isHome(patch.home) ? patch.home : null;
  if (patch.locale !== undefined)
    body['locale'] = patch.locale === null ? null : isLocale(patch.locale) ? patch.locale : null;
  if (patch.theme !== undefined)
    body['theme'] = patch.theme === null ? null : isThemeSetting(patch.theme) ? patch.theme : null;
  if (patch.density !== undefined)
    body['density'] =
      patch.density === null ? null : isDensityPref(patch.density) ? patch.density : null;
  if (patch.family !== undefined) {
    const family = patch.family;
    body['family'] =
      family === null
        ? null
        : typeof family === 'string' && FAMILY_PATTERN.test(family)
          ? family
          : null;
  }
  return Object.keys(body).length ? body : null;
}

/** Réglage résolu : une famille connue, un mode (éventuellement système), une densité, une langue. */
export interface Setting {
  family: ThemeId;
  mode: ModeSetting;
  density: Density;
  locale: Locale;
}

/** Contexte posé sur la racine du document : les trois attributs que lit le CSS des jetons. */
export interface Context {
  theme: ThemeId;
  mode: Mode;
  density: Density;
}

export const MODE_SETTINGS = ['system', 'light', 'dark'] as const satisfies readonly ModeSetting[];
export const LOCALES = ['fr', 'en'] as const satisfies readonly Locale[];

/** Thème de repli : celui des jetons (`encre`). Un nom inconnu, ou absent, retombe dessus. */
export const FALLBACK_THEME: ThemeId = DEFAULTS.theme;

export const isTheme = (name: unknown): name is ThemeId =>
  typeof name === 'string' && (THEMES as readonly string[]).includes(name);
export const isModeSetting = (value: unknown): value is ModeSetting =>
  value === 'system' || value === 'light' || value === 'dark';
export const isLocale = (value: unknown): value is Locale => value === 'fr' || value === 'en';

/** Un thème est proposé si l'organisation ne restreint pas la liste, ou si elle le cite. */
const allowedBy = (appearance: OrganizationAppearance | null, name: string): boolean =>
  !appearance || appearance.allowedThemes.length === 0 || appearance.allowedThemes.includes(name);

/**
 * Famille de thème : le choix de la personne, sinon le thème par défaut de l'organisation, chacun à condition qu'il soit une
 * famille de la v2 et que l'organisation le propose ; sinon `encre`. L'organisation de la v1 nomme encore des thèmes de la v1
 * (`athena`) : un nom inconnu ne bloque rien, il laisse `encre`.
 */
export function resolveFamily(
  personal: string | null,
  appearance: OrganizationAppearance | null,
): ThemeId {
  for (const name of [personal, appearance?.defaultTheme])
    if (isTheme(name) && allowedBy(appearance, name)) return name;
  return FALLBACK_THEME;
}

/** `comfortable` (préférence de la v1) se lit comme `normal` : la v2 n'a que deux densités. */
export const resolveDensity = (value: AccountPreferences['density']): Density =>
  value === 'compact' ? 'compact' : 'normal';

/** Langue du navigateur : la première langue française ou anglaise de la liste, sinon le français. */
export function languageOf(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0];
    if (base === 'fr' || base === 'en') return base;
  }
  return 'fr';
}

/** Dernier réglage connu de la personne, gardé dans le navigateur pour le prochain démarrage. */
export type Stored = Setting;

export interface ResolveInput {
  /** `null` : les préférences du compte ne sont pas (encore) connues. */
  preferences: AccountPreferences | null;
  /** `null` : l'apparence de l'organisation n'est pas (encore) connue. */
  appearance: OrganizationAppearance | null;
  stored: Stored | null;
  languages: readonly string[];
}

/**
 * Réglage de la personne. Les préférences du compte l'emportent quand elles sont connues (une valeur absente prend la valeur par
 * défaut, pas l'ancien réglage gardé) ; sinon on garde le dernier réglage connu, pour que l'écran ne change pas d'aspect le
 * temps que le compte réponde ou si le compte ne répond pas.
 */
export function resolveSetting({
  preferences,
  appearance,
  stored,
  languages,
}: ResolveInput): Setting {
  if (preferences) {
    return {
      family: resolveFamily(preferences.family, appearance),
      mode: preferences.theme ?? 'system',
      density: resolveDensity(preferences.density),
      locale: preferences.locale ?? languageOf(languages),
    };
  }
  if (stored) return stored;
  return {
    family: resolveFamily(null, appearance),
    mode: 'system',
    density: DEFAULTS.density,
    locale: languageOf(languages),
  };
}

/** Mode appliqué : le mode système suit `prefers-color-scheme`. */
export const resolveMode = (mode: ModeSetting, systemDark: boolean): Mode =>
  mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

export const contextOf = (setting: Setting, systemDark: boolean): Context => ({
  theme: setting.family,
  mode: resolveMode(setting.mode, systemDark),
  density: setting.density,
});
