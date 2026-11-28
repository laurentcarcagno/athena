import { describe, expect, it } from 'vitest';
import type { Field, TrackerDefinition } from '@athena/web-core';
import {
  coerceCreate,
  essentialOf,
  payloadOf,
  projectOfChoice,
  readOptions,
  targetKeyOf,
  trackerOfChoice,
} from './create-model';

const field = (key: string, extra: Partial<Field> = {}): Field =>
  ({
    id: key,
    key,
    label: key,
    type: 'text',
    config: {},
    required: false,
    semanticRole: null,
    ...extra,
  }) as Field;

const DEF = {
  key: 'SRS',
  name: 'Exigences',
  fields: [
    field('title', { required: true, semanticRole: 'title' }),
    field('description', { type: 'richtext', semanticRole: 'description' }),
    field('severity', { type: 'select', config: { options: ['mineure', 'majeure'] } }),
    field('secret', { config: { visibleWhen: { field: 'severity', in: ['majeure'] } } }),
  ],
  statuses: [],
  transitions: [],
} as unknown as TrackerDefinition;

describe('create-model', () => {
  it('readOptions ne garde que les lignes nommées', () => {
    expect(readOptions(null)).toEqual([]);
    expect(readOptions([{ key: 'ARI', name: 'Ariane' }, { key: 1 }, { name: 'x' }])).toEqual([
      { key: 'ARI', name: 'Ariane' },
    ]);
  });

  it('essentialOf : obligatoires et description d’abord', () => {
    expect(essentialOf(DEF.fields).map((f) => f.key)).toEqual(['title', 'description']);
  });

  it('coerceCreate : vide non envoyé, nombre converti, case et multi', () => {
    expect(coerceCreate(field('a'), '')).toBeUndefined();
    expect(coerceCreate(field('a'), '   ')).toBeUndefined();
    expect(coerceCreate(field('a'), 'texte')).toBe('texte');
    expect(coerceCreate(field('n', { type: 'number' }), '12')).toBe(12);
    expect(coerceCreate(field('c', { type: 'checkbox' }), true)).toBe(true);
    expect(coerceCreate(field('m', { type: 'multiselect' }), ['a', 'b'])).toEqual(['a', 'b']);
  });

  it('payloadOf : champ masqué par sa condition non envoyé, même s’il a été rempli', () => {
    const payload = payloadOf(DEF, { title: 'Titre', severity: 'mineure', secret: 'caché' });
    expect(payload).toEqual({ title: 'Titre', severity: 'mineure' });
    expect(payloadOf(DEF, { title: 'Titre', severity: 'majeure', secret: 'vu' })).toEqual({
      title: 'Titre',
      severity: 'majeure',
      secret: 'vu',
    });
    expect(payloadOf(DEF, { title: 'Titre' })).toEqual({ title: 'Titre' });
  });

  it('targetKeyOf / projectOfChoice / trackerOfChoice : la cible de la page et les choix du dialogue', () => {
    const tracker = { scope: 'tracker', project: 'ARI', tracker: 'SRS' } as const;
    expect(targetKeyOf(tracker)).toBe('tracker:ARI:SRS');
    expect(targetKeyOf({ scope: 'global' })).toBe('global::');
    expect(projectOfChoice(tracker, '')).toBe('ARI');
    expect(projectOfChoice(tracker, 'NOVA')).toBe('NOVA');
    expect(trackerOfChoice(tracker, '')).toBe('SRS');
    expect(trackerOfChoice({ scope: 'project', project: 'ARI' }, 'BUG')).toBe('BUG');
  });
});
