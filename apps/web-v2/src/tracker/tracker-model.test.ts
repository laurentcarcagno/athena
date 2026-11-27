import { describe, expect, it } from 'vitest';
import type { TrackerDefinition, TrackerTypeEntry } from '@athena/web-core';
import {
  atqlOf,
  atqlOfModel,
  columnSpecs,
  filterIdOf,
  groupKeyOf,
  groupOf,
  modelOf,
  queryOf,
  readFilters,
  readTrackerTypes,
  searchWithAtql,
  searchWithFilter,
  searchWithGroup,
  searchWithParam,
  searchWithSort,
  selectedColumnIds,
  sortOf,
  splitOrder,
  statusNameOf,
  storedQueryOf,
  titleOf,
  fieldTextOf,
  viewsFor,
  withoutKey,
  type TrackerHit,
} from './tracker-model';

const def: TrackerDefinition = {
  key: 'SRS',
  name: 'Exigences',
  typeKey: 'bug',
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
      key: 'severity',
      label: 'Sévérité',
      type: 'select',
      config: { options: ['mineure', 'majeure'] },
      required: false,
      semanticRole: null,
    },
    {
      id: '3',
      key: 'note',
      label: 'Note',
      type: 'richtext',
      config: {},
      required: false,
      semanticRole: null,
    },
  ],
  statuses: [
    { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
    { id: 's2', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
  ],
  transitions: [],
};

const hit = (key: string, values: Record<string, unknown> = {}, status = 'open'): TrackerHit => ({
  key,
  project: 'SAT1',
  tracker: 'SRS',
  title: String(values['title'] ?? key),
  status,
  statusName: status === 'review' ? 'En revue' : 'Ouvert',
  statusColor: null,
  category: 'todo',
  values,
  version: 1,
  updatedAt: '2026-11-24T10:00:00.000Z',
});

describe('tracker-model : adresse', () => {
  it('lit atql, tri, filtre (alias v1 v compris) et groupe, et les réécrit en gardant les autres paramètres', () => {
    expect(atqlOf('?atql=status%20%3D%20%22review%22&tri=-key')).toBe('status = "review"');
    expect(sortOf('?tri=-key')).toEqual({ field: 'key', dir: 'desc' });
    expect(sortOf('?tri=updated')).toEqual({ field: 'updated', dir: 'asc' });
    expect(sortOf('?tri=1bad')).toBeNull();
    expect(sortOf('')).toBeNull();
    expect(filterIdOf('?filtre=f1')).toBe('f1');
    expect(filterIdOf('?v=f2')).toBe('f2');
    expect(filterIdOf('?filtre=f1&v=f2')).toBe('f1');
    expect(filterIdOf('')).toBeNull();
    expect(groupOf('?groupe=status')).toBe('status');
    expect(groupOf('?groupe=severity')).toBe('severity');
    expect(groupOf('?groupe=Non')).toBeNull();
    expect(searchWithParam('?a=1&b=2', 'b', null)).toBe('?a=1');
    expect(searchWithParam('?a=1', 'c', '3')).toBe('?a=1&c=3');
    expect(searchWithAtql('?tri=-key&ticket=SAT1-REQ-0042', 'status = "review"')).toBe(
      '?tri=-key&ticket=SAT1-REQ-0042&atql=status+%3D+%22review%22',
    );
    expect(searchWithAtql('?atql=x', null)).toBe('');
    expect(searchWithSort('?atql=x', { field: 'key', dir: 'desc' })).toBe('?atql=x&tri=-key');
    expect(searchWithFilter('?v=f9&atql=x', 'f1')).toBe('?atql=x&filtre=f1');
    expect(searchWithFilter('?filtre=f1', null)).toBe('');
    expect(searchWithGroup('?groupe=status', null)).toBe('');
    expect(searchWithGroup('', 'severity')).toBe('?groupe=severity');
  });

  it('la requête envoyée impose la clause du tracker, parenthèse le fragment et ajoute le tri', () => {
    expect(queryOf('SRS', '', null)).toBe('tracker = SRS');
    expect(queryOf('SRS', 'status = "review"', { field: 'key', dir: 'desc' })).toBe(
      'tracker = SRS AND (status = "review") ORDER BY key desc',
    );
    // une clé qui n'est pas un mot nu est entre guillemets (espace, parenthèse…)
    expect(queryOf('A B', '', null)).toBe('tracker = "A B"');
  });

  it('splitOrder / storedQueryOf : aller-retour fragment + tri d’une requête enregistrée', () => {
    expect(splitOrder('status = "review" ORDER BY key desc')).toEqual({
      where: 'status = "review"',
      order: { field: 'key', dir: 'desc' },
    });
    expect(splitOrder('status = "review"')).toEqual({ where: 'status = "review"', order: null });
    expect(storedQueryOf('status = "review"', { field: 'key', dir: 'desc' })).toBe(
      'status = "review" ORDER BY key desc',
    );
    expect(storedQueryOf('status = "review"', null)).toBe('status = "review"');
  });
});

describe('tracker-model : puces (filter-query)', () => {
  it('le modèle se lit dans le fragment et se réécrit sans le filtre retiré', () => {
    const model = modelOf('status = "review" AND assignee = "ada" AND severity = majeure', 'ada');
    expect(model).toEqual({ status: 'review', mine: true, fields: { severity: 'majeure' } });
    expect(withoutKey(model!, 'status')).toEqual({ mine: true, fields: { severity: 'majeure' } });
    expect(withoutKey(model!, 'severity')).toEqual({ status: 'review', mine: true, fields: {} });
    expect(atqlOfModel(withoutKey(model!, 'mine'), 'ada')).toBe(
      'status = review AND severity = majeure',
    );
    // une requête qui n’est pas une conjonction de puces n’est pas représentable
    expect(modelOf('(status = "open")', 'ada')).toBeNull();
    expect(modelOf('status != "open"', 'ada')).toBeNull();
    expect(modelOf('', 'ada')).toEqual({ fields: {} });
  });
});

describe('tracker-model : vues, colonnes, lignes', () => {
  const types: TrackerTypeEntry[] = [
    {
      key: 'bug',
      name: 'Anomalie',
      description: '',
      category: 'development',
      defaultViews: ['tableau', 'board'],
      baseFields: [],
      builtin: true,
      modified: false,
    },
  ];

  it('viewsFor : celles du type du tracker, tableau en premier ; sans type, toutes les vues', () => {
    expect(viewsFor('bug', types)).toEqual(['tableau', 'board']);
    expect(viewsFor(null, types)).toHaveLength(7);
    expect(viewsFor('inconnu', types)).toHaveLength(7);
    expect(viewsFor('bug', [])).toHaveLength(7);
  });

  it('columnSpecs : clé, titre, état, date, puis les champs lisibles (hors titre et texte riche)', () => {
    expect(columnSpecs(def).map((c) => c.id)).toEqual([
      'key',
      'title',
      'status',
      'updated',
      'f:severity',
    ]);
    expect(selectedColumnIds(['status', 'inconnu'], def)).toEqual(['status']);
    expect(selectedColumnIds(null, def)).toBeNull();
    expect(selectedColumnIds([], def)).toBeNull();
  });

  it('titres, valeurs et groupes', () => {
    expect(titleOf(hit('SAT1-REQ-0042', { title: 'Délai de reprise' }))).toBe('Délai de reprise');
    expect(titleOf(hit('SAT1-REQ-0043', {}))).toBe('SAT1-REQ-0043');
    expect(fieldTextOf(hit('K', { severity: 'majeure' }), 'severity')).toBe('majeure');
    expect(fieldTextOf(hit('K', { tags: ['a', 'b'] }), 'tags')).toBe('a, b');
    expect(fieldTextOf(hit('K', {}), 'severity')).toBe('');
    expect(groupKeyOf(hit('K', {}, 'review'), 'status')).toBe('review');
    expect(groupKeyOf(hit('K', {}), 'severity')).toBe('—');
    expect(statusNameOf(def, 'review')).toBe('En revue');
    expect(statusNameOf(def, 'inconnu')).toBe('inconnu');
    expect(statusNameOf(null, 'review')).toBe('review');
  });

  it('readFilters / readTrackerTypes : une réponse illisible vaut « aucun »', () => {
    expect(readFilters(null)).toEqual([]);
    expect(
      readFilters([{ id: 'f1', name: 'Mes revues', query: 'status = "review"' }]),
    ).toHaveLength(1);
    expect(readFilters([{ id: 3 }])).toEqual([]);
    expect(readTrackerTypes({})).toEqual([]);
    expect(readTrackerTypes(types)).toHaveLength(1);
  });
});
