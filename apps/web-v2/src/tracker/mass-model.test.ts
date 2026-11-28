import { describe, expect, it } from 'vitest';
import type { TrackerDefinition } from '@athena/web-core';
import {
  applicableTransitionsOf,
  assigneeFieldOf,
  readLinkTypes,
  readSprints,
  reverseTransitionOf,
  statusIdOf,
  transitionAppliesTo,
  type MassItem,
} from './mass-model';

const DEF = {
  key: 'SRS',
  name: 'Exigences',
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
    {
      id: '2',
      key: 'assignee',
      label: 'Responsable',
      type: 'user',
      config: {},
      required: false,
      semanticRole: 'assignee',
    },
  ],
  statuses: [
    { id: 's1', key: 'open', name: 'Ouvert', category: 'todo' },
    { id: 's2', key: 'review', name: 'En revue', category: 'doing' },
    { id: 's3', key: 'done', name: 'Terminé', category: 'done' },
  ],
  transitions: [
    { id: 't1', name: 'Mettre en revue', fromStatusId: 's1', toStatusId: 's2' },
    { id: 't2', name: 'Terminer', fromStatusId: 's2', toStatusId: 's3' },
    { id: 't3', name: 'Reprendre', fromStatusId: 's2', toStatusId: 's1' },
    { id: 't4', name: 'Réouvrir', fromStatusId: null, toStatusId: 's1' },
  ],
} as unknown as TrackerDefinition;

const item = (key: string, status: string): MassItem => ({
  key,
  version: 1,
  status,
  values: {},
});

describe('mass-model', () => {
  it('assigneeFieldOf trouve le champ de rôle sémantique « assignee »', () => {
    expect(assigneeFieldOf(DEF)?.key).toBe('assignee');
    const without = {
      ...DEF,
      fields: DEF.fields.filter((f) => f.semanticRole !== 'assignee'),
    } as TrackerDefinition;
    expect(assigneeFieldOf(without)).toBeNull();
  });

  it('applicableTransitionsOf : depuis tout état ou depuis l’état d’un ticket sélectionné', () => {
    const defOf = () => DEF;
    const list = applicableTransitionsOf(defOf, [item('A-1', 'open')]);
    expect(list.map((t) => t.name).sort()).toEqual(['Mettre en revue', 'Réouvrir']);
    const mixed = applicableTransitionsOf(defOf, [item('A-1', 'open'), item('A-2', 'review')]);
    expect(mixed.map((t) => t.name).sort()).toEqual([
      'Mettre en revue',
      'Reprendre',
      'Réouvrir',
      'Terminer',
    ]);
  });

  it('applicableTransitionsOf : board multi-trackers, chaque ticket avec la définition de son tracker', () => {
    const other = {
      ...DEF,
      key: 'TSK',
      statuses: [
        { id: 't1', key: 'todo', name: 'À faire', category: 'todo' },
        { id: 't2', key: 'done', name: 'Terminé', category: 'done' },
      ],
      transitions: [{ id: 'tt1', name: 'Terminer', fromStatusId: 't1', toStatusId: 't2' }],
    } as TrackerDefinition;
    const defs = new Map([
      ['SRS', DEF],
      ['TSK', other],
    ]);
    const defOf = (i: MassItem) => defs.get(i.tracker ?? '');
    const list = applicableTransitionsOf(defOf, [
      { ...item('ARI-SRS-0001', 'open'), tracker: 'SRS' },
      { ...item('ARI-TSK-0002', 'todo'), tracker: 'TSK' },
    ]);
    // « Terminer » du tracker TSK n'apparaît qu'à travers la définition de TSK, pas celle de SRS
    expect(list.map((t) => t.name).sort()).toEqual(['Mettre en revue', 'Réouvrir', 'Terminer']);
  });

  it('transitionAppliesTo : from null s’applique à tout, sinon à l’état du ticket', () => {
    expect(transitionAppliesTo(DEF, { fromStatusId: null }, item('A-1', 'done'))).toBe(true);
    expect(transitionAppliesTo(DEF, { fromStatusId: 's1' }, item('A-1', 'open'))).toBe(true);
    expect(transitionAppliesTo(DEF, { fromStatusId: 's1' }, item('A-1', 'review'))).toBe(false);
  });

  it('reverseTransitionOf : exacte d’abord, puis depuis tout état ; null sinon', () => {
    // open -> review : « Reprendre » ramène review -> open (exacte)
    expect(reverseTransitionOf(DEF, statusIdOf(DEF, 'open')!, statusIdOf(DEF, 'review')!)).toBe(
      'Reprendre',
    );
    // review -> done : pas d’exacte (done -> review), mais « Réouvrir » ramène vers open… non : toStatusId doit être review.
    // Ici aucune transition ne va vers « open » depuis « done » sauf « Réouvrir » (from null, to open) : to=open, from=done.
    expect(
      reverseTransitionOf(DEF, statusIdOf(DEF, 'review')!, statusIdOf(DEF, 'done')!),
    ).toBeNull();
    // open -> done : pas d’exacte, « Réouvrir » (from null, to open) ramène à open
    expect(reverseTransitionOf(DEF, statusIdOf(DEF, 'open')!, statusIdOf(DEF, 'done')!)).toBe(
      'Réouvrir',
    );
  });

  it('readSprints ne garde que les sprints non clos et tolère une réponse illisible', () => {
    expect(readSprints('n’importe quoi')).toEqual([]);
    expect(
      readSprints([
        { id: 's1', name: 'Sprint 14', state: 'active' },
        { id: 's2', name: 'Sprint 15', state: 'planned' },
        { id: 's3', name: 'Sprint 13', state: 'closed' },
        { id: 42 },
      ]),
    ).toEqual([
      { id: 's1', name: 'Sprint 14', state: 'active' },
      { id: 's2', name: 'Sprint 15', state: 'planned' },
    ]);
  });

  it('readLinkTypes ne garde que les types nommés', () => {
    expect(readLinkTypes(null)).toEqual([]);
    expect(
      readLinkTypes([
        { key: 'blocks', outwardLabel: 'bloque', inwardLabel: 'est bloqué par' },
        { key: 1 },
      ]),
    ).toEqual([{ key: 'blocks', outwardLabel: 'bloque', inwardLabel: 'est bloqué par' }]);
  });
});
