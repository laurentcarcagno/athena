import { describe, expect, it } from 'vitest';
import type { Artifact, TrackerDefinition } from '@athena/web-core';
import {
  entriesOf,
  neighborOf,
  parseCitations,
  parseLinks,
  sideOf,
  suspectCitations,
  suspectCount,
  testEntries,
  testSummary,
  type Neighbor,
} from './links-model';

const link = (extra: Record<string, unknown> = {}) => ({
  id: 'l1',
  type: 'verifies',
  direction: 'inward',
  label: 'est vérifié par',
  other: 'SAT1-TST-0003',
  suspect: false,
  hierarchical: false,
  propagatesSuspect: true,
  ordered: false,
  lagDays: 0,
  ...extra,
});

describe('parseLinks', () => {
  it('lit les lignes de l’API et ignore ce qui n’en est pas une', () => {
    const rows = parseLinks([link(), null, 'x', { id: 7 }, link({ id: 'l2', other: null })]);
    expect(rows.map((r) => r.id)).toEqual(['l1', 'l2']);
    expect(rows[0]).toMatchObject({
      direction: 'inward',
      propagatesSuspect: true,
      other: 'SAT1-TST-0003',
    });
    expect(rows[1]!.other).toBeNull();
  });

  it('une réponse qui n’est pas une liste ne donne aucun lien', () => {
    expect(parseLinks({ error: 'x' })).toEqual([]);
    expect(parseLinks(undefined)).toEqual([]);
  });

  it('les valeurs manquantes prennent une valeur sûre', () => {
    expect(parseLinks([{ id: 'a', type: 'blocks' }])).toEqual([
      {
        id: 'a',
        type: 'blocks',
        direction: 'outward',
        label: 'blocks',
        other: null,
        suspect: false,
        hierarchical: false,
        propagatesSuspect: false,
        ordered: false,
        lagDays: 0,
      },
    ]);
  });
});

describe('sideOf : le sens du flux de traçabilité', () => {
  const side = (type: string, direction: 'outward' | 'inward', ordered = false) =>
    sideOf({ type, direction, ordered });

  it('vue d’une exigence, le test qui la vérifie est en aval ; vue du test, l’exigence est en amont', () => {
    expect(side('verifies', 'inward')).toBe('downstream');
    expect(side('verifies', 'outward')).toBe('upstream');
  });

  it('une exigence raffinée est en amont de celle qui la raffine', () => {
    expect(side('refines', 'outward')).toBe('upstream');
    expect(side('refines', 'inward')).toBe('downstream');
  });

  it('un enchaînement (type ordonné, ou « bloque ») place l’origine avant la cible', () => {
    expect(side('precedes', 'outward', true)).toBe('downstream');
    expect(side('precedes', 'inward', true)).toBe('upstream');
    expect(side('blocks', 'outward')).toBe('downstream');
    expect(side('blocks', 'inward')).toBe('upstream');
  });
});

const tracker = (typeKey: string | null): TrackerDefinition => ({
  key: 'TC',
  name: 'Cas de test',
  typeKey,
  fields: [
    {
      id: '1',
      key: 'title',
      label: 'Titre',
      type: 'text',
      config: {},
      required: true,
      semanticRole: 'title',
    },
  ],
  statuses: [
    { id: 's1', key: 'todo', name: 'À passer', category: 'todo', color: 'gray' },
    { id: 's2', key: 'ok', name: 'Passé', category: 'done', color: 'green' },
  ],
  transitions: [],
});
const artifact = (key: string, status: string): Artifact => ({
  id: key,
  key,
  trackerKey: 'TC',
  status,
  values: { title: `Titre de ${key}` },
  version: 1,
});

describe('neighborOf et onglet Tests', () => {
  it('nomme le statut, sa teinte et sa catégorie ; sans définition de tracker, garde la clé du statut', () => {
    expect(neighborOf(artifact('SAT1-TST-1', 'ok'), tracker('test'))).toMatchObject({
      title: 'Titre de SAT1-TST-1',
      statusName: 'Passé',
      tone: 'green',
      category: 'done',
      typeKey: 'test',
      trackerName: 'Cas de test',
    });
    expect(neighborOf(artifact('SAT1-TST-1', 'ok'), null)).toMatchObject({
      statusName: 'ok',
      tone: 'gray',
      category: null,
      typeKey: null,
      trackerName: 'TC',
    });
  });

  it('ne garde que les liens vers un tracker de type test, résolus', () => {
    const neighbors: Record<string, Neighbor | 'unreadable'> = {
      'SAT1-TST-1': neighborOf(artifact('SAT1-TST-1', 'ok'), tracker('test')),
      'SAT1-TST-2': neighborOf(artifact('SAT1-TST-2', 'todo'), tracker('test')),
      'SAT1-REQ-9': neighborOf(artifact('SAT1-REQ-9', 'ok'), tracker('requirement')),
      'SAT1-TST-3': 'unreadable',
    };
    const rows = parseLinks(
      ['SAT1-TST-1', 'SAT1-TST-2', 'SAT1-REQ-9', 'SAT1-TST-3', 'SAT1-TST-4'].map((other, i) =>
        link({ id: `l${i}`, other }),
      ),
    );
    const tests = testEntries(entriesOf(rows, neighbors));
    expect(tests.map((e) => e.row.other)).toEqual(['SAT1-TST-1', 'SAT1-TST-2']);
    expect(testSummary(tests)).toEqual({ total: 2, done: 1, inProgress: 0, todo: 1 });
  });
});

describe('suspicion et citations', () => {
  it('compte les liens suspects', () => {
    expect(suspectCount(parseLinks([link(), link({ id: 'l2', suspect: true })]))).toBe(1);
  });

  it('lit les citations et sépare les suspectes', () => {
    const list = parseCitations([
      {
        source: 'urd',
        uid: 'REQ-1',
        title: 'Resets',
        status: 'Active',
        suspect: true,
        orphan: false,
        origin: 'document',
      },
      { source: 'urd', uid: 'REQ-2', suspect: false },
      { uid: 'sans source' },
    ]);
    expect(list).toHaveLength(2);
    expect(list[1]).toMatchObject({ title: '', origin: 'athena' });
    expect(suspectCitations(list).map((c) => c.uid)).toEqual(['REQ-1']);
  });
});
