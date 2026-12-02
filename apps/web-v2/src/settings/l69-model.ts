/**
 * Le modèle des deux livrables de L69 (phase J, dernier lot) dans les Paramètres du projet : la source entrante
 * de la section Intégrations (`POST /v1/projects/:p/inbound-sources`, `/p/:p/parametres/integrations`) et la
 * section Import Jira/Tuleap avec son rapport (`POST /v1/projects/:p/import`, `/p/:p/parametres/import`).
 * Fonctions pures, sans rendu ni appel d'API ; les lectures sont défensives et les validations reprennent les
 * schémas zod de l'API figée.
 *
 * Contrat de l'API (écritures réservées à `athena-admin` côté serveur ; la section Import n'est ouverte qu'à
 * `admin` dans le contrat `urls.md`) :
 * - source entrante : `POST /v1/projects/:p/inbound-sources` (`{ name, mapping }`) → `{ secret, path }` ; le
 *   secret et l'adresse d'appel (`/hooks/in/source/{org}/{project}/{name}`) ne sont renvoyés qu'une seule fois.
 *   Le mappage est l'union discriminée de `MappingSchema` : `create` (tracker + valeurs), `comment`,
 *   `transition`, `update` (clé + valeurs) ; une valeur est une chaîne (pointeur `$.a.b` ou gabarit
 *   `« Texte {{$.a.b}} »`), un nombre, un booléen ou `{ from, map?, default? }` ;
 * - Import de données : `POST /v1/projects/:p/import` (schéma `ImportDataBody` : `source` = `jira` (CSV) ou
 *   `tuleap` (JSON), `content`, `config`, `statusMap`, `dryRun`) → rapport + `parseErrors`. La simulation
 *   (`dryRun` vrai, le défaut de l'API) calcule le rapport **sans rien écrire** : c'est l'aperçu d'impact de la
 *   règle de la phase J, affiché avant le bouton « Importer » (B-25).
 */

// ————————————————————————————————————————————————————————————————————————————
// Lecture défensive

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];

const asInt = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null;

// ————————————————————————————————————————————————————————————————————————————
// Sources entrantes (`POST /v1/projects/:p/inbound-sources`)

/** Le nom d'une source entrante (`CreateInboundBody` : 2 à 40 caractères ; la route exige cette forme). */
export const INBOUND_NAME_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

/** La clé de tracker Athena acceptée dans un mappage (`MappingSchema`). */
export const TRACKER_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;

/** Les actions d'un mappage déclaratif (`MappingSchema`, union discriminée sur `action`). */
export const INBOUND_ACTIONS = ['create', 'comment', 'transition', 'update'] as const;
export type InboundAction = (typeof INBOUND_ACTIONS)[number];
export const isInboundAction = (value: unknown): value is InboundAction =>
  typeof value === 'string' && (INBOUND_ACTIONS as readonly string[]).includes(value);

/** Le brouillon du formulaire de création d'une source entrante. */
export interface InboundDraft {
  name: string;
  /** Le mappage saisi en JSON. */
  mappingText: string;
}

export const emptyInboundDraft: InboundDraft = { name: '', mappingText: '' };

/** Les problèmes d'une spécification de valeur d'un mappage (`ValueSpec`). */
function valueSpecProblemsOf(spec: unknown): string[] {
  if (typeof spec === 'string') return spec.length > 2000 ? ['valueTooLong'] : [];
  if (typeof spec === 'number' || typeof spec === 'boolean') return [];
  if (isRecord(spec)) {
    if (typeof spec['from'] !== 'string' || spec['from'] === '') return ['fromMissing'];
    if (spec['map'] !== undefined && !isRecord(spec['map'])) return ['mapInvalid'];
    if (spec['default'] !== undefined && typeof spec['default'] !== 'string')
      return ['defaultInvalid'];
    return [];
  }
  return ['valueInvalid'];
}

/** Les problèmes d'un mappage saisi (miroir de `MappingSchema`). */
export function inboundMappingProblemsOf(mapping: unknown): string[] {
  if (!isRecord(mapping)) return ['mappingNotObject'];
  const action = mapping['action'];
  if (!isInboundAction(action)) return ['actionInvalid'];
  const problems: string[] = [];
  if (action === 'create') {
    if (typeof mapping['tracker'] !== 'string' || !TRACKER_KEY_RE.test(mapping['tracker']))
      problems.push('trackerInvalid');
    if (!isRecord(mapping['values'])) problems.push('valuesMissing');
    else
      for (const spec of Object.values(mapping['values']))
        problems.push(...valueSpecProblemsOf(spec));
  } else {
    if (typeof mapping['key'] !== 'string' || mapping['key'] === '') problems.push('keyMissing');
    if (action === 'comment') {
      if (typeof mapping['body'] !== 'string' || mapping['body'] === '')
        problems.push('bodyMissing');
      else if (mapping['body'].length > 5000) problems.push('bodyTooLong');
    }
    if (action === 'transition') {
      if (typeof mapping['name'] !== 'string' || mapping['name'] === '')
        problems.push('nameMissing');
      else if (mapping['name'].length > 200) problems.push('nameTooLong');
    }
    if (action === 'update') {
      if (!isRecord(mapping['values'])) problems.push('valuesMissing');
      else
        for (const spec of Object.values(mapping['values']))
          problems.push(...valueSpecProblemsOf(spec));
    }
  }
  if (mapping['idempotencyKey'] !== undefined && typeof mapping['idempotencyKey'] !== 'string')
    problems.push('idempotencyInvalid');
  return [...new Set(problems)];
}

/** Les problèmes du brouillon (nom + mappage JSON). */
export function inboundProblemsOf(draft: InboundDraft): string[] {
  const problems: string[] = [];
  const name = draft.name.trim();
  if (name.length < 2 || name.length > 40 || !INBOUND_NAME_RE.test(name))
    problems.push('nameInvalid');
  let mapping: unknown = null;
  try {
    mapping = JSON.parse(draft.mappingText);
  } catch {
    problems.push('json');
  }
  if (mapping !== null) problems.push(...inboundMappingProblemsOf(mapping));
  return [...new Set(problems)];
}

/** Le corps de `POST …/inbound-sources` ; `null` si le brouillon est invalide. */
export function inboundBodyOf(draft: InboundDraft): { name: string; mapping: unknown } | null {
  if (inboundProblemsOf(draft).length > 0) return null;
  return { name: draft.name.trim(), mapping: JSON.parse(draft.mappingText) };
}

/** L'aperçu d'impact de la création d'une source entrante (règle de la phase J). */
export interface InboundImpact {
  name: string;
  action: InboundAction | null;
  /** L'adresse d'appel, avec `<org>` pour la clé d'organisation résolue par l'API. */
  path: string;
}

export function inboundImpactOf(draft: InboundDraft, project: string): InboundImpact | null {
  const body = inboundBodyOf(draft);
  if (body === null) return null;
  const action =
    isRecord(body.mapping) && isInboundAction(body.mapping['action'])
      ? body.mapping['action']
      : null;
  return {
    name: body.name,
    action,
    path: `/hooks/in/source/<org>/${project}/${body.name}`,
  };
}

/** La réponse de `POST …/inbound-sources` : `{ secret, path }`, affichés une seule fois. */
export interface InboundCreated {
  secret: string;
  path: string;
}

/** Lit `POST …/inbound-sources`. */
export function readInboundCreated(raw: unknown): InboundCreated | null {
  if (!isRecord(raw)) return null;
  const secret = asString(raw['secret']);
  const path = asString(raw['path']);
  if (secret === '' || path === '') return null;
  return { secret, path };
}

// ————————————————————————————————————————————————————————————————————————————
// Import Jira / Tuleap (`POST /v1/projects/:p/import`)

/** Les sources d'Import (`ImportDataBody.source`). */
export const IMPORT_SOURCES = ['jira', 'tuleap'] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];
export const isImportSource = (value: unknown): value is ImportSource =>
  typeof value === 'string' && (IMPORT_SOURCES as readonly string[]).includes(value);

/** Le brouillon du formulaire d'import. */
export interface ImportDraft {
  source: ImportSource;
  /** Le contenu collé : CSV (Jira) ou JSON (Tuleap). */
  content: string;
  /** La configuration de la source, en JSON (`JiraConfigSchema` / `TuleapConfigSchema`). */
  configText: string;
  /** La correspondance des statuts externes → clés de statut Athena, en JSON (`Record<string, string>`). */
  statusMapText: string;
  /** Simulation sans écriture (l'aperçu d'impact, règle de la phase J) ; vrai par défaut comme l'API. */
  dryRun: boolean;
}

export const emptyImportDraft: ImportDraft = {
  source: 'jira',
  content: '',
  configText: '',
  statusMapText: '{}',
  dryRun: true,
};

/** Lit un objet JSON saisi ; `undefined` si le texte n'est pas un JSON valide. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Les problèmes du brouillon d'Import (miroir de `ImportDataBody` et des schémas de config). */
export function importProblemsOf(draft: ImportDraft): string[] {
  const problems: string[] = [];
  if (!isImportSource(draft.source)) problems.push('sourceInvalid');
  if (draft.content.trim() === '') problems.push('contentEmpty');
  const config = parseJson(draft.configText);
  if (config === undefined) problems.push('configJson');
  else if (!isRecord(config)) problems.push('configNotObject');
  else {
    if (
      draft.source === 'tuleap' &&
      (typeof config['tracker'] !== 'string' || config['tracker'] === '')
    )
      problems.push('trackerMissing');
    if (
      draft.source === 'jira' &&
      config['trackerByType'] === undefined &&
      config['defaultTracker'] === undefined
    )
      problems.push('trackerMissing');
  }
  const statusMap = parseJson(draft.statusMapText || '{}');
  if (statusMap === undefined) problems.push('statusMapJson');
  else if (!isRecord(statusMap) || Object.values(statusMap).some((v) => typeof v !== 'string'))
    problems.push('statusMapInvalid');
  return problems;
}

/** Le corps de `POST …/import` ; `null` si le brouillon est invalide. */
export function importBodyOf(draft: ImportDraft): Record<string, unknown> | null {
  if (importProblemsOf(draft).length > 0) return null;
  return {
    source: draft.source,
    content: draft.content,
    config: parseJson(draft.configText),
    statusMap: parseJson(draft.statusMapText || '{}') ?? {},
    dryRun: draft.dryRun === true,
  };
}

/** Le rapport d'import rendu par l'API (`ImportReport` + `parseErrors`). */
export interface ImportReportView {
  dryRun: boolean;
  total: number;
  created: number;
  skipped: number;
  linked: number;
  errors: Array<{ row: number; key: string; message: string }>;
  warnings: string[];
  unmappedStatuses: string[];
  parseErrors: Array<{ row: number; message: string }>;
}

const emptyReport: ImportReportView = {
  dryRun: true,
  total: 0,
  created: 0,
  skipped: 0,
  linked: 0,
  errors: [],
  warnings: [],
  unmappedStatuses: [],
  parseErrors: [],
};

/** Lit `POST …/import` → rapport d'import. */
export function readImportReport(raw: unknown): ImportReportView {
  if (!isRecord(raw)) return emptyReport;
  const num = (key: string) => {
    const n = asInt(raw[key]);
    return n !== null && n > 0 ? n : 0;
  };
  const rows = (key: string, withKey: boolean) => {
    const list = raw[key];
    if (!Array.isArray(list)) return [] as Array<{ row: number; key: string; message: string }>;
    const out: Array<{ row: number; key: string; message: string }> = [];
    for (const row of list) {
      if (!isRecord(row)) continue;
      const line = asInt(row['row']) ?? 0;
      const message = asString(row['message']);
      if (message === '') continue;
      out.push({ row: line, key: withKey ? asString(row['key']) : '', message });
    }
    return out;
  };
  return {
    dryRun: raw['dryRun'] === true,
    total: num('total'),
    created: num('created'),
    skipped: num('skipped'),
    linked: num('linked'),
    errors: rows('errors', true),
    warnings: asStringArray(raw['warnings']),
    unmappedStatuses: asStringArray(raw['unmappedStatuses']),
    parseErrors: rows('parseErrors', false),
  };
}

/** Le résumé d'un rapport, affiché comme aperçu d'impact avant « Importer » (règle de la phase J). */
export interface ImportImpact {
  dryRun: boolean;
  total: number;
  created: number;
  skipped: number;
  linked: number;
  errorCount: number;
  warningCount: number;
  unmappedCount: number;
  parseErrorCount: number;
}

export function importImpactOf(report: ImportReportView): ImportImpact {
  return {
    dryRun: report.dryRun,
    total: report.total,
    created: report.created,
    skipped: report.skipped,
    linked: report.linked,
    errorCount: report.errors.length,
    warningCount: report.warnings.length,
    unmappedCount: report.unmappedStatuses.length,
    parseErrorCount: report.parseErrors.length,
  };
}
