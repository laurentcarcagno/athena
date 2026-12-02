/**
 * Le modèle des quatre sections de l'Administration livrées en L69 (`/admin/:s`, phase J, dernier lot de la
 * phase) : plugins (`/admin/plugins`, avec la liste des types de champ), webhooks sortants avec livraisons et
 * rejeu (`/admin/webhooks`), état de la plateforme (`/admin/etat-de-la-plateforme`, lecture seule) et RGPD
 * (`/admin/rgpd`). Fonctions pures, sans rendu ni appel d'API ; les lectures sont défensives (une forme
 * illisible vaut « vide ») et les validations reprennent les schémas zod de l'API figée.
 *
 * Contrat de l'API (toutes les écritures `@Roles('athena-admin')`, la route `/admin` le garantit déjà, D-36) :
 * - webhooks : `GET /v1/webhooks` → `EndpointView[]` ; `POST /v1/webhooks` (`WebhookBody` : url HTTPS, 1 à 50
 *   types d'événements, description facultative, `exportControlOk` facultatif) → `{ endpoint, secret }` (le
 *   secret n'est renvoyé qu'une seule fois) ; `GET /v1/webhooks/:id/deliveries` → `DeliveryView[]` ;
 *   `POST /v1/webhooks/deliveries/:id/replay` → 204 (la livraison repasse à « pending », tentatives à zéro) ;
 * - plugins : `GET /v1/plugins` → `{ id, version, enabled, permissions, name }[]` ; `POST /v1/plugins`
 *   (`InstallPluginBody` : `{ package: { manifest, code, signature }, granted }`) → `{ id, version }` ;
 *   `POST /v1/plugins/:id/:state` (`enable`/`disable`) → 204 ; `DELETE /v1/plugins/:id?keepData=true` → 204 ;
 * - types de champ : `GET /v1/field-types` → `string[]` (les huit types natifs, plus ceux des plugins actifs) ;
 * - état de la plateforme : `GET /v1/admin/platform-status` → comptes uniquement (historique, webhooks,
 *   plugins, jetons) ; lecture seule ;
 * - RGPD : `GET /v1/admin/users/:subject/data-export` (téléchargement JSON, `Content-Disposition: attachment`)
 *   ; `POST /v1/admin/users/:subject/erase` (`{ confirm: 'effacer' }`) → `{ pseudonym, deleted, tokensRevoked }`
 *   (un administrateur ne peut pas s'effacer lui-même, 422) ; la liste des comptes est `GET /v1/users`.
 *
 * Règle de la phase J : toute modification affiche un aperçu d'impact **avant** validation. L'API n'a pas
 * d'opération d'aperçu pour ces ressources : l'aperçu est calculé ici (B-19, B-25) et rendu dans la fenêtre
 * avant le bouton « Valider » ; les 422/409 de l'API sont dits tels quels.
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
// Webhooks sortants (`/v1/webhooks`, `POST /v1/webhooks/deliveries/:id/replay`)

/** Un abonnement webhook (`EndpointView`). */
export interface WebhookEndpoint {
  id: string;
  url: string;
  eventTypes: string[];
  active: boolean;
  description: string;
}

/** Lit `GET /v1/webhooks`. */
export function readWebhooks(raw: unknown): WebhookEndpoint[] {
  if (!Array.isArray(raw)) return [];
  const out: WebhookEndpoint[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = asString(row['id']);
    const url = asString(row['url']);
    if (id === '' || url === '') continue;
    out.push({
      id,
      url,
      eventTypes: asStringArray(row['eventTypes']),
      active: asBool(row['active']),
      description: asString(row['description']),
    });
  }
  return out;
}

/** Une livraison d'un webhook (`DeliveryView`) ; `status` vaut `pending`, `delivered` ou `failed`. */
export interface WebhookDelivery {
  id: string;
  eventType: string;
  status: string;
  attempts: number;
  lastStatus: number | null;
  lastError: string | null;
}

/** Lit `GET /v1/webhooks/:id/deliveries`. */
export function readDeliveries(raw: unknown): WebhookDelivery[] {
  if (!Array.isArray(raw)) return [];
  const out: WebhookDelivery[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = asString(row['id']);
    if (id === '') continue;
    const attempts = asInt(row['attempts']);
    const lastStatus = asInt(row['lastStatus']);
    out.push({
      id,
      eventType: asString(row['eventType']),
      status: asString(row['status']) || 'pending',
      attempts: attempts ?? 0,
      lastStatus,
      lastError: typeof row['lastError'] === 'string' ? row['lastError'] : null,
    });
  }
  return out;
}

/** La forme d'un type d'événement acceptée par l'API (`WebhookBody.eventTypes`). */
export const EVENT_TYPE_RE = /^(\*|[a-z_]+(\.[a-z_]+)*(\.\*)?)$/;

/** Les familles d'événements les plus courantes, proposées à la saisie. */
export const EVENT_TYPE_SUGGESTIONS = [
  '*',
  'artifact.*',
  'artifact.created',
  'artifact.updated',
  'artifact.transitioned',
  'artifact.marking_changed',
  'comment.created',
  'link.*',
  'tracker.*',
  'sprint.*',
] as const;

/** Le brouillon du formulaire de création d'un webhook. */
export interface WebhookDraft {
  url: string;
  /** Les types d'événements saisis, séparés par des virgules ou des espaces. */
  eventTypes: string;
  description: string;
  /** Abonnement habilité à recevoir les événements des tickets sous contrôle export. */
  exportControlOk: boolean;
}

export const emptyWebhookDraft: WebhookDraft = {
  url: '',
  eventTypes: '',
  description: '',
  exportControlOk: false,
};

/** Les types d'événements saisis, dédoublonnés et sans les vides. */
export function parseEventTypes(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[,\s]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
}

/** Les problèmes de saisie d'un webhook (miroir de `WebhookBody` + règles du service). */
export function webhookProblemsOf(draft: WebhookDraft): string[] {
  const problems: string[] = [];
  const url = draft.url.trim();
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (parsed === null) problems.push('url');
  else {
    if (parsed.protocol !== 'https:') problems.push('https');
    if (parsed.username !== '' || parsed.password !== '') problems.push('credentials');
    if (url.length > 2000) problems.push('urlTooLong');
  }
  const types = parseEventTypes(draft.eventTypes);
  if (types.length === 0) problems.push('eventTypesEmpty');
  else if (types.length > 50) problems.push('eventTypesTooMany');
  else if (types.some((t) => !EVENT_TYPE_RE.test(t))) problems.push('eventTypesInvalid');
  if (draft.description.length > 500) problems.push('descriptionTooLong');
  return problems;
}

/** Le corps de `POST /v1/webhooks` ; `null` si le brouillon est invalide. */
export function webhookBodyOf(draft: WebhookDraft): Record<string, unknown> | null {
  if (webhookProblemsOf(draft).length > 0) return null;
  const body: Record<string, unknown> = {
    url: draft.url.trim(),
    eventTypes: parseEventTypes(draft.eventTypes),
  };
  if (draft.description.trim() !== '') body['description'] = draft.description.trim();
  if (draft.exportControlOk) body['exportControlOk'] = true;
  return body;
}

/** L'aperçu d'impact de la création d'un webhook (règle de la phase J). */
export interface WebhookImpact {
  url: string;
  eventTypes: string[];
  description: string;
  exportControlOk: boolean;
}

export function webhookImpactOf(draft: WebhookDraft): WebhookImpact | null {
  const body = webhookBodyOf(draft);
  if (body === null) return null;
  return {
    url: body['url'] as string,
    eventTypes: body['eventTypes'] as string[],
    description: (body['description'] as string) ?? '',
    exportControlOk: body['exportControlOk'] === true,
  };
}

/** La réponse de `POST /v1/webhooks` : l'abonnement créé et son secret, affiché une seule fois. */
export interface WebhookCreated {
  endpoint: WebhookEndpoint;
  secret: string;
}

/** Lit `POST /v1/webhooks` → `{ endpoint, secret }`. */
export function readWebhookCreated(raw: unknown): WebhookCreated | null {
  if (!isRecord(raw)) return null;
  const [endpoint] = readWebhooks([raw['endpoint']]);
  const secret = asString(raw['secret']);
  if (endpoint === undefined || secret === '') return null;
  return { endpoint, secret };
}

/** L'aperçu d'impact du rejeu d'une livraison : elle repasse à « pending », tentatives à zéro. */
export interface ReplayImpact {
  id: string;
  eventType: string;
  from: string;
  attempts: number;
}

export function replayImpactOf(delivery: WebhookDelivery): ReplayImpact {
  return {
    id: delivery.id,
    eventType: delivery.eventType,
    from: delivery.status,
    attempts: delivery.attempts,
  };
}

/** La teinte d'une livraison selon son état. */
export function deliveryToneOf(status: string): 'green' | 'yellow' | 'red' {
  if (status === 'delivered') return 'green';
  if (status === 'failed') return 'red';
  return 'yellow';
}

// ————————————————————————————————————————————————————————————————————————————
// Plugins (`/v1/plugins`)

/** Les permissions qu'un plugin déclare et que l'organisation peut accorder (`PERMISSIONS`). */
export const PLUGIN_PERMISSIONS = ['storage', 'artifacts:read'] as const;
export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];
export const isPluginPermission = (value: unknown): value is PluginPermission =>
  typeof value === 'string' && (PLUGIN_PERMISSIONS as readonly string[]).includes(value);

/** Un plugin installé (`GET /v1/plugins` : `plugin_id`, `version`, `enabled`, `granted_permissions`, nom du manifeste). */
export interface PluginView {
  id: string;
  version: string;
  enabled: boolean;
  permissions: string[];
  name: string;
}

/** Lit `GET /v1/plugins`. */
export function readPlugins(raw: unknown): PluginView[] {
  if (!Array.isArray(raw)) return [];
  const out: PluginView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = asString(row['id']);
    if (id === '') continue;
    out.push({
      id,
      version: asString(row['version']),
      enabled: asBool(row['enabled']),
      permissions: asStringArray(row['permissions']),
      name: asString(row['name']) || id,
    });
  }
  return out;
}

/** Le manifeste d'un plugin, lu défensivement (`ManifestSchema`). */
export interface PluginManifestView {
  id: string;
  name: string;
  version: string;
  publisher: string;
  permissions: PluginPermission[];
  contributes: {
    fieldTypes: string[];
    hooks: string[];
    actions: string[];
    widgets: string[];
    connectors: string[];
  };
}

export const MANIFEST_ID_RE = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*){1,4}$/;
export const PUBLISHER_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const VERSION_RE = /^\d+\.\d+\.\d+$/;
const NAME_RE = /^[a-z][a-z0-9-]{1,40}$/;
const HOOKS = ['artifact.created', 'artifact.updated', 'artifact.transitioned'] as const;

/** Le brouillon d'installation : le paquet JSON saisi en clair et les permissions accordées. */
export interface PluginDraft {
  raw: string;
  granted: string[];
}

export const emptyPluginDraft: PluginDraft = { raw: '', granted: [] };

/** Le paquet saisi, s'il a la forme `{ package: { manifest, code, signature } }` (sans valider le manifeste). */
export function parsePluginPackage(
  raw: string,
): { manifest: unknown; code: string; signature: string } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const pkg = parsed['package'];
  if (!isRecord(pkg)) return null;
  const manifest = pkg['manifest'];
  const code = pkg['code'];
  const signature = pkg['signature'];
  if (!isRecord(manifest) || typeof code !== 'string' || typeof signature !== 'string') return null;
  return { manifest, code, signature };
}

/** Lit le manifeste d'un paquet valide en forme (les champs requis par `ManifestSchema`). */
export function readManifestOf(manifest: unknown): PluginManifestView | null {
  if (!isRecord(manifest)) return null;
  const id = asString(manifest['id']);
  const name = asString(manifest['name']);
  const version = asString(manifest['version']);
  const publisher = asString(manifest['publisher']);
  if (!MANIFEST_ID_RE.test(id) || name === '' || name.length > 100) return null;
  if (!VERSION_RE.test(version) || !PUBLISHER_RE.test(publisher)) return null;
  const declared = asStringArray(manifest['permissions']).filter(isPluginPermission);
  const contributes = isRecord(manifest['contributes']) ? manifest['contributes'] : {};
  const strings = (key: string) => asStringArray(contributes[key]);
  return {
    id,
    name,
    version,
    publisher,
    permissions: declared,
    contributes: {
      fieldTypes: strings('fieldTypes').filter((n) => NAME_RE.test(n)),
      hooks: strings('hooks').filter((h): h is string => (HOOKS as readonly string[]).includes(h)),
      actions: strings('actions').filter((n) => NAME_RE.test(n)),
      widgets: strings('widgets').filter((n) => NAME_RE.test(n)),
      connectors: strings('connectors').filter((n) => NAME_RE.test(n)),
    },
  };
}

/** Les problèmes de saisie d'un paquet de plugin (miroir de `InstallPluginBody` + `ManifestSchema`). */
export function pluginInstallProblemsOf(draft: PluginDraft): string[] {
  const problems: string[] = [];
  const pkg = parsePluginPackage(draft.raw);
  if (pkg === null) return ['json'];
  if (pkg.code.length === 0) problems.push('codeEmpty');
  if (pkg.code.length > 300_000) problems.push('codeTooLong');
  if (pkg.signature.length === 0) problems.push('signatureEmpty');
  if (pkg.signature.length > 200) problems.push('signatureTooLong');
  const manifest = readManifestOf(pkg.manifest);
  if (manifest === null) problems.push('manifest');
  else {
    const granted = draft.granted.filter(isPluginPermission);
    const excess = granted.filter((p) => !manifest.permissions.includes(p));
    if (excess.length > 0) problems.push('grantedNotDeclared');
  }
  return problems;
}

/** Le corps de `POST /v1/plugins` ; `null` si le brouillon est invalide. */
export function pluginInstallBodyOf(draft: PluginDraft): Record<string, unknown> | null {
  const pkg = parsePluginPackage(draft.raw);
  if (pkg === null || pluginInstallProblemsOf(draft).length > 0) return null;
  return {
    package: { manifest: pkg.manifest, code: pkg.code, signature: pkg.signature },
    granted: draft.granted.filter(isPluginPermission),
  };
}

/** L'aperçu d'impact de l'installation d'un plugin (règle de la phase J). */
export interface PluginInstallImpact {
  manifest: PluginManifestView;
  granted: PluginPermission[];
}

export function pluginInstallImpactOf(draft: PluginDraft): PluginInstallImpact | null {
  const pkg = parsePluginPackage(draft.raw);
  if (pkg === null) return null;
  const manifest = readManifestOf(pkg.manifest);
  if (manifest === null) return null;
  const granted = draft.granted.filter(isPluginPermission);
  if (granted.some((p) => !manifest.permissions.includes(p))) return null;
  if (pluginInstallProblemsOf(draft).length > 0) return null;
  return { manifest, granted };
}

/** L'aperçu d'impact de l'activation/désactivation d'un plugin. */
export interface PluginToggleImpact {
  id: string;
  name: string;
  enable: boolean;
}

export function pluginToggleImpactOf(plugin: PluginView, enable: boolean): PluginToggleImpact {
  return { id: plugin.id, name: plugin.name, enable };
}

/** L'aperçu d'impact de la désinstallation (avec ou sans conservation des données du plugin). */
export interface PluginUninstallImpact {
  id: string;
  name: string;
  keepData: boolean;
}

export function pluginUninstallImpactOf(
  plugin: PluginView,
  keepData: boolean,
): PluginUninstallImpact {
  return { id: plugin.id, name: plugin.name, keepData };
}

/** La réponse de `POST /v1/plugins` : `{ id, version }`. */
export function readPluginInstalled(raw: unknown): { id: string; version: string } | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw['id']);
  const version = asString(raw['version']);
  if (id === '' || version === '') return null;
  return { id, version };
}

// ————————————————————————————————————————————————————————————————————————————
// Types de champ (`/v1/field-types`)

/** Les huit types natifs de l'API (`FieldTypeRegistry`) ; tout autre nom est apporté par un plugin (D-38). */
export const NATIVE_FIELD_TYPES = [
  'text',
  'richtext',
  'number',
  'date',
  'select',
  'multiselect',
  'checkbox',
  'user',
] as const;

/** Lit `GET /v1/field-types` (trié par l'API). */
export function readFieldTypes(raw: unknown): string[] {
  return asStringArray(raw);
}

/** L'origine d'un type de champ : natif, ou fourni par un plugin actif (« · plugin », D-38, B-14). */
export function fieldTypeOriginOf(name: string): 'native' | 'plugin' {
  return (NATIVE_FIELD_TYPES as readonly string[]).includes(name) ? 'native' : 'plugin';
}

// ————————————————————————————————————————————————————————————————————————————
// État de la plateforme (`/v1/admin/platform-status`, lecture seule)

/** L'état de la plateforme : des comptes, jamais de contenu (`PlatformStatus`). */
export interface PlatformStatusView {
  history: { pending: number; oldestMinutes: number | null; reconcileErrors: number };
  webhooks: { failed: number; late: number };
  plugins: { installed: number; disabled: number };
  tokens: { expiring: number };
}

const countOf = (raw: unknown, key: string): number => {
  const n = asInt(isRecord(raw) ? raw[key] : null);
  return n !== null && n > 0 ? n : 0;
};

/** Lit `GET /v1/admin/platform-status`. */
export function readPlatformStatus(raw: unknown): PlatformStatusView {
  if (!isRecord(raw)) {
    return {
      history: { pending: 0, oldestMinutes: null, reconcileErrors: 0 },
      webhooks: { failed: 0, late: 0 },
      plugins: { installed: 0, disabled: 0 },
      tokens: { expiring: 0 },
    };
  }
  const history = isRecord(raw['history']) ? raw['history'] : {};
  const webhooks = isRecord(raw['webhooks']) ? raw['webhooks'] : {};
  const plugins = isRecord(raw['plugins']) ? raw['plugins'] : {};
  const tokens = isRecord(raw['tokens']) ? raw['tokens'] : {};
  const oldest = asInt(history['oldestMinutes']);
  return {
    history: {
      pending: countOf(history, 'pending'),
      oldestMinutes: oldest !== null && oldest > 0 ? oldest : null,
      reconcileErrors: countOf(history, 'reconcileErrors'),
    },
    webhooks: { failed: countOf(webhooks, 'failed'), late: countOf(webhooks, 'late') },
    plugins: { installed: countOf(plugins, 'installed'), disabled: countOf(plugins, 'disabled') },
    tokens: { expiring: countOf(tokens, 'expiring') },
  };
}

/** La santé globale : « alert » s'il y a des échecs, « warn » s'il y a des retards, sinon « ok ». */
export function platformHealthOf(status: PlatformStatusView): 'ok' | 'warn' | 'alert' {
  if (status.webhooks.failed > 0 || status.history.reconcileErrors > 0) return 'alert';
  if (
    status.history.pending > 0 ||
    status.webhooks.late > 0 ||
    status.tokens.expiring > 0 ||
    status.plugins.disabled > 0
  )
    return 'warn';
  return 'ok';
}

// ————————————————————————————————————————————————————————————————————————————
// RGPD (`/v1/admin/users/:subject/data-export`, `POST …/erase`)

/** Le mot de confirmation exigé par l'API (`EraseInput` : `confirm` vaut littéralement « effacer »). */
export const ERASE_CONFIRM_WORD = 'effacer';

/** Le corps de `POST /v1/admin/users/:subject/erase` ; `null` si la confirmation ne correspond pas. */
export function eraseBodyOf(confirm: string): { confirm: 'effacer' } | null {
  return confirm.trim() === ERASE_CONFIRM_WORD ? { confirm: ERASE_CONFIRM_WORD } : null;
}

/** L'adresse de téléchargement de l'export des données d'un compte (la réponse est un JSON en pièce jointe). */
export function dataExportUrlOf(subject: string): string {
  return `/v1/admin/users/${encodeURIComponent(subject)}/data-export`;
}

/**
 * L'aperçu d'impact d'un effacement (règle de la phase J) : pseudonymisation du profil, suppression des
 * préférences, abonnements, notifications et sessions, révocation des jetons ; la piste d'audit et les pièces
 * d'activité gardent l'identifiant opaque (docs/admin/RGPD.md), l'historique Git n'est pas réécrit.
 */
export interface EraseImpact {
  subject: string;
  username: string;
  displayName: string;
}

export function eraseImpactOf(user: {
  subject: string;
  username: string;
  displayName: string;
}): EraseImpact {
  return { subject: user.subject, username: user.username, displayName: user.displayName };
}

/** La réponse de `POST …/erase` : `{ pseudonym, deleted, tokensRevoked }`. */
export interface EraseResult {
  pseudonym: string;
  deleted: Record<string, number>;
  tokensRevoked: number;
}

/** Lit `POST /v1/admin/users/:subject/erase`. */
export function readEraseResult(raw: unknown): EraseResult | null {
  if (!isRecord(raw)) return null;
  const pseudonym = asString(raw['pseudonym']);
  if (pseudonym === '') return null;
  const deleted: Record<string, number> = {};
  if (isRecord(raw['deleted']))
    for (const [table, n] of Object.entries(raw['deleted'])) {
      const count = asInt(n);
      if (count !== null) deleted[table] = count;
    }
  return { pseudonym, deleted, tokensRevoked: countOf(raw, 'tokensRevoked') };
}
