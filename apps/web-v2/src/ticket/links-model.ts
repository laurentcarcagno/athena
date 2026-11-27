import type { LinkSide, StatusTone } from '@athena/ui-v2';
import type { Artifact, TrackerDefinition } from '@athena/web-core';
import { titleOf, toneOf } from './model';

/**
 * Les liens d'un ticket, sans rendu (onglets Liens et Tests, mini-graphe, bandeau de citation suspecte). Tout ce que l'API donne d'un lien
 * (`Core_listLinks`) est une ligne : le type, le sens, le libellé du point de vue de ce ticket, la clé de l'autre ticket (rien si son projet
 * ne se lit pas : `restricted`), l'état « suspect » et les drapeaux du type. Le titre et le statut de l'autre ticket se lisent à part.
 */
export interface LinkRow {
  id: string;
  /** Clé du type de lien (`verifies`). */
  type: string;
  /** `outward` : ce ticket est l'origine du lien (« vérifie ») ; `inward` : il en est la cible (« est vérifié par »). */
  direction: 'outward' | 'inward';
  /** Libellé de la relation vue de ce ticket. */
  label: string;
  /** Clé de l'autre ticket ; `null` quand la personne n'a pas le droit de lire l'autre côté. */
  other: string | null;
  suspect: boolean;
  hierarchical: boolean;
  /** Une modification du ticket d'origine rend suspect le lien vers ses descendants. */
  propagatesSuspect: boolean;
  ordered: boolean;
  lagDays: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lit la réponse de `Core_listLinks` sans rien supposer : une ligne illisible est ignorée, jamais une panne de l'écran. */
export function parseLinks(raw: unknown): LinkRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: LinkRow[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const { id, type, direction, label, other } = item;
    if (typeof id !== 'string' || typeof type !== 'string') continue;
    rows.push({
      id,
      type,
      direction: direction === 'inward' ? 'inward' : 'outward',
      label: typeof label === 'string' && label !== '' ? label : type,
      other: typeof other === 'string' && other !== '' ? other : null,
      suspect: item['suspect'] === true,
      hierarchical: item['hierarchical'] === true,
      propagatesSuspect: item['propagatesSuspect'] === true,
      ordered: item['ordered'] === true,
      lagDays: typeof item['lagDays'] === 'number' ? item['lagDays'] : 0,
    });
  }
  return rows;
}

/**
 * Types qui se lisent comme un enchaînement dans le temps : l'origine du lien précède sa cible. Les types ordonnés (`ordered`) le sont
 * par définition ; `blocks` est livré avec Athena sans l'être (« bloque » dit aussi que l'autre vient après).
 */
const SEQUENCING = ['blocks'];

/**
 * De quel côté du ticket se lit l'autre, dans le sens du flux de traçabilité (le mini-graphe : amont, ce ticket, aval).
 *  - traçabilité (raffine, satisfait, vérifie, implémente, concerne, duplique) : l'origine du lien est en aval de sa cible. Le test qui
 *    « vérifie » l'exigence est en aval d'elle ; l'exigence « vérifiée par » ce test est en amont, donc, vue de l'exigence, `inward` = aval ;
 *  - enchaînement (types ordonnés, `blocks`) : l'origine précède la cible.
 * Les flèches suivent le sens de lecture, jamais le verbe : le libellé de la relation est écrit sur chaque nœud.
 */
export function sideOf(link: Pick<LinkRow, 'type' | 'direction' | 'ordered'>): LinkSide {
  const sequencing = link.ordered || SEQUENCING.includes(link.type);
  if (sequencing) return link.direction === 'outward' ? 'downstream' : 'upstream';
  return link.direction === 'outward' ? 'upstream' : 'downstream';
}

/** Ce qu'on lit d'un ticket relié : de quoi écrire sa ligne (titre, statut) et classer l'onglet (type du tracker). */
export interface Neighbor {
  key: string;
  title: string;
  trackerKey: string;
  trackerName: string;
  /** Clé du type du tracker (`test`, `requirement`…) quand la définition s'est lue. */
  typeKey: string | null;
  statusName: string;
  tone: StatusTone;
  /** `todo`, `in_progress` ou `done` ; `null` quand la définition du tracker ne s'est pas lue. */
  category: string | null;
}

/** L'autre ticket n'a pas pu être lu (refus, suppression, panne) : sa ligne ne porte que sa clé. */
export type NeighborState = Neighbor | 'unreadable';

export function neighborOf(artifact: Artifact, tracker: TrackerDefinition | null): Neighbor {
  const status = tracker?.statuses.find((s) => s.key === artifact.status);
  return {
    key: artifact.key,
    title: titleOf(artifact.values),
    trackerKey: artifact.trackerKey,
    trackerName: tracker?.name ?? artifact.trackerKey,
    typeKey: tracker?.typeKey ?? null,
    statusName: status?.name ?? artifact.status,
    tone: toneOf(status?.color),
    category: status?.category ?? null,
  };
}

/** Types de tracker dont les tickets sont des cas de test : l'onglet Tests ne montre que ces liens (contrat d'URL, `urls.md`). */
export const TEST_TYPES: readonly string[] = ['test'];

export const isTest = (neighbor: Neighbor): boolean =>
  neighbor.typeKey !== null && TEST_TYPES.includes(neighbor.typeKey);

/** Un lien et ce qu'on sait de l'autre ticket, dans l'ordre de l'API. */
export interface LinkEntry {
  row: LinkRow;
  neighbor: NeighborState | undefined;
}

export const entriesOf = (
  rows: readonly LinkRow[],
  neighbors: Readonly<Record<string, NeighborState>>,
): LinkEntry[] =>
  rows.map((row) => ({ row, neighbor: row.other === null ? undefined : neighbors[row.other] }));

/** Les liens vers des cas de test, dans l'ordre de l'API. */
export const testEntries = (
  entries: readonly LinkEntry[],
): (LinkEntry & { neighbor: Neighbor })[] =>
  entries.filter(
    (e): e is LinkEntry & { neighbor: Neighbor } =>
      e.neighbor !== undefined && e.neighbor !== 'unreadable' && isTest(e.neighbor),
  );

/** Répartition des tests par catégorie de statut : le nombre de tests terminés, en cours et à faire. */
export function testSummary(tests: readonly { neighbor: Neighbor }[]): {
  total: number;
  done: number;
  inProgress: number;
  todo: number;
} {
  const count = (category: string) => tests.filter((e) => e.neighbor.category === category).length;
  const done = count('done');
  const inProgress = count('in_progress');
  return { total: tests.length, done, inProgress, todo: tests.length - done - inProgress };
}

/** Les liens de ce ticket qui attendent un acquittement. */
export const suspectCount = (rows: readonly LinkRow[]): number =>
  rows.filter((row) => row.suspect).length;

// — citations de documents (StrictDoc) —————————————————————————————————————

/** Une citation : le ticket cite un nœud d'un document indexé (`Integrations_docLinks`). */
export interface DocCitation {
  /** Source documentaire (`urd`) et identifiant du nœud cité dans cette source. */
  source: string;
  uid: string;
  title: string;
  status: string;
  /** Le nœud cité a changé (ou disparu) depuis la liaison : à acquitter après relecture. */
  suspect: boolean;
  /** Le nœud n'existe plus dans l'index. */
  orphan: boolean;
  /** Ce lien est déclaré dans le document (ATHENA_REFS) plutôt que dans Athena. */
  origin: 'athena' | 'document';
}

export function parseCitations(raw: unknown): DocCitation[] {
  if (!Array.isArray(raw)) return [];
  const result: DocCitation[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const { source, uid, title, status } = item;
    if (typeof source !== 'string' || typeof uid !== 'string') continue;
    result.push({
      source,
      uid,
      title: typeof title === 'string' ? title : '',
      status: typeof status === 'string' ? status : '',
      suspect: item['suspect'] === true,
      orphan: item['orphan'] === true,
      origin: item['origin'] === 'document' ? 'document' : 'athena',
    });
  }
  return result;
}

/** Les citations à acquitter d'abord (le bandeau en montre quelques-unes, l'onglet toutes). */
export const suspectCitations = (citations: readonly DocCitation[]): DocCitation[] =>
  citations.filter((c) => c.suspect);

/** Nombre de citations suspectes que le bandeau écrit une par une ; au-delà, il renvoie à l'onglet Liens. */
export const BANNER_MAX = 3;
