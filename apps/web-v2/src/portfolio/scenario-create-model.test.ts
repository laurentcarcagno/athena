import { describe, expect, it } from 'vitest';
import {
  CHANGES_MAX,
  changeBodyOf,
  changeProblems,
  emptyChange,
  numberOf,
  scenarioBodyOf,
} from './scenario-create-model';

describe('« Créer un scénario » (L80)', () => {
  it('lit les nombres saisis (virgule, espaces) ; illisible : null', () => {
    expect(numberOf('1,5')).toBe(1.5);
    expect(numberOf(' -12 000 ')).toBe(-12000);
    expect(numberOf('abc')).toBeNull();
    expect(numberOf('')).toBeNull();
  });

  it('décaler un ticket : clé et décalage entier non nul, ±365 jours', () => {
    const c = { ...emptyChange('c1'), ticket: 'sat1-req-0042', shiftDays: '10' };
    expect(changeProblems(c)).toEqual([]);
    expect(changeBodyOf(c)).toEqual({
      kind: 'shift_ticket',
      ticket: 'SAT1-REQ-0042',
      shiftDays: 10,
    });
    expect(changeProblems({ ...c, shiftDays: '0' })).toEqual(['shift']);
    expect(changeProblems({ ...c, shiftDays: '1,5' })).toEqual(['shift']);
    expect(changeProblems({ ...c, ticket: ' ', shiftDays: '400' })).toEqual(['ticket', 'shift']);
  });

  it('réallouer des ETP : équipe, projet, période dans l’ordre, ETP ]0, 20]', () => {
    const c = {
      ...emptyChange('c1', 'allocate'),
      team: 'avionique',
      project: 'SAT1',
      from: '2027-01-04',
      to: '2027-03-26',
      fte: '1,5',
    };
    expect(changeBodyOf(c)).toEqual({
      kind: 'allocate',
      team: 'avionique',
      project: 'SAT1',
      from: '2027-01-04',
      to: '2027-03-26',
      fte: 1.5,
    });
    expect(changeProblems({ ...c, to: '2026-12-01' })).toEqual(['order']);
    expect(changeProblems({ ...c, from: null, fte: '0', team: '' })).toEqual([
      'team',
      'dates',
      'fte',
    ]);
  });

  it('écart budgétaire : projet et montant non nul', () => {
    const c = { ...emptyChange('c1', 'budget_delta'), project: 'SAT1', amount: '-50 000' };
    expect(changeBodyOf(c)).toEqual({ kind: 'budget_delta', project: 'SAT1', amount: -50000 });
    expect(changeProblems({ ...c, amount: '0', project: 'sat1' })).toEqual(['project', 'amount']);
  });

  it('le corps exige un nom et 1 à 30 changements valides', () => {
    const ok = { ...emptyChange('c1'), ticket: 'SAT1-REQ-0042', shiftDays: '-5' };
    expect(scenarioBodyOf(' Retard fournisseur ', [ok])).toEqual({
      name: 'Retard fournisseur',
      changes: [{ kind: 'shift_ticket', ticket: 'SAT1-REQ-0042', shiftDays: -5 }],
    });
    expect(scenarioBodyOf('', [ok])).toBeNull();
    expect(scenarioBodyOf('x', [])).toBeNull();
    expect(scenarioBodyOf('x', [ok, emptyChange('c2')])).toBeNull();
    expect(
      scenarioBodyOf(
        'x',
        Array.from({ length: CHANGES_MAX + 1 }, (_, i) => ({ ...ok, id: `c${i}` })),
      ),
    ).toBeNull();
  });
});
