import { describe, expect, it } from 'vitest';
import {
  anchorOf,
  categoryTone,
  coveragePercent,
  docTreeRows,
  groupBySource,
  outlineOf,
  parseCitations,
  parseCoverage,
  parseDocTree,
  parseDocuments,
  parseIndexResult,
  parseNodeDetail,
  parseSearchHits,
  parseWritebackResult,
  sourceOfDocId,
  type DocNode,
} from './documents-model';

const node = (partial: Partial<DocNode> & { position: number }): DocNode => ({
  uid: null,
  type: 'TEXT',
  title: '',
  statement: '',
  status: '',
  depth: 0,
  parentUid: null,
  citations: 0,
  ...partial,
});

describe('documents-model : lecture des réponses', () => {
  it('parseDocuments ignore les entrées illisibles et trie par source puis chemin', () => {
    const docs = parseDocuments([
      {
        id: 'urd.docs-urd',
        source: 'urd',
        path: 'docs/urd.sdoc',
        title: 'Exigences utilisateur',
        nodes: 5,
        requirements: 2,
        sourceUrl: 'https://…',
        gitSha: 'abc',
        indexedAt: '2026-11-06T10:00:00.000Z',
      },
      { id: '', source: 'x' },
      'nœud',
      {
        id: 'srs.docs-srs',
        source: 'srs',
        path: 'docs/srs.sdoc',
        title: 'SRS',
        nodes: 'beaucoup',
        requirements: -2,
        sourceUrl: null,
        gitSha: null,
        indexedAt: '',
      },
    ]);
    expect(docs.map((d) => d.id)).toEqual(['srs.docs-srs', 'urd.docs-urd']);
    expect(docs[0]!.nodes).toBe(0);
    expect(docs[0]!.requirements).toBe(0);
    expect(docs[1]!.sourceUrl).toBe('https://…');
  });

  it('parseDocTree relit le document et les nœuds, tronqué compris', () => {
    const tree = parseDocTree({
      document: {
        id: 'urd.docs-urd',
        source: 'urd',
        path: 'docs/urd.sdoc',
        title: 'URD',
        nodes: 2,
        requirements: 1,
        sourceUrl: null,
        gitSha: null,
        indexedAt: '',
      },
      nodes: [
        {
          uid: 'URD-1',
          type: 'REQUIREMENT',
          title: 'Authentification',
          statement: '…',
          status: 'validé',
          depth: 1,
          parentUid: '~urd.docs-urd:0',
          position: 1,
          citations: 3,
        },
        {
          uid: null,
          type: 'SECTION',
          title: 'Connexion',
          statement: '',
          status: '',
          depth: 0,
          parentUid: null,
          position: 0,
          citations: 0,
        },
      ],
      truncated: true,
    });
    expect(tree).not.toBeNull();
    expect(tree!.truncated).toBe(true);
    expect(tree!.nodes).toHaveLength(2);
    expect(tree!.nodes[0]!.citations).toBe(3);
    expect(parseDocTree({})).toBeNull();
    expect(parseDocTree(null)).toBeNull();
  });

  it('parseSearchHits garde les types de correspondance connus', () => {
    const hits = parseSearchHits([
      {
        uid: 'URD-1',
        docId: 'urd.docs-urd',
        document: 'URD',
        type: 'REQUIREMENT',
        title: 'Auth',
        snippet: '…',
        match: 'uid',
      },
      { uid: 'URD-12', docId: 'urd.docs-urd', match: 'étrange' },
      { uid: '' },
    ]);
    expect(hits).toHaveLength(2);
    expect(hits[1]!.match).toBe('text');
    expect(hits[1]!.title).toBe('URD-12');
  });

  it('parseNodeDetail exige un UID', () => {
    expect(
      parseNodeDetail({
        uid: 'URD-1',
        source: 'urd',
        docId: 'urd.docs-urd',
        document: 'URD',
        sourceUrl: null,
        parents: ['S-1', 7],
      }),
    ).toMatchObject({ uid: 'URD-1', parents: ['S-1'] });
    expect(parseNodeDetail({ uid: null })).toBeNull();
  });

  it('parseCitations et parseCoverage bornent les valeurs', () => {
    expect(
      parseCitations([
        {
          key: 'ARI-BUG-0001',
          tracker: 'BUG',
          title: 'Crash',
          status: 'Ouvert',
          category: 'todo',
          suspect: true,
          origin: 'document',
        },
        { key: '' },
      ]),
    ).toEqual([
      {
        key: 'ARI-BUG-0001',
        tracker: 'BUG',
        title: 'Crash',
        status: 'Ouvert',
        category: 'todo',
        suspect: true,
        origin: 'document',
      },
    ]);
    expect(
      parseCoverage({
        total: 4,
        covered: 9,
        requirementsWithoutArtifact: ['URD-9'],
        artifactsWithoutRequirement: 'non',
      }),
    ).toEqual({
      total: 4,
      covered: 4,
      requirementsWithoutArtifact: ['URD-9'],
      artifactsWithoutRequirement: [],
    });
    expect(parseCoverage(null)).toBeNull();
  });

  it('parseIndexResult et parseWritebackResult lisent les écritures admin', () => {
    expect(
      parseIndexResult({ nodes: 5, written: 2, removed: 1, files: 3, sha: 'a1b2c3d4' }),
    ).toEqual({
      nodes: 5,
      linksCreated: 0,
      linksSuspected: 0,
      written: 2,
      removed: 1,
      files: 3,
      sha: 'a1b2c3d4',
    });
    expect(
      parseWritebackResult({
        files: 1,
        updatedNodes: 2,
        mergeRequest: { iid: 7, webUrl: 'https://gitlab/…/merge_requests/7' },
      }),
    ).toEqual({
      files: 1,
      updatedNodes: 2,
      mergeRequest: { iid: 7, webUrl: 'https://gitlab/…/merge_requests/7' },
    });
    expect(parseWritebackResult({ mergeRequest: { iid: 'x' } }).mergeRequest).toBeNull();
  });
});

describe('documents-model : arbre du document', () => {
  const nodes: DocNode[] = [
    node({ position: 0, type: 'SECTION', title: 'Connexion', depth: 0 }),
    node({
      position: 1,
      uid: 'URD-1',
      type: 'REQUIREMENT',
      title: 'Authentification',
      depth: 1,
      parentUid: '~d:0',
      citations: 2,
    }),
    node({ position: 2, type: 'TEXT', statement: 'Un texte.', depth: 1 }),
    node({ position: 3, uid: 'URD-2', type: 'REQUIREMENT', title: 'Journalisation', depth: 1 }),
    node({ position: 4, type: 'SECTION', title: 'Audit', depth: 0 }),
    node({ position: 5, uid: 'URD-3', type: 'REQUIREMENT', title: 'Traces', depth: 1 }),
  ];

  it('docTreeRows aplatit par profondeur et ordre de lecture, tout déplié par défaut', () => {
    const rows = docTreeRows(nodes);
    expect(rows.map((r) => r.id)).toEqual(['n-0', 'URD-1', 'n-2', 'URD-2', 'n-4', 'URD-3']);
    expect(rows.map((r) => r.level)).toEqual([1, 2, 2, 2, 1, 2]);
    expect(rows[0]).toMatchObject({ posinset: 1, setsize: 2, hasChildren: true });
    expect(rows[1]).toMatchObject({ posinset: 1, setsize: 3, hasChildren: false });
  });

  it('docTreeRows replie une section et ses descendants', () => {
    const rows = docTreeRows(nodes, new Set(['n-0']));
    expect(rows.map((r) => r.id)).toEqual(['n-0', 'n-4', 'URD-3']);
    expect(rows[0]!.hasChildren).toBe(true);
  });

  it('anchorOf utilise l’UID, sinon la position', () => {
    expect(anchorOf(node({ position: 3, uid: 'URD-2' }))).toBe('URD-2');
    expect(anchorOf(node({ position: 3 }))).toBe('n-3');
  });

  it('outlineOf ne garde que sections et exigences', () => {
    expect(outlineOf(nodes).map((n) => n.type)).toEqual([
      'SECTION',
      'REQUIREMENT',
      'REQUIREMENT',
      'SECTION',
      'REQUIREMENT',
    ]);
  });
});

describe('documents-model : divers', () => {
  it('groupBySource regroupe et trie par source', () => {
    const groups = groupBySource(
      parseDocuments([
        {
          id: 'urd.b',
          source: 'urd',
          path: 'b.sdoc',
          title: 'B',
          nodes: 1,
          requirements: 0,
          sourceUrl: null,
          gitSha: null,
          indexedAt: '',
        },
        {
          id: 'srs.a',
          source: 'srs',
          path: 'a.sdoc',
          title: 'A',
          nodes: 1,
          requirements: 0,
          sourceUrl: null,
          gitSha: null,
          indexedAt: '',
        },
        {
          id: 'urd.a',
          source: 'urd',
          path: 'a.sdoc',
          title: 'A',
          nodes: 1,
          requirements: 0,
          sourceUrl: null,
          gitSha: null,
          indexedAt: '',
        },
      ]),
    );
    expect(groups.map((g) => [g.source, g.docs.map((d) => d.id)])).toEqual([
      ['srs', ['srs.a']],
      ['urd', ['urd.a', 'urd.b']],
    ]);
  });

  it('coveragePercent vaut nul sans exigence', () => {
    expect(
      coveragePercent({
        total: 0,
        covered: 0,
        requirementsWithoutArtifact: [],
        artifactsWithoutRequirement: [],
      }),
    ).toBeNull();
    expect(
      coveragePercent({
        total: 4,
        covered: 3,
        requirementsWithoutArtifact: [],
        artifactsWithoutRequirement: [],
      }),
    ).toBe(75);
  });

  it('sourceOfDocId et categoryTone', () => {
    expect(sourceOfDocId('urd.docs-urd')).toBe('urd');
    expect(categoryTone('done')).toBe('green');
    expect(categoryTone('doing')).toBe('yellow');
    expect(categoryTone('todo')).toBe('gray');
  });
});
