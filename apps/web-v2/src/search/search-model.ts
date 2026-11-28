import { atqlValue, fromAtql, toAtql, type FilterModel } from '@athena/web-core';
import {
  atqlOf,
  filterIdOf,
  searchWithFilter,
  searchWithParam,
  searchWithSort,
  sortOf,
  splitOrder,
  type SortSpec,
} from '../tracker/tracker-model';
import { wordsOfText } from '../shell/bar/palette-model';

/**
 * Le modèle de l'écran Recherche (`/recherche` et `/p/:p/recherche`, motif M-Liste) : l'état de la recherche est dans
 * l'adresse (`urls.md`, « Paramètres de requête ») — `?q=` (texte libre), `?atql=` (requête ATQL complète), `?filtre=`
 * (recherche enregistrée), `?tri=` (tri) et `?facette=` (champ du panneau de facettes). Fonctions pures, sans rendu ni appel.
 *
 * `q` et `atql` sont exclusifs : poser l'un retire l'autre. Le mode est lu dans l'adresse : `atql` présent → mode ATQL,
 * sinon texte libre. La requête envoyée au serveur est composée ici : texte libre → une requête ATQL par mot
 * (`key ~ "mot" OR title ~ "mot" OR text ~ "mot"`), ATQL → la saisie telle quelle, plus le `ORDER BY` du tri. Dans un
 * projet, la recherche passe par `GET /v1/projects/:p/search` (le serveur borne au projet) ; sinon par `GET /v1/search`,
 * avec le paramètre `project` quand une recherche enregistrée porte un périmètre de projets.
 */

/** Paramètre du texte libre (`?q=…`). */
export const Q_PARAM = 'q';
/** Paramètre du champ de facette affiché (`?facette=…`). */
export const FACET_PARAM = 'facette';

/** Les champs natifs du panneau de facettes (`GET /v1/search/facets?field=…`) ; tout autre champ est un champ de tracker. */
export const FACET_BUILTIN_FIELDS: readonly string[] = ['status', 'category', 'tracker', 'project'];

const FIELD_NAME = /^[a-z][a-z0-9_]{0,39}$/;

/** Le mode de saisie lu dans l'adresse : `atql` présent → ATQL, sinon texte libre. */
export function modeOf(search: string): 'text' | 'atql' {
  return new URLSearchParams(search).has('atql') ? 'atql' : 'text';
}

/** Le texte libre de l'adresse (`?q=…`) ; vide sans le paramètre. */
export const qOf = (search: string): string => new URLSearchParams(search).get(Q_PARAM) ?? '';

/** La requête avec ce texte libre ; `null` retire `q` (et `atql`). */
export const searchWithQ = (search: string, q: string | null): string =>
  searchWithParam(searchWithParam(search, 'atql', null), Q_PARAM, q);

/** La requête avec cette requête ATQL ; `null` retire `atql` (retour au mode texte libre, `q` aussi retiré). */
export const searchWithAtql = (search: string, atql: string | null): string =>
  searchWithParam(searchWithParam(search, Q_PARAM, null), 'atql', atql);

/** Le champ de facette de l'adresse ; `null` sans paramètre ou nom invalide. */
export function facetOf(search: string): string | null {
  const value = new URLSearchParams(search).get(FACET_PARAM);
  return value && FIELD_NAME.test(value) ? value : null;
}

/** La requête avec ce champ de facette ; `null` le retire. */
export const searchWithFacet = (search: string, field: string | null): string =>
  searchWithParam(search, FACET_PARAM, field);

/** Le tri de l'adresse (`?tri=`) ; `null` sans. */
export const sortOfSearch = sortOf;
/** L'identifiant de la recherche enregistrée de l'adresse (`?filtre=`) ; `null` sans. */
export const savedIdOf = filterIdOf;
/** La requête avec ce tri. */
export const withSort = searchWithSort;
/** La requête avec cette recherche enregistrée. */
export const withSaved = searchWithFilter;
/** Le fragment ATQL de l'adresse. */
export const atqlParamOf = atqlOf;
/** Sépare le `ORDER BY` d'une requête enregistrée. */
export const splitOrderOf = splitOrder;

/**
 * La requête ATQL du texte libre : chaque mot est cherché dans la clé, le titre et le plein texte. Un mot qui finit par un
 * numéro court (`REQ-42`) cherche aussi la clé complétée (`REQ-0042`) : on ne tape pas les zéros. `fulltext: false` retire la
 * clause `text ~` (refusée par le serveur quand des champs sont à lecture restreinte pour le rôle).
 */
export function freeTextQuery(raw: string, fulltext = true): string {
  const words = wordsOfText(raw);
  if (words.length === 0) return '';
  const clauses = words.map((word) => {
    const alternatives = [`key ~ "${word}"`, `title ~ "${word}"`];
    if (fulltext) alternatives.push(`text ~ "${word}"`);
    const numbered = /^(.*-)(\d{1,3})$/.exec(word);
    if (numbered) alternatives.push(`key ~ "${numbered[1]}${numbered[2]!.padStart(4, '0')}"`);
    return `(${alternatives.join(' OR ')})`;
  });
  return clauses.join(' AND ');
}

/** La requête composée envoyée au serveur : saisie (texte libre ou ATQL) puis tri. */
export function composeQuery(
  mode: 'text' | 'atql',
  q: string,
  atql: string,
  sort: SortSpec | null,
): string {
  const base = mode === 'atql' ? atql.trim() : freeTextQuery(q);
  if (!sort) return base;
  return `${base ? `${base} ` : ''}ORDER BY ${sort.field} ${sort.dir}`;
}

/** La requête de repli du texte libre, sans la clause plein texte ; `null` quand il n'y en a pas besoin. */
export function fallbackQuery(mode: 'text' | 'atql', q: string): string | null {
  if (mode !== 'text' || freeTextQuery(q) === freeTextQuery(q, false)) return null;
  return freeTextQuery(q, false);
}

/** La clause WHERE seule d'une requête composée (les facettes ne trient pas). */
export function whereOf(query: string): string {
  return splitOrder(query).where;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Facettes

/** Une facette lue (`GET /v1/search/facets`) : champ, total et répartition (7 valeurs au plus, le reste dans « autres »). */
export interface Facets {
  field: string;
  total: number;
  buckets: { value: string; label: string; count: number }[];
  others: number;
}

/** Lit la réponse de `GET /v1/search/facets` ; `null` si la forme est illisible. */
export function parseFacets(raw: unknown): Facets | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.field !== 'string' || !Number.isFinite(o.total) || !Array.isArray(o.buckets))
    return null;
  const buckets = o.buckets
    .filter(
      (b): b is { value: string; label: string; count: number } =>
        !!b &&
        typeof b === 'object' &&
        typeof (b as Facets['buckets'][number]).value === 'string' &&
        typeof (b as Facets['buckets'][number]).label === 'string' &&
        Number.isFinite((b as Facets['buckets'][number]).count),
    )
    .map((b) => ({ value: b.value, label: b.label, count: Number(b.count) }));
  return {
    field: o.field,
    total: Number(o.total),
    buckets,
    others: Number.isFinite(o.others) ? Number(o.others) : 0,
  };
}

/**
 * Ajoute ou retire la clause `champ = "valeur"` d'un fragment ATQL. Une conjonction de puces simple est passée par le modèle
 * de puces (`filter-query`) ; sinon la clause est ajoutée ou retirée telle quelle, en texte.
 */
export function toggleFacetClause(
  atql: string,
  field: string,
  value: string,
  username: string,
): string {
  const clause = `${field} = ${atqlValue(value)}`;
  const model = fromAtql(atql, username);
  if (model !== null) {
    // `status` est la puce d'état du modèle, pas un champ libre
    if (field === 'status') {
      const next: FilterModel = { ...model, fields: { ...model.fields } };
      if (next.status === value) delete next.status;
      else next.status = value;
      return toAtql(next, username);
    }
    const fields = { ...model.fields };
    if (fields[field] === value) delete fields[field];
    else fields[field] = value;
    const next: FilterModel = { ...model, fields };
    const out = toAtql(next, username);
    return out;
  }
  const escaped = clause.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const asAnd = new RegExp(`\\s+AND\\s+${escaped}$`, 'i');
  const asFirst = new RegExp(`^${escaped}\\s+AND\\s+`, 'i');
  if (asAnd.test(atql)) return atql.replace(asAnd, '');
  if (asFirst.test(atql)) return atql.replace(asFirst, '');
  if (new RegExp(`^${escaped}$`, 'i').test(atql.trim())) return '';
  return atql.trim() ? `${atql.trim()} AND ${clause}` : clause;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Recherches enregistrées

/** Une recherche enregistrée (`GET /v1/searches`) : personnelle, périmètre de projets vide = toute l'organisation. */
export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  projects: string[];
}

/** Lit `GET /v1/searches` ; une réponse illisible vaut « aucune recherche enregistrée ». */
export function readSavedSearches(raw: unknown): SavedSearch[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is SavedSearch =>
      !!s &&
      typeof s === 'object' &&
      typeof (s as SavedSearch).id === 'string' &&
      typeof (s as SavedSearch).name === 'string' &&
      typeof (s as SavedSearch).query === 'string' &&
      Array.isArray((s as SavedSearch).projects),
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Auto-complétion ATQL

/** Ce que l'écran a lu pour le périmètre de l'auto-complétion : projets (organisation) ou trackers, champs et statuts du projet. */
export interface SearchScope {
  projects: string[];
  trackers: string[];
  fields: { key: string; label: string }[];
  statuses: { key: string; name: string }[];
}

/** Le périmètre de l'auto-complétion : champs (natifs et du périmètre), projets, trackers, statuts et fonctions proposés. */
export interface AtqlScope {
  /** Champs proposés en tête de condition : natifs puis champs des trackers du périmètre. */
  fields: { key: string; label: string }[];
  projects: string[];
  trackers: string[];
  statuses: { key: string; name: string }[];
  /** Fonctions sans opérateur : `suspect()`, `late()`… (libellé d'aide compris). */
  functions: { name: string; insert: string; detail: string }[];
  /** Fonctions de valeur : `currentUser()`, `daysAgo(7)`… */
  valueFunctions: { name: string; insert: string; detail: string }[];
  /** Mots-clés proposés après une condition. */
  keywords: string[];
  /** Opérateurs proposés après un champ. */
  operators: { name: string; insert: string; detail: string }[];
}

export interface AtqlSuggestion {
  id: string;
  label: string;
  /** Texte inséré à la place de la plage remplacée. */
  insert: string;
  detail: string;
}

export interface AtqlSuggestionList {
  /** Plage remplacée dans la saisie : [début, fin]. */
  range: [number, number];
  items: AtqlSuggestion[];
}

const WORD = /[A-Za-z_][A-Za-z0-9_.]*/y;

/**
 * Les suggestions ATQL à la position du curseur, selon le contexte : après un champ, les opérateurs ; après un opérateur,
 * les valeurs du champ ; au début d'une condition ou après `AND`/`OR`/`(`, les champs, les fonctions et `NOT` ; après
 * `ORDER BY`, les champs triables puis `ASC`/`DESC`. Le mot partiel tapé filtre les propositions et est remplacé.
 */
export function atqlSuggestions(
  input: string,
  cursor: number,
  scope: AtqlScope,
): AtqlSuggestionList {
  const before = input.slice(0, cursor);
  const partialMatch = /[A-Za-z_][A-Za-z0-9_.]*$/.exec(before);
  const partial = partialMatch?.[0] ?? '';
  const base = before.slice(0, before.length - partial.length);
  const range: [number, number] = [before.length - partial.length, cursor];

  // Dernier jeton significatif de la base.
  const lastMatch =
    /("(?:[^"\\]|\\.)*"|<=|>=|!=|=|~|<|>|\(|\)|,|AND|OR|NOT|IS|IN|EMPTY|ORDER|BY|ASC|DESC|[A-Za-z_][A-Za-z0-9_.]*)\s*$/i.exec(
      base,
    );
  const last = lastMatch?.[1] ?? '';
  const upper = last.toUpperCase();
  // Le champ concerné par une valeur : le mot juste avant l'opérateur.
  const fieldBefore = /([A-Za-z_][A-Za-z0-9_.]*)\s*(?:<=|>=|!=|=|~|<|>|IN|IS|NOT)\s*$/i.exec(base);
  const field = fieldBefore?.[1]?.toLowerCase() ?? '';

  const fits = (label: string) =>
    partial === '' || label.toLowerCase().startsWith(partial.toLowerCase());
  const items: AtqlSuggestion[] = [];

  const valueItems = (): AtqlSuggestion[] => {
    const out: AtqlSuggestion[] = [];
    if (field === 'project')
      for (const p of scope.projects)
        if (fits(p))
          out.push({ id: `project:${p}`, label: p, insert: atqlValue(p), detail: 'project' });
    if (field === 'tracker')
      for (const tr of scope.trackers)
        if (fits(tr))
          out.push({ id: `tracker:${tr}`, label: tr, insert: atqlValue(tr), detail: 'tracker' });
    if (field === 'status')
      for (const s of scope.statuses)
        if (fits(s.name) || fits(s.key))
          out.push({
            id: `status:${s.key}`,
            label: s.name,
            insert: atqlValue(s.key),
            detail: 'status',
          });
    if (field === 'assignee' || field === 'created_by')
      for (const f of scope.valueFunctions)
        if (fits(f.name))
          out.push({ id: `fn:${f.name}`, label: f.name, insert: f.insert, detail: f.detail });
    if (field === 'created' || field === 'updated' || field === 'startdate' || field === 'duedate')
      for (const f of scope.valueFunctions.filter((f) => /days/i.test(f.name)))
        if (fits(f.name))
          out.push({ id: `fn:${f.name}`, label: f.name, insert: f.insert, detail: f.detail });
    if (partial === '' && out.length === 0)
      for (const f of scope.valueFunctions)
        out.push({ id: `fn:${f.name}`, label: f.name, insert: f.insert, detail: f.detail });
    return out.slice(0, 12);
  };

  const fieldItems = (): AtqlSuggestion[] => {
    const out: AtqlSuggestion[] = [];
    for (const f of scope.fields)
      if (fits(f.label) || fits(f.key))
        out.push({ id: `field:${f.key}`, label: f.label, insert: f.key, detail: f.key });
    for (const fn of scope.functions)
      if (fits(fn.name))
        out.push({ id: `func:${fn.name}`, label: fn.name, insert: fn.insert, detail: fn.detail });
    if (fits('NOT')) out.push({ id: 'kw:NOT', label: 'NOT', insert: 'NOT ', detail: '' });
    return out.slice(0, 14);
  };

  const operatorItems = (): AtqlSuggestion[] =>
    scope.operators
      .filter((op) => fits(op.name))
      .map((op) => ({ id: `op:${op.name}`, label: op.name, insert: op.insert, detail: op.detail }))
      .slice(0, 10);

  const inOrderBy =
    /\bORDER\s+BY\s+([A-Za-z_][A-Za-z0-9_.]*\s*)?(ASC|DESC)?\s*$/i.test(base) &&
    !/\)\s*$/.test(base);
  const knownField =
    /^[A-Za-z_][A-Za-z0-9_.]*$/.test(last) &&
    scope.fields.some((f) => f.key === last.toLowerCase());
  const keywords = (): AtqlSuggestion[] =>
    scope.keywords
      .filter((kw) => fits(kw))
      .map((kw) => ({ id: `kw:${kw}`, label: kw, insert: `${kw} `, detail: '' }))
      .slice(0, 6);

  if (inOrderBy) {
    // dans le tri : après un champ, ASC/DESC ; sinon les champs triables
    if (knownField) {
      for (const kw of ['ASC', 'DESC'])
        if (fits(kw)) items.push({ id: `kw:${kw}`, label: kw, insert: `${kw} `, detail: '' });
    } else items.push(...fieldItems());
  } else if (last === '' || ['AND', 'OR', '(', 'NOT', 'ORDER', 'BY'].includes(upper)) {
    items.push(...fieldItems());
  } else if (
    ['=', '!=', '~', '<', '>', '<=', '>=', 'IN', 'EMPTY'].includes(upper) ||
    last === ','
  ) {
    items.push(...valueItems());
  } else if (upper === 'IS') {
    for (const kw of ['EMPTY', 'NOT EMPTY'])
      if (fits(kw)) items.push({ id: `kw:${kw}`, label: kw, insert: ` ${kw}`, detail: '' });
  } else if (last === ')') {
    // après une fonction ou une parenthèse : opérateurs logiques
    items.push(...keywords());
  } else if (upper === 'ASC' || upper === 'DESC') {
    items.push(...fieldItems());
  } else if (knownField) {
    // le dernier mot est un champ : ses opérateurs
    items.push(...operatorItems());
  } else {
    // mot quelconque (valeur, mot-clé) : la suite logique
    items.push(...keywords());
  }
  return { range, items };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Erreurs et mesures

/** La position d'une erreur ATQL, telle que le serveur la rend (« … (position 12) ») ; `null` sans position. */
export function positionOfError(message: string): number | null {
  const match = /position\s+(\d+)/i.exec(message);
  return match ? Number(match[1]) : null;
}

/** Le p95 d'une série de durées (ms) ; `null` sans mesure. */
export function p95Of(durations: readonly number[]): number | null {
  if (durations.length === 0) return null;
  const sorted = [...durations].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)]!;
}

/** Formate une durée en ms pour le pied de page (« 42 ms »). */
export const msOf = (value: number | null): string =>
  value === null ? '—' : `${Math.round(value)} ms`;
