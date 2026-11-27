import {
  atqlValue,
  fromAtql,
  toAtql,
  type FilterModel,
  type SavedFilter,
  type SearchResult,
  type TrackerDefinition,
  type TrackerTypeEntry,
} from '@athena/web-core';

/**
 * Le modèle de la vue du tracker (`/p/:p/t/:tracker/:vue`, planche Tracker) : l'état de la vue est dans l'adresse
 * (`urls.md`, « Paramètres de requête »), les puces de filtre se lisent dans le fragment ATQL (`?atql=`) par
 * `filter-query` (`@athena/web-core`) — la clause `tracker = …` et le `ORDER BY` en sont exclus, ils ont leurs
 * propres paramètres. Fonctions pures, sans rendu ni appel d'API.
 */

/** Paramètre du fragment ATQL de la vue (sans `tracker = …` ni `ORDER BY`). */
export const ATQL_PARAM = 'atql';
/** Paramètre du tri (`champ` ou `-champ`). */
export const SORT_PARAM = 'tri';
/** Paramètre du filtre enregistré appliqué (identifiant de `SavedFilter`). */
export const FILTER_PARAM = 'filtre';
/** Alias de la v1 pour `filtre` (`?v=<id>`, favoris et adresses citées) : accepté, puis remplacé par `filtre`. */
export const VIEW_ALIAS_PARAM = 'v';
/** Paramètre du regroupement (`status` ou clé d'un champ du tracker) ; absent : aucun regroupement. */
export const GROUP_PARAM = 'groupe';

/** Les sept sortes de vue du contrat ; seule `tableau` (la liste dense) est livrée dans ce lot. */
export const TRACKER_VIEW_IDS = [
  'tableau',
  'board',
  'arbre',
  'matrice',
  'document',
  'timeline',
  'calendrier',
] as const;
export type TrackerViewId = (typeof TRACKER_VIEW_IDS)[number];

/** Champs natifs triables par l'ATQL (`ORDER BY`) ; tout autre champ du tracker l'est aussi. */
export const BUILTIN_SORT_FIELDS: readonly string[] = [
  'key',
  'tracker',
  'status',
  'category',
  'type',
  'project',
  'created_by',
  'created',
  'updated',
];

const FIELD_NAME = /^[a-z][a-z0-9_]{0,39}$/;

export interface SortSpec {
  field: string;
  dir: 'asc' | 'desc';
}

/** Le fragment ATQL de l'adresse (`?atql=…`), vide sans le paramètre. */
export const atqlOf = (search: string): string => new URLSearchParams(search).get(ATQL_PARAM) ?? '';

/** Le tri de l'adresse (`?tri=champ` ou `?tri=-champ`) ; `null` sans paramètre ou nom de champ invalide. */
export function sortOf(search: string): SortSpec | null {
  const raw = new URLSearchParams(search).get(SORT_PARAM);
  if (!raw) return null;
  const desc = raw.startsWith('-');
  const field = (desc ? raw.slice(1) : raw).toLowerCase();
  return FIELD_NAME.test(field) ? { field, dir: desc ? 'desc' : 'asc' } : null;
}

/** L'identifiant du filtre enregistré de l'adresse (`?filtre=…`, ou l'alias v1 `?v=…`) ; `null` sans. */
export function filterIdOf(search: string): string | null {
  const params = new URLSearchParams(search);
  return params.get(FILTER_PARAM) ?? params.get(VIEW_ALIAS_PARAM);
}

/** Le champ de regroupement de l'adresse (`?groupe=…`, `status` ou clé d'un champ) ; `null` sans. */
export function groupOf(search: string): string | null {
  const value = new URLSearchParams(search).get(GROUP_PARAM);
  return value && FIELD_NAME.test(value) ? value : null;
}

/** La requête avec ce paramètre ; `null` le retire. Les autres paramètres et leur ordre sont gardés. */
export function searchWithParam(search: string, key: string, value: string | null): string {
  const params = new URLSearchParams(search);
  if (value === null || value === '') params.delete(key);
  else params.set(key, value);
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** La requête avec ce fragment ATQL (sans `tracker = …` ni `ORDER BY`) ; `null` le retire. */
export const searchWithAtql = (search: string, atql: string | null): string =>
  searchWithParam(search, ATQL_PARAM, atql);

/** La requête avec ce tri ; `null` le retire. */
export const searchWithSort = (search: string, sort: SortSpec | null): string =>
  searchWithParam(
    search,
    SORT_PARAM,
    sort ? `${sort.dir === 'desc' ? '-' : ''}${sort.field}` : null,
  );

/** La requête avec ce filtre enregistré ; l'alias `v` est retiré (forme canonique `filtre`). */
export const searchWithFilter = (search: string, id: string | null): string =>
  searchWithParam(searchWithParam(search, VIEW_ALIAS_PARAM, null), FILTER_PARAM, id);

/** La requête avec ce regroupement ; `null` le retire. */
export const searchWithGroup = (search: string, group: string | null): string =>
  searchWithParam(search, GROUP_PARAM, group);

/**
 * La requête ATQL envoyée à la recherche : `tracker = "<clé>"`, le fragment de l'adresse entre parenthèses,
 * puis le tri. Le serveur reçoit toujours la clause du tracker, même vide de filtre.
 */
export function queryOf(trackerKey: string, atql: string, sort: SortSpec | null): string {
  const parts = [`tracker = ${atqlValue(trackerKey)}`];
  if (atql.trim()) parts.push(`(${atql.trim()})`);
  const query = parts.join(' AND ');
  return sort ? `${query} ORDER BY ${sort.field} ${sort.dir}` : query;
}

/** Le tri demande un champ connu : natif ou champ du tracker (un champ à lecture restreinte est refusé par le serveur). */
export function isSortable(field: string, def: TrackerDefinition | null): boolean {
  if (BUILTIN_SORT_FIELDS.includes(field)) return true;
  return (def?.fields ?? []).some((f) => f.key === field);
}

/** Le modèle de puces du fragment ATQL ; `null` si la requête n'est pas une simple conjonction de puces. */
export const modelOf = (atql: string, username: string): FilterModel | null =>
  fromAtql(atql, username);

/**
 * Le modèle sans ce filtre : `withoutKey(model, 'status')` retire la puce d'état, `withoutKey(model, 'severity')` retire
 * l'égalité sur le champ `severity` (les clés autres que `fields` retirent la puce nommée, sinon le champ).
 */
export function withoutKey(model: FilterModel, key: string): FilterModel {
  const next: FilterModel = { ...model, fields: { ...model.fields } };
  if (key === 'fields') return { ...next, fields: {} };
  if (key in next) delete (next as unknown as Record<string, unknown>)[key];
  else delete next.fields[key];
  return next;
}

/** Le fragment ATQL des puces ; vide si le modèle est vide. */
export const atqlOfModel = (model: FilterModel, username: string): string =>
  toAtql(model, username);

/** Sépare la clause `ORDER BY` d'une requête enregistrée (`splitOrder` de la v1). */
export function splitOrder(query: string): { where: string; order: SortSpec | null } {
  const match = /\s*\bORDER\s+BY\s+([a-z_][a-z0-9_]*)\s*(ASC|DESC)?\s*$/i.exec(query);
  if (!match) return { where: query.trim(), order: null };
  return {
    where: query.slice(0, match.index).trim(),
    order: {
      field: match[1]!.toLowerCase(),
      dir: (match[2] ?? 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc',
    },
  };
}

/** La requête enregistrée d'un filtre : fragment + tri. */
export const storedQueryOf = (atql: string, sort: SortSpec | null): string =>
  sort ? `${atql.trim()} ORDER BY ${sort.field} ${sort.dir}`.trim() : atql.trim();

/** Lit `GET /v1/projects/:p/filters?tracker=…` ; une réponse illisible vaut « aucun filtre ». */
export function readFilters(raw: unknown): SavedFilter[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (f): f is SavedFilter =>
      !!f &&
      typeof f === 'object' &&
      typeof (f as SavedFilter).id === 'string' &&
      typeof (f as SavedFilter).name === 'string' &&
      typeof (f as SavedFilter).query === 'string',
  );
}

/** Lit `GET /v1/tracker-types` ; une réponse illisible vaut « aucun type » (toutes les vues sont alors proposées). */
export function readTrackerTypes(raw: unknown): TrackerTypeEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (t): t is TrackerTypeEntry =>
      !!t &&
      typeof t === 'object' &&
      typeof (t as TrackerTypeEntry).key === 'string' &&
      Array.isArray((t as TrackerTypeEntry).defaultViews),
  );
}

/**
 * Les vues proposées pour un tracker : celles du type du tracker (`defaultViews`), le tableau toujours en premier.
 * Un tracker sans type (ou sans liste de types lisible) propose toutes les vues du contrat.
 */
export function viewsFor(
  typeKey: string | null | undefined,
  types: readonly TrackerTypeEntry[],
): readonly TrackerViewId[] {
  const type = typeKey ? types.find((t) => t.key === typeKey) : undefined;
  if (!type) return TRACKER_VIEW_IDS;
  const wanted = type.defaultViews.filter((v): v is TrackerViewId =>
    (TRACKER_VIEW_IDS as readonly string[]).includes(v),
  );
  return ['tableau', ...wanted.filter((v) => v !== 'tableau')];
}

export type TrackerHit = SearchResult['hits'][number];

/** Le titre d'un item : son champ de rôle `title`, sinon `title`, sinon la clé. */
export const titleOf = (hit: TrackerHit): string =>
  String(hit.title ?? hit.values['title'] ?? hit.values['name'] ?? hit.key);

/** La valeur d'un champ en texte de cellule (tableau aplati en « a, b »). */
export const valueText = (value: unknown): string =>
  value === undefined || value === null
    ? ''
    : Array.isArray(value)
      ? value.map(String).join(', ')
      : String(value);

/** La valeur d'un champ d'un item, en texte. */
export const fieldTextOf = (hit: TrackerHit, key: string): string => valueText(hit.values[key]);

/** Le libellé d'un statut du tracker ; à défaut sa clé. */
export const statusNameOf = (def: TrackerDefinition | null, key: string): string =>
  def?.statuses.find((s) => s.key === key)?.name ?? key;

/** La clé de regroupement d'un item : `status` ou un champ du tracker ; les items sans valeur forment « — ». */
export const NO_GROUP = '—';
export function groupKeyOf(hit: TrackerHit, group: string): string {
  const raw = group === 'status' ? hit.status : fieldTextOf(hit, group);
  return raw === '' ? NO_GROUP : raw;
}

/** Les colonnes du tableau : la clé, le titre, l'état, la date de modification, puis les champs du tracker. */
export interface TrackerColumnSpec {
  id: string;
  /** Champ ATQL du tri, absent pour une colonne non triable. */
  sortField?: string;
}

export function columnSpecs(def: TrackerDefinition | null): TrackerColumnSpec[] {
  const specs: TrackerColumnSpec[] = [
    { id: 'key', sortField: 'key' },
    { id: 'title' },
    { id: 'status', sortField: 'status' },
    { id: 'updated', sortField: 'updated' },
  ];
  for (const field of def?.fields ?? []) {
    // hors le champ de titre (colonne propre) et le texte riche (trop long pour une ligne dense)
    if (field.semanticRole === 'title' || field.key === 'title') continue;
    if (field.type === 'richtext') continue;
    specs.push({ id: `f:${field.key}`, sortField: field.key });
  }
  return specs;
}

/** Les colonnes demandées par un filtre enregistré (`columns` de `SavedFilter`) ; inconnues ignorées, ordre des options. */
export function selectedColumnIds(
  raw: readonly string[] | null | undefined,
  def: TrackerDefinition | null,
): string[] | null {
  if (!raw || raw.length === 0) return null;
  const options = columnSpecs(def).map((c) => c.id);
  const wanted = new Set(raw);
  const chosen = options.filter((id) => wanted.has(id));
  return chosen.length > 0 ? chosen : null;
}
