/**
 * Modèle pur de « Créer un tracker » (Paramètres du projet, section Trackers, lot L74, phase L).
 *
 * Sources (API figée) :
 * - `GET /v1/tracker-templates` (`TrackerTemplate_list`, admin et pm) → `{ key, name, description, tracker }[]`, où
 *   `tracker` a la forme d'un tracker (`TemplateTrackerSchema` : `typeKey`, `fields`, `statuses`, `transitions`, `layout`) ;
 * - `GET /v1/tracker-types` (`TrackerType_list`) → `{ key, name, description, category, baseFields }[]` ;
 * - `POST /v1/projects/:p/trackers` (`Core_createTracker`, admin et pm responsables du projet) : `TrackerBody` =
 *   `{ typeKey?, key, name, description?, fields[], statuses[1..50], transitions[], layout? }`, clé
 *   `^[A-Z][A-Z0-9]{1,9}$`, nom 1 à 200, description 2 000 au plus.
 *
 * Trois départs : un gabarit de tracker (tout est repris), un type de tracker (ses champs de base, rattachement au
 * type, statuts et transitions par défaut) ou un tracker vierge (champ Titre, statuts et transitions par défaut).
 * L'API n'a pas d'opération d'aperçu : l'aperçu d'impact est calculé ici (B-19).
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

export type StatusCategory = 'todo' | 'in_progress' | 'done';
const CATEGORIES: readonly StatusCategory[] = ['todo', 'in_progress', 'done'];

/** Un champ tel que `TrackerBody` l'accepte. */
export interface FieldSpec {
  key: string;
  label: string;
  type: string;
  config?: Record<string, unknown>;
  required?: boolean;
  isContent?: boolean;
  semanticRole?: string;
}

export interface StatusSpec {
  key: string;
  name: string;
  category: StatusCategory;
  color?: string | null;
}

export interface TransitionSpec {
  name: string;
  from: string | null;
  to: string;
  conditions?: unknown[];
  validators?: unknown[];
  postActions?: unknown[];
}

/** Ce qu'un départ apporte au tracker créé. */
export interface TrackerSpec {
  typeKey: string | null;
  description: string;
  fields: FieldSpec[];
  statuses: StatusSpec[];
  transitions: TransitionSpec[];
  layout: Record<string, unknown> | null;
}

// ————————————————————————————————————————————————————————————————————————————
// Lecture

function readField(raw: unknown): FieldSpec | null {
  if (!isRecord(raw)) return null;
  const key = asString(raw['key']);
  const label = asString(raw['label']);
  const type = asString(raw['type']);
  if (key === '' || label === '' || type === '') return null;
  return {
    key,
    label,
    type,
    ...(isRecord(raw['config']) ? { config: raw['config'] } : {}),
    ...(typeof raw['required'] === 'boolean' ? { required: raw['required'] } : {}),
    ...(typeof raw['isContent'] === 'boolean' ? { isContent: raw['isContent'] } : {}),
    ...(typeof raw['semanticRole'] === 'string' ? { semanticRole: raw['semanticRole'] } : {}),
  };
}

function readStatus(raw: unknown): StatusSpec | null {
  if (!isRecord(raw)) return null;
  const key = asString(raw['key']);
  const name = asString(raw['name']);
  const category = raw['category'];
  if (key === '' || name === '' || !CATEGORIES.includes(category as StatusCategory)) return null;
  return {
    key,
    name,
    category: category as StatusCategory,
    ...(typeof raw['color'] === 'string' || raw['color'] === null
      ? { color: raw['color'] as string | null }
      : {}),
  };
}

function readTransition(raw: unknown): TransitionSpec | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw['name']);
  const to = asString(raw['to']);
  const from = raw['from'] === null ? null : asString(raw['from']);
  if (name === '' || to === '' || from === '') return null;
  return {
    name,
    from,
    to,
    ...(Array.isArray(raw['conditions']) ? { conditions: raw['conditions'] } : {}),
    ...(Array.isArray(raw['validators']) ? { validators: raw['validators'] } : {}),
    ...(Array.isArray(raw['postActions']) ? { postActions: raw['postActions'] } : {}),
  };
}

const listOf = <T>(raw: unknown, read: (x: unknown) => T | null): T[] =>
  Array.isArray(raw) ? raw.map(read).filter((x): x is T => x !== null) : [];

/** Un gabarit de tracker proposé au départ. */
export interface TrackerTemplateChoice {
  key: string;
  name: string;
  description: string;
  spec: TrackerSpec;
}

/** Lit `GET /v1/tracker-templates` ; un gabarit sans statut lisible est écarté (l'API en exige un). */
export function readTrackerTemplateChoices(raw: unknown): TrackerTemplateChoice[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerTemplateChoice[] = [];
  for (const row of raw) {
    if (!isRecord(row) || !isRecord(row['tracker'])) continue;
    const key = asString(row['key']);
    const tracker = row['tracker'];
    const statuses = listOf(tracker['statuses'], readStatus);
    if (key === '' || statuses.length === 0) continue;
    const keys = new Set(statuses.map((s) => s.key));
    out.push({
      key,
      name: asString(row['name']) || key,
      description: asString(row['description']),
      spec: {
        typeKey: asString(tracker['typeKey']) || null,
        description: asString(tracker['description']),
        fields: listOf(tracker['fields'], readField),
        statuses,
        // une transition vers un statut absent serait refusée : elle est écartée
        transitions: listOf(tracker['transitions'], readTransition).filter(
          (t) => keys.has(t.to) && (t.from === null || keys.has(t.from)),
        ),
        layout: isRecord(tracker['layout']) ? tracker['layout'] : null,
      },
    });
  }
  return out;
}

/** Un type de tracker proposé au départ. */
export interface TrackerTypeChoice {
  key: string;
  name: string;
  description: string;
  baseFields: FieldSpec[];
}

/** Lit `GET /v1/tracker-types`. */
export function readTrackerTypeChoices(raw: unknown): TrackerTypeChoice[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerTypeChoice[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    out.push({
      key,
      name: asString(row['name']) || key,
      description: asString(row['description']),
      baseFields: listOf(row['baseFields'], readField),
    });
  }
  return out;
}

// ————————————————————————————————————————————————————————————————————————————
// Départs

/** Les libellés des statuts, transitions et du champ Titre créés par défaut, dans la langue de l'interface. */
export interface DefaultNames {
  title: string;
  open: string;
  inProgress: string;
  done: string;
  start: string;
  finish: string;
  reopen: string;
}

/** Statuts et transitions par défaut : À faire → En cours → Terminé, et « Rouvrir » depuis tout statut. */
function defaultWorkflow(n: DefaultNames): Pick<TrackerSpec, 'statuses' | 'transitions'> {
  return {
    statuses: [
      { key: 'open', name: n.open, category: 'todo' },
      { key: 'in_progress', name: n.inProgress, category: 'in_progress' },
      { key: 'done', name: n.done, category: 'done' },
    ],
    transitions: [
      { name: n.start, from: 'open', to: 'in_progress' },
      { name: n.finish, from: 'in_progress', to: 'done' },
      { name: n.reopen, from: null, to: 'open' },
    ],
  };
}

const titleField = (n: DefaultNames): FieldSpec => ({
  key: 'title',
  label: n.title,
  type: 'text',
  required: true,
  semanticRole: 'title',
});

/** Le départ choisi : `''` (vierge), `template:<clé>` ou `type:<clé>`. */
export type Origin = string;

export interface OriginCatalog {
  templates: readonly TrackerTemplateChoice[];
  types: readonly TrackerTypeChoice[];
}

/** Ce que le départ apporte ; `null` si le départ n'est pas dans le catalogue. */
export function specOf(
  origin: Origin,
  catalog: OriginCatalog,
  names: DefaultNames,
): TrackerSpec | null {
  if (origin === '')
    return {
      typeKey: null,
      description: '',
      fields: [titleField(names)],
      layout: null,
      ...defaultWorkflow(names),
    };
  if (origin.startsWith('template:')) {
    const key = origin.slice('template:'.length);
    return catalog.templates.find((t) => t.key === key)?.spec ?? null;
  }
  if (origin.startsWith('type:')) {
    const key = origin.slice('type:'.length);
    const type = catalog.types.find((t) => t.key === key);
    if (!type) return null;
    const fields = type.baseFields.some((f) => f.key === 'title')
      ? type.baseFields
      : [titleField(names), ...type.baseFields];
    return { typeKey: type.key, description: '', fields, layout: null, ...defaultWorkflow(names) };
  }
  return null;
}

// ————————————————————————————————————————————————————————————————————————————
// Formulaire et corps

export const TRACKER_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;
export const TRACKER_NAME_MAX = 200;
export const TRACKER_DESCRIPTION_MAX = 2000;

export interface TrackerDraft {
  origin: Origin;
  key: string;
  name: string;
  description: string;
}

export const EMPTY_TRACKER_DRAFT: TrackerDraft = { origin: '', key: '', name: '', description: '' };

export type TrackerProblem = 'origin' | 'key' | 'keyTaken' | 'name' | 'description';

/** La clé saisie, normalisée : espaces retirés, majuscules. */
export const normalizeTrackerKey = (key: string): string => key.replace(/\s+/g, '').toUpperCase();

export function trackerProblems(
  draft: TrackerDraft,
  existingKeys: ReadonlySet<string>,
  catalog: OriginCatalog,
  names: DefaultNames,
): TrackerProblem[] {
  const problems: TrackerProblem[] = [];
  if (specOf(draft.origin, catalog, names) === null) problems.push('origin');
  const key = normalizeTrackerKey(draft.key);
  if (!TRACKER_KEY_RE.test(key)) problems.push('key');
  else if (existingKeys.has(key)) problems.push('keyTaken');
  const name = draft.name.trim();
  if (name === '' || name.length > TRACKER_NAME_MAX) problems.push('name');
  if (draft.description.length > TRACKER_DESCRIPTION_MAX) problems.push('description');
  return problems;
}

export interface TrackerBody {
  typeKey?: string;
  key: string;
  name: string;
  description?: string;
  fields: FieldSpec[];
  statuses: StatusSpec[];
  transitions: TransitionSpec[];
  layout?: Record<string, unknown>;
}

/** Le corps de `POST /v1/projects/:p/trackers` ; `null` tant que le formulaire a un problème. */
export function trackerBodyOf(
  draft: TrackerDraft,
  existingKeys: ReadonlySet<string>,
  catalog: OriginCatalog,
  names: DefaultNames,
): TrackerBody | null {
  if (trackerProblems(draft, existingKeys, catalog, names).length > 0) return null;
  const spec = specOf(draft.origin, catalog, names);
  if (spec === null) return null;
  const description = draft.description.trim();
  return {
    ...(spec.typeKey !== null ? { typeKey: spec.typeKey } : {}),
    key: normalizeTrackerKey(draft.key),
    name: draft.name.trim(),
    ...(description !== '' ? { description } : {}),
    fields: spec.fields,
    statuses: spec.statuses,
    transitions: spec.transitions,
    ...(spec.layout !== null ? { layout: spec.layout } : {}),
  };
}

/** L'aperçu de la création, calculé côté client. */
export interface TrackerImpact {
  key: string;
  name: string;
  typeKey: string | null;
  fields: string[];
  statuses: { name: string; category: StatusCategory }[];
  transitions: number;
  layout: boolean;
}

export function trackerImpactOf(
  draft: TrackerDraft,
  existingKeys: ReadonlySet<string>,
  catalog: OriginCatalog,
  names: DefaultNames,
): TrackerImpact | null {
  const body = trackerBodyOf(draft, existingKeys, catalog, names);
  if (body === null) return null;
  return {
    key: body.key,
    name: body.name,
    typeKey: body.typeKey ?? null,
    fields: body.fields.map((f) => f.label),
    statuses: body.statuses.map((s) => ({ name: s.name, category: s.category })),
    transitions: body.transitions.length,
    layout: body.layout !== undefined,
  };
}
