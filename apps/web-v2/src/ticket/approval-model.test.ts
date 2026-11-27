import { describe, expect, it } from 'vitest';
import { approvalsOf, parseApproval, type ApprovalStep } from './approval-model';

const RAW = {
  configured: true,
  enabled: true,
  state: 'pending',
  currentStep: 2,
  steps: [
    {
      id: 's1',
      position: 1,
      name: 'Relecture',
      kind: 'review',
      approvers: [{ subject: 'u-2', displayName: 'Chloé R.' }],
      role: null,
      minApprovals: 1,
      state: 'done',
      decisions: [
        {
          approver: 'u-2',
          approverName: 'Chloé R.',
          decision: 'approved',
          comment: 'Vu.',
          decidedAt: '2026-11-19T10:00:00.000Z',
        },
      ],
    },
    {
      id: 's2',
      position: 2,
      name: 'Approbation',
      kind: 'approval',
      approvers: [{ subject: 'u-3', displayName: 'Marc D.' }],
      role: 'athena-qa',
      minApprovals: 2,
      state: 'current',
      decisions: [],
    },
  ],
  invalidated: null,
  canDecide: true,
};

describe('parseApproval', () => {
  it('lit le circuit : étapes, décisions nominatives et horodatées, étape courante, droit de décider', () => {
    const view = parseApproval(RAW);
    expect(view.configured).toBe(true);
    expect(view.state).toBe('pending');
    expect(view.currentStep).toBe(2);
    expect(view.canDecide).toBe(true);
    expect(view.steps).toHaveLength(2);
    const [first, second] = view.steps as [ApprovalStep, ApprovalStep];
    expect(first.state).toBe('done');
    expect(first.decisions[0]).toMatchObject({
      approverName: 'Chloé R.',
      decision: 'approved',
      comment: 'Vu.',
      decidedAt: '2026-11-19T10:00:00.000Z',
    });
    expect(second.role).toBe('athena-qa');
    expect(second.minApprovals).toBe(2);
    expect(approvalsOf(first)).toBe(1);
    expect(approvalsOf(second)).toBe(0);
  });

  it('une réponse illisible donne un circuit non configuré, jamais une panne', () => {
    for (const raw of [null, {}, 'non', { steps: 'non', state: 'inconnu' }]) {
      const view = parseApproval(raw);
      expect(view.configured).toBe(false);
      expect(view.state).toBe('not_required');
      expect(view.steps).toEqual([]);
      expect(view.canDecide).toBe(false);
    }
  });

  it('les valeurs partielles prennent les valeurs sûres (étape en attente, décision ignorée si inconnue)', () => {
    const view = parseApproval({
      configured: true,
      steps: [
        {
          id: 's1',
          position: 1,
          name: 'X',
          approvers: [{ subject: 'u-1' }, 'non', {}],
          decisions: [{ decision: 'inconnu' }, null],
        },
      ],
      invalidated: { at: '2026-11-27T10:00:00Z', version: 4, count: 2 },
    });
    expect(view.enabled).toBe(false);
    expect(view.steps[0]!.approvers).toEqual([{ subject: 'u-1', displayName: 'u-1' }]);
    expect(view.steps[0]!.state).toBe('waiting');
    expect(view.steps[0]!.decisions).toEqual([]);
    expect(view.invalidated).toEqual({ at: '2026-11-27T10:00:00Z', version: 4, count: 2 });
  });
});
