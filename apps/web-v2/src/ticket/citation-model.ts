import type { DocSummary, SearchHit } from '../documents/documents-model';
import type { DocCitation } from './links-model';

/**
 * Modèle pur de « Ajouter une citation » (L78, phase L) : le ticket cite un nœud d'un document StrictDoc indexé.
 *
 * Sources (API figée) : les documents du projet (`GET …/docs`, chacun avec sa source), la recherche dans un document
 * (`GET …/docs/search?q=…&doc=…`, qui ne rend pas la source : elle vient du document choisi) et l'écriture
 * `POST …/artifacts/:clé/doc-links` `{ source, uid }` (`Integrations_docLink`).
 */

/** Un résultat proposé : déjà cité par le ticket, il reste visible mais ne se choisit pas. */
export interface CitationCandidate {
  uid: string;
  title: string;
  type: string;
  snippet: string;
  cited: boolean;
}

export function citationCandidatesOf(
  hits: readonly SearchHit[],
  source: string,
  cited: readonly DocCitation[],
): CitationCandidate[] {
  const taken = new Set(cited.filter((c) => c.source === source).map((c) => c.uid));
  return hits.map((hit) => ({
    uid: hit.uid,
    title: hit.title,
    type: hit.type,
    snippet: hit.snippet,
    cited: taken.has(hit.uid),
  }));
}

/** Les documents proposés, triés par titre ; l'identifiant de l'option est l'identifiant du document. */
export const citationDocumentsOf = (documents: readonly DocSummary[]): DocSummary[] =>
  [...documents].sort((a, b) => a.title.localeCompare(b.title));

export const CITATION_UID_MAX = 200;

/** Le corps de l'écriture ; `null` sans document ou sans nœud valide. */
export function citationBodyOf(
  document: DocSummary | undefined,
  uid: string | null,
): { source: string; uid: string } | null {
  if (!document || document.source === '' || uid === null) return null;
  const u = uid.trim();
  if (u === '' || u.length > CITATION_UID_MAX) return null;
  return { source: document.source, uid: u };
}
