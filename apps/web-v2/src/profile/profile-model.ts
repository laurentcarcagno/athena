import { THEMES, type ThemeId } from '@athena/tokens-v2';
import { paramOf, withParam } from '../portfolio/portfolio-model';
import { hasAny, type Role } from '../shell/roles';
import type { OrganizationAppearance } from '../preferences/model';

/**
 * Le modèle de l'écran Profil (`/profil?onglet=preferences|notifications|jetons|donnees`, lot L70, phase K) :
 * fonctions pures, sans rendu ni appel d'API. Lectures : `GET /v1/me/preferences` et `PUT` (thème, mode,
 * densité, accueil, langue), `GET /v1/me/notification-prefs` + `PUT …/{event}` (par événement),
 * `GET/PUT /v1/me/notification-digest` (résumé par courriel), `GET /v1/me/tokens` + `POST` + `DELETE …/{id}`
 * (jetons d'accès personnels), `GET /v1/me/data-export` (export de mes données, lien de téléchargement),
 * `GET /v1/me/pins` + `PUT /v1/me/pins/order` (favoris, ordre). Les validations reprennent les schémas zod
 * de l'API (`preference.service.ts`, `notify.service.ts`, `digest.ts`, `pat.service.ts`, `pin.controller.ts`)
 * côté client.
 */

// — Onglets ————————————————————————————————————————————————————————————————

export const PROFILE_ONGLETS = ['preferences', 'notifications', 'jetons', 'donnees'] as const;
export type ProfileOnglet = (typeof PROFILE_ONGLETS)[number];
export const PROFILE_DEFAULT_ONGLET: ProfileOnglet = 'preferences';

/** L'onglet lu dans l'adresse (`?onglet=`) ; toute valeur illisible retombe sur les préférences. */
export function ongletOf(search: string): ProfileOnglet {
  const value = paramOf(search, 'onglet');
  return (PROFILE_ONGLETS as readonly string[]).includes(value ?? '')
    ? (value as ProfileOnglet)
    : PROFILE_DEFAULT_ONGLET;
}

/** L'adresse avec l'onglet posé ; l'onglet par défaut n'est pas écrit dans l'adresse. */
export function withOnglet(search: string, onglet: ProfileOnglet): string {
  return withParam(search, 'onglet', onglet === PROFILE_DEFAULT_ONGLET ? null : onglet);
}

// — Rôles ——————————————————————————————————————————————————————————————————

/**
 * Les rôles qui peuvent écrire les données personnelles : l'API accorde les écritures de préférences, de
 * notifications et de favoris à `athena-team-member` (rôle effectif de tous via `athena-user`, plus `qa`,
 * `manager`, `pmo`), `admin` et `pm` ; le directeur n'a ces droits qu'en lecture (B-05) et un compte
 * `finance` seul se les voit toutes refuser (B-04). Pour eux, les commandes d'enregistrement sont absentes.
 */
export const PROFILE_WRITE_ROLES: readonly Role[] = [
  'admin',
  'pm',
  'pmo',
  'manager',
  'qa',
  'team-member',
];

/** Vrai si le compte peut enregistrer préférences, notifications et favoris. */
export const canWriteProfile = (roles: ReadonlySet<Role>): boolean =>
  hasAny(roles, PROFILE_WRITE_ROLES);

// — Préférences (`GET/PUT /v1/me/preferences`, `PreferenceInput` de l'API) ————

export const HOME_CHOICES = ['work', 'projects'] as const;
export type HomeChoice = (typeof HOME_CHOICES)[number];

/** Un patch de préférences : chaque clé est facultative, `null` efface la préférence. */
export interface PreferencePatch {
  home?: HomeChoice | null;
  locale?: 'fr' | 'en' | null;
  theme?: 'system' | 'light' | 'dark' | null;
  density?: 'normal' | 'compact' | 'comfortable' | null;
  family?: string | null;
}

/** `PreferenceInput.family` : `^[a-z][a-z0-9-]{1,30}$`. */
export const FAMILY_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

const isHome = (v: unknown): v is HomeChoice => v === 'work' || v === 'projects';
const isLocale = (v: unknown): v is 'fr' | 'en' => v === 'fr' || v === 'en';
const isThemeSetting = (v: unknown): v is 'system' | 'light' | 'dark' =>
  v === 'system' || v === 'light' || v === 'dark';
const isDensityPref = (v: unknown): v is 'normal' | 'compact' | 'comfortable' =>
  v === 'normal' || v === 'compact' || v === 'comfortable';

/**
 * Le corps du `PUT /v1/me/preferences` : schéma strict de l'API, seules les clés valides sont gardées,
 * `null` est transmis (efface la préférence). `null` : aucune clé valide, aucun appel à faire.
 */
export function preferenceBodyOf(patch: PreferencePatch): Record<string, unknown> | null {
  const body: Record<string, unknown> = {};
  if (patch.home !== undefined) body['home'] = patch.home === null ? null : isHome(patch.home) ? patch.home : null;
  if (patch.locale !== undefined)
    body['locale'] = patch.locale === null ? null : isLocale(patch.locale) ? patch.locale : null;
  if (patch.theme !== undefined)
    body['theme'] = patch.theme === null ? null : isThemeSetting(patch.theme) ? patch.theme : null;
  if (patch.density !== undefined)
    body['density'] = patch.density === null ? null : isDensityPref(patch.density) ? patch.density : null;
  if (patch.family !== undefined) {
    const family = patch.family;
    body['family'] =
      family === null ? null : typeof family === 'string' && FAMILY_PATTERN.test(family) ? family : null;
  }
  return Object.keys(body).length ? body : null;
}

/** Les familles de thème proposées : toutes celles des jetons, filtrées par les thèmes autorisés de l'organisation (liste vide : toutes). */
export function themeChoicesOf(appearance: OrganizationAppearance | null): readonly ThemeId[] {
  const allowed = appearance?.allowedThemes ?? [];
  return THEMES.filter((t) => allowed.length === 0 || allowed.includes(t));
}

// — Notifications par événement (`GET /v1/me/notification-prefs`, `PUT …/{event}`) —

/** `NOTIFY_EVENTS` de l'API (`notify.service.ts`). */
export const NOTIFY_EVENTS = [
  'transition',
  'mention',
  'suspect',
  'comment',
  'approval',
  'weather',
  'decision',
] as const;
export type NotifyEvent = (typeof NOTIFY_EVENTS)[number];

export const isNotifyEvent = (value: unknown): value is NotifyEvent =>
  typeof value === 'string' && (NOTIFY_EVENTS as readonly string[]).includes(value);

/**
 * Lit la réponse de `Notify_prefs` : chaque événement absent vaut `true` (le défaut de l'API), une valeur
 * non booléenne est ignorée. `null` si la réponse n'est pas un objet.
 */
export function readNotifyPrefs(raw: unknown): Record<NotifyEvent, boolean> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = Object.fromEntries(NOTIFY_EVENTS.map((e) => [e, true])) as Record<NotifyEvent, boolean>;
  for (const [event, value] of Object.entries(raw as Record<string, unknown>))
    if (isNotifyEvent(event) && typeof value === 'boolean') out[event] = value;
  return out;
}

/** Le corps du `PUT /v1/me/notification-prefs/{event}` (`PrefInput`). */
export const prefBodyOf = (enabled: boolean): { enabled: boolean } => ({ enabled });

// — Résumé par courriel (`GET/PUT /v1/me/notification-digest`, `DigestInput`) —

export interface DigestSettings {
  enabled: boolean;
  hour: number;
  timezone: string;
  locale: 'fr' | 'en';
  /** Faux : aucun SMTP configuré sur l'instance, le résumé ne partira pas. */
  available: boolean;
}

/** Lit la réponse de `Notify_digestSettings` ; `null` si la forme est illisible. */
export function readDigest(raw: unknown): DigestSettings | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o['enabled'] !== 'boolean') return null;
  if (typeof o['hour'] !== 'number' || !Number.isInteger(o['hour']) || o['hour'] < 0 || o['hour'] > 23)
    return null;
  if (typeof o['timezone'] !== 'string' || o['timezone'] === '' || o['timezone'].length > 64) return null;
  if (o['locale'] !== 'fr' && o['locale'] !== 'en') return null;
  return {
    enabled: o['enabled'],
    hour: o['hour'],
    timezone: o['timezone'],
    locale: o['locale'],
    available: o['available'] === true,
  };
}

export interface DigestForm {
  enabled: boolean;
  hour: number;
  timezone: string;
  locale: 'fr' | 'en';
}

/**
 * Le corps du `PUT /v1/me/notification-digest` (`DigestInput`) : heure entière 0–23, fuseau 1–64
 * caractères (l'API vérifie qu'il est IANA), langue `fr` ou `en`. `null` : formulaire invalide.
 */
export function digestBodyOf(form: DigestForm): DigestForm | null {
  if (!Number.isInteger(form.hour) || form.hour < 0 || form.hour > 23) return null;
  if (typeof form.timezone !== 'string' || form.timezone === '' || form.timezone.length > 64) return null;
  if (form.locale !== 'fr' && form.locale !== 'en') return null;
  return { enabled: form.enabled === true, hour: form.hour, timezone: form.timezone, locale: form.locale };
}

export const DIGEST_HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Fuseaux de repli quand `Intl.supportedValuesOf('timeZone')` n'existe pas. */
export const FALLBACK_TIMEZONES = [
  'UTC',
  'Europe/Paris',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Toronto',
  'America/Sao_Paulo',
  'Asia/Tokyo',
  'Australia/Sydney',
] as const;

/** Les fuseaux proposés : la liste IANA du navigateur quand elle existe, sinon la liste de repli. */
export function timezoneChoicesOf(supported: readonly string[] | null | undefined): readonly string[] {
  return supported && supported.length > 0 ? supported : FALLBACK_TIMEZONES;
}

/** Le fuseau du navigateur, s'il est proposé, sinon « UTC ». */
export function defaultTimezoneOf(choices: readonly string[]): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && choices.includes(zone)) return zone;
  } catch {
    // sans Intl : « UTC »
  }
  return 'UTC';
}

// — Jetons d'accès personnels (`GET/POST /v1/me/tokens`, `DELETE …/{id}`, `PatInput`) —

export const PAT_SCOPES = ['read', 'write'] as const;
export type PatScope = (typeof PAT_SCOPES)[number];
/** Les durées d'expiration proposées (jours) ; l'API accepte 1 à 365. */
export const PAT_EXPIRY_CHOICES = [7, 30, 90, 180, 365] as const;

export interface PatView {
  id: string;
  name: string;
  scope: PatScope;
  prefix: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const isScope = (v: unknown): v is PatScope => v === 'read' || v === 'write';

/** Lit une ligne de `Pat_list` ; les lignes illisibles sont écartées. */
export function readPat(row: unknown): PatView | null {
  if (!row || typeof row !== 'object') return null;
  const o = row as Record<string, unknown>;
  if (typeof o['id'] !== 'string' || typeof o['name'] !== 'string') return null;
  if (!isScope(o['scope'])) return null;
  if (typeof o['prefix'] !== 'string' || typeof o['expiresAt'] !== 'string') return null;
  if (typeof o['createdAt'] !== 'string') return null;
  return {
    id: o['id'],
    name: o['name'],
    scope: o['scope'],
    prefix: o['prefix'],
    expiresAt: o['expiresAt'],
    lastUsedAt: typeof o['lastUsedAt'] === 'string' ? o['lastUsedAt'] : null,
    revokedAt: typeof o['revokedAt'] === 'string' ? o['revokedAt'] : null,
    createdAt: o['createdAt'],
  };
}

/** Lit la réponse de `Pat_list` (tableau de `PatView`) ; `null` si la forme est illisible. */
export function readPats(raw: unknown): PatView[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.map(readPat).filter((p): p is PatView => p !== null);
}

export interface PatForm {
  name: string;
  scope: PatScope;
  expiresInDays: number;
}

/**
 * Le corps du `POST /v1/me/tokens` (`PatInput`) : nom 1–100 caractères (tronqué), portée `read` ou
 * `write`, expiration entière 1–365 jours. `null` : formulaire invalide.
 */
export function patBodyOf(form: PatForm): { name: string; scope: PatScope; expiresInDays: number } | null {
  const name = form.name.trim();
  if (name === '' || name.length > 100) return null;
  if (!isScope(form.scope)) return null;
  if (!Number.isInteger(form.expiresInDays) || form.expiresInDays < 1 || form.expiresInDays > 365)
    return null;
  return { name, scope: form.scope, expiresInDays: form.expiresInDays };
}

/** Lit la réponse de `Pat_create` : le jeton en clair, renvoyé une seule fois, et sa ligne. */
export function readPatCreated(raw: unknown): { token: string; view: PatView } | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o['token'] !== 'string' || o['token'] === '') return null;
  const view = readPat(o['view']);
  if (!view) return null;
  return { token: o['token'], view };
}

// — Favoris, ordre (`GET /v1/me/pins`, `PUT /v1/me/pins/order`, `OrderBody`) ————

/** `z.string().uuid()` de l'API. */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Les identifiants des favoris, dans l'ordre rendu par `Pin_list`. */
export function favoriteIdsOf(favorites: readonly { id: string }[]): string[] {
  return favorites.map((f) => f.id);
}

/**
 * Décale un favori d'une position vers le haut (`-1`) ou vers le bas (`+1`) ; en bout de liste, sans effet.
 * Le tableau rendu est nouveau, l'entrée est inchangée.
 */
export function moveId(ids: readonly string[], id: string, delta: -1 | 1): string[] {
  const at = ids.indexOf(id);
  if (at < 0) return [...ids];
  const to = at + delta;
  if (to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  const [item] = next.splice(at, 1);
  next.splice(to, 0, item!);
  return next;
}

/**
 * Le corps du `PUT /v1/me/pins/order` (`OrderBody` : `ids`, 100 au plus, des UUID) : l'ordre complet des
 * favoris. `null` : liste invalide, aucun appel à faire.
 */
export function orderBodyOf(ids: readonly string[]): { ids: string[] } | null {
  if (ids.length === 0 || ids.length > 100) return null;
  if (!ids.every((id) => typeof id === 'string' && UUID_PATTERN.test(id))) return null;
  return { ids: [...ids] };
}
