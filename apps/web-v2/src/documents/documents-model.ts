/**
 * Le modèle de l'écran Documents (`/p/:p/documents[/:doc]`, motif M-Liste et M-Fiche) : lecture sans rendu des
 * réponses de l'API StrictDoc (`GET …/docs`, `…/docs/:doc/tree`, `…/docs/search`, `…/docs/nodes/:uid[/citations]`,
 * `…/docs/:source/coverage`), construction de l'arbre du document à partir de l'ordre de lecture et des profondeurs,
 * regroupement des documents par source. Fonctions pures, sans rendu ni appel d'API.
 */

/** Un document indexé, tel que `GET /v1/projects/:p/docs` le rend. */
export interface DocSummary {
  id: string;
  source: string;
  path: string;
  title: string;
  nodes: number;
  requirements: number;
  sourceUrl: string | null;
  gitSha: string | null;
  indexedAt: string;
}

/** Un nœud d'un document, tel que `GET …/docs/:doc/tree` le rend (ordre de lecture, profondeur, parent). */
export interface DocNode {
  /** UID, ou nul pour une section ou un texte sans UID. */
  uid: string | null;
  type: string;
  title: string;
  statement: string;
  status: string;
  depth: number;
  parentUid: string | null;
  position: number;
  /** Artefacts d'Athena qui citent cette exigence. */
  citations: number;
}

export interface DocTree {
  document: DocSummary;
  nodes: DocNode[];
  truncated: boolean;
}

/** Un résultat de `GET …/docs/search`. */
export interface SearchHit {
  uid: string;
  document: string;
  docId: string;
  type: string;
  title: string;
  snippet: string;
  match: 'uid' | 'prefix' | 'text';
}

/** Le détail d'un nœud (`GET …/docs/nodes/:uid`). */
export interface NodeDetail extends DocNode {
  source: string;
  docId: string;
  document: string;
  sourceUrl: string | null;
  parents: string[];
}

/** Un artefact qui cite une exigence (`GET …/docs/nodes/:uid/citations`). */
export interface Citation {
  key: string;
  tracker: string;
  title: string;
  status: string;
  category: string;
  suspect: boolean;
  origin: 'athena' | 'document';
}

/** Couverture d'une source (`GET …/docs/:source/coverage`). */
export interface Coverage {
  requirementsWithoutArtifact: string[];
  artifactsWithoutRequirement: string[];
  covered: number;
  total: number;
}

/** Le résultat d'une synchronisation (`POST …/docs/:source/sync`) ou d'une indexation. */
export interface IndexResult {
  nodes: number;
  linksCreated: number;
  linksSuspected: number;
  written: number;
  removed: number;
  files?: number | undefined;
  sha?: string | undefined;
}

/** Le résultat d'une réécriture (`POST …/docs/:source/writeback`) : une merge request, jamais une écriture directe. */
export interface WritebackResult {
  files: number;
  updatedNodes: number;
  mergeRequest: { iid: number; webUrl: string } | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value !== '' ? value : fallback;

const integer = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;

const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/** Lit un résumé de document sans rien supposer : un champ illisible vaut sa valeur par défaut, jamais une panne. */
export function parseDocSummary(raw: unknown): DocSummary | null {
  if (!isRecord(raw) || typeof raw['id'] !== 'string' || raw['id'] === '') return null;
  return {
    id: raw['id'],
    source: text(raw['source']),
    path: text(raw['path']),
    title: text(raw['title'], raw['id']),
    nodes: Math.max(0, integer(raw['nodes'])),
    requirements: Math.max(0, integer(raw['requirements'])),
    sourceUrl: typeof raw['sourceUrl'] === 'string' ? raw['sourceUrl'] : null,
    gitSha: typeof raw['gitSha'] === 'string' ? raw['gitSha'] : null,
    indexedAt: text(raw['indexedAt']),
  };
}

export function parseDocuments(raw: unknown): DocSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(parseDocSummary)
    .filter((doc): doc is DocSummary => doc !== null)
    .sort((a, b) => a.source.localeCompare(b.source) || a.path.localeCompare(b.path));
}

function parseDocNode(raw: unknown): DocNode | null {
  if (!isRecord(raw)) return null;
  return {
    uid: typeof raw['uid'] === 'string' && raw['uid'] !== '' ? raw['uid'] : null,
    type: text(raw['type']),
    title: text(raw['title']),
    statement: text(raw['statement']),
    status: text(raw['status']),
    depth: Math.max(0, integer(raw['depth'])),
    parentUid:
      typeof raw['parentUid'] === 'string' && raw['parentUid'] !== '' ? raw['parentUid'] : null,
    position: Math.max(0, integer(raw['position'])),
    citations: Math.max(0, integer(raw['citations'])),
  };
}

export function parseDocTree(raw: unknown): DocTree | null {
  if (!isRecord(raw)) return null;
  const document = parseDocSummary(raw['document']);
  if (document === null) return null;
  const nodes = Array.isArray(raw['nodes'])
    ? raw['nodes'].map(parseDocNode).filter((node): node is DocNode => node !== null)
    : [];
  return { document, nodes, truncated: raw['truncated'] === true };
}

const MATCHES = new Set(['uid', 'prefix', 'text']);

export function parseSearchHits(raw: unknown): SearchHit[] {
  if (!Array.isArray(raw)) return [];
  const hits: SearchHit[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item['uid'] !== 'string' || item['uid'] === '') continue;
    if (typeof item['docId'] !== 'string' || item['docId'] === '') continue;
    hits.push({
      uid: item['uid'],
      document: text(item['document']),
      docId: item['docId'],
      type: text(item['type']),
      title: text(item['title'], item['uid']),
      snippet: text(item['snippet']),
      match:
        typeof item['match'] === 'string' && MATCHES.has(item['match'])
          ? (item['match'] as SearchHit['match'])
          : 'text',
    });
  }
  return hits;
}

export function parseNodeDetail(raw: unknown): NodeDetail | null {
  if (!isRecord(raw)) return null;
  const node = parseDocNode(raw);
  if (node === null || node.uid === null) return null;
  return {
    ...node,
    source: text(raw['source']),
    docId: text(raw['docId']),
    document: text(raw['document']),
    sourceUrl: typeof raw['sourceUrl'] === 'string' ? raw['sourceUrl'] : null,
    parents: stringArray(raw['parents']),
  };
}

export function parseCitations(raw: unknown): Citation[] {
  if (!Array.isArray(raw)) return [];
  const citations: Citation[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item['key'] !== 'string' || item['key'] === '') continue;
    citations.push({
      key: item['key'],
      tracker: text(item['tracker']),
      title: text(item['title']),
      status: text(item['status']),
      category: text(item['category']),
      suspect: item['suspect'] === true,
      origin: item['origin'] === 'document' ? 'document' : 'athena',
    });
  }
  return citations;
}

export function parseCoverage(raw: unknown): Coverage | null {
  if (!isRecord(raw)) return null;
  const total = Math.max(0, integer(raw['total']));
  const covered = Math.max(0, integer(raw['covered']));
  return {
    requirementsWithoutArtifact: stringArray(raw['requirementsWithoutArtifact']),
    artifactsWithoutRequirement: stringArray(raw['artifactsWithoutRequirement']),
    covered: Math.min(covered, total),
    total,
  };
}

export function parseIndexResult(raw: unknown): IndexResult {
  if (!isRecord(raw))
    return { nodes: 0, linksCreated: 0, linksSuspected: 0, written: 0, removed: 0 };
  return {
    nodes: Math.max(0, integer(raw['nodes'])),
    linksCreated: Math.max(0, integer(raw['linksCreated'])),
    linksSuspected: Math.max(0, integer(raw['linksSuspected'])),
    written: Math.max(0, integer(raw['written'])),
    removed: Math.max(0, integer(raw['removed'])),
    files: raw['files'] === undefined ? undefined : Math.max(0, integer(raw['files'])),
    sha: typeof raw['sha'] === 'string' ? raw['sha'] : undefined,
  };
}

export function parseWritebackResult(raw: unknown): WritebackResult {
  if (!isRecord(raw)) return { files: 0, updatedNodes: 0, mergeRequest: null };
  const mr = isRecord(raw['mergeRequest']) ? raw['mergeRequest'] : null;
  return {
    files: Math.max(0, integer(raw['files'])),
    updatedNodes: Math.max(0, integer(raw['updatedNodes'])),
    mergeRequest:
      mr && typeof mr['webUrl'] === 'string' && typeof mr['iid'] === 'number'
        ? { iid: Math.trunc(mr['iid']), webUrl: mr['webUrl'] }
        : null,
  };
}

/** Ancre d'un nœud dans la page : son UID, ou une ancre de position pour une section ou un texte sans UID. */
export const anchorOf = (node: Pick<DocNode, 'uid' | 'position'>): string =>
  node.uid ?? `n-${node.position}`;

/** Une ligne aplatie de l'arbre du document, prête pour le motif ARIA `tree`. */
export interface DocTreeRow {
  id: string;
  node: DocNode;
  level: number;
  posinset: number;
  setsize: number;
  /** Le nœud a des enfants dans le document : le triangle de dépliage s'affiche. */
  hasChildren: boolean;
}

/**
 * Les lignes visibles de l'arbre d'un document : la profondeur et l'ordre de lecture suffisent à reconstruire la
 * hiérarchie (la pile des sections ouvertes), sans se fier aux UID des parents (une section sans UID en a un synthétique
 * que l'arbre ne rend pas). `collapsed` contient les ancres des nœuds repliés ; par défaut tout est déplié.
 */
export function docTreeRows(
  nodes: readonly DocNode[],
  collapsed: ReadonlySet<string> = new Set<string>(),
): DocTreeRow[] {
  // Enfants de chaque nœud, par index dans le tableau : un nœud dont la profondeur augmente est un enfant du précédent.
  const childrenOf = new Map<number, number[]>();
  const stack: number[] = []; // index des ancêtres ouverts
  nodes.forEach((node, index) => {
    while (stack.length > 0 && nodes[stack[stack.length - 1]!]!.depth >= node.depth) stack.pop();
    if (stack.length > 0) {
      const parent = stack[stack.length - 1]!;
      const list = childrenOf.get(parent) ?? [];
      list.push(index);
      childrenOf.set(parent, list);
    }
    stack.push(index);
  });
  const rows: DocTreeRow[] = [];
  const walk = (index: number, level: number, posinset: number, setsize: number) => {
    const node = nodes[index]!;
    const id = anchorOf(node);
    const children = childrenOf.get(index) ?? [];
    const open = !collapsed.has(id);
    rows.push({ id, node, level, posinset, setsize, hasChildren: children.length > 0 });
    if (open)
      children.forEach((child, position) => walk(child, level + 1, position + 1, children.length));
  };
  // Racines = nœuds de profondeur minimale (0 en général ; un document commence parfois plus profond).
  const minDepth = nodes.length > 0 ? Math.min(...nodes.map((n) => n.depth)) : 0;
  const roots = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => node.depth === minDepth);
  roots.forEach(({ index }, position) => walk(index, 1, position + 1, roots.length));
  return rows;
}

/** Les documents groupés par source, dans l'ordre des sources. */
export function groupBySource(
  docs: readonly DocSummary[],
): { source: string; docs: DocSummary[] }[] {
  const bySource = new Map<string, DocSummary[]>();
  for (const doc of docs) {
    const list = bySource.get(doc.source) ?? [];
    list.push(doc);
    bySource.set(doc.source, list);
  }
  return [...bySource.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([source, list]) => ({ source, docs: list }));
}

/** Pourcentage de couverture d'une source, ou nul quand la source n'a aucune exigence. */
export const coveragePercent = (coverage: Coverage): number | null =>
  coverage.total === 0 ? null : Math.round((coverage.covered / coverage.total) * 100);

/** Les types de nœuds qui structurent le plan du document (comme la v1). */
const OUTLINE_TYPES = new Set(['SECTION', 'REQUIREMENT']);

/** Le plan du document : sections et exigences, dans l'ordre de lecture. */
export const outlineOf = (nodes: readonly DocNode[]): DocNode[] =>
  nodes.filter((node) => OUTLINE_TYPES.has(node.type));

/** La source d'un document à partir de son identifiant (`<source>.<chemin>`). */
export const sourceOfDocId = (docId: string): string => docId.split('.')[0] ?? docId;

/** Teinte de la pastille d'un statut de citation, d'après sa catégorie (comme la v1). */
export const categoryTone = (category: string): 'green' | 'yellow' | 'gray' =>
  category === 'done'
    ? 'green'
    : category === 'in_progress' || category === 'doing'
      ? 'yellow'
      : 'gray';
