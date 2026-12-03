import { describe, expect, it } from 'vitest';
import {
  connectorBodyOf,
  knownPluginsOf,
  projectOfKey,
  readCreated,
  readPluginModel,
  readPluginWidgets,
  scalarText,
} from './plugin-model';

describe('extensions des plugins (L83)', () => {
  it('lit les cartes déclarées et en déduit les plugins connus', () => {
    const widgets = readPluginWidgets([
      { plugin: 'com.ex.qualite', name: 'defauts', title: 'Qualité · defauts' },
      { plugin: 'com.ex.qualite', name: 'tendance' },
      { name: 'sans plugin' },
    ])!;
    expect(widgets).toEqual([
      { plugin: 'com.ex.qualite', name: 'defauts', title: 'Qualité · defauts' },
      { plugin: 'com.ex.qualite', name: 'tendance', title: 'com.ex.qualite · tendance' },
    ]);
    expect(knownPluginsOf(widgets)).toEqual(['com.ex.qualite']);
    expect(readPluginWidgets({})).toBeNull();
  });

  it('lit un modèle : tableau, valeurs simples, texte, vide, non pris en charge', () => {
    expect(
      readPluginModel({
        title: 'Défauts',
        columns: ['Clé', 'Nb'],
        rows: [['A', 2], ['B', { x: 1 }], 'x'],
      }),
    ).toEqual({
      type: 'table',
      title: 'Défauts',
      columns: ['Clé', 'Nb'],
      rows: [
        ['A', 2],
        ['B', null],
      ],
    });
    expect(readPluginModel({ title: 'Couverture', taux: 82, cible: '80 %', liste: [1] })).toEqual({
      type: 'fields',
      title: 'Couverture',
      fields: [
        { label: 'taux', value: 82 },
        { label: 'cible', value: '80 %' },
      ],
    });
    expect(readPluginModel('fait')).toEqual({ type: 'text', text: 'fait' });
    expect(readPluginModel(null)).toEqual({ type: 'empty' });
    expect(readPluginModel({})).toEqual({ type: 'empty' });
    expect(readPluginModel({ deep: { x: 1 } })).toEqual({ type: 'unsupported' });
    expect(readPluginModel([1, 2])).toEqual({ type: 'unsupported' });
    expect(scalarText(null)).toBe('');
  });

  it('le connecteur exige plugin, nom et une charge JSON valide', () => {
    expect(
      connectorBodyOf({ plugin: 'com.ex.qualite', name: 'import', payload: '{"items":[1]}' }),
    ).toEqual({ ok: true, body: { payload: { items: [1] } } });
    expect(connectorBodyOf({ plugin: ' ', name: 'a b', payload: '{x' })).toEqual({
      ok: false,
      problems: ['plugin', 'name', 'payload'],
    });
    expect(readCreated({ created: ['SAT1-BUG-0001', 2] })).toEqual(['SAT1-BUG-0001']);
    expect(projectOfKey('SAT1-BUG-0001')).toBe('SAT1');
  });
});
