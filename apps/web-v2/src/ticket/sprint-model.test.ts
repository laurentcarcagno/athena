import { describe, expect, it } from 'vitest';
import {
  TO_BACKLOG,
  readItemSprint,
  sprintMoveOf,
  sprintRightsOf,
  sprintTargetsOf,
} from './sprint-model';

const ACTIVE = { id: 'sp1', name: 'Sprint 12', state: 'active' };

describe('champ Sprint de la fiche (L78)', () => {
  it('lit le sprint du ticket défensivement ; un sprint clos vaut « aucun »', () => {
    expect(readItemSprint({ sprint: ACTIVE })).toEqual(ACTIVE);
    expect(readItemSprint({ sprint: null })).toBeNull();
    expect(readItemSprint({ sprint: { ...ACTIVE, state: 'closed' } })).toBeNull();
    expect(readItemSprint({ sprint: { id: '', name: 'x' } })).toBeNull();
    expect(readItemSprint('illisible')).toBeNull();
  });

  it('droits : un membre d’équipe ajoute un ticket hors sprint ; seul le responsable le change de sprint', () => {
    expect(sprintRightsOf(null, true, false)).toEqual({ add: true, move: false });
    expect(sprintRightsOf(null, false, false)).toEqual({ add: false, move: false });
    expect(sprintRightsOf(ACTIVE, true, false)).toEqual({ add: false, move: false });
    expect(sprintRightsOf(ACTIVE, true, true)).toEqual({ add: false, move: true });
  });

  it('propose les sprints ouverts, sauf celui du ticket', () => {
    const sprints = [ACTIVE, { id: 'sp2', name: 'Sprint 13', state: 'planned' }];
    expect(sprintTargetsOf(sprints, ACTIVE).map((s) => s.id)).toEqual(['sp2']);
    expect(sprintTargetsOf(sprints, null).map((s) => s.id)).toEqual(['sp1', 'sp2']);
  });

  it('un changement de sprint retire puis ajoute ; rien à faire si la cible ne change rien', () => {
    expect(sprintMoveOf(null, 'sp2')).toEqual({ remove: null, add: 'sp2' });
    expect(sprintMoveOf(ACTIVE, 'sp2')).toEqual({ remove: 'sp1', add: 'sp2' });
    expect(sprintMoveOf(ACTIVE, TO_BACKLOG)).toEqual({ remove: 'sp1', add: null });
    expect(sprintMoveOf(ACTIVE, 'sp1')).toBeNull();
    expect(sprintMoveOf(null, TO_BACKLOG)).toBeNull();
    expect(sprintMoveOf(ACTIVE, '')).toBeNull();
  });
});
