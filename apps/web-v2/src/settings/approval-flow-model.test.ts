import { describe, expect, it } from 'vitest';
import {
  NO_FLOW,
  emptyStep,
  flowBodyOf,
  flowDraftOf,
  flowImpactOf,
  flowUnchanged,
  moveStep,
  readFlow,
  stepProblems,
} from './approval-flow-model';

const FLOW = readFlow({
  enabled: true,
  configured: true,
  steps: [
    {
      id: 'a',
      position: 1,
      name: 'Relecture',
      kind: 'review',
      approvers: [
        { subject: 'u2', displayName: 'User Dev' },
        { subject: 'u3', displayName: 'Chef Projet' },
      ],
      role: null,
      minApprovals: 2,
    },
    {
      id: 'b',
      position: 2,
      name: 'Qualité',
      kind: 'approval',
      approvers: [],
      role: 'athena-qa',
      minApprovals: 1,
    },
    { id: 'c', name: '', kind: 'review' },
    'illisible',
  ],
});

describe('circuit d’approbation d’un tracker (L77)', () => {
  it('lit le circuit défensivement', () => {
    expect(FLOW.configured).toBe(true);
    expect(FLOW.steps.map((s) => [s.name, s.kind, s.qa, s.minApprovals])).toEqual([
      ['Relecture', 'review', false, 2],
      ['Qualité', 'approval', true, 1],
    ]);
    expect(FLOW.steps[0]?.approvers[1]).toEqual({ subject: 'u3', displayName: 'Chef Projet' });
    expect(readFlow(null)).toEqual(NO_FLOW);
  });

  it('un tracker sans circuit commence avec une étape vide, circuit activé', () => {
    expect(flowDraftOf(NO_FLOW)).toEqual({ enabled: true, steps: [emptyStep('s1')] });
    expect(flowDraftOf(FLOW).steps.map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('contrôle chaque étape comme l’API', () => {
    expect(stepProblems(emptyStep('x'))).toEqual(['name', 'designee']);
    const step = { ...emptyStep('x'), name: 'Validation', approvers: ['u2'] };
    expect(stepProblems(step)).toEqual([]);
    expect(stepProblems({ ...step, minApprovals: '2' })).toEqual(['min']);
    expect(stepProblems({ ...step, approvers: [], qa: true, minApprovals: '3' })).toEqual([]);
    expect(stepProblems({ ...step, minApprovals: 'deux' })).toEqual(['min']);
  });

  it('construit le corps du PUT, rôle qualité ou personnes nommées, personnes dédoublonnées', () => {
    const draft = flowDraftOf(FLOW);
    draft.steps[0]!.approvers = ['u2', 'u3', 'u2'];
    expect(flowBodyOf(draft)).toEqual({
      enabled: true,
      steps: [
        { name: 'Relecture', kind: 'review', approvers: ['u2', 'u3'], role: null, minApprovals: 2 },
        { name: 'Qualité', kind: 'approval', approvers: [], role: 'athena-qa', minApprovals: 1 },
      ],
    });
    expect(flowBodyOf({ enabled: true, steps: [] })).toBeNull();
    expect(flowBodyOf({ enabled: true, steps: [emptyStep('x')] })).toBeNull();
  });

  it('réordonne les étapes, sans sortir des bornes', () => {
    const draft = flowDraftOf(FLOW);
    expect(moveStep(draft, 1, -1).steps.map((s) => s.name)).toEqual(['Qualité', 'Relecture']);
    expect(moveStep(draft, 0, -1)).toBe(draft);
    expect(moveStep(draft, 1, 1)).toBe(draft);
  });

  it('l’aperçu dit l’activation, le nombre d’étapes et l’invalidation des décisions en cours', () => {
    const body = flowBodyOf(flowDraftOf(FLOW))!;
    expect(flowUnchanged(FLOW, body)).toBe(true);
    expect(flowImpactOf(FLOW, { ...body, enabled: false })).toEqual({
      activation: 'disabled',
      created: false,
      stepsBefore: 2,
      stepsAfter: 2,
      invalidates: true,
    });
    const first = flowBodyOf({
      enabled: true,
      steps: [{ ...emptyStep('s1'), name: 'Validation', approvers: ['u2'] }],
    })!;
    expect(flowUnchanged(NO_FLOW, first)).toBe(false);
    expect(flowImpactOf(NO_FLOW, first)).toMatchObject({ activation: 'enabled', created: true });
  });
});
