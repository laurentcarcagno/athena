import { describe, expect, it } from 'vitest';
import {
  EMPTY_TRACKER_DRAFT,
  normalizeTrackerKey,
  readTrackerTemplateChoices,
  readTrackerTypeChoices,
  specOf,
  trackerBodyOf,
  trackerImpactOf,
  trackerProblems,
  type DefaultNames,
  type OriginCatalog,
} from './tracker-create-model';

const NAMES: DefaultNames = {
  title: 'Titre',
  open: 'À faire',
  inProgress: 'En cours',
  done: 'Terminé',
  start: 'Démarrer',
  finish: 'Terminer',
  reopen: 'Rouvrir',
};

const templates = readTrackerTemplateChoices([
  {
    key: 'anomalies',
    name: 'Anomalies',
    description: 'Défauts',
    tracker: {
      key: 'BUG',
      typeKey: 'bug',
      description: 'Défauts constatés',
      layout: { sections: [] },
      fields: [
        { key: 'title', label: 'Titre', type: 'text', required: true, readRoles: ['qa'] },
        { key: 'x', label: '', type: 'text' },
      ],
      statuses: [
        { key: 'new', name: 'Nouveau', category: 'todo', color: 'blue' },
        { key: 'closed', name: 'Clos', category: 'done' },
        { key: 'bad', name: 'Mauvais', category: 'autre' },
      ],
      transitions: [
        { name: 'Clore', from: 'new', to: 'closed', validators: [] },
        { name: 'Vers absent', from: 'new', to: 'bad' },
        { name: 'Rouvrir', from: null, to: 'new' },
      ],
    },
  },
  { key: 'sans-statut', name: 'Vide', tracker: { key: 'VID', statuses: [] } },
  { key: 'sans-tracker', name: 'Rien' },
]);

const types = readTrackerTypeChoices([
  {
    key: 'risk',
    name: 'Risque',
    description: 'Risque projet',
    baseFields: [
      { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
      { key: 'impact', label: 'Impact', type: 'number', config: { min: 1, max: 5 } },
    ],
  },
  { key: 'note', name: 'Note', baseFields: [{ key: 'body', label: 'Corps', type: 'richtext' }] },
  { name: 'sans clé' },
]);

const catalog: OriginCatalog = { templates, types };
const none = new Set<string>();

describe('lecture des départs (L74)', () => {
  it('gabarits : champs, statuts et transitions lisibles seulement ; sans statut, le gabarit est écarté', () => {
    expect(templates.map((t) => t.key)).toEqual(['anomalies']);
    const spec = templates[0]!.spec;
    expect(spec.typeKey).toBe('bug');
    expect(spec.description).toBe('Défauts constatés');
    expect(spec.fields).toEqual([{ key: 'title', label: 'Titre', type: 'text', required: true }]);
    expect(spec.statuses).toEqual([
      { key: 'new', name: 'Nouveau', category: 'todo', color: 'blue' },
      { key: 'closed', name: 'Clos', category: 'done' },
    ]);
    // la transition vers un statut écarté l'est aussi
    expect(spec.transitions.map((t) => t.name)).toEqual(['Clore', 'Rouvrir']);
    expect(spec.layout).toEqual({ sections: [] });
  });

  it('types : clé requise, champs de base', () => {
    expect(types.map((t) => t.key)).toEqual(['risk', 'note']);
    expect(types[0]!.baseFields.map((f) => f.key)).toEqual(['title', 'impact']);
    expect(readTrackerTypeChoices('x')).toEqual([]);
  });
});

describe('départs', () => {
  it('vierge : champ Titre, trois statuts, trois transitions dont « Rouvrir » depuis tout statut', () => {
    const spec = specOf('', catalog, NAMES)!;
    expect(spec.typeKey).toBeNull();
    expect(spec.fields.map((f) => f.key)).toEqual(['title']);
    expect(spec.statuses.map((s) => s.category)).toEqual(['todo', 'in_progress', 'done']);
    expect(spec.transitions.at(-1)).toEqual({ name: 'Rouvrir', from: null, to: 'open' });
  });

  it('type : rattachement au type, champs de base (Titre ajouté s’il manque), workflow par défaut', () => {
    expect(specOf('type:risk', catalog, NAMES)?.fields.map((f) => f.key)).toEqual([
      'title',
      'impact',
    ]);
    const note = specOf('type:note', catalog, NAMES)!;
    expect(note.typeKey).toBe('note');
    expect(note.fields.map((f) => f.key)).toEqual(['title', 'body']);
    expect(note.statuses).toHaveLength(3);
  });

  it('un départ absent du catalogue n’a pas de contenu', () => {
    expect(specOf('template:absent', catalog, NAMES)).toBeNull();
    expect(specOf('type:absent', catalog, NAMES)).toBeNull();
    expect(specOf('autre', catalog, NAMES)).toBeNull();
  });
});

describe('formulaire et corps', () => {
  it('normalise la clé', () => {
    expect(normalizeTrackerKey(' re q ')).toBe('REQ');
  });

  it('problèmes : départ inconnu, clé invalide ou prise, nom, description trop longue', () => {
    expect(trackerProblems(EMPTY_TRACKER_DRAFT, none, catalog, NAMES)).toEqual(['key', 'name']);
    expect(
      trackerProblems(
        { origin: 'type:absent', key: 'REQ', name: 'x', description: 'd'.repeat(2001) },
        none,
        catalog,
        NAMES,
      ),
    ).toEqual(['origin', 'description']);
    expect(
      trackerProblems(
        { ...EMPTY_TRACKER_DRAFT, key: 'srs', name: 'x' },
        new Set(['SRS']),
        catalog,
        NAMES,
      ),
    ).toEqual(['keyTaken']);
  });

  it('corps depuis un gabarit : type, description, champs, statuts, transitions et disposition', () => {
    expect(
      trackerBodyOf(
        { origin: 'template:anomalies', key: 'bug', name: ' Anomalies ', description: '' },
        none,
        catalog,
        NAMES,
      ),
    ).toEqual({
      typeKey: 'bug',
      key: 'BUG',
      name: 'Anomalies',
      fields: templates[0]!.spec.fields,
      statuses: templates[0]!.spec.statuses,
      transitions: templates[0]!.spec.transitions,
      layout: { sections: [] },
    });
    expect(trackerBodyOf(EMPTY_TRACKER_DRAFT, none, catalog, NAMES)).toBeNull();
  });

  it('aperçu : libellés des champs, statuts et catégories, nombre de transitions, disposition', () => {
    expect(
      trackerImpactOf(
        { origin: 'type:risk', key: 'RSK', name: 'Risques', description: 'Suivi' },
        none,
        catalog,
        NAMES,
      ),
    ).toEqual({
      key: 'RSK',
      name: 'Risques',
      typeKey: 'risk',
      fields: ['Titre', 'Impact'],
      statuses: [
        { name: 'À faire', category: 'todo' },
        { name: 'En cours', category: 'in_progress' },
        { name: 'Terminé', category: 'done' },
      ],
      transitions: 3,
      layout: false,
    });
  });
});
