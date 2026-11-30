import { describe, expect, it } from 'vitest';
import {
  chargeWindowOf,
  consumedTotalOf,
  fteOf,
  groupedBarsGeometry,
  monthLabelOf,
  parseAllocations,
  parsePlannedVsConsumed,
  parseTimeCost,
  plannedTotalOf,
  plannedVsConsumedPathOf,
  totalFteOf,
} from './charge-model';
import {
  ALLOCATIONS_RESPONSE,
  PLANNED_VS_CONSUMED_RESPONSE,
  TIME_COST_RESPONSE,
} from './reports-test-stub';

describe('rapport Charge (L52) : allocations', () => {
  it('parseAllocations lit les allocations nominatives et génériques, ignore les lignes illisibles', () => {
    const all = parseAllocations([...ALLOCATIONS_RESPONSE, { id: 'x' }, null]);
    expect(all).toHaveLength(2);
    expect(all![0]).toMatchObject({
      subject: 'ada.dev',
      team: null,
      from: '2026-01-05',
      to: null,
      fte: 0.5,
    });
    expect(all![1]).toMatchObject({
      subject: null,
      team: 'plateforme',
      roleLabel: 'Développeur',
      to: '2026-06-30',
      fte: 2,
    });
    expect(parseAllocations({})).toBeNull();
  });

  it('totalFteOf somme les ETP, fteOf formate dans la langue', () => {
    const all = parseAllocations(ALLOCATIONS_RESPONSE)!;
    expect(totalFteOf(all)).toBeCloseTo(2.5);
    expect(fteOf(0.5, 'fr-FR')).toBe('0,5');
    expect(fteOf(2, 'fr-FR')).toBe('2');
  });
});

describe('rapport Charge (L52) : planifié contre consommé', () => {
  it('parsePlannedVsConsumed lit les périodes et le consommé par personne', () => {
    const parsed = parsePlannedVsConsumed(PLANNED_VS_CONSUMED_RESPONSE);
    expect(parsed).not.toBeNull();
    expect(parsed!.periods).toHaveLength(6);
    expect(parsed!.byPerson).toEqual([{ subject: 'ada.dev', name: 'Ada', consumedMinutes: 16320 }]);
    expect(parsePlannedVsConsumed([])).toBeNull();
    expect(parsePlannedVsConsumed({ periods: 'x' })).toBeNull();
  });

  it('chargeWindowOf : six mois autour d’aujourd’hui, en UTC, bornes injectables', () => {
    const w = chargeWindowOf(new Date('2026-11-29T15:00:00Z'));
    expect(w).toEqual({ from: '2026-09-01', to: '2027-02-28' });
    const w2 = chargeWindowOf(new Date('2026-01-31T23:00:00Z'));
    expect(w2).toEqual({ from: '2025-11-01', to: '2026-04-30' });
  });

  it('plannedVsConsumedPathOf pose from, to et granularity=month', () => {
    expect(plannedVsConsumedPathOf('ARI', { from: '2026-09-01', to: '2027-02-28' })).toBe(
      '/v1/projects/ARI/planned-vs-consumed?from=2026-09-01&to=2027-02-28&granularity=month',
    );
  });

  it('totaux de la fenêtre et géométrie des barres groupées', () => {
    const periods = parsePlannedVsConsumed(PLANNED_VS_CONSUMED_RESPONSE)!.periods;
    expect(plannedTotalOf(periods)).toBe(6 * 7488);
    expect(consumedTotalOf(periods)).toBe(6240 + 7200 + 2880);
    const g = groupedBarsGeometry(periods, 600, 240, 28);
    expect(g.bars).toHaveLength(6);
    expect(g.max).toBe(7488);
    const planned = g.barOf(0, 'planned');
    const consumed = g.barOf(0, 'consumed');
    // la barre planifiée (7488 = max) atteint le haut de la zone, la consommée est plus basse
    expect(planned.y).toBeLessThan(consumed.y);
    expect(planned.x).toBeLessThan(consumed.x);
    expect(planned.height).toBeGreaterThan(consumed.height);
    expect(g.centerOf(0)).toBeCloseTo((600 - 56) / 12 + 28);
  });

  it('monthLabelOf : « 2026-11 » devient le mois localisé, clé illisible rendue telle quelle', () => {
    expect(monthLabelOf('2026-11', 'fr-FR')).toMatch(/nov/i);
    expect(monthLabelOf('2026-11', 'fr-FR')).not.toBe('2026-11');
    expect(monthLabelOf('nimporte', 'fr-FR')).toBe('nimporte');
  });
});

describe('rapport Charge (L52) : coût du temps passé', () => {
  it('parseTimeCost lit coût, minutes et minutes non valorisées', () => {
    expect(parseTimeCost(TIME_COST_RESPONSE)).toEqual({
      cost: 1224,
      minutes: 16320,
      unpricedMinutes: 0,
    });
    expect(parseTimeCost({ cost: 1 })).toBeNull();
    expect(parseTimeCost('x')).toBeNull();
  });
});
