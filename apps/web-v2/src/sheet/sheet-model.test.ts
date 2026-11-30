import { describe, expect, it } from 'vitest';
import {
  readLifecycleState,
  sheetRiskSearchPathOf,
  topRisksOf,
  SHEET_RISK_LIMIT,
} from './sheet-model';
import { readRiskHits } from '../reports/risques-model';
import { SHEET_LIFECYCLE, SHEET_RISKS } from './sheet-test-stub';

describe('fiche imprimable (L52) : modèle', () => {
  it('readLifecycleState lit l’état courant, null si illisible', () => {
    expect(readLifecycleState(SHEET_LIFECYCLE)).toEqual({
      key: 'development',
      name: 'Développement',
    });
    expect(readLifecycleState({ state: {} })).toBeNull();
    expect(readLifecycleState([])).toBeNull();
  });

  it('sheetRiskSearchPathOf pose la requête du registre bornée à 50', () => {
    expect(sheetRiskSearchPathOf('ARI')).toBe(
      `/v1/projects/ARI/search?q=${encodeURIComponent('type = risk ORDER BY criticality DESC')}&limit=50&offset=0`,
    );
  });

  it('topRisksOf garde les risques ouverts notés, du plus critique, tronqués à cinq', () => {
    const risks = readRiskHits(SHEET_RISKS);
    const top = topRisksOf(risks);
    expect(top.map((r) => r.key)).toEqual(['ARI-RSK-0003', 'ARI-RSK-0001']); // le fermé est écarté
    expect(top[0]!.criticality).toBe(20);
    expect(SHEET_RISK_LIMIT).toBe(5);
    // un registre sans score noté ne rend rien
    expect(
      topRisksOf(
        readRiskHits({ hits: [{ key: 'X', tracker: 'RSK', category: 'todo', values: {} }] }),
      ),
    ).toEqual([]);
  });
});
