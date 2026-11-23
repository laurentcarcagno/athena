import { describe, expect, it } from 'vitest';
import { projectOfTarget, trackerOfTarget, type CreateTarget } from './create-target';

describe('cible de création', () => {
  it('le projet et le tracker se lisent selon la portée', () => {
    const global: CreateTarget = { scope: 'global' };
    const project: CreateTarget = { scope: 'project', project: 'SAT1' };
    const tracker: CreateTarget = { scope: 'tracker', project: 'SAT1', tracker: 'BUG' };
    expect([projectOfTarget(global), trackerOfTarget(global)]).toEqual([null, null]);
    expect([projectOfTarget(project), trackerOfTarget(project)]).toEqual(['SAT1', null]);
    expect([projectOfTarget(tracker), trackerOfTarget(tracker)]).toEqual(['SAT1', 'BUG']);
  });
});
