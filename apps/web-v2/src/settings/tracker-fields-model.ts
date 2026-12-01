import { PROJECT_ROLES, type Role } from '../shell/roles';

/**
 * Le modèle de l'écran Paramètres du tracker (`/p/:p/parametres/trackers/:tracker`, lot L63, phase J) et de la
 * section Champs partagés du projet (`/p/:p/parametres/champs-partages`) : fonctions pures, sans rendu ni appel
 * d'API.
 *
 * Contrat de l'API figée (tags Core et SharedField) :
 * - `GET /v1/projects/{project}/trackers/{tracker}` → définition du tracker, dont `fields[]` (`Field`) ;
 * - `GET /v1/projects/{project}/trackers` → liste des trackers, avec le compte de tickets (`artifacts`) ;
 * - `GET /v1/projects/{project}/trackers/{tracker}/admins` → administrateurs délégués du tracker ;
 * - `GET /v1/projects/{project}/trackers/{tracker}/fields/{field}/impact` → aperçu d'impact de l'API
 *   (`{ artifacts, withValue, withoutValue, isTitle, canRemoveWithoutPurge, canBecomeRequired }`), réservée à
 *   `athena-admin` ;
 * - `POST /v1/projects/{project}/trackers/{tracker}/fields` (`AddFieldBody`) → `{ added }` ;
 * - `PATCH …/fields/{field}` (`UpdateFieldBody`) → 204 ; la clé et le type sont immuables ;
 * - `DELETE …/fields/{field}?purge=true` → 204 ;
 * - `GET /v1/field-types` → noms des types de champ (natifs et plugins) ;
 * - `GET /v1/projects/{project}/shared-fields` → bibliothèque de champs partagés (organisation + projet, le projet
 *   masque l'organisation de même clé) ;
 * - `PUT/DELETE /v1/projects/{project}/shared-fields/{key}` (`SharedFieldInput` : `{ label, type, config }`),
 *   réservés à admin/pm responsable du projet.
 *
 * Règle de la phase J : toute modification de configuration affiche un aperçu d'impact **avant** validation. Pour
 * les champs, l'aperçu de l'API (`Core_fieldImpact`) n'est lisible que par `athena-admin` : quand l'acteur n'est pas
 * administrateur, et pour toute écriture sans opération d'aperçu (ajout d'un champ, champs partagés), l'aperçu est
 * calculé ici depuis les lectures (`clientImpactOf`, `diffFieldPatch`, `diffSharedField`) — B-19, comme en L62 (D-57).
 */

// ————————————————————————————————————————————————————————————————————————————
// Sections de l'écran Paramètres du tracker (`urls.md`, « Sections des écrans »)

export type TrackerSectionId =
  | 'general'
  | 'champs'
  | 'statuts'
  | 'workflow'
  | 'disposition'
  | 'administrateurs'
  | 'approbation';

export interface TrackerSection {
  id: TrackerSectionId;
  /** Livrée (L63 : Champs ; L64 : Général, Statuts, Workflow, Disposition, Administrateurs ; Approbation reste en note). */
  delivered: boolean;
  /** Rôles qui ouvrent la section (`urls.md`) : tous les rôles du projet. */
  readRoles: readonly Role[];
}

export const TRACKER_SECTIONS: readonly TrackerSection[] = [
  { id: 'general', delivered: true, readRoles: PROJECT_ROLES },
  { id: 'champs', delivered: true, readRoles: PROJECT_ROLES },
  { id: 'statuts', delivered: true, readRoles: PROJECT_ROLES },
  { id: 'workflow', delivered: true, readRoles: PROJECT_ROLES },
  { id: 'disposition', delivered: true, readRoles: PROJECT_ROLES },
  { id: 'administrateurs', delivered: true, readRoles: PROJECT_ROLES },
  { id: 'approbation', delivered: false, readRoles: PROJECT_ROLES },
];

/** La section Champs est la section livrée : c'est l'onglet par défaut quand l'adresse ne dit rien. */
export const TRACKER_DEFAULT_SECTION: TrackerSectionId = 'champs';

export function trackerSectionOf(search: string): TrackerSectionId {
  const value = new URLSearchParams(search).get('onglet');
  return (TRACKER_SECTIONS as readonly TrackerSection[]).some((s) => s.id === value)
    ? (value as TrackerSectionId)
    : TRACKER_DEFAULT_SECTION;
}

// ————————————————————————————————————————————————————————————————————————————
// Champs du tracker (tag Core, `Field` de la définition)

/** Clé de champ (`addField` : minuscules, chiffres, tiret bas). */
export const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/;

/** Bornes reprises des schémas zod de l'API (`AddFieldBody`, `UpdateFieldBody`, `SharedFieldInput`). */
export const LABEL_MIN = 1;
export const LABEL_MAX = 100;
export const TYPE_MAX = 40;
export const FROM_SHARED_MAX = 40;
export const ROLES_MIN = 1;
export const ROLES_MAX = 20;
export const ROLE_MAX = 60;

/** Un champ de la définition du tracker, tel que lu (`Field`). */
export interface TrackerField {
  key: string;
  label: string;
  type: string;
  config: Record<string, unknown>;
  required: boolean;
  isContent: boolean;
  semanticRole: string | null;
  readRoles: string[] | null;
  writeRoles: string[] | null;
}

/** Lit défensivement le tableau `fields` de la définition du tracker. */
export function readFields(raw: unknown): TrackerField[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerField[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const key = typeof r['key'] === 'string' ? r['key'] : '';
    if (key === '') continue;
    const roles = (v: unknown): string[] | null =>
      Array.isArray(v) && v.every((x) => typeof x === 'string') && v.length > 0
        ? (v as string[])
        : null;
    out.push({
      key,
      label: typeof r['label'] === 'string' ? r['label'] : key,
      type: typeof r['type'] === 'string' ? r['type'] : '',
      config:
        r['config'] && typeof r['config'] === 'object'
          ? (r['config'] as Record<string, unknown>)
          : {},
      required: r['required'] === true,
      isContent: r['isContent'] !== false,
      semanticRole: typeof r['semanticRole'] === 'string' ? r['semanticRole'] : null,
      readRoles: roles(r['readRoles']),
      writeRoles: roles(r['writeRoles']),
    });
  }
  return out;
}

/** Un type de champ proposé (`GET /v1/field-types`) ; un type de liste exige des valeurs (`config.options`). */
export const LIST_TYPES = ['select', 'multiselect'] as const;
export const isListType = (type: string): boolean =>
  (LIST_TYPES as readonly string[]).includes(type);

/** Parse un texte de rôles (séparés par virgule, point-virgule ou espace) ; `null` si la liste est invalide. */
export function rolesListOf(text: string): string[] | null {
  const parts = text
    .split(/[,\s;]+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
  if (parts.length < ROLES_MIN && text.trim() !== '' && parts.length === 0) return null;
  if (parts.length > ROLES_MAX) return null;
  if (parts.some((p) => p.length > ROLE_MAX)) return null;
  return [...new Set(parts)];
}

/** Parse un texte de valeurs de liste (séparées par virgule) pour `config.options`. */
export function optionsListOf(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s !== ''),
    ),
  ];
}

export interface AddFieldForm {
  key: string;
  label: string;
  type: string;
  fromShared: string;
  options: string;
  required: boolean;
  isContent: boolean;
  readRoles: string;
  writeRoles: string;
}

export const EMPTY_ADD_FIELD: AddFieldForm = {
  key: '',
  label: '',
  type: 'text',
  fromShared: '',
  options: '',
  required: false,
  isContent: true,
  readRoles: '',
  writeRoles: '',
};

/**
 * Le corps de `POST …/fields` (`AddFieldBody`) ; `null` si le formulaire est invalide. Depuis un champ partagé
 * (`fromShared`), le libellé et le type peuvent être laissés à l'API (ils sont copiés de la bibliothèque).
 */
export function addFieldBodyOf(
  form: AddFieldForm,
  knownTypes: readonly string[],
  existingKeys: readonly string[],
): Record<string, unknown> | null {
  const key = form.key.trim();
  if (!FIELD_KEY.test(key)) return null;
  if (existingKeys.includes(key)) return null;
  const fromShared = form.fromShared.trim();
  if (fromShared !== '' && fromShared.length > FROM_SHARED_MAX) return null;
  const label = form.label.trim();
  const type = form.type.trim();
  if (fromShared === '') {
    if (label.length < LABEL_MIN || label.length > LABEL_MAX) return null;
    if (!knownTypes.includes(type)) return null;
  } else {
    if (label !== '' && label.length > LABEL_MAX) return null;
    if (type !== '' && !knownTypes.includes(type)) return null;
  }
  const readRoles = form.readRoles.trim() === '' ? undefined : rolesListOf(form.readRoles);
  const writeRoles = form.writeRoles.trim() === '' ? undefined : rolesListOf(form.writeRoles);
  if (readRoles === null || writeRoles === null) return null;
  const options = optionsListOf(form.options);
  const config =
    isListType(type) || (fromShared !== '' && options.length > 0)
      ? { ...(options.length > 0 ? { options } : {}) }
      : {};
  const body: Record<string, unknown> = { key, required: form.required, isContent: form.isContent };
  if (label !== '') body['label'] = label;
  if (type !== '') body['type'] = type;
  if (fromShared !== '') body['fromShared'] = fromShared;
  if (Object.keys(config).length > 0) body['config'] = config;
  if (readRoles !== undefined) body['readRoles'] = readRoles;
  if (writeRoles !== undefined) body['writeRoles'] = writeRoles;
  return body;
}

export interface UpdateFieldForm {
  label: string;
  required: boolean;
  isContent: boolean;
  readRoles: string;
  writeRoles: string;
}

/**
 * Le corps de `PATCH …/fields/{field}` (`UpdateFieldBody`) ; `null` si invalide. Une liste de rôles vide vaut
 * `null` (retirer la restriction : tous les rôles) ; la clé et le type ne sont pas modifiables.
 */
export function updateFieldBodyOf(form: UpdateFieldForm): Record<string, unknown> | null {
  const label = form.label.trim();
  if (label.length < LABEL_MIN || label.length > LABEL_MAX) return null;
  const readRoles = form.readRoles.trim() === '' ? null : rolesListOf(form.readRoles);
  const writeRoles = form.writeRoles.trim() === '' ? null : rolesListOf(form.writeRoles);
  if (readRoles === null && form.readRoles.trim() !== '') return null;
  if (writeRoles === null && form.writeRoles.trim() !== '') return null;
  return {
    label,
    required: form.required,
    isContent: form.isContent,
    readRoles,
    writeRoles,
  };
}

/** Les changements d'une modification de champ, pour l'aperçu d'impact (avant → après). */
export interface FieldPatchDiff {
  label: { from: string; to: string } | null;
  required: { from: boolean; to: boolean } | null;
  isContent: { from: boolean; to: boolean } | null;
  readRoles: { from: string[] | null; to: string[] | null } | null;
  writeRoles: { from: string[] | null; to: string[] | null } | null;
}

export function diffFieldPatch(before: TrackerField, form: UpdateFieldForm): FieldPatchDiff {
  const changed = <T>(from: T, to: T): { from: T; to: T } | null =>
    JSON.stringify(from) === JSON.stringify(to) ? null : { from, to };
  return {
    label: changed(before.label, form.label.trim()),
    required: changed(before.required, form.required),
    isContent: changed(before.isContent, form.isContent),
    readRoles: changed(
      before.readRoles,
      form.readRoles.trim() === '' ? null : rolesListOf(form.readRoles),
    ),
    writeRoles: changed(
      before.writeRoles,
      form.writeRoles.trim() === '' ? null : rolesListOf(form.writeRoles),
    ),
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Aperçu d'impact (règle de la phase J)

/** L'aperçu d'impact de l'API (`GET …/fields/{field}/impact`). */
export interface FieldImpactView {
  /** Nombre de tickets du tracker. */
  artifacts: number;
  /** Tickets qui ont une valeur pour le champ. */
  withValue: number;
  /** Tickets sans valeur pour le champ. */
  withoutValue: number;
  /** Le champ porte le rôle sémantique « titre » : il ne peut pas être supprimé. */
  isTitle: boolean;
  canRemoveWithoutPurge: boolean;
  canBecomeRequired: boolean;
}

/** Lit la réponse de `Core_fieldImpact` (défensif) ; `null` si illisible. */
export function readFieldImpact(raw: unknown): FieldImpactView | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : 0;
  const artifacts = num(r['artifacts']);
  const withValue = num(r['withValue']);
  return {
    artifacts,
    withValue,
    withoutValue: Math.max(0, artifacts - withValue),
    isTitle: r['isTitle'] === true,
    canRemoveWithoutPurge: r['canRemoveWithoutPurge'] === true,
    canBecomeRequired: r['canBecomeRequired'] === true,
  };
}

/**
 * L'aperçu d'impact calculé côté client (B-19) quand l'opération de l'API n'est pas lisible (réservée à
 * `athena-admin`) : le compte de tickets vient de la liste des trackers (`artifacts`), la valeur par ticket n'est
 * pas lisible sans l'opération d'aperçu — le texte dit alors ce que le serveur vérifiera.
 */
export function clientImpactOf(field: TrackerField, artifacts: number): FieldImpactView {
  return {
    artifacts,
    withValue: -1,
    withoutValue: -1,
    isTitle: field.semanticRole === 'title',
    canRemoveWithoutPurge: false,
    canBecomeRequired: false,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Administrateurs délégués du tracker et droit d'écrire

/** Un administrateur délégué du tracker (`GET …/admins`). */
export interface TrackerAdminView {
  subject: string;
  name: string | null;
  /** Date de la délégation (`grantedAt`), telle que l'API la rend. */
  grantedAt: string | null;
}

export function readTrackerAdmins(raw: unknown): TrackerAdminView[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerAdminView[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const subject = typeof r['subject'] === 'string' ? r['subject'] : '';
    if (subject === '') continue;
    out.push({
      subject,
      name: typeof r['name'] === 'string' ? r['name'] : null,
      grantedAt: typeof r['grantedAt'] === 'string' ? r['grantedAt'] : null,
    });
  }
  return out;
}

/**
 * « Administrateur du tracker » (`urls.md`) : administrateur, responsable du projet, ou administrateur délégué du
 * tracker — ce que le serveur vérifie (`requireTrackerAdmin`).
 */
export function canWriteTrackerOf(
  projectManager: boolean,
  admins: readonly TrackerAdminView[],
  me: string,
): boolean {
  return projectManager || admins.some((a) => a.subject === me);
}

// ————————————————————————————————————————————————————————————————————————————
// Champs partagés du projet (tag SharedField)

export interface SharedFieldView {
  key: string;
  label: string;
  type: string;
  config: Record<string, unknown>;
  /** « organization » : bibliothèque de l'organisation (lue ici, écrite dans l'Administration) ; « project » : celle du projet. */
  scope: 'organization' | 'project';
}

/** Lit `GET /v1/projects/{project}/shared-fields` (défensif). */
export function readSharedFields(raw: unknown): SharedFieldView[] {
  if (!Array.isArray(raw)) return [];
  const out: SharedFieldView[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const key = typeof r['key'] === 'string' ? r['key'] : '';
    if (key === '') continue;
    out.push({
      key,
      label: typeof r['label'] === 'string' ? r['label'] : key,
      type: typeof r['type'] === 'string' ? r['type'] : '',
      config:
        r['config'] && typeof r['config'] === 'object'
          ? (r['config'] as Record<string, unknown>)
          : {},
      scope: r['scope'] === 'organization' || r['org'] === true ? 'organization' : 'project',
    });
  }
  return out;
}

export interface SharedFieldForm {
  label: string;
  type: string;
  options: string;
}

/** Le corps de `PUT …/shared-fields/{key}` (`SharedFieldInput`) ; `null` si invalide. */
export function sharedFieldBodyOf(
  form: SharedFieldForm,
  knownTypes: readonly string[],
): { label: string; type: string; config: Record<string, unknown> } | null {
  const label = form.label.trim();
  const type = form.type.trim();
  if (label.length < LABEL_MIN || label.length > LABEL_MAX) return null;
  if (type.length < LABEL_MIN || type.length > TYPE_MAX || !knownTypes.includes(type)) return null;
  const options = optionsListOf(form.options);
  const config = isListType(type) && options.length > 0 ? { options } : {};
  return { label, type, config };
}

/** Les changements d'un champ partagé, pour l'aperçu d'impact (avant → après). */
export function diffSharedField(
  before: SharedFieldView | null,
  form: SharedFieldForm,
  key: string,
): {
  key: string;
  label: { from: string; to: string } | null;
  type: { from: string; to: string } | null;
} {
  return {
    key,
    label:
      before !== null && before.label === form.label.trim()
        ? null
        : { from: before?.label ?? '', to: form.label.trim() },
    type:
      before !== null && before.type === form.type.trim()
        ? null
        : { from: before?.type ?? '', to: form.type.trim() },
  };
}

/** Lit `GET /v1/field-types` : les noms des types de champ, triés. */
export function readFieldTypes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((t): t is string => typeof t === 'string').sort();
}
