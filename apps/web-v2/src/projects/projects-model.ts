/**
 * Modèle pur de l'écran Projets (`/projets`, lot L73, phase L) : la liste des projets visibles et la création d'un
 * projet depuis un gabarit.
 *
 * Sources (API figée) :
 * - `GET /v1/projects` (`Core_listProjects`) → `{ key, name }[]`, les projets que la personne peut voir ;
 * - `GET /v1/project-templates` (`Template_list`, administrateur) → `TemplateView[]`, dont la normative porte les
 *   catégories de criticité (`normative.criticality.categories`) ;
 * - `POST /v1/projects` (`Core_createProject`, administrateur) : `ProjectBody` = `{ key, name, template?,
 *   templateVersion?, criticality? }` ; clé `^[A-Z][A-Z0-9]{1,9}$`, nom de 1 à 200 caractères, version
 *   `^[0-9]+(\.[0-9]+)?$`, criticité parmi les catégories du gabarit retenu (sinon 422).
 *
 * L'API n'a pas d'opération d'aperçu pour la création d'un projet : l'aperçu d'impact est calculé ici, depuis la
 * liste des gabarits (règle de la phase J reconduite en phase L, B-19).
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];

// ————————————————————————————————————————————————————————————————————————————
// Liste

/** Un projet visible (`GET /v1/projects`). */
export interface ProjectRow {
  key: string;
  name: string;
}

/** Lit `GET /v1/projects` : lignes sans clé écartées, doublons fusionnés, tri par clé. */
export function readProjects(raw: unknown): ProjectRow[] {
  if (!Array.isArray(raw)) return [];
  const byKey = new Map<string, ProjectRow>();
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '' || byKey.has(key)) continue;
    byKey.set(key, { key, name: asString(row['name']) || key });
  }
  return [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Forme de comparaison : minuscules, sans accents, espaces réduits. */
const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Les projets dont la clé ou le nom contient le texte saisi (casse et accents ignorés) ; texte vide = tous. */
export function filterProjects(rows: readonly ProjectRow[], query: string): ProjectRow[] {
  const q = fold(query);
  if (q === '') return [...rows];
  return rows.filter((row) => fold(row.key).includes(q) || fold(row.name).includes(q));
}

// ————————————————————————————————————————————————————————————————————————————
// Gabarits proposés à la création

/** Une catégorie de criticité d'un gabarit (`normative.criticality.categories`). */
export interface CriticalityCategory {
  key: string;
  name: string;
}

/** Ce que la création d'un projet lit d'un gabarit (`TemplateView`). */
export interface CreationTemplate {
  key: string;
  name: string;
  description: string;
  status: 'draft' | 'published';
  /** La dernière version publiée, `null` si le gabarit n'a jamais été publié. */
  version: string | null;
  versions: string[];
  /** Clés des trackers que le gabarit déclare lui-même (sans ceux d'un gabarit parent). */
  trackers: string[];
  parent: string | null;
  criticalityLabel: string;
  categories: CriticalityCategory[];
}

/** Lit `GET /v1/project-templates` ; un gabarit illisible est écarté. */
export function readCreationTemplates(raw: unknown): CreationTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: CreationTemplate[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    const normative = isRecord(row['normative']) ? row['normative'] : {};
    const criticality = isRecord(normative['criticality']) ? normative['criticality'] : {};
    const categories: CriticalityCategory[] = Array.isArray(criticality['categories'])
      ? criticality['categories'].flatMap((c) => {
          if (!isRecord(c)) return [];
          const k = asString(c['key']);
          return k === '' ? [] : [{ key: k, name: asString(c['name']) || k }];
        })
      : [];
    const trackers = Array.isArray(row['trackers'])
      ? row['trackers'].flatMap((t) => {
          const k = isRecord(t) ? asString(t['key']) : '';
          return k === '' ? [] : [k];
        })
      : [];
    out.push({
      key,
      name: asString(row['name']) || key,
      description: asString(row['description']),
      status: row['status'] === 'published' ? 'published' : 'draft',
      version: asString(row['version']) || null,
      versions: asStringArray(row['versions']),
      trackers,
      parent: isRecord(row['parent']) ? asString(row['parent']['key']) || null : null,
      criticalityLabel: asString(criticality['label']),
      categories,
    });
  }
  return out;
}

// ————————————————————————————————————————————————————————————————————————————
// Création

/** La clé d'un projet (`KeySchema` de l'API). */
export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;
/** Une version de gabarit (`VERSION` de l'API). */
const VERSION_RE = /^[0-9]+(\.[0-9]+)?$/;
export const PROJECT_NAME_MAX = 200;

/** Le formulaire « Créer un projet » ; chaîne vide = non renseigné. */
export interface ProjectDraft {
  key: string;
  name: string;
  /** Clé du gabarit ; vide = projet vide, sans gabarit. */
  template: string;
  /** Version publiée retenue ; vide = la dernière publiée (ou la définition courante d'un gabarit jamais publié). */
  version: string;
  criticality: string;
}

export const EMPTY_PROJECT_DRAFT: ProjectDraft = {
  key: '',
  name: '',
  template: '',
  version: '',
  criticality: '',
};

/** Ce qui manque ou ne va pas dans le formulaire, dans l'ordre des champs. */
export type DraftProblem = 'key' | 'keyTaken' | 'name' | 'template' | 'version' | 'criticality';

/** La clé saisie, normalisée : espaces retirés, majuscules. */
export const normalizeKey = (key: string): string => key.replace(/\s+/g, '').toUpperCase();

/** Les problèmes du formulaire ; liste vide = le corps est prêt. */
export function draftProblems(
  draft: ProjectDraft,
  existingKeys: ReadonlySet<string>,
  templates: readonly CreationTemplate[],
): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const key = normalizeKey(draft.key);
  if (!PROJECT_KEY_RE.test(key)) problems.push('key');
  else if (existingKeys.has(key)) problems.push('keyTaken');
  const name = draft.name.trim();
  if (name === '' || name.length > PROJECT_NAME_MAX) problems.push('name');
  const template = draft.template === '' ? null : templates.find((t) => t.key === draft.template);
  if (template === undefined) problems.push('template');
  if (draft.version !== '') {
    if (!VERSION_RE.test(draft.version) || !template || !template.versions.includes(draft.version))
      problems.push('version');
  }
  if (draft.criticality !== '') {
    if (!template || !template.categories.some((c) => c.key === draft.criticality))
      problems.push('criticality');
  }
  return problems;
}

/** Le corps de `POST /v1/projects` ; `null` tant que le formulaire a un problème. */
export function projectBodyOf(
  draft: ProjectDraft,
  existingKeys: ReadonlySet<string>,
  templates: readonly CreationTemplate[],
): {
  key: string;
  name: string;
  template?: string;
  templateVersion?: string;
  criticality?: string;
} | null {
  if (draftProblems(draft, existingKeys, templates).length > 0) return null;
  return {
    key: normalizeKey(draft.key),
    name: draft.name.trim(),
    ...(draft.template !== '' ? { template: draft.template } : {}),
    ...(draft.template !== '' && draft.version !== '' ? { templateVersion: draft.version } : {}),
    ...(draft.template !== '' && draft.criticality !== ''
      ? { criticality: draft.criticality }
      : {}),
  };
}

/** L'aperçu d'impact de la création, calculé côté client. */
export interface CreationImpact {
  key: string;
  name: string;
  template: { key: string; name: string } | null;
  /**
   * La version appliquée : celle choisie, sinon la dernière publiée ; `null` pour la définition courante d'un gabarit
   * jamais publié (ou sans gabarit).
   */
  version: string | null;
  /** Les trackers créés que le gabarit déclare lui-même. */
  trackers: string[];
  /** Le gabarit dérive d'un parent : ses trackers s'ajoutent à la liste. */
  parent: string | null;
  criticality: CriticalityCategory | null;
}

/** L'aperçu de la création ; `null` tant que le formulaire a un problème. */
export function creationImpactOf(
  draft: ProjectDraft,
  existingKeys: ReadonlySet<string>,
  templates: readonly CreationTemplate[],
): CreationImpact | null {
  const body = projectBodyOf(draft, existingKeys, templates);
  if (body === null) return null;
  const template = body.template ? (templates.find((t) => t.key === body.template) ?? null) : null;
  return {
    key: body.key,
    name: body.name,
    template: template ? { key: template.key, name: template.name } : null,
    version: template ? (body.templateVersion ?? template.version) : null,
    trackers: template ? template.trackers : [],
    parent: template ? template.parent : null,
    criticality:
      template && body.criticality
        ? (template.categories.find((c) => c.key === body.criticality) ?? null)
        : null,
  };
}

/** Ce que rend `POST /v1/projects` : `{ key, name, trackers, templateVersion }`. */
export interface CreatedProject {
  key: string;
  name: string;
  trackers: string[];
  templateVersion: string | null;
}

/** Lit la réponse de `POST /v1/projects` ; repli sur le corps envoyé si elle est illisible. */
export function readCreatedProject(
  raw: unknown,
  sent: { key: string; name: string },
): CreatedProject {
  if (!isRecord(raw))
    return { key: sent.key, name: sent.name, trackers: [], templateVersion: null };
  return {
    key: asString(raw['key']) || sent.key,
    name: asString(raw['name']) || sent.name,
    trackers: asStringArray(raw['trackers']),
    templateVersion: asString(raw['templateVersion']) || null,
  };
}
