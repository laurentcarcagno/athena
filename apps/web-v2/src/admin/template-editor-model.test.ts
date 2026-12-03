import { describe, expect, it } from 'vitest';
import type { Template } from './admin-model';
import {
  draftOf,
  readTemplateCatalog,
  templateBodyOf,
  templateChanges,
  templateProblems,
  widgetOfKind,
} from './template-editor-model';

const TEMPLATE: Template = {
  key: 'pilotage-chef',
  type: 'home',
  name: 'Pilotage du chef',
  description: 'Le quotidien',
  roles: ['athena-pm'],
  natures: [],
  projectRoles: [],
  tabs: [
    { name: 'Principal', widgets: [{ kind: 'mentions', x: 0, y: 0 }, { kind: 'approvals' }] },
    { name: 'Suivi', widgets: [{ kind: 'activity' }] },
  ],
  builtin: false,
  hidden: false,
  derivedFrom: null,
};

describe('éditeur de gabarit (L82)', () => {
  it('lit le catalogue ; une carte ajoutée prend la taille du catalogue, sans place', () => {
    expect(readTemplateCatalog({ kinds: [{ kind: 'mentions', size: 'S' }, { x: 1 }] })).toEqual([
      { kind: 'mentions', size: 'S' },
    ]);
    expect(readTemplateCatalog({})).toBeNull();
    expect(widgetOfKind({ kind: 'velocity', size: 'L' })).toEqual({ kind: 'velocity', size: 'L' });
    expect(widgetOfKind({ kind: 'x', size: '?' })).toEqual({ kind: 'x' });
  });

  it('signale nom, rôles, onglets vides ou en double et cartes non permises', () => {
    const draft = draftOf(TEMPLATE);
    expect(templateProblems(draft, new Set(['mentions', 'approvals', 'activity']))).toEqual([]);
    draft.name = ' ';
    draft.roles = [];
    draft.tabs[1]!.name = 'principal';
    expect(templateProblems(draft, new Set(['mentions', 'activity'])).map((p) => p.kind)).toEqual([
      'name',
      'roles',
      'cardForbidden',
      'tabDuplicate',
    ]);
    expect(templateProblems(draft, null).map((p) => p.kind)).toEqual([
      'name',
      'roles',
      'tabDuplicate',
    ]);
  });

  it('le corps garde type, natures et rôles dans le projet ; les cartes gardées gardent leur place', () => {
    const draft = draftOf(TEMPLATE);
    draft.name = ' Pilotage ';
    draft.tabs[0]!.widgets.push({ local: 'n1', widget: { kind: 'velocity', size: 'L' } });
    expect(templateBodyOf(TEMPLATE, draft)).toEqual({
      type: 'home',
      name: 'Pilotage',
      description: 'Le quotidien',
      roles: ['athena-pm'],
      natures: [],
      projectRoles: [],
      tabs: [
        {
          name: 'Principal',
          widgets: [
            { kind: 'mentions', x: 0, y: 0 },
            { kind: 'approvals' },
            { kind: 'velocity', size: 'L' },
          ],
        },
        { name: 'Suivi', widgets: [{ kind: 'activity' }] },
      ],
    });
  });

  it('dit les changements : nom, rôles, onglets ajoutés, renommés, retirés, cartes ajoutées et retirées', () => {
    const draft = draftOf(TEMPLATE);
    expect(templateChanges(TEMPLATE, draft)).toEqual([]);
    draft.name = 'Pilotage';
    draft.roles = ['athena-qa'];
    draft.tabs[0]!.name = 'Accueil';
    draft.tabs[0]!.widgets = [
      draft.tabs[0]!.widgets[0]!,
      { local: 'n1', widget: { kind: 'velocity' } },
    ];
    draft.tabs = [draft.tabs[0]!, { local: 'n2', name: 'Qualité', widgets: [] }];
    expect(templateChanges(TEMPLATE, draft)).toEqual([
      { kind: 'name', before: 'Pilotage du chef', after: 'Pilotage' },
      { kind: 'rolesAdded', roles: ['athena-qa'] },
      { kind: 'rolesRemoved', roles: ['athena-pm'] },
      { kind: 'tabRenamed', before: 'Principal', after: 'Accueil' },
      { kind: 'cardsAdded', tab: 'Accueil', count: 1 },
      { kind: 'cardsRemoved', tab: 'Accueil', count: 1 },
      { kind: 'tabAdded', name: 'Qualité', cards: 0 },
      { kind: 'tabRemoved', name: 'Suivi' },
    ]);
  });
});
