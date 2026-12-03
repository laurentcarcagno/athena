import { describe, expect, it } from 'vitest';
import type { DocSummary, SearchHit } from '../documents/documents-model';
import {
  CITATION_UID_MAX,
  citationBodyOf,
  citationCandidatesOf,
  citationDocumentsOf,
} from './citation-model';
import type { DocCitation } from './links-model';

const doc = (id: string, source: string, title: string): DocSummary => ({
  id,
  source,
  path: id,
  title,
  nodes: 0,
  requirements: 0,
  sourceUrl: null,
  gitSha: null,
  indexedAt: '',
});

const hit = (uid: string, title: string): SearchHit => ({
  uid,
  document: 'Spécification',
  docId: 'srs.sdoc',
  type: 'REQUIREMENT',
  title,
  snippet: '',
  match: 'prefix',
});

const cited = (source: string, uid: string): DocCitation => ({
  source,
  uid,
  title: '',
  status: '',
  suspect: false,
  orphan: false,
  origin: 'athena',
});

describe('« Ajouter une citation » (L78)', () => {
  it('marque les nœuds déjà cités par le ticket, dans la même source seulement', () => {
    const candidates = citationCandidatesOf(
      [hit('REQ-001', 'Démarrage'), hit('REQ-002', 'Reprise')],
      'srs',
      [cited('srs', 'REQ-001'), cited('autre', 'REQ-002')],
    );
    expect(candidates.map((c) => [c.uid, c.cited])).toEqual([
      ['REQ-001', true],
      ['REQ-002', false],
    ]);
  });

  it('trie les documents par titre', () => {
    expect(
      citationDocumentsOf([doc('b', 's', 'Zêta'), doc('a', 's', 'Alpha')]).map((d) => d.id),
    ).toEqual(['a', 'b']);
  });

  it('le corps porte la source du document choisi et l’UID ; null sans document, sans nœud ou UID trop long', () => {
    const srs = doc('srs.sdoc', 'srs', 'Spécification');
    expect(citationBodyOf(srs, ' REQ-002 ')).toEqual({ source: 'srs', uid: 'REQ-002' });
    expect(citationBodyOf(undefined, 'REQ-002')).toBeNull();
    expect(citationBodyOf(srs, null)).toBeNull();
    expect(citationBodyOf(doc('x', '', 'x'), 'REQ-002')).toBeNull();
    expect(citationBodyOf(srs, 'R'.repeat(CITATION_UID_MAX + 1))).toBeNull();
  });
});
