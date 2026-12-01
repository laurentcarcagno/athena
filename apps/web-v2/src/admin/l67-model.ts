/**
 * Le modèle des six sections d'organisation de l'Administration livrées en L67 (`/admin/:s`, phase J) : fonctions
 * pures, sans rendu ni appel d'API. Les lectures sont défensives (une forme illisible vaut « vide ») et les
 * validations reprennent les schémas zod de l'API figée.
 *
 * Contrat de l'API (contrôleurs `core`, toutes les écritures `@Roles('athena-admin')`, lectures ouvertes aux
 * membres) :
 * - types de tracker : `GET /v1/tracker-types` → `TrackerTypeView[]` ; `POST /v1/tracker-types` (`CreateBody` =
 *   `TrackerTypeInput` + `key`), `PUT/DELETE /v1/tracker-types/:key` ;
 * - gabarits de tracker : `GET /v1/tracker-templates` (admin, pm) → `TrackerTemplateView[]` ;
 *   `POST /v1/tracker-templates` (`TrackerTemplateBody` : `tracker` XOR `fromTracker`), `PUT/DELETE …/:key` ;
 * - gabarits de projet : `GET /v1/project-templates` → `TemplateView[]` ; `POST …` (`TemplateBody`),
 *   `PUT/DELETE …/:key`, `POST …/:key/publish` (`{ version? }`), `GET …/:key/versions`, `GET …/:key/resolved`,
 *   `GET …/:key/export` → `{ key, yaml, protection? }`, `POST …/import` (`{ yaml }`) → `{ key, created }` ;
 *   montée de version d'un projet : `GET /v1/projects/:p/template`, `POST …/template/upgrade-preview` et
 *   `POST …/template/upgrade` (rapport d'impact fourni par l'API) ;
 * - types de lien : `GET /v1/link-types` ; `POST /v1/link-types` (`LinkTypeInput` + `key` en `[a-z][a-z0-9_]{0,39}`),
 *   `PUT/DELETE …/:key` ;
 * - règles de couverture : `GET /v1/coverage-rules` ; `POST /v1/coverage-rules` (`CoverageRuleInput` + `key`),
 *   `PUT/DELETE …/:key` ;
 * - champs partagés de l'organisation : `GET /v1/shared-fields` ; `PUT/DELETE /v1/shared-fields/:key`
 *   (`SharedFieldInput` : `label` 1..100, `type` connu, `config`).
 *
 * Règle de la phase J : toute modification de configuration affiche un aperçu d'impact **avant** validation. L'API
 * n'a d'opération d'aperçu que pour la montée de version du gabarit d'un projet (`…/template/upgrade-preview`) :
 * pour le reste, l'aperçu est calculé ici et rendu dans la fenêtre avant le bouton « Valider » (B-19, B-23).
 */

// ————————————————————————————————————————————————————————————————————————————
// Lecture défensive

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

export const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asBool = (value: unknown): boolean => value === true;

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];

const asCount = (value: unknown, max: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.trunc(value)))
    : 0;

// ————————————————————————————————————————————————————————————————————————————
// Types de tracker (`/v1/tracker-types`)

export const TRACKER_TYPE_CATEGORIES = [
  'engineering',
  'development',
  'verification',
  'management',
] as const;
export type TrackerTypeCategory = (typeof TRACKER_TYPE_CATEGORIES)[number];
export const isTrackerTypeCategory = (value: unknown): value is TrackerTypeCategory =>
  typeof value === 'string' && (TRACKER_TYPE_CATEGORIES as readonly string[]).includes(value);

export const TRACKER_VIEWS = [
  'tableau',
  'board',
  'arbre',
  'matrice',
  'document',
  'timeline',
  'calendrier',
] as const;
export type TrackerViewKind = (typeof TRACKER_VIEWS)[number];
export const isTrackerViewKind = (value: unknown): value is TrackerViewKind =>
  typeof value === 'string' && (TRACKER_VIEWS as readonly string[]).includes(value);

/** `TYPE_KEY` de l'API : clé de type livrée ou d'organisation. */
export const TYPE_KEY_RE = /^[a-z][a-z0-9-]{1,39}$/;
/** Clé de champ de base (`BaseFieldSchema.key`). */
export const BASE_FIELD_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

/** Un champ de base d'un type de tracker (`BaseField`). */
export interface BaseFieldView {
  key: string;
  label: string;
  type: string;
  required: boolean;
  config: Record<string, unknown>;
  semanticRole: string | null;
}

/** Un type de tracker (`TrackerTypeView`). */
export interface TrackerTypeView {
  key: string;
  name: string;
  description: string;
  category: string;
  defaultViews: string[];
  baseFields: BaseFieldView[];
  builtin: boolean;
  modified: boolean;
}

/** Lit `GET /v1/tracker-types`. */
export function readTrackerTypes(raw: unknown): TrackerTypeView[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerTypeView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    const baseFields: BaseFieldView[] = [];
    if (Array.isArray(row['baseFields']))
      for (const f of row['baseFields']) {
        if (!isRecord(f)) continue;
        const fk = asString(f['key']);
        if (fk === '') continue;
        baseFields.push({
          key: fk,
          label: asString(f['label']) || fk,
          type: asString(f['type']),
          required: asBool(f['required']),
          config: isRecord(f['config']) ? f['config'] : {},
          semanticRole:
            typeof f['semanticRole'] === 'string' ? (f['semanticRole'] as string) : null,
        });
      }
    out.push({
      key,
      name: asString(row['name']),
      description: asString(row['description']),
      category: asString(row['category']),
      defaultViews: asStringArray(row['defaultViews']).filter(isTrackerViewKind),
      baseFields,
      builtin: asBool(row['builtin']),
      modified: asBool(row['modified']),
    });
  }
  return out;
}

/** Le brouillon du formulaire de type de tracker. */
export interface TrackerTypeDraft {
  key: string;
  name: string;
  description: string;
  category: string;
  defaultViews: string[];
  baseFields: Array<{ key: string; label: string; type: string; required: boolean }>;
}

export const emptyTrackerTypeDraft = (): TrackerTypeDraft => ({
  key: '',
  name: '',
  description: '',
  category: 'engineering',
  defaultViews: ['tableau'],
  baseFields: [{ key: 'title', label: 'Titre', type: 'text', required: true }],
});

export const trackerTypeDraftOf = (t: TrackerTypeView): TrackerTypeDraft => ({
  key: t.key,
  name: t.name,
  description: t.description,
  category: t.category,
  defaultViews: [...t.defaultViews],
  baseFields: t.baseFields.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    required: f.required,
  })),
});

/**
 * Le corps de `POST /v1/tracker-types` (avec `key`) ou `PUT /v1/tracker-types/:key` (`TrackerTypeInput`) ;
 * `null` si le brouillon est invalide (`name` 1..200, `description` ≤ 2000, catégorie connue, 1..7 vues,
 * ≤ 50 champs de base sans clé en double, chaque champ : clé `^[a-z][a-z0-9_]{0,39}$`, libellé 1..100,
 * type 1..40).
 */
export function trackerTypeBodyOf(
  draft: TrackerTypeDraft,
  isCreate: boolean,
  existingKeys: readonly string[],
): Record<string, unknown> | null {
  const key = draft.key.trim();
  if (isCreate) {
    if (!TYPE_KEY_RE.test(key) || existingKeys.includes(key)) return null;
  }
  const name = draft.name.trim();
  if (name.length < 1 || name.length > 200) return null;
  const description = draft.description.trim();
  if (description.length > 2000) return null;
  if (!isTrackerTypeCategory(draft.category)) return null;
  const views = [...new Set(draft.defaultViews)].filter(isTrackerViewKind);
  if (views.length < 1 || views.length > TRACKER_VIEWS.length) return null;
  if (draft.baseFields.length > 50) return null;
  const seen = new Set<string>();
  const baseFields: Record<string, unknown>[] = [];
  for (const f of draft.baseFields) {
    const fk = f.key.trim();
    const label = f.label.trim();
    const type = f.type.trim();
    if (!BASE_FIELD_KEY_RE.test(fk) || seen.has(fk)) return null;
    if (label.length < 1 || label.length > 100) return null;
    if (type.length < 1 || type.length > 40) return null;
    seen.add(fk);
    baseFields.push({ key: fk, label, type, ...(f.required ? { required: true } : {}) });
  }
  const body: Record<string, unknown> = {
    name,
    description,
    category: draft.category,
    defaultViews: views,
    baseFields,
  };
  if (isCreate) body['key'] = key;
  return body;
}

/** L'aperçu d'impact d'une écriture sur un type de tracker (règle de la phase J, calculé côté client). */
export interface TrackerTypeImpact {
  kind: 'create' | 'update' | 'remove';
  key: string;
  name: string;
  builtin: boolean;
  modified: boolean;
  views: string[];
  fieldsCount: number;
}

export function trackerTypeImpactOf(
  kind: 'create' | 'update' | 'remove',
  draft: TrackerTypeDraft,
  existing: TrackerTypeView | null,
): TrackerTypeImpact {
  const base = existing ?? null;
  return {
    kind,
    key: draft.key.trim(),
    name: draft.name.trim(),
    builtin: base?.builtin ?? false,
    modified: base?.modified ?? false,
    views: [...new Set(draft.defaultViews)].filter(isTrackerViewKind),
    fieldsCount: draft.baseFields.length,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Gabarits de tracker (`/v1/tracker-templates`)

/** Un tracker de gabarit, lu défensivement (seules la clé et le nom sont exigés). */
export interface TemplateTrackerView {
  key: string;
  name: string;
  description: string;
  typeKey: string | null;
  fields: Array<Record<string, unknown>>;
  statuses: Array<Record<string, unknown>>;
  transitions: Array<Record<string, unknown>>;
}

const readTemplateTracker = (raw: unknown): TemplateTrackerView | null => {
  if (!isRecord(raw)) return null;
  const key = asString(raw['key']);
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(key)) return null;
  return {
    key,
    name: asString(raw['name']) || key,
    description: asString(raw['description']),
    typeKey: typeof raw['typeKey'] === 'string' ? (raw['typeKey'] as string) : null,
    fields: Array.isArray(raw['fields']) ? raw['fields'].filter(isRecord) : [],
    statuses: Array.isArray(raw['statuses']) ? raw['statuses'].filter(isRecord) : [],
    transitions: Array.isArray(raw['transitions']) ? raw['transitions'].filter(isRecord) : [],
  };
};

/** Un gabarit de tracker (`TrackerTemplateView`). */
export interface TrackerTemplateView {
  key: string;
  name: string;
  description: string;
  builtin: boolean;
  modified: boolean;
  tracker: TemplateTrackerView | null;
}

/** Lit `GET /v1/tracker-templates`. */
export function readTrackerTemplates(raw: unknown): TrackerTemplateView[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerTemplateView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    out.push({
      key,
      name: asString(row['name']),
      description: asString(row['description']),
      builtin: asBool(row['builtin']),
      modified: asBool(row['modified']),
      tracker: readTemplateTracker(row['tracker']),
    });
  }
  return out;
}

/** Le brouillon de création d'un gabarit de tracker, repris d'un tracker existant d'un projet. */
export interface TrackerTemplateDraft {
  key: string;
  name: string;
  description: string;
  fromProject: string;
  fromTracker: string;
}

export const emptyTrackerTemplateDraft = (): TrackerTemplateDraft => ({
  key: '',
  name: '',
  description: '',
  fromProject: '',
  fromTracker: '',
});

/**
 * Le corps de `POST /v1/tracker-templates` (`TrackerTemplateBody`) : `tracker` XOR `fromTracker` — la v2 crée
 * depuis un tracker existant (`fromTracker`), jamais un tracker saisi de toutes pièces. `null` si invalide
 * (clé, nom 1..200, description ≤ 2000, projet et tracker non vides, clé libre).
 */
export function trackerTemplateCreateBodyOf(
  draft: TrackerTemplateDraft,
  existingKeys: readonly string[],
): Record<string, unknown> | null {
  const key = draft.key.trim();
  if (!TYPE_KEY_RE.test(key) || existingKeys.includes(key)) return null;
  const name = draft.name.trim();
  if (name.length < 1 || name.length > 200) return null;
  const description = draft.description.trim();
  if (description.length > 2000) return null;
  const project = draft.fromProject.trim();
  const tracker = draft.fromTracker.trim();
  if (project.length < 1 || project.length > 10) return null;
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(tracker)) return null;
  const body: Record<string, unknown> = { key, name, fromTracker: { project, tracker } };
  if (description !== '') body['description'] = description;
  return body;
}

/**
 * Le corps de `PUT /v1/tracker-templates/:key` (`TrackerTemplateUpdateBody`) : nom, description et tracker
 * entier — la v2 ne réédite pas le tracker en profondeur : elle le remplace par celui d'un autre tracker de
 * projet choisi (`fromTracker`), ou le renvoie tel quel pour un renommage.
 */
export function trackerTemplateUpdateBodyOf(
  name: string,
  description: string,
  tracker: TemplateTrackerView | null,
): Record<string, unknown> | null {
  const n = name.trim();
  if (n.length < 1 || n.length > 200) return null;
  const d = description.trim();
  if (d.length > 2000) return null;
  if (tracker === null) return null;
  return { name: n, ...(d !== '' ? { description: d } : {}), tracker };
}

/** L'aperçu d'impact d'une écriture sur un gabarit de tracker (règle de la phase J, côté client). */
export interface TrackerTemplateImpact {
  kind: 'create' | 'update' | 'remove';
  key: string;
  name: string;
  builtin: boolean;
  trackerKey: string | null;
  fieldsCount: number;
  statusesCount: number;
}

export function trackerTemplateImpactOf(
  kind: 'create' | 'update' | 'remove',
  key: string,
  name: string,
  existing: TrackerTemplateView | null,
): TrackerTemplateImpact {
  return {
    kind,
    key,
    name,
    builtin: existing?.builtin ?? false,
    trackerKey: existing?.tracker?.key ?? null,
    fieldsCount: existing?.tracker?.fields.length ?? 0,
    statusesCount: existing?.tracker?.statuses.length ?? 0,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Gabarits de projet versionnés (`/v1/project-templates`)

/** Un gabarit de projet (`TemplateView`). */
export interface ProjectTemplateView {
  key: string;
  name: string;
  description: string;
  builtin: boolean;
  modified: boolean;
  trackers: TemplateTrackerView[];
  parent: { key: string; version?: string } | null;
  version: string | null;
  status: 'draft' | 'published';
  versions: string[];
}

/** Lit `GET /v1/project-templates`. */
export function readProjectTemplates(raw: unknown): ProjectTemplateView[] {
  if (!Array.isArray(raw)) return [];
  const out: ProjectTemplateView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    const parent =
      isRecord(row['parent']) && asString(row['parent']['key']) !== ''
        ? {
            key: asString(row['parent']['key']),
            ...(asString(row['parent']['version']) !== ''
              ? { version: asString(row['parent']['version']) }
              : {}),
          }
        : null;
    out.push({
      key,
      name: asString(row['name']),
      description: asString(row['description']),
      builtin: asBool(row['builtin']),
      modified: asBool(row['modified']),
      trackers: Array.isArray(row['trackers'])
        ? row['trackers']
            .map(readTemplateTracker)
            .filter((t): t is TemplateTrackerView => t !== null)
        : [],
      parent,
      version: asString(row['version']) || null,
      status: row['status'] === 'published' ? 'published' : 'draft',
      versions: asStringArray(row['versions']),
    });
  }
  return out;
}

/** `VERSION` de l'API : `1`, `1.0`, `2.1`… */
export const VERSION_RE = /^[0-9]+(\.[0-9]+)?$/;

/** `compareVersions` de l'API. */
export function compareVersions(a: string, b: string): number {
  const [a1 = 0, a2 = 0] = a.split('.').map(Number);
  const [b1 = 0, b2 = 0] = b.split('.').map(Number);
  return a1 - b1 || a2 - b2;
}

/** `nextMinor` de l'API : la version publiée suivante (1.0, puis 1.1, 1.2…). */
export function nextVersionOf(versions: readonly string[]): string {
  const sorted = [...versions].sort(compareVersions);
  const last = sorted[sorted.length - 1] ?? null;
  if (last === null) return '1.0';
  const [major, minor = 0] = last.split('.').map(Number);
  return `${major}.${minor + 1}`;
}

/** Le corps de `POST …/:key/publish` (`PublishBody`) ; `null` si le numéro est invalide. */
export function publishBodyOf(version: string): { version?: string } | null {
  const v = version.trim();
  if (v === '') return {};
  if (!VERSION_RE.test(v)) return null;
  return { version: v };
}

/** Une version publiée (`GET …/:key/versions`). */
export interface TemplateVersionView {
  version: string;
  publishedBy: string;
  publishedAt: string;
}

/** Lit `GET /v1/project-templates/:key/versions`. */
export function readTemplateVersions(raw: unknown): TemplateVersionView[] {
  if (!Array.isArray(raw)) return [];
  const out: TemplateVersionView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const version = asString(row['version']);
    if (version === '') continue;
    out.push({
      version,
      publishedBy: asString(row['publishedBy']),
      publishedAt: asString(row['publishedAt']),
    });
  }
  return out.sort((a, b) => compareVersions(a.version, b.version));
}

/** Le gabarit résolu (`GET …/:key/resolved`) : aperçu de ce qui serait publié maintenant. */
export interface ResolvedTemplateView {
  trackers: TemplateTrackerView[];
  parent: { key: string; version: string } | null;
}

/** Lit `GET /v1/project-templates/:key/resolved` ; `null` si illisible. */
export function readResolvedTemplate(raw: unknown): ResolvedTemplateView | null {
  if (!isRecord(raw)) return null;
  const trackers = Array.isArray(raw['trackers'])
    ? raw['trackers'].map(readTemplateTracker).filter((t): t is TemplateTrackerView => t !== null)
    : [];
  const parent =
    isRecord(raw['parent']) && asString(raw['parent']['key']) !== ''
      ? { key: asString(raw['parent']['key']), version: asString(raw['parent']['version']) }
      : null;
  return { trackers, parent };
}

/** L'export YAML (`GET …/:key/export`) : `{ key, yaml, protection? }`. */
export function readExportYaml(raw: unknown): { key: string; yaml: string } | null {
  if (!isRecord(raw)) return null;
  const key = asString(raw['key']);
  const yaml = asString(raw['yaml']);
  if (key === '' || yaml === '') return null;
  return { key, yaml };
}

/** Le résultat d'un import YAML (`POST …/import`) : `{ key, created }`. */
export function readImportResult(raw: unknown): { key: string; created: boolean } | null {
  if (!isRecord(raw)) return null;
  const key = asString(raw['key']);
  if (key === '') return null;
  return { key, created: asBool(raw['created']) };
}

/** Le brouillon de création d'un gabarit de projet depuis des gabarits de tracker. */
export interface ProjectTemplateDraft {
  key: string;
  name: string;
  description: string;
  trackerTemplates: string[];
}

export const emptyProjectTemplateDraft = (): ProjectTemplateDraft => ({
  key: '',
  name: '',
  description: '',
  trackerTemplates: [],
});

/**
 * Le corps de `POST /v1/project-templates` (`TemplateBody`) : la v2 compose le gabarit depuis des gabarits de
 * tracker cochés (`trackerTemplates`, ≤ 30). `null` si invalide (clé `^[a-z][a-z0-9-]{1,39}$` libre, nom 1..200,
 * description ≤ 2000, au moins un gabarit de tracker).
 */
export function projectTemplateCreateBodyOf(
  draft: ProjectTemplateDraft,
  existingKeys: readonly string[],
): Record<string, unknown> | null {
  const key = draft.key.trim();
  if (!TYPE_KEY_RE.test(key) || existingKeys.includes(key)) return null;
  const name = draft.name.trim();
  if (name.length < 1 || name.length > 200) return null;
  const description = draft.description.trim();
  if (description.length > 2000) return null;
  const tt = [...new Set(draft.trackerTemplates)].filter((k) => k !== '');
  if (tt.length < 1 || tt.length > 30) return null;
  const body: Record<string, unknown> = { key, name, trackerTemplates: tt };
  if (description !== '') body['description'] = description;
  return body;
}

/**
 * Le corps de `PUT /v1/project-templates/:key` (`TemplateUpdateBody`) : nom, description et la liste entière des
 * trackers — la v2 ajoute/retire des gabarits de tracker cochés, sans rééditer un tracker en profondeur.
 * `null` si invalide (nom 1..200, description ≤ 2000, ≤ 30 trackers, clés de tracker distinctes).
 */
export function projectTemplateUpdateBodyOf(
  name: string,
  description: string,
  trackers: TemplateTrackerView[],
): Record<string, unknown> | null {
  const n = name.trim();
  if (n.length < 1 || n.length > 200) return null;
  const d = description.trim();
  if (d.length > 2000) return null;
  if (trackers.length > 30) return null;
  const keys = trackers.map((t) => t.key);
  if (new Set(keys).size !== keys.length) return null;
  return { name: n, ...(d !== '' ? { description: d } : {}), trackers };
}

/** L'aperçu d'impact d'une écriture sur un gabarit de projet (règle de la phase J, côté client). */
export interface ProjectTemplateImpact {
  kind: 'create' | 'update' | 'remove' | 'publish' | 'import';
  key: string;
  name: string;
  builtin: boolean;
  trackersAdded: string[];
  trackersRemoved: string[];
  version: string | null;
  nextVersion: string;
  created: boolean | null;
}

export function projectTemplateImpactOf(
  kind: ProjectTemplateImpact['kind'],
  view: ProjectTemplateView | null,
  draft: { key: string; name: string; trackerTemplates: string[] } | null,
  beforeTrackers: string[] | null,
  afterTrackers: string[] | null,
  importCreated: boolean | null = null,
): ProjectTemplateImpact {
  return {
    kind,
    key: (draft?.key ?? view?.key ?? '').trim(),
    name: (draft?.name ?? view?.name ?? '').trim(),
    builtin: view?.builtin ?? false,
    trackersAdded:
      afterTrackers !== null && beforeTrackers !== null
        ? afterTrackers.filter((k) => !beforeTrackers.includes(k))
        : [],
    trackersRemoved:
      afterTrackers !== null && beforeTrackers !== null
        ? beforeTrackers.filter((k) => !afterTrackers.includes(k))
        : [],
    version: view?.version ?? null,
    nextVersion: nextVersionOf(view?.versions ?? []),
    created: importCreated,
  };
}

/** L'état du gabarit d'un projet (`GET /v1/projects/:p/template`) : version épinglée, montée de version, dérive. */
export interface TemplateStatusView {
  templateKey: string | null;
  version: string | null;
  latest: string | null;
  upgradable: boolean;
  versions: string[];
  driftTotal: number;
  driftTrackersAdded: string[];
  driftDetails: string[];
}

/** Lit `GET /v1/projects/:p/template` ; `null` si illisible. */
export function readTemplateStatus(raw: unknown): TemplateStatusView | null {
  if (!isRecord(raw)) return null;
  const drift = isRecord(raw['drift']) ? raw['drift'] : null;
  const trackers =
    drift && Array.isArray(drift['trackers']) ? drift['trackers'].filter(isRecord) : [];
  const details: string[] = [];
  for (const d of trackers) {
    const key = asString(d['key']);
    if (key === '') continue;
    for (const f of asStringArray(d['fieldsAdded'])) details.push(`${key}.${f}`);
    for (const s of asStringArray(d['statusesAdded'])) details.push(`${key}:${s}`);
    for (const x of asStringArray(d['transitionsAdded'])) details.push(`${key}→${x}`);
  }
  return {
    templateKey: asString(raw['templateKey']) || null,
    version: asString(raw['version']) || null,
    latest: asString(raw['latest']) || null,
    upgradable: asBool(raw['upgradable']),
    versions: asStringArray(raw['versions']),
    driftTotal: drift ? asCount(drift['total'], 1000) : 0,
    driftTrackersAdded: drift ? asStringArray(drift['trackersAdded']) : [],
    driftDetails: details,
  };
}

/** Le rapport d'impact d'une montée de version (`POST …/template/upgrade-preview|upgrade`). */
export interface UpgradeReportView {
  project: string;
  template: string;
  from: string | null;
  to: string;
  changedTrackers: number;
  itemsConcerned: number;
  blockers: string[];
  warnings: string[];
  trackers: Array<{
    key: string;
    action: string;
    fieldsAdded: string[];
    statusesAdded: string[];
    statusesRemoved: Array<{ key: string; items: number }>;
    transitionsAdded: string[];
  }>;
  rulesAdded: string[];
  rulesUpdated: string[];
  rulesRetired: string[];
  phasesAdded: string[];
  phasesRemoved: string[];
}

/** Lit `POST /v1/projects/:p/template/upgrade-preview` (ou `…/upgrade`) ; `null` si illisible. */
export function readUpgradeReport(raw: unknown): UpgradeReportView | null {
  if (!isRecord(raw)) return null;
  const trackers = Array.isArray(raw['trackers']) ? raw['trackers'].filter(isRecord) : [];
  const rules = isRecord(raw['rules']) ? raw['rules'] : null;
  const phases = isRecord(raw['phases']) ? raw['phases'] : null;
  const out: UpgradeReportView = {
    project: asString(raw['project']),
    template: asString(raw['template']),
    from: asString(raw['from']) || null,
    to: asString(raw['to']),
    changedTrackers: trackers.filter((t) => asString(t['action']) !== 'unchanged').length,
    itemsConcerned: asCount(raw['itemsConcerned'], 1_000_000),
    blockers: asStringArray(raw['blockers']),
    warnings: asStringArray(raw['warnings']),
    trackers: trackers.map((t) => ({
      key: asString(t['key']),
      action: asString(t['action']),
      fieldsAdded: asStringArray(t['fieldsAdded']).length
        ? asStringArray(t['fieldsAdded'])
        : Array.isArray(t['fieldsAdded'])
          ? t['fieldsAdded'].filter(isRecord).map((f) => asString(f['key']))
          : [],
      statusesAdded: (Array.isArray(t['statusesAdded'])
        ? t['statusesAdded'].filter(isRecord)
        : []
      ).map((s) => asString(s['key'])),
      statusesRemoved: (Array.isArray(t['statusesRemoved'])
        ? t['statusesRemoved'].filter(isRecord)
        : []
      ).map((s) => ({ key: asString(s['key']), items: asCount(s['items'], 1_000_000) })),
      transitionsAdded: asStringArray(t['transitionsAdded']),
    })),
    rulesAdded: rules ? asStringArray(rules['added']) : [],
    rulesUpdated: rules ? asStringArray(rules['updated']) : [],
    rulesRetired: rules ? asStringArray(rules['retired']) : [],
    phasesAdded: phases ? asStringArray(phases['added']) : [],
    phasesRemoved: phases ? asStringArray(phases['removed']) : [],
  };
  if (out.template === '' || out.to === '') return null;
  return out;
}

// ————————————————————————————————————————————————————————————————————————————
// Types de lien (`/v1/link-types`)

/** Clé de type de lien (`CreateBody.key` de `link-type.controller`). */
export const LINK_TYPE_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

/** Une paire de types de tracker reliés (`LinkPair`). */
export interface LinkPairView {
  from: string;
  to: string;
}

/** Un type de lien de l'organisation (`OrgLinkTypeView`). */
export interface LinkTypeView {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
  hierarchical: boolean;
  propagatesSuspect: boolean;
  ordered: boolean;
  pairs: LinkPairView[];
  builtin: boolean;
  modified: boolean;
}

/** Lit `GET /v1/link-types`. */
export function readLinkTypes(raw: unknown): LinkTypeView[] {
  if (!Array.isArray(raw)) return [];
  const out: LinkTypeView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    const pairs: LinkPairView[] = [];
    if (Array.isArray(row['pairs']))
      for (const p of row['pairs']) {
        if (!isRecord(p)) continue;
        const from = asString(p['from']);
        const to = asString(p['to']);
        if (from !== '' && to !== '') pairs.push({ from, to });
      }
    out.push({
      key,
      outwardLabel: asString(row['outwardLabel']),
      inwardLabel: asString(row['inwardLabel']),
      hierarchical: asBool(row['hierarchical']),
      propagatesSuspect: asBool(row['propagatesSuspect']),
      ordered: asBool(row['ordered']),
      pairs,
      builtin: asBool(row['builtin']),
      modified: asBool(row['modified']),
    });
  }
  return out;
}

/** Le brouillon du formulaire de type de lien. */
export interface LinkTypeDraft {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
  hierarchical: boolean;
  propagatesSuspect: boolean;
  ordered: boolean;
  pairs: LinkPairView[];
}

export const emptyLinkTypeDraft = (): LinkTypeDraft => ({
  key: '',
  outwardLabel: '',
  inwardLabel: '',
  hierarchical: false,
  propagatesSuspect: true,
  ordered: false,
  pairs: [],
});

export const linkTypeDraftOf = (t: LinkTypeView): LinkTypeDraft => ({
  key: t.key,
  outwardLabel: t.outwardLabel,
  inwardLabel: t.inwardLabel,
  hierarchical: t.hierarchical,
  propagatesSuspect: t.propagatesSuspect,
  ordered: t.ordered,
  pairs: t.pairs.map((p) => ({ ...p })),
});

/**
 * Le corps de `POST /v1/link-types` (avec `key`) ou `PUT /v1/link-types/:key` (`LinkTypeInput`) ; `null` si
 * invalide (clé, libellés 1..100, ≤ 100 paires dont les types de tracker suivent `TYPE_KEY`).
 */
export function linkTypeBodyOf(
  draft: LinkTypeDraft,
  isCreate: boolean,
  existingKeys: readonly string[],
): Record<string, unknown> | null {
  const key = draft.key.trim();
  if (isCreate) {
    if (!LINK_TYPE_KEY_RE.test(key) || existingKeys.includes(key)) return null;
  }
  const outwardLabel = draft.outwardLabel.trim();
  const inwardLabel = draft.inwardLabel.trim();
  if (outwardLabel.length < 1 || outwardLabel.length > 100) return null;
  if (inwardLabel.length < 1 || inwardLabel.length > 100) return null;
  if (draft.pairs.length > 100) return null;
  const pairs: LinkPairView[] = [];
  const seen = new Set<string>();
  for (const p of draft.pairs) {
    if (!TYPE_KEY_RE.test(p.from) || !TYPE_KEY_RE.test(p.to)) return null;
    const id = `${p.from}>${p.to}`;
    if (seen.has(id)) return null;
    seen.add(id);
    pairs.push({ from: p.from, to: p.to });
  }
  const body: Record<string, unknown> = {
    outwardLabel,
    inwardLabel,
    hierarchical: draft.hierarchical,
    propagatesSuspect: draft.propagatesSuspect,
    ...(draft.ordered ? { ordered: true } : {}),
    pairs,
  };
  if (isCreate) body['key'] = key;
  return body;
}

/** L'aperçu d'impact d'une écriture sur un type de lien (règle de la phase J, côté client). */
export interface LinkTypeImpact {
  kind: 'create' | 'update' | 'remove';
  key: string;
  outwardLabel: string;
  inwardLabel: string;
  builtin: boolean;
  pairsCount: number;
}

export function linkTypeImpactOf(
  kind: 'create' | 'update' | 'remove',
  draft: LinkTypeDraft,
  existing: LinkTypeView | null,
): LinkTypeImpact {
  return {
    kind,
    key: draft.key.trim(),
    outwardLabel: draft.outwardLabel.trim(),
    inwardLabel: draft.inwardLabel.trim(),
    builtin: existing?.builtin ?? false,
    pairsCount: draft.pairs.length,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Règles de couverture de l'organisation (`/v1/coverage-rules`)

/** Clé de règle (`RuleKey` de `coverage.controller`). */
export const COVERAGE_KEY_RE = /^[a-z][a-z0-9_-]{0,39}$/;
/** Clé de tracker visée (`fromTracker` : `^[A-Z][A-Z0-9]{1,9}$`). */
export const TRACKER_REF_RE = /^[A-Z][A-Z0-9]{1,9}$/;
/** Clé d'état (`statuses`). */
export const STATUS_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

export const COVERAGE_DIRECTIONS = ['in', 'out', 'any'] as const;
export type CoverageDirection = (typeof COVERAGE_DIRECTIONS)[number];
export const isCoverageDirection = (value: unknown): value is CoverageDirection =>
  typeof value === 'string' && (COVERAGE_DIRECTIONS as readonly string[]).includes(value);

/** Une règle de couverture (`CoverageRuleView`). */
export interface CoverageRuleView {
  key: string;
  scope: string;
  name: string;
  fromTracker: string;
  linkType: string;
  direction: string;
  minCount: number;
  statuses: string[];
  threshold: { target: number; warning: number | null };
}

/** Lit `GET /v1/coverage-rules`. */
export function readCoverageRules(raw: unknown): CoverageRuleView[] {
  if (!Array.isArray(raw)) return [];
  const out: CoverageRuleView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    const threshold = isRecord(row['threshold']) ? row['threshold'] : {};
    const target = typeof threshold['target'] === 'number' ? (threshold['target'] as number) : 100;
    const warning =
      typeof threshold['warning'] === 'number' ? (threshold['warning'] as number) : null;
    out.push({
      key,
      scope: asString(row['scope']),
      name: asString(row['name']),
      fromTracker: asString(row['fromTracker']),
      linkType: asString(row['linkType']),
      direction: isCoverageDirection(row['direction']) ? row['direction'] : 'any',
      minCount: asCount(row['minCount'], 100) || 1,
      statuses: asStringArray(row['statuses']),
      threshold: { target, warning },
    });
  }
  return out;
}

/** Le brouillon du formulaire de règle de couverture. */
export interface CoverageRuleDraft {
  key: string;
  name: string;
  fromTracker: string;
  linkType: string;
  direction: string;
  minCount: string;
  statuses: string;
  target: string;
  warning: string;
}

export const emptyCoverageRuleDraft = (): CoverageRuleDraft => ({
  key: '',
  name: '',
  fromTracker: '',
  linkType: '',
  direction: 'any',
  minCount: '1',
  statuses: '',
  target: '100',
  warning: '',
});

export const coverageRuleDraftOf = (r: CoverageRuleView): CoverageRuleDraft => ({
  key: r.key,
  name: r.name,
  fromTracker: r.fromTracker,
  linkType: r.linkType,
  direction: isCoverageDirection(r.direction) ? r.direction : 'any',
  minCount: String(r.minCount),
  statuses: r.statuses.join(', '),
  target: String(r.threshold.target),
  warning: r.threshold.warning === null ? '' : String(r.threshold.warning),
});

const parseStatuses = (text: string): string[] | null => {
  const parts = text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  if (parts.length > 50) return null;
  if (parts.some((s) => !STATUS_KEY_RE.test(s))) return null;
  return [...new Set(parts)];
};

const parsePct = (text: string, allowEmpty: boolean): number | null => {
  const v = text.trim();
  if (v === '') return allowEmpty ? null : null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.trunc(n);
};

/**
 * Le corps de `POST /v1/coverage-rules` (avec `key`) ou `PUT /v1/coverage-rules/:key` (`CoverageRuleInput`) ;
 * `null` si invalide (nom 1..200, tracker `^[A-Z][A-Z0-9]{1,9}$`, type de lien, direction, `minCount` 1..100,
 * ≤ 50 états, `target` 0..100, `warning` ≤ `target` quand saisi — comme l'API).
 */
export function coverageRuleBodyOf(
  draft: CoverageRuleDraft,
  isCreate: boolean,
  existingKeys: readonly string[],
): Record<string, unknown> | null {
  const key = draft.key.trim();
  if (isCreate) {
    if (!COVERAGE_KEY_RE.test(key) || existingKeys.includes(key)) return null;
  }
  const name = draft.name.trim();
  if (name.length < 1 || name.length > 200) return null;
  const fromTracker = draft.fromTracker.trim();
  if (!TRACKER_REF_RE.test(fromTracker)) return null;
  const linkType = draft.linkType.trim();
  if (!LINK_TYPE_KEY_RE.test(linkType)) return null;
  if (!isCoverageDirection(draft.direction)) return null;
  const minCount = Number(draft.minCount.trim());
  if (!Number.isInteger(minCount) || minCount < 1 || minCount > 100) return null;
  const statuses = parseStatuses(draft.statuses);
  if (statuses === null) return null;
  const target = parsePct(draft.target, false);
  if (target === null) return null;
  const warning = parsePct(draft.warning, true);
  if (warning !== null && warning > target) return null;
  const body: Record<string, unknown> = {
    name,
    fromTracker,
    linkType,
    direction: draft.direction,
    minCount,
    statuses,
    threshold: warning === null ? { target } : { target, warning },
  };
  if (isCreate) body['key'] = key;
  return body;
}

/** L'aperçu d'impact d'une écriture sur une règle de couverture (règle de la phase J, côté client). */
export interface CoverageRuleImpact {
  kind: 'create' | 'update' | 'remove';
  key: string;
  name: string;
  fromTracker: string;
  linkType: string;
  minCount: number;
  target: number;
}

export function coverageRuleImpactOf(
  kind: 'create' | 'update' | 'remove',
  draft: CoverageRuleDraft,
): CoverageRuleImpact {
  return {
    kind,
    key: draft.key.trim(),
    name: draft.name.trim(),
    fromTracker: draft.fromTracker.trim(),
    linkType: draft.linkType.trim(),
    minCount: Number(draft.minCount.trim()) || 1,
    target: parsePct(draft.target, false) ?? 100,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Champs partagés de l'organisation (`/v1/shared-fields`)

/** Clé de champ partagé (`shared-field.service.upsert`). */
export const SHARED_FIELD_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

/** Le brouillon du formulaire de champ partagé de l'organisation. */
export interface OrgSharedFieldDraft {
  key: string;
  label: string;
  type: string;
  options: string;
}

export const emptyOrgSharedFieldDraft = (): OrgSharedFieldDraft => ({
  key: '',
  label: '',
  type: 'text',
  options: '',
});
