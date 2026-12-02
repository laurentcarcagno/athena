import { THEMES, type ThemeId } from '@athena/tokens-v2';

/**
 * Le modèle des cinq sections de l'Administration livrées en L68 (`/admin/:s`, phase J) : modules,
 * calendrier ouvré, apparence (thèmes de la v2, thème par défaut, thèmes autorisés, icône de marque),
 * cycle de vie et réglages PPM. Fonctions pures, sans rendu ni appel d'API ; les lectures sont défensives
 * (une forme illisible vaut « vide ») et les validations reprennent les schémas zod de l'API figée.
 *
 * Contrat de l'API (toutes les écritures `@Roles('athena-admin')`) :
 * - modules : `GET /v1/features` → `Record<clé, boolean>` (liste fermée : `ppm.portfolios`, `ppm.roadmap`,
 *   `ppm.finance`, `ppm.demand`, `ui.v2` ; `ppm.capacity` est toujours actif et refusé en écriture, D-07) ;
 *   `PUT /v1/admin/features/:key` (`{ enabled }`) → la carte complète ;
 * - calendrier : `GET /v1/calendar` → `{ workDays, holidays }` ; `PUT /v1/admin/calendar` (corps strict) ;
 * - apparence : `GET /v1/appearance` → `{ defaultTheme, allowedThemes }` ; `PUT /v1/admin/appearance` ;
 * - icône de marque : `GET /v1/brand` → `BrandEntry[]` ; `PUT /v1/admin/brand/:theme/:kind` (octets bruts,
 *   `Content-Type: application/octet-stream`) ; `DELETE …` → 204 ; l'image est lue par `GET /v1/brand/:theme/:kind` ;
 * - cycle de vie : `GET /v1/lifecycle` → `{ states, transitions, customized }` ; `PUT /v1/admin/lifecycle` ;
 *   `DELETE /v1/admin/lifecycle` (rétablir la configuration d'origine) ;
 * - réglages PPM : `GET /v1/ppm-settings` ; `PUT /v1/admin/ppm-settings` (correctif partiel).
 *
 * Règle de la phase J : toute modification de configuration affiche un aperçu d'impact **avant** validation.
 * L'API n'a pas d'opération d'aperçu pour ces ressources : l'aperçu est calculé ici (B-19, B-24) et rendu
 * dans la fenêtre avant le bouton « Valider » ; les 422/409 de l'API sont dits tels quels.
 *
 * Les thèmes de la v2 sont ceux de `@athena/tokens-v2` (ADR-0004, Q5) : `THEMES` (`encre`, `encre-contraste`).
 * L'API accepte tout nom de thème `[a-z][a-z0-9-]{1,30}` (les thèmes de la v1 comme `athena` restent lisibles
 * mais ne sont pas proposés) ; `*` vaut « tous les thèmes » pour l'icône de marque.
 */

// ————————————————————————————————————————————————————————————————————————————
// Lecture défensive

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

export const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asBool = (value: unknown): boolean => value === true;

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];

const asInt = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null;

// ————————————————————————————————————————————————————————————————————————————
// Modules (`/v1/features`, `/v1/admin/features/:key`)

/**
 * Les modules d'organisation proposés dans l'Administration. `ui.v2` n'y est pas : c'est la bascule de
 * l'interface, écrite par « Revenir à l'ancienne interface » du menu du profil (L22, D-36). `ppm.capacity`
 * n'y est pas non plus : toujours actif, sans interrupteur (D-07), et refusé par l'API en écriture.
 */
export const ORG_MODULES = ['ppm.portfolios', 'ppm.roadmap', 'ppm.finance', 'ppm.demand'] as const;
export type OrgModule = (typeof ORG_MODULES)[number];
export const isOrgModuleKey = (value: unknown): value is OrgModule =>
  typeof value === 'string' && (ORG_MODULES as readonly string[]).includes(value);

/** La bascule de l'interface, lue dans la même carte mais jamais listée comme module. */
export const V2_FEATURE_KEY = 'ui.v2';

/** Carte des interrupteurs lue défensivement ; les clés inconnues de l'API sont gardées telles quelles. */
export type FeaturesView = Record<string, boolean>;

export function readFeatures(raw: unknown): FeaturesView {
  if (!isRecord(raw)) return {};
  const out: FeaturesView = {};
  for (const [key, value] of Object.entries(raw)) if (typeof value === 'boolean') out[key] = value;
  return out;
}

/** Les modules activés (une clé absente vaut active, comme le serveur). */
export const enabledModulesOf = (features: FeaturesView): OrgModule[] =>
  ORG_MODULES.filter((m) => features[m] !== false);

/**
 * Les adresses du contrat (`urls.md`) que chaque module ouvre ou ferme. `ppm.roadmap` n'a aucune route de la
 * v2 pour l'instant (il est réservé à la feuille de route consolidée). Les chemins sont des clés d'i18n côté vue.
 */
export const MODULE_EFFECTS: Readonly<Record<OrgModule, readonly string[]>> = {
  'ppm.portfolios': [
    '/portefeuilles',
    '/portefeuilles/:clé',
    '/charge',
    '/capacite?onglet=equipes',
    '/admin/reglages-ppm',
  ],
  'ppm.roadmap': [],
  'ppm.finance': ['/finances', '/p/:p/rapports/finances'],
  'ppm.demand': [
    '/portefeuilles/:clé/objectifs',
    '/portefeuilles/:clé/scoring',
    '/portefeuilles/:clé/scenarios',
    '/portefeuilles/:clé/valeur-acquise',
    '/portefeuilles/:clé/demandes',
  ],
};

/** L'aperçu d'impact d'un interrupteur : les adresses qui apparaissent ou disparaissent. */
export interface ModuleImpact {
  key: OrgModule;
  enabled: boolean;
  appears: readonly string[];
  disappears: readonly string[];
}

export function moduleImpactOf(key: OrgModule, enabled: boolean): ModuleImpact {
  const routes = MODULE_EFFECTS[key] ?? [];
  return { key, enabled, appears: enabled ? routes : [], disappears: enabled ? [] : routes };
}

/** Le corps de `PUT /v1/admin/features/:key` ; `null` si la clé n'est pas un module administable. */
export function featureBodyOf(key: string, enabled: boolean): Record<string, unknown> | null {
  return isOrgModuleKey(key) ? { enabled: enabled === true } : null;
}

// ————————————————————————————————————————————————————————————————————————————
// Calendrier ouvré (`/v1/calendar`, `/v1/admin/calendar`)

/** Jours ISO : 1 = lundi … 7 = dimanche. */
export const ISO_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const isIsoDay = (value: unknown): value is number =>
  typeof value === 'number' && (ISO_DAYS as readonly number[]).includes(value);

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Vrai si `day` est une date `AAAA-MM-JJ` qui existe (jour civil, sans fuseau). */
export function isCalendarDate(day: string): boolean {
  if (!DATE_RE.test(day)) return false;
  const ms = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === day;
}

export interface HolidayView {
  day: string;
  label: string;
}

/** Le calendrier ouvré lu (`GET /v1/calendar`). */
export interface CalendarView {
  workDays: number[];
  holidays: HolidayView[];
}

export function readCalendar(raw: unknown): CalendarView {
  if (!isRecord(raw)) return { workDays: [1, 2, 3, 4, 5], holidays: [] };
  const workDays = Array.isArray(raw['workDays'])
    ? [...new Set(raw['workDays'].filter(isIsoDay))].sort((a, b) => a - b)
    : [1, 2, 3, 4, 5];
  const holidays = Array.isArray(raw['holidays'])
    ? raw['holidays']
        .filter(isRecord)
        .map((h) => ({ day: asString(h['day']), label: asString(h['label']) }))
        .filter((h) => isCalendarDate(h.day))
        .sort((a, b) => a.day.localeCompare(b.day))
    : [];
  return { workDays, holidays };
}

export interface CalendarDraft {
  workDays: number[];
  holidays: HolidayView[];
}

/** Problèmes de saisie du calendrier, comme les refuse le schéma zod de l'API (codes, traduits par la vue). */
export type CalendarProblem =
  | 'noWorkDay'
  | 'badDay'
  | 'duplicateDay'
  | 'emptyLabel'
  | 'labelTooLong'
  | 'tooManyHolidays';

export function calendarProblemsOf(draft: CalendarDraft): CalendarProblem[] {
  const problems: CalendarProblem[] = [];
  if (draft.workDays.length < 1) problems.push('noWorkDay');
  const seen = new Set<string>();
  for (const h of draft.holidays) {
    if (!isCalendarDate(h.day)) problems.push('badDay');
    if (seen.has(h.day)) problems.push('duplicateDay');
    seen.add(h.day);
    if (h.label.trim().length < 1) problems.push('emptyLabel');
    if (h.label.trim().length > 100) problems.push('labelTooLong');
  }
  if (draft.holidays.length > 500) problems.push('tooManyHolidays');
  return [...new Set(problems)];
}

/** Le corps de `PUT /v1/admin/calendar` (corps strict) ; `null` si invalide. */
export function calendarBodyOf(draft: CalendarDraft): Record<string, unknown> | null {
  if (calendarProblemsOf(draft).length > 0) return null;
  return {
    workDays: [...new Set(draft.workDays)].sort((a, b) => a - b),
    holidays: draft.holidays
      .map((h) => ({ day: h.day, label: h.label.trim() }))
      .sort((a, b) => a.day.localeCompare(b.day)),
  };
}

/** L'aperçu d'impact d'un calendrier : jours ouvrés et jours fériés ajoutés ou retirés. */
export interface CalendarImpact {
  workDaysAdded: number[];
  workDaysRemoved: number[];
  holidaysAdded: HolidayView[];
  holidaysRemoved: HolidayView[];
  unchanged: boolean;
}

export function calendarImpactOf(before: CalendarView, after: CalendarDraft): CalendarImpact {
  const workBefore = new Set(before.workDays);
  const workAfter = new Set(after.workDays);
  const holBefore = new Map(before.holidays.map((h) => [h.day, h]));
  const holAfter = new Map(after.holidays.map((h) => [h.day, h]));
  return {
    workDaysAdded: after.workDays.filter((d) => !workBefore.has(d)),
    workDaysRemoved: before.workDays.filter((d) => !workAfter.has(d)),
    holidaysAdded: after.holidays.filter((h) => !holBefore.has(h.day)),
    holidaysRemoved: before.holidays.filter((h) => !holAfter.has(h.day)),
    unchanged: false,
  };
}

export const calendarUnchanged = (impact: CalendarImpact): boolean =>
  impact.workDaysAdded.length === 0 &&
  impact.workDaysRemoved.length === 0 &&
  impact.holidaysAdded.length === 0 &&
  impact.holidaysRemoved.length === 0;

// ————————————————————————————————————————————————————————————————————————————
// Apparence (`/v1/appearance`, `/v1/admin/appearance`) — thèmes de la v2 (ADR-0004)

/** Les thèmes de la v2 proposés à l'organisation (`THEMES` de `@athena/tokens-v2`). */
export const V2_THEMES: readonly ThemeId[] = THEMES;
export const isV2Theme = (value: unknown): value is ThemeId =>
  typeof value === 'string' && (THEMES as readonly string[]).includes(value as ThemeId);

/** Nom de thème accepté par l'API (`ThemeName`), y compris `*` pour l'icône de marque. */
export const THEME_NAME_RE = /^[a-z][a-z0-9-]{1,30}$/;

export interface AppearanceView {
  defaultTheme: string;
  allowedThemes: string[];
}

export function readAppearance(raw: unknown): AppearanceView {
  if (!isRecord(raw)) return { defaultTheme: '', allowedThemes: [] };
  return {
    defaultTheme: asString(raw['defaultTheme']),
    allowedThemes: asStringArray(raw['allowedThemes']).filter((t) => THEME_NAME_RE.test(t)),
  };
}

export interface AppearanceDraft {
  defaultTheme: string;
  allowedThemes: string[];
}

/**
 * Problèmes de saisie de l'apparence, comme les refuse l'API : le thème par défaut doit être un thème de la
 * v2, et s'il y a une liste de thèmes autorisés il doit en faire partie (liste vide = tous les thèmes).
 */
export type AppearanceProblem = 'unknownDefault' | 'defaultNotAllowed' | 'unknownTheme';

export function appearanceProblemsOf(draft: AppearanceDraft): AppearanceProblem[] {
  const problems: AppearanceProblem[] = [];
  if (!isV2Theme(draft.defaultTheme)) problems.push('unknownDefault');
  if (draft.allowedThemes.some((t) => !isV2Theme(t))) problems.push('unknownTheme');
  if (
    draft.allowedThemes.length > 0 &&
    isV2Theme(draft.defaultTheme) &&
    !draft.allowedThemes.includes(draft.defaultTheme)
  )
    problems.push('defaultNotAllowed');
  return [...new Set(problems)];
}

/** Le corps de `PUT /v1/admin/appearance` (corps strict) ; `null` si invalide. */
export function appearanceBodyOf(draft: AppearanceDraft): Record<string, unknown> | null {
  if (appearanceProblemsOf(draft).length > 0) return null;
  return {
    defaultTheme: draft.defaultTheme,
    allowedThemes: [...new Set(draft.allowedThemes)],
  };
}

/** L'aperçu d'impact de l'apparence. Une liste vide de thèmes autorisés vaut « tous les thèmes proposés ». */
export interface AppearanceImpact {
  defaultChanged: { from: string; to: string } | null;
  offeredAdded: string[];
  offeredRemoved: string[];
  allOffered: boolean;
  unchanged: boolean;
}

export function appearanceImpactOf(
  before: AppearanceView,
  after: AppearanceDraft,
): AppearanceImpact {
  const beforeAllowed = before.allowedThemes.length === 0 ? [...V2_THEMES] : before.allowedThemes;
  const afterAllowed = after.allowedThemes.length === 0 ? [...V2_THEMES] : after.allowedThemes;
  const setBefore = new Set(beforeAllowed);
  const setAfter = new Set(afterAllowed);
  return {
    defaultChanged:
      before.defaultTheme !== after.defaultTheme && after.defaultTheme !== ''
        ? { from: before.defaultTheme || 'encre', to: after.defaultTheme }
        : null,
    offeredAdded: afterAllowed.filter((t) => !setBefore.has(t)),
    offeredRemoved: beforeAllowed.filter((t) => !setAfter.has(t)),
    allOffered: after.allowedThemes.length === 0,
    unchanged:
      before.defaultTheme === after.defaultTheme &&
      beforeAllowed.join('') === afterAllowed.join('') &&
      before.allowedThemes.length === after.allowedThemes.length,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Icône de marque (`/v1/brand`, `/v1/admin/brand/:theme/:kind`) — ADR-0004 § 2.7

/** Les deux kinds d'images de marque. */
export const BRAND_KINDS = ['mark', 'logo'] as const;
export type BrandKind = (typeof BRAND_KINDS)[number];
export const isBrandKind = (value: unknown): value is BrandKind =>
  typeof value === 'string' && (BRAND_KINDS as readonly string[]).includes(value);

/** Portées proposées : tous les thèmes (`*`), puis chaque thème de la v2. */
export const BRAND_SCOPES: readonly string[] = ['*', ...V2_THEMES];
export const BRAND_SCOPE_RE = /^(\*|[a-z][a-z0-9-]{1,30})$/;

export interface BrandEntry {
  theme: string;
  kind: BrandKind;
  contentType: string;
  size: number;
  updatedAt: string;
}

export function readBrand(raw: unknown): BrandEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter((e) => isBrandKind(e['kind']) && BRAND_SCOPE_RE.test(asString(e['theme'])))
    .map((e) => ({
      theme: asString(e['theme']),
      kind: e['kind'] as BrandKind,
      contentType: asString(e['contentType']),
      size: asInt(e['size']) ?? 0,
      updatedAt: asString(e['updatedAt']),
    }))
    .sort((a, b) => (a.theme + a.kind).localeCompare(b.theme + b.kind));
}

/** L'entrée de la liste pour une portée et un kind (la sienne, sinon celle de `*`). */
export function brandEntryOf(
  entries: readonly BrandEntry[],
  theme: string,
  kind: BrandKind,
): BrandEntry | null {
  return (
    entries.find((e) => e.kind === kind && e.theme === theme) ??
    entries.find((e) => e.kind === kind && e.theme === '*') ??
    null
  );
}

/**
 * L'adresse de lecture de l'image d'une portée : la sienne si l'organisation en a posé une, sinon celle de
 * `*`, sinon `null` (l'icône livrée du thème). Le paramètre `v` bust le cache (ADR-0004 § 2.7).
 */
export function brandImageUrlOf(
  entries: readonly BrandEntry[],
  theme: string,
  kind: BrandKind,
): string | null {
  const entry = brandEntryOf(entries, theme, kind);
  if (!entry) return null;
  const scope = entries.some((e) => e.kind === kind && e.theme === theme) ? theme : '*';
  return `/v1/brand/${encodeURIComponent(scope)}/${kind}?v=${encodeURIComponent(entry.updatedAt)}`;
}

/** Taille maximale téléversable (ADR-0004 § 2.7 : 64 Ko). */
export const MAX_BRAND_BYTES = 64 * 1024;

/** Types acceptés au téléversement (PNG, WebP, SVG nettoyé côté serveur). */
export const BRAND_ACCEPT = 'image/png,image/webp,image/svg+xml';
export const BRAND_MIME = ['image/png', 'image/webp', 'image/svg+xml'] as const;

/** Problème d'un fichier téléversé (code, traduit par la vue) ; `null` si le fichier convient. */
export type BrandFileProblem = 'type' | 'size';

export function brandFileProblemOf(file: { type: string; size: number }): BrandFileProblem | null {
  if (!(BRAND_MIME as readonly string[]).includes(file.type)) return 'type';
  if (file.size > MAX_BRAND_BYTES) return 'size';
  return null;
}

/** L'aperçu d'impact d'une image de marque. */
export interface BrandImpact {
  action: 'upload' | 'remove';
  theme: string;
  kind: BrandKind;
  /** `true` si l'organisation avait déjà une image propre pour cette portée. */
  replaced: boolean;
}

export function brandImpactOf(
  action: 'upload' | 'remove',
  theme: string,
  kind: BrandKind,
  entries: readonly BrandEntry[],
): BrandImpact {
  return {
    action,
    theme,
    kind,
    replaced: entries.some((e) => e.kind === kind && e.theme === theme),
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Cycle de vie (`/v1/lifecycle`, `/v1/admin/lifecycle`, `DELETE /v1/admin/lifecycle`)

export const LIFECYCLE_CATEGORIES = [
  'pipeline',
  'active',
  'suspended',
  'closed',
  'cancelled',
  'archived',
] as const;
export type LifecycleCategory = (typeof LIFECYCLE_CATEGORIES)[number];
export const isLifecycleCategory = (value: unknown): value is LifecycleCategory =>
  typeof value === 'string' && (LIFECYCLE_CATEGORIES as readonly string[]).includes(value);

export const LIFECYCLE_ROLES = ['manager', 'pmo'] as const;
export type LifecycleRole = (typeof LIFECYCLE_ROLES)[number];
export const isLifecycleRole = (value: unknown): value is LifecycleRole =>
  typeof value === 'string' && (LIFECYCLE_ROLES as readonly string[]).includes(value);

export const LIFECYCLE_KEY_RE = /^[a-z][a-z0-9_]{1,39}$/;

export interface LifecycleStateView {
  key: string;
  name: string;
  category: LifecycleCategory;
  position: number;
  hidden: boolean;
}

export interface LifecycleTransitionView {
  from: string;
  to: string;
  roles: LifecycleRole[];
}

export interface LifecycleConfigView {
  states: LifecycleStateView[];
  transitions: LifecycleTransitionView[];
  customized: boolean;
}

const readState = (raw: unknown, position: number): LifecycleStateView | null => {
  if (!isRecord(raw)) return null;
  const key = asString(raw['key']);
  if (!LIFECYCLE_KEY_RE.test(key)) return null;
  return {
    key,
    name: asString(raw['name']) || key,
    category: isLifecycleCategory(raw['category']) ? raw['category'] : 'active',
    position,
    hidden: asBool(raw['hidden']),
  };
};

const readTransition = (raw: unknown): LifecycleTransitionView | null => {
  if (!isRecord(raw)) return null;
  const from = asString(raw['from']);
  const to = asString(raw['to']);
  if (!from || !to) return null;
  return { from, to, roles: asStringArray(raw['roles']).filter(isLifecycleRole) };
};

export function readLifecycle(raw: unknown): LifecycleConfigView {
  if (!isRecord(raw)) return { states: [], transitions: [], customized: false };
  const states = (Array.isArray(raw['states']) ? raw['states'] : [])
    .map((s, i) => readState(s, i))
    .filter((s): s is LifecycleStateView => s !== null);
  const transitions = (Array.isArray(raw['transitions']) ? raw['transitions'] : [])
    .map(readTransition)
    .filter((t): t is LifecycleTransitionView => t !== null);
  return { states, transitions, customized: asBool(raw['customized']) };
}

/** La configuration en brouillon éditable (position = ordre du tableau). */
export type LifecycleDraft = LifecycleConfigView;

/**
 * Contrôles de cohérence repris de `lifecycleProblems` de l'API : doublons, catégories à découvert, états
 * inconnus dans les transitions, boucle sur soi-même. `usedKeys` (états courants des projets) ne peut pas
 * être lu ici : l'API le vérifie à l'écriture et dit le 422 tel quel.
 */
export type LifecycleProblem =
  | 'duplicateStateKey'
  | 'emptyCategory'
  | 'unknownStateInTransition'
  | 'selfTransition'
  | 'duplicateTransition'
  | 'tooManyStates'
  | 'tooManyTransitions'
  | 'badStateKey'
  | 'emptyStateName'
  | 'stateNameTooLong';

export function lifecycleProblemsOf(draft: LifecycleDraft): LifecycleProblem[] {
  const problems = new Set<LifecycleProblem>();
  if (draft.states.length < 1 || draft.states.length > 60) problems.add('tooManyStates');
  if (draft.transitions.length > 600) problems.add('tooManyTransitions');
  const keys = new Set<string>();
  for (const s of draft.states) {
    if (!LIFECYCLE_KEY_RE.test(s.key)) problems.add('badStateKey');
    if (keys.has(s.key)) problems.add('duplicateStateKey');
    keys.add(s.key);
    if (s.name.trim().length < 1) problems.add('emptyStateName');
    if (s.name.trim().length > 60) problems.add('stateNameTooLong');
  }
  for (const c of LIFECYCLE_CATEGORIES)
    if (!draft.states.some((s) => s.category === c)) problems.add('emptyCategory');
  const seen = new Set<string>();
  for (const t of draft.transitions) {
    if (!keys.has(t.from) || !keys.has(t.to)) problems.add('unknownStateInTransition');
    if (t.from === t.to) problems.add('selfTransition');
    const id = `${t.from}>${t.to}`;
    if (seen.has(id)) problems.add('duplicateTransition');
    seen.add(id);
  }
  return [...problems];
}

/** Le corps de `PUT /v1/admin/lifecycle` (la position est l'ordre du tableau) ; `null` si invalide. */
export function lifecycleBodyOf(draft: LifecycleDraft): Record<string, unknown> | null {
  if (lifecycleProblemsOf(draft).length > 0) return null;
  return {
    states: draft.states.map((s) => ({
      key: s.key,
      name: s.name.trim(),
      category: s.category,
      hidden: s.hidden,
    })),
    transitions: draft.transitions.map((t) => ({ from: t.from, to: t.to, roles: [...t.roles] })),
  };
}

/** L'aperçu d'impact d'une configuration de cycle de vie (diff états / transitions). */
export interface LifecycleImpact {
  statesAdded: LifecycleStateView[];
  statesRemoved: LifecycleStateView[];
  statesRenamed: Array<{ key: string; from: string; to: string }>;
  statesHiddenChanged: Array<{ key: string; hidden: boolean }>;
  statesRecategorized: Array<{ key: string; from: LifecycleCategory; to: LifecycleCategory }>;
  transitionsAdded: LifecycleTransitionView[];
  transitionsRemoved: LifecycleTransitionView[];
  transitionsRolesChanged: Array<{
    from: string;
    to: string;
    added: LifecycleRole[];
    removed: LifecycleRole[];
  }>;
  unchanged: boolean;
}

const sameEdge = (a: LifecycleTransitionView, b: LifecycleTransitionView) =>
  a.from === b.from && a.to === b.to;

export function lifecycleImpactOf(
  before: LifecycleConfigView,
  after: LifecycleDraft,
): LifecycleImpact {
  const statesBefore = new Map(before.states.map((s) => [s.key, s]));
  const statesAfter = new Map(after.states.map((s) => [s.key, s]));
  const edgesBefore = new Map(before.transitions.map((t) => [`${t.from}>${t.to}`, t]));
  const edgesAfter = new Map(after.transitions.map((t) => [`${t.from}>${t.to}`, t]));

  const statesAdded = after.states.filter((s) => !statesBefore.has(s.key));
  const statesRemoved = before.states.filter((s) => !statesAfter.has(s.key));
  const statesRenamed: LifecycleImpact['statesRenamed'] = [];
  const statesHiddenChanged: LifecycleImpact['statesHiddenChanged'] = [];
  const statesRecategorized: LifecycleImpact['statesRecategorized'] = [];
  for (const s of after.states) {
    const b = statesBefore.get(s.key);
    if (!b) continue;
    if (b.name !== s.name) statesRenamed.push({ key: s.key, from: b.name, to: s.name });
    if (b.hidden !== s.hidden) statesHiddenChanged.push({ key: s.key, hidden: s.hidden });
    if (b.category !== s.category)
      statesRecategorized.push({ key: s.key, from: b.category, to: s.category });
  }

  const transitionsAdded = after.transitions.filter(
    (t) => !before.transitions.some((b) => sameEdge(b, t)),
  );
  const transitionsRemoved = before.transitions.filter(
    (t) => !after.transitions.some((a) => sameEdge(a, t)),
  );
  const transitionsRolesChanged: LifecycleImpact['transitionsRolesChanged'] = [];
  for (const t of after.transitions) {
    const b = edgesBefore.get(`${t.from}>${t.to}`);
    if (!b) continue;
    const added = t.roles.filter((r) => !b.roles.includes(r));
    const removed = b.roles.filter((r) => !t.roles.includes(r));
    if (added.length || removed.length)
      transitionsRolesChanged.push({ from: t.from, to: t.to, added, removed });
  }

  return {
    statesAdded,
    statesRemoved,
    statesRenamed,
    statesHiddenChanged,
    statesRecategorized,
    transitionsAdded,
    transitionsRemoved,
    transitionsRolesChanged,
    unchanged:
      statesAdded.length === 0 &&
      statesRemoved.length === 0 &&
      statesRenamed.length === 0 &&
      statesHiddenChanged.length === 0 &&
      statesRecategorized.length === 0 &&
      transitionsAdded.length === 0 &&
      transitionsRemoved.length === 0 &&
      transitionsRolesChanged.length === 0,
  };
}

/** L'aperçu d'impact du rétablissement de la configuration d'origine. */
export function lifecycleResetImpactOf(before: LifecycleConfigView): LifecycleImpact {
  return lifecycleImpactOf(before, {
    states: [],
    transitions: [],
    customized: false,
  });
}

// ————————————————————————————————————————————————————————————————————————————
// Réglages PPM (`/v1/ppm-settings`, `/v1/admin/ppm-settings`)

export const SNAPSHOT_FREQUENCIES = ['weekly', 'monthly'] as const;
export type SnapshotFrequency = (typeof SNAPSHOT_FREQUENCIES)[number];
export const isSnapshotFrequency = (value: unknown): value is SnapshotFrequency =>
  typeof value === 'string' && (SNAPSHOT_FREQUENCIES as readonly string[]).includes(value);

export interface PpmSettingsView {
  workdayMinutes: number;
  snapshotFrequency: SnapshotFrequency;
  snapshotWeeklyRetentionWeeks: number;
  snapshotReviewRetentionMonths: number | null;
  overloadPercent: number;
  statusNoteStaleDays: number;
}

/** Valeurs par défaut de l'API (`PPM_DEFAULTS`) quand la ligne n'existe pas encore. */
export const PPM_DEFAULTS_VIEW: PpmSettingsView = {
  workdayMinutes: 468,
  snapshotFrequency: 'weekly',
  snapshotWeeklyRetentionWeeks: 26,
  snapshotReviewRetentionMonths: null,
  overloadPercent: 110,
  statusNoteStaleDays: 30,
};

export function readPpmSettings(raw: unknown): PpmSettingsView {
  if (!isRecord(raw)) return { ...PPM_DEFAULTS_VIEW };
  const num = (v: unknown, fallback: number) => asInt(v) ?? fallback;
  return {
    workdayMinutes: num(raw['workdayMinutes'], PPM_DEFAULTS_VIEW.workdayMinutes),
    snapshotFrequency: isSnapshotFrequency(raw['snapshotFrequency'])
      ? raw['snapshotFrequency']
      : PPM_DEFAULTS_VIEW.snapshotFrequency,
    snapshotWeeklyRetentionWeeks: num(
      raw['snapshotWeeklyRetentionWeeks'],
      PPM_DEFAULTS_VIEW.snapshotWeeklyRetentionWeeks,
    ),
    snapshotReviewRetentionMonths:
      asInt(raw['snapshotReviewRetentionMonths']) ??
      (raw['snapshotReviewRetentionMonths'] === null
        ? null
        : PPM_DEFAULTS_VIEW.snapshotReviewRetentionMonths),
    overloadPercent: num(raw['overloadPercent'], PPM_DEFAULTS_VIEW.overloadPercent),
    statusNoteStaleDays: num(raw['statusNoteStaleDays'], PPM_DEFAULTS_VIEW.statusNoteStaleDays),
  };
}

export type PpmField = keyof PpmSettingsView;

/** Bornes des champs, reprises du schéma zod `PpmSettingsInput`. */
export const PPM_RANGES: Readonly<
  Record<PpmField, { min: number; max: number; nullable?: boolean }>
> = {
  workdayMinutes: { min: 1, max: 1440 },
  snapshotFrequency: { min: 0, max: 0 },
  snapshotWeeklyRetentionWeeks: { min: 1, max: 520 },
  snapshotReviewRetentionMonths: { min: 1, max: 600, nullable: true },
  overloadPercent: { min: 100, max: 300 },
  statusNoteStaleDays: { min: 1, max: 365 },
};

/** Problèmes de saisie d'un réglage (codes, traduits par la vue). */
export type PpmProblem = 'outOfRange' | 'badFrequency';

export function ppmProblemsOf(draft: PpmSettingsView): PpmProblem[] {
  const problems = new Set<PpmProblem>();
  for (const field of Object.keys(PPM_RANGES) as PpmField[]) {
    if (field === 'snapshotFrequency') continue;
    const range = PPM_RANGES[field];
    const value = draft[field];
    if (value === null) {
      if (!range.nullable) problems.add('outOfRange');
      continue;
    }
    if (typeof value !== 'number' || value < range.min || value > range.max)
      problems.add('outOfRange');
  }
  if (!isSnapshotFrequency(draft.snapshotFrequency)) problems.add('badFrequency');
  return [...problems];
}

/** Le correctif de `PUT /v1/admin/ppm-settings` : seuls les champs changés partent ; `null` si invalide. */
export function ppmBodyOf(
  before: PpmSettingsView,
  after: PpmSettingsView,
): Record<string, unknown> | null {
  if (ppmProblemsOf(after).length > 0) return null;
  const body: Record<string, unknown> = {};
  for (const field of Object.keys(PPM_RANGES) as PpmField[]) {
    if (before[field] !== after[field]) body[field] = after[field];
  }
  return body;
}

/** L'aperçu d'impact des réglages PPM : un champ changé, avec son ancienne et sa nouvelle valeur. */
export interface PpmImpact {
  changes: Array<{ field: PpmField; from: number | string | null; to: number | string | null }>;
  unchanged: boolean;
}

export function ppmImpactOf(before: PpmSettingsView, after: PpmSettingsView): PpmImpact {
  const changes: PpmImpact['changes'] = [];
  for (const field of Object.keys(PPM_RANGES) as PpmField[]) {
    if (before[field] !== after[field])
      changes.push({ field, from: before[field], to: after[field] });
  }
  return { changes, unchanged: changes.length === 0 };
}
