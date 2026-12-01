import { describe, expect, it } from 'vitest';
import {
  ANY_NODE,
  addStatusBodyOf,
  addTransitionBodyOf,
  addSectionToLayout,
  autoLayout,
  categoryToneOf,
  diffStatusPatch,
  forSaveLayout,
  isHistoryMode,
  layoutDiffOf,
  layoutProblemsOf,
  layoutWorkflow,
  moveFieldInLayout,
  patchStatusBodyOf,
  patchFormOf,
  placeFieldInLayout,
  readLayout,
  readStatuses,
  readTrackerDef,
  readTrackerTypes,
  readTransitions,
  removeFieldFromLayout,
  removeSectionOf,
  sanitizeLayout,
  setHistoryModeBodyOf,
  setSpanOf,
  setTypeBodyOf,
  toneOfStatus,
  transitionsOfStatus,
  unplacedOf,
  type StatusView,
} from './tracker-config-model';

const STATUSES: StatusView[] = [
  { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: null, position: 0 },
  {
    id: 's2',
    key: 'review',
    name: 'En revue',
    category: 'in_progress',
    color: 'yellow',
    position: 1,
  },
  { id: 's3', key: 'closed', name: 'Fermé', category: 'done', color: null, position: 2 },
];

describe('lecture défensive de la définition (L64)', () => {
  it('lit statuts, transitions (ids résolus en clés), layout, type, mode d’historique', () => {
    const def = readTrackerDef({
      key: 'SRS',
      name: 'Exigences',
      schemaVersion: 7,
      typeKey: 'bug',
      historyMode: 'merge_request',
      layout: {
        sections: [
          {
            title: 'Général',
            fields: [
              { key: 'title', span: 3 },
              { key: 'severity', span: 1 },
            ],
          },
        ],
      },
      fields: [{ key: 'title', label: 'Titre', type: 'text' }],
      statuses: [
        { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue', position: 0 },
        {
          id: 's2',
          key: 'review',
          name: 'En revue',
          category: 'in_progress',
          color: null,
          position: 1,
        },
        { id: 's3', key: 'closed', name: 'Fermé', category: 'done', color: null, position: 2 },
        { id: 'sx', key: '', name: 'invalide' },
      ],
      transitions: [
        { id: 't1', name: 'Ouvrir', fromStatusId: null, toStatusId: 's1' },
        { id: 't2', name: 'Fermer', fromStatusId: 's2', toStatusId: 's3' },
        { id: 't3', name: 'Cassée', fromStatusId: 's1', toStatusId: 'inconnu' },
      ],
    });
    expect(def.key).toBe('SRS');
    expect(def.typeKey).toBe('bug');
    expect(def.historyMode).toBe('merge_request');
    expect(def.schemaVersion).toBe(7);
    expect(def.statuses.map((s) => s.key)).toEqual(['open', 'review', 'closed']);
    expect(def.statuses[0]!.color).toBe('blue');
    expect(def.transitions.map((t) => [t.fromKey, t.toKey])).toEqual([
      [null, 'open'],
      ['review', 'closed'],
    ]);
    expect(def.layout?.sections[0]?.fields).toEqual([
      { key: 'title', span: 3 },
      { key: 'severity', span: 1 },
    ]);
  });

  it('valeurs par défaut sûres si la réponse est illisible', () => {
    const def = readTrackerDef(null);
    expect(def.historyMode).toBe('direct');
    expect(def.layout).toBeNull();
    expect(def.statuses).toEqual([]);
    expect(def.transitions).toEqual([]);
    expect(readStatuses('non')).toEqual([]);
    expect(readTransitions('non', STATUSES)).toEqual([]);
    expect(readLayout(undefined)).toBeNull();
    expect(readLayout({ sections: 'non' })).toBeNull();
  });

  it('readTransitions garde fromStatusId inconnu comme « tout état » et ignore une cible inconnue', () => {
    const transitions = readTransitions(
      [
        { id: 't1', name: 'A', fromStatusId: 'zz', toStatusId: 's1' },
        { id: 't2', name: 'B', fromStatusId: null, toStatusId: 's2' },
      ],
      STATUSES,
    );
    expect(transitions).toHaveLength(2);
    expect(transitions[0]!.fromKey).toBeNull();
    expect(transitions[1]!.fromKey).toBeNull();
  });
});

describe('statuts : teintes, catégories, corps des écritures (L64)', () => {
  it('teinte effective = teinte choisie, sinon teinte de la catégorie', () => {
    expect(toneOfStatus({ category: 'done', color: null })).toBe('green');
    expect(toneOfStatus({ category: 'in_progress', color: null })).toBe('yellow');
    expect(toneOfStatus({ category: 'todo', color: null })).toBe('gray');
    expect(toneOfStatus({ category: 'todo', color: 'purple' })).toBe('purple');
    expect(categoryToneOf('done')).toBe('green');
  });

  it('addStatusBodyOf reprend AddStatusBody : clé, nom 1–100, catégorie, teinte', () => {
    expect(
      addStatusBodyOf({ key: 'Bloqué', name: 'x', category: 'todo', color: null }, []),
    ).toBeNull();
    expect(
      addStatusBodyOf({ key: 'blocked', name: 'x', category: 'todo', color: null }, ['blocked']),
    ).toBeNull();
    expect(
      addStatusBodyOf({ key: 'blocked', name: ' '.repeat(101), category: 'todo', color: null }, []),
    ).toBeNull();
    expect(
      addStatusBodyOf({ key: 'blocked', name: 'Bloqué', category: 'todo', color: 'red' }, []),
    ).toEqual({ key: 'blocked', name: 'Bloqué', category: 'todo', color: 'red' });
    expect(
      addStatusBodyOf({ key: 'blocked', name: 'Bloqué', category: 'todo', color: null }, []),
    ).toEqual({ key: 'blocked', name: 'Bloqué', category: 'todo', color: null });
  });

  it('patchStatusBodyOf n’envoie que les clés changées ; color: null = teinte de la catégorie', () => {
    const before = STATUSES[0]!; // open, color null
    const form = patchFormOf(before);
    expect(patchStatusBodyOf(before, form)).toEqual({});
    expect(patchStatusBodyOf(before, { ...form, name: 'Ouvert !' })).toEqual({ name: 'Ouvert !' });
    expect(patchStatusBodyOf(before, { ...form, color: 'blue' })).toEqual({ color: 'blue' });
    const colored = STATUSES[1]!; // review, color yellow
    expect(patchStatusBodyOf(colored, { ...patchFormOf(colored), color: null })).toEqual({
      color: null,
    });
    expect(patchStatusBodyOf(before, { ...form, name: '' })).toBeNull();
    const diff = diffStatusPatch(colored, { name: 'Revue', category: 'done', color: null });
    expect(diff.name).toEqual({ from: 'En revue', to: 'Revue' });
    expect(diff.category).toEqual({ from: 'in_progress', to: 'done' });
    expect(diff.color).toEqual({ from: 'yellow', to: null });
  });

  it('transitionsOfStatus compte les entrantes et sortantes (dont « tout état »)', () => {
    const transitions = readTransitions(
      [
        { id: 't1', name: 'A', fromStatusId: null, toStatusId: 's1' },
        { id: 't2', name: 'B', fromStatusId: 's1', toStatusId: 's2' },
        { id: 't3', name: 'C', fromStatusId: 's1', toStatusId: 's3' },
      ],
      STATUSES,
    );
    // « tout état » compte comme sortant de chaque statut (la transition s'y offre)
    expect(transitionsOfStatus(transitions, 'open')).toEqual({ incoming: 1, outgoing: 3 });
    expect(transitionsOfStatus(transitions, 'review')).toEqual({ incoming: 1, outgoing: 1 });
  });
});

describe('transitions : corps de POST …/transitions (L64)', () => {
  it('valide nom, statuts connus, pas de boucle sur soi-même', () => {
    expect(addTransitionBodyOf({ name: 'Fermer', from: 'open', to: 'closed' }, STATUSES)).toEqual({
      name: 'Fermer',
      from: 'open',
      to: 'closed',
    });
    expect(addTransitionBodyOf({ name: 'Ouvrir', from: null, to: 'open' }, STATUSES)).toEqual({
      name: 'Ouvrir',
      from: null,
      to: 'open',
    });
    expect(addTransitionBodyOf({ name: 'X', from: 'open', to: 'open' }, STATUSES)).toBeNull();
    expect(addTransitionBodyOf({ name: 'X', from: 'inconnu', to: 'open' }, STATUSES)).toBeNull();
    expect(addTransitionBodyOf({ name: 'X', from: 'open', to: 'inconnu' }, STATUSES)).toBeNull();
    expect(addTransitionBodyOf({ name: '', from: null, to: 'open' }, STATUSES)).toBeNull();
  });
});

describe('général : type et mode d’historique (L64)', () => {
  it('setTypeBodyOf : type connu ou null (détacher)', () => {
    expect(setTypeBodyOf('bug', ['bug', 'task'])).toEqual({ typeKey: 'bug' });
    expect(setTypeBodyOf(null, ['bug'])).toEqual({ typeKey: null });
    expect(setTypeBodyOf('inconnu', ['bug'])).toBeNull();
    expect(setTypeBodyOf('Bug', ['bug'])).toBeNull();
  });

  it('setHistoryModeBodyOf : direct | merge_request', () => {
    expect(isHistoryMode('direct')).toBe(true);
    expect(isHistoryMode('merge_request')).toBe(true);
    expect(isHistoryMode('git')).toBe(false);
    expect(setHistoryModeBodyOf('merge_request')).toEqual({ mode: 'merge_request' });
    expect(setHistoryModeBodyOf('git')).toBeNull();
  });

  it('readTrackerTypes lit les types livrés et ceux de l’organisation', () => {
    const types = readTrackerTypes([
      {
        key: 'bug',
        name: 'Anomalie',
        description: 'Défaut',
        category: 'development',
        builtin: true,
        modified: false,
      },
      { key: 'interne', name: 'Interne', category: 'management', builtin: false, modified: false },
      { name: 'sans clé' },
    ]);
    expect(types.map((t) => [t.key, t.builtin])).toEqual([
      ['bug', true],
      ['interne', false],
    ]);
    expect(readTrackerTypes(null)).toEqual([]);
  });
});

describe('disposition de la fiche : logique pure (L64)', () => {
  const fields = [
    { key: 'title', label: 'Titre', type: 'text', semanticRole: 'title' },
    { key: 'severity', label: 'Sévérité', type: 'select' },
    { key: 'description', label: 'Description', type: 'richtext' },
  ];

  it('autoLayout : titre en pleine largeur, courts sur une colonne, longs en pleine largeur à part', () => {
    const layout = autoLayout(fields, { general: 'Général', details: 'Détails' });
    expect(layout.sections).toEqual([
      {
        title: 'Général',
        fields: [
          { key: 'title', span: 3 },
          { key: 'severity', span: 1 },
        ],
      },
      { title: 'Détails', fields: [{ key: 'description', span: 3 }] },
    ]);
  });

  it('sanitizeLayout retire clés inconnues et doublons ; unplacedOf rend les champs absents', () => {
    const layout = {
      sections: [
        {
          title: 'A',
          fields: [
            { key: 'title', span: 3 as const },
            { key: 'inconnu', span: 1 as const },
            { key: 'title', span: 1 as const },
          ],
        },
      ],
    };
    const clean = sanitizeLayout(layout, fields);
    expect(clean.sections[0]!.fields).toEqual([{ key: 'title', span: 3 }]);
    expect(unplacedOf(clean, fields).map((f) => f.key)).toEqual(['severity', 'description']);
  });

  it('déplacer, placer, retirer, changer la largeur, sections', () => {
    let layout = autoLayout(fields, { general: 'Général', details: 'Détails' });
    // reculer « severity » : avant le titre dans la même section
    layout = moveFieldInLayout(layout, 'severity', -1);
    expect(layout.sections[0]!.fields.map((f) => f.key)).toEqual(['severity', 'title']);
    // en bout de section, avancer passe dans la section voisine
    layout = moveFieldInLayout(layout, 'severity', 1);
    layout = moveFieldInLayout(layout, 'severity', 1);
    expect(layout.sections[0]!.fields.map((f) => f.key)).toEqual(['title']);
    expect(layout.sections[1]!.fields.map((f) => f.key)).toEqual(['severity', 'description']);
    layout = setSpanOf(layout, 'severity', 2);
    expect(layout.sections[1]!.fields[0]).toEqual({ key: 'severity', span: 2 });
    layout = placeFieldInLayout(layout, 'description', 0); // replacé à la fin de la section 0
    expect(layout.sections[0]!.fields.map((f) => f.key)).toEqual(['title', 'description']);
    layout = removeFieldFromLayout(layout, 'description');
    expect(layout.sections[0]!.fields.map((f) => f.key)).toEqual(['title']);
    layout = addSectionToLayout(layout, 'Notes');
    expect(layout.sections).toHaveLength(3);
    layout = removeSectionOf(layout, 2);
    expect(layout.sections).toHaveLength(2);
    // retirer la dernière section possible vide les champs mais garde une section
    const one = removeSectionOf(
      { sections: [{ title: 'A', fields: [{ key: 'title', span: 3 }] }] },
      0,
    );
    expect(one.sections).toEqual([{ title: 'A', fields: [] }]);
  });

  it('forSaveLayout et layoutProblemsOf reflètent la validation de l’API', () => {
    const dirty = {
      sections: [
        { title: '  ', fields: [] },
        {
          title: 'Général',
          fields: [
            { key: 'title', span: 3 as const },
            { key: 'inconnu', span: 1 as const },
          ],
        },
      ],
    };
    expect(layoutProblemsOf(dirty, ['title'])).toEqual(['disposition : champ inconnu inconnu']);
    const saved = forSaveLayout(dirty, fields);
    expect(saved.sections).toEqual([{ title: 'Général', fields: [{ key: 'title', span: 3 }] }]);
    expect(
      layoutProblemsOf(forSaveLayout(dirty, fields), ['title', 'severity', 'description']),
    ).toEqual([]);
  });

  it('layoutDiffOf : champs déplacés, retirés (à la suite), sections renommées/ajoutées', () => {
    const before = autoLayout(fields, { general: 'Général', details: 'Détails' });
    // « severity » passe dans la section « Détails » avec une largeur de 2 ; « description » est retirée
    let after = moveFieldInLayout(before, 'severity', 1);
    after = moveFieldInLayout(after, 'severity', 1);
    after = setSpanOf(after, 'severity', 2);
    after = removeFieldFromLayout(after, 'description');
    after = {
      sections: [
        { ...after.sections[0]!, title: 'Identité' },
        ...after.sections.slice(1),
        { title: 'Notes', fields: [] },
      ],
    };
    after = forSaveLayout(after, fields);
    const diff = layoutDiffOf(before, after, fields);
    expect(diff.moved.map((m) => m.key).sort()).toEqual(['description', 'severity']);
    expect(diff.moved.find((m) => m.key === 'severity')).toMatchObject({
      from: '0|1|1',
      to: '1|0|2',
    });
    expect(diff.moved.find((m) => m.key === 'description')).toMatchObject({ to: null });
    expect(diff.unplaced).toEqual(['description']);
    // renommer une section ne « déplace » pas ses champs (la placement est indexée par section)
    expect(diff.moved.some((m) => m.key === 'title')).toBe(false);
    expect(diff.sectionsRenamed).toEqual([{ from: 'Général', to: 'Identité' }]);
    expect(diff.sectionsAdded).toBe(1);
  });
});

describe('graphe du workflow (machine à états, L64)', () => {
  it('une colonne par catégorie, nœud « tout état » quand une transition part de null', () => {
    const layout = layoutWorkflow(
      STATUSES,
      [
        {
          id: 't1',
          name: 'Ouvrir',
          fromKey: null,
          toKey: 'open',
          conditions: [],
          validators: [],
          postActions: [],
        },
        {
          id: 't2',
          name: 'Fermer',
          fromKey: 'review',
          toKey: 'closed',
          conditions: [],
          validators: [],
          postActions: [],
        },
      ],
      true,
    );
    expect(layout.nodes[0]!.id).toBe(ANY_NODE);
    expect(layout.nodes[0]!.key).toBeNull();
    const open = layout.nodes.find((n) => n.key === 'open')!;
    const review = layout.nodes.find((n) => n.key === 'review')!;
    const closed = layout.nodes.find((n) => n.key === 'closed')!;
    expect(open.x).toBeLessThan(review.x);
    expect(review.x).toBeLessThan(closed.x);
    expect(layout.edges).toHaveLength(2);
    expect(layout.edges[0]!.dashed).toBe(true);
    expect(layout.edges[1]!.dashed).toBe(false);
    expect(layout.edges[0]!.path).toMatch(/^M /);
  });

  it('sans transition « tout état » et withAny faux, pas de nœud ANY', () => {
    const layout = layoutWorkflow(
      STATUSES,
      [
        {
          id: 't2',
          name: 'Fermer',
          fromKey: 'review',
          toKey: 'closed',
          conditions: [],
          validators: [],
          postActions: [],
        },
      ],
      false,
    );
    expect(layout.nodes.some((n) => n.id === ANY_NODE)).toBe(false);
    expect(layout.edges).toHaveLength(1);
  });

  it('les transitions parallèles sont courbées (bend croissant) et les boucles ignorées', () => {
    const layout = layoutWorkflow(
      STATUSES,
      [
        {
          id: 't1',
          name: 'A',
          fromKey: 'open',
          toKey: 'closed',
          conditions: [],
          validators: [],
          postActions: [],
        },
        {
          id: 't2',
          name: 'B',
          fromKey: 'open',
          toKey: 'closed',
          conditions: [],
          validators: [],
          postActions: [],
        },
        {
          id: 't3',
          name: 'C',
          fromKey: 'open',
          toKey: 'open',
          conditions: [],
          validators: [],
          postActions: [],
        },
      ],
      false,
    );
    expect(layout.edges).toHaveLength(2);
    expect(layout.edges[0]!.path).not.toBe(layout.edges[1]!.path);
  });
});
