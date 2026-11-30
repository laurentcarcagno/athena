import { describe, expect, it } from 'vitest';
import type { Hit } from '@athena/web-core';
import {
  bandCountsOf,
  bandOf,
  cellCountOf,
  openBandCountsOf,
  parseRiskMatrix,
  readRiskHits,
  RISK_ATQL,
  scoreOf,
  type RiskMatrix,
} from './risques-model';

describe('bandOf / scoreOf (ADR-0006 § 2.4)', () => {
  it('donne les quatre paliers : faible 1-4, modéré 5-9, élevé 10-16, critique 20-25', () => {
    expect(bandOf(1)).toBe('low');
    expect(bandOf(4)).toBe('low');
    expect(bandOf(5)).toBe('moderate');
    expect(bandOf(9)).toBe('moderate');
    expect(bandOf(10)).toBe('high');
    expect(bandOf(16)).toBe('high');
    expect(bandOf(20)).toBe('critical');
    expect(bandOf(25)).toBe('critical');
  });

  it('calcule le score probabilité × impact', () => {
    expect(scoreOf(4, 5)).toBe(20);
    expect(scoreOf(1, 1)).toBe(1);
  });
});

describe('parseRiskMatrix', () => {
  const matrix = parseRiskMatrix({
    cells: [
      { probability: 4, impact: 5, count: 2 },
      { probability: 1, impact: 1, count: 0 },
      { probability: 3, impact: 3, count: 1 },
      { probability: 9, impact: 9, count: 5 }, // hors 1..5 : écartée
      'inutile',
    ],
    top: [
      { key: 'ARI-RSK-0001', project: 'ARI', probability: 4, impact: 5, criticality: 20 },
      { key: 'ARI-RSK-0002', project: 'ARI', probability: 2, impact: 3 }, // criticité calculée
      { probability: 1, impact: 1 }, // sans clé : écarté
    ],
    total: 3,
  });

  it('lit les cases valides et écarte les illisibles', () => {
    expect(matrix?.cells).toHaveLength(3);
    expect(matrix?.total).toBe(3);
  });

  it('lit le top avec la criticité calculée quand elle manque', () => {
    expect(matrix?.top).toEqual([
      { key: 'ARI-RSK-0001', project: 'ARI', probability: 4, impact: 5, criticality: 20 },
      { key: 'ARI-RSK-0002', project: 'ARI', probability: 2, impact: 3, criticality: 6 },
    ]);
  });

  it('vaut null si la forme est illisible', () => {
    expect(parseRiskMatrix(null)).toBeNull();
    expect(parseRiskMatrix({})).toBeNull();
    expect(parseRiskMatrix({ cells: 'non', top: [] })).toBeNull();
  });

  it('retombe sur la somme des cases quand le total manque', () => {
    const m = parseRiskMatrix({ cells: [{ probability: 2, impact: 2, count: 3 }], top: [] });
    expect(m?.total).toBe(3);
  });
});

describe('cellCountOf / bandCountsOf', () => {
  const data: RiskMatrix = {
    cells: [
      { probability: 5, impact: 5, count: 1 },
      { probability: 4, impact: 5, count: 1 },
      { probability: 3, impact: 3, count: 2 },
      { probability: 1, impact: 2, count: 4 },
    ],
    top: [],
    total: 8,
  };

  it('donne le compte d’une case, 0 si absente', () => {
    expect(cellCountOf(data, 5, 5)).toBe(1);
    expect(cellCountOf(data, 2, 2)).toBe(0);
  });

  it('compte les risques par palier depuis les cases', () => {
    // (5,5)=25 critique, (4,5)=20 critique, (3,3)=9 modéré ×2, (1,2)=2 faible ×4
    expect(bandCountsOf(data.cells)).toEqual({ low: 4, moderate: 2, high: 0, critical: 2 });
  });
});

const hit = (over: Partial<Hit> = {}): Hit => ({
  key: 'ARI-RSK-0001',
  title: 'Panne du bus',
  tracker: 'RSK',
  status: 'open',
  statusName: 'Ouvert',
  statusColor: 'red',
  category: 'todo',
  values: {},
  version: 1,
  updatedAt: '2026-11-29T10:00:00.000Z',
  ...over,
});

describe('readRiskHits', () => {
  it('lit le registre depuis le « risk » du hit, trié par criticité décroissante', () => {
    const risks = readRiskHits({
      total: 3,
      hits: [
        hit({ key: 'ARI-RSK-0002', risk: { probability: 2, impact: 3, criticality: 6 } }),
        hit({ key: 'ARI-RSK-0001', risk: { probability: 4, impact: 5, criticality: 20 } }),
        hit({ key: 'ARI-RSK-0003', risk: { probability: 3, impact: null, criticality: null } }),
      ],
    });
    expect(risks.map((r) => r.key)).toEqual(['ARI-RSK-0001', 'ARI-RSK-0002', 'ARI-RSK-0003']);
    expect(risks[0]).toMatchObject({ probability: 4, impact: 5, criticality: 20 });
  });

  it('retombe sur les champs nommés probability / impact / criticality sans « risk »', () => {
    const risks = readRiskHits({
      total: 1,
      hits: [hit({ values: { probability: 3, impact: 4, category: 'Technique' } })],
    });
    expect(risks[0]).toMatchObject({
      probability: 3,
      impact: 4,
      criticality: 12,
      categoryText: 'Technique',
    });
  });

  it('calcule la criticité quand seuls probabilité et impact sont posés, sinon null', () => {
    expect(readRiskHits({ hits: [hit({ values: { impact: 4 } })] })[0]?.criticality).toBeNull();
    expect(
      readRiskHits({ hits: [hit({ values: { probability: 2, impact: 5 } })] })[0]?.criticality,
    ).toBe(10);
  });

  it('vaut une liste vide si la forme est illisible', () => {
    expect(readRiskHits(null)).toEqual([]);
    expect(readRiskHits({})).toEqual([]);
    expect(readRiskHits({ hits: [{}] })).toEqual([]);
  });
});

describe('openBandCountsOf', () => {
  it('compte les ouverts par palier, les clos à part', () => {
    const counts = openBandCountsOf([
      ...readRiskHits({
        hits: [
          hit({ key: 'A', risk: { probability: 5, impact: 5, criticality: 25 } }),
          hit({ key: 'B', risk: { probability: 3, impact: 3, criticality: 9 } }),
          hit({ key: 'C', risk: { probability: 1, impact: 1, criticality: 1 } }),
          hit({ key: 'D', category: 'done', risk: { probability: 5, impact: 5, criticality: 25 } }),
          hit({ key: 'E', risk: { probability: null, impact: null, criticality: null } }),
        ],
      }),
    ]);
    expect(counts).toEqual({ open: 4, low: 1, moderate: 1, high: 0, critical: 1 });
  });
});

describe('RISK_ATQL', () => {
  it('demande le registre trié par criticité décroissante', () => {
    expect(RISK_ATQL).toBe('type = risk ORDER BY criticality DESC');
  });
});
