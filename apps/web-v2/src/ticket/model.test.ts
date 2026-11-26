import { describe, expect, it } from 'vitest';
import type { Field, TrackerDefinition } from '@athena/web-core';
import {
  canReadField,
  canWriteField,
  canWriteTicket,
  draftOf,
  layoutOf,
  missingForTransition,
  overlay,
  parseDraft,
  refusalsOf,
  sameValue,
  titleOf,
  toneOf,
  visibleTransitions,
} from './model';

const field = (key: string, extra: Partial<Field> = {}): Field => ({
  id: `f-${key}`,
  key,
  label: key,
  type: 'text',
  config: {},
  required: false,
  semanticRole: null,
  ...extra,
});

const status = (key: string, color: string | null = null) => ({
  id: `s-${key}`,
  key,
  name: key.toUpperCase(),
  category: 'doing',
  color,
});

const definition = (extra: Partial<TrackerDefinition> = {}): TrackerDefinition => ({
  key: 'SRS',
  name: 'Exigences',
  fields: [field('title'), field('desc', { type: 'richtext' }), field('prio'), field('owner')],
  statuses: [status('draft'), status('review', 'yellow'), status('done', 'green')],
  transitions: [
    { id: 't1', name: 'Soumettre', fromStatusId: 's-draft', toStatusId: 's-review' },
    { id: 't2', name: 'Valider', fromStatusId: 's-review', toStatusId: 's-done' },
    { id: 't3', name: 'Renvoyer', fromStatusId: 's-review', toStatusId: 's-draft' },
    { id: 't4', name: 'Abandonner', fromStatusId: null, toStatusId: 's-done' },
  ],
  ...extra,
});

const MEMBER = ['athena-team-member'];

describe('transitions visibles', () => {
  it('celles qui partent du statut courant, ou de tous, vers un autre statut', () => {
    expect(
      visibleTransitions(definition(), { status: 'review' }, MEMBER).map((t) => t.name),
    ).toEqual(['Valider', 'Renvoyer', 'Abandonner']);
    expect(
      visibleTransitions(definition(), { status: 'draft' }, MEMBER).map((t) => t.name),
    ).toEqual(['Soumettre', 'Abandonner']);
    // « Abandonner » mène à `done` : elle ne s'offre pas quand le ticket y est déjà
    expect(visibleTransitions(definition(), { status: 'done' }, MEMBER).map((t) => t.name)).toEqual(
      [],
    );
  });

  it('porte le nom et la teinte du statut d’arrivée, `gray` pour une teinte inconnue', () => {
    const [valider] = visibleTransitions(definition(), { status: 'review' }, MEMBER);
    expect(valider).toEqual({ name: 'Valider', toName: 'DONE', tone: 'green' });
    expect(toneOf('nuance-inconnue')).toBe('gray');
    expect(toneOf(null)).toBe('gray');
  });

  it('une condition de rôle écarte la transition pour les autres rôles', () => {
    const def = definition({
      transitions: [
        {
          id: 't2',
          name: 'Valider',
          fromStatusId: 's-review',
          toStatusId: 's-done',
          conditions: [{ type: 'role', roles: ['athena-qa'] }],
        },
      ],
    });
    expect(visibleTransitions(def, { status: 'review' }, MEMBER)).toEqual([]);
    expect(visibleTransitions(def, { status: 'review' }, ['athena-qa', ...MEMBER])).toHaveLength(1);
    // le serveur ne fait pas de l'administrateur un cas à part : la fiche non plus
    expect(visibleTransitions(def, { status: 'review' }, ['athena-admin'])).toEqual([]);
  });

  it('une lecture seule (directeur, finances), une définition absente ou un statut inconnu : aucune', () => {
    expect(visibleTransitions(definition(), { status: 'review' }, ['athena-director'])).toEqual([]);
    expect(visibleTransitions(null, { status: 'review' }, MEMBER)).toEqual([]);
    expect(visibleTransitions(definition(), { status: 'inconnu' }, MEMBER)).toEqual([]);
  });

  it('une même transition n’est offerte qu’une fois', () => {
    const def = definition({
      transitions: [
        { id: 'a', name: 'Valider', fromStatusId: 's-review', toStatusId: 's-done' },
        { id: 'b', name: 'Valider', fromStatusId: null, toStatusId: 's-done' },
      ],
    });
    expect(visibleTransitions(def, { status: 'review' }, MEMBER)).toHaveLength(1);
  });
});

describe('droits par rôle', () => {
  it('écrire un ticket : tout rôle de projet sauf directeur et finances', () => {
    for (const role of ['admin', 'pm', 'pmo', 'manager', 'qa', 'team-member'])
      expect(canWriteTicket([`athena-${role}`]), role).toBe(true);
    for (const role of ['director', 'finance'])
      expect(canWriteTicket([`athena-${role}`]), role).toBe(false);
  });

  it('un champ à écriture restreinte n’est ouvert qu’à ses rôles et à l’administration', () => {
    const f = field('prio', { writeRoles: ['athena-pm'] });
    expect(canWriteField(f, MEMBER)).toBe(false);
    expect(canWriteField(f, ['athena-pm'])).toBe(true);
    expect(canWriteField(f, ['athena-admin'])).toBe(true);
    expect(canWriteField(field('x'), MEMBER)).toBe(true);
    expect(canWriteField(field('x'), ['athena-director'])).toBe(false);
  });

  it('un champ à lecture restreinte n’est lu que par ses rôles et l’administration', () => {
    const f = field('cost', { readRoles: ['athena-pm'] });
    expect(canReadField(f, MEMBER)).toBe(false);
    expect(canReadField(f, ['athena-pm'])).toBe(true);
    expect(canReadField(f, ['athena-admin'])).toBe(true);
    expect(canReadField(field('x'), [])).toBe(true);
  });
});

describe('disposition de la fiche', () => {
  it('sans disposition : tous les champs, hors titre ; le texte riche va au contenu', () => {
    const layout = layoutOf(definition(), {}, MEMBER, 'Champs');
    expect(layout.content.map((f) => f.key)).toEqual(['desc']);
    expect(layout.sections).toEqual([
      {
        title: 'Champs',
        fields: [
          expect.objectContaining({ key: 'prio' }),
          expect.objectContaining({ key: 'owner' }),
        ],
      },
    ]);
  });

  it('suit les sections et l’ordre de la disposition, ignore une clé inconnue, retire une section vide', () => {
    const def = definition({
      layout: {
        sections: [
          {
            title: 'Suivi',
            fields: [
              { key: 'owner', span: 1 },
              { key: 'absent', span: 1 },
              { key: 'prio', span: 2 },
            ],
          },
          { title: 'Vide', fields: [{ key: 'absent', span: 3 }] },
          { title: 'Texte', fields: [{ key: 'desc', span: 3 }] },
        ],
      },
    });
    const layout = layoutOf(def, {}, MEMBER, 'Champs');
    expect(layout.sections.map((s) => [s.title, s.fields.map((f) => f.key)])).toEqual([
      ['Suivi', ['owner', 'prio']],
    ]);
    expect(layout.content.map((f) => f.key)).toEqual(['desc']);
  });

  it('une disposition ne montre que ce qu’elle cite', () => {
    const def = definition({
      layout: { sections: [{ title: 'A', fields: [{ key: 'prio', span: 1 }] }] },
    });
    expect(layoutOf(def, {}, MEMBER, 'Champs').sections[0]?.fields.map((f) => f.key)).toEqual([
      'prio',
    ]);
  });

  it('écarte un champ que les valeurs rendent invisible (visibleWhen) et un champ que le rôle ne lit pas', () => {
    const def = definition({
      fields: [
        field('title'),
        field('kind', { type: 'select', config: { options: ['a', 'b'] } }),
        field('detail', { config: { visibleWhen: { field: 'kind', in: ['b'] } } }),
        field('cost', { readRoles: ['athena-pm'] }),
      ],
    });
    const keys = (values: Record<string, unknown>, roles: string[]) =>
      layoutOf(def, values, roles, 'Champs').sections.flatMap((s) => s.fields.map((f) => f.key));
    expect(keys({ kind: 'a' }, MEMBER)).toEqual(['kind']);
    expect(keys({ kind: 'b' }, MEMBER)).toEqual(['kind', 'detail']);
    expect(keys({ kind: 'b' }, ['athena-pm'])).toEqual(['kind', 'detail', 'cost']);
  });

  it('sans définition : rien', () => {
    expect(layoutOf(null, {}, MEMBER, 'Champs')).toEqual({ content: [], sections: [] });
  });
});

describe('saisie et valeurs', () => {
  it('lit un nombre avec virgule ou point ; une saisie vide retire le champ, sauf s’il est obligatoire', () => {
    const number = { type: 'number', required: false };
    expect(parseDraft(number, '3,5')).toEqual({ ok: true, value: 3.5 });
    expect(parseDraft(number, ' 12 ')).toEqual({ ok: true, value: 12 });
    expect(parseDraft(number, 'abc')).toEqual({ ok: false, reason: 'number' });
    expect(parseDraft(number, '')).toEqual({ ok: true, value: null });
    expect(parseDraft({ type: 'text', required: true }, '  ')).toEqual({
      ok: false,
      reason: 'required',
    });
    expect(parseDraft({ type: 'text', required: false }, ' bonjour ')).toEqual({
      ok: true,
      value: 'bonjour',
    });
  });

  it('le texte riche garde ses espaces et ses retours à la ligne', () => {
    expect(parseDraft({ type: 'richtext', required: false }, 'a\n\nb ')).toEqual({
      ok: true,
      value: 'a\n\nb ',
    });
  });

  it('la saisie de départ est le texte de la valeur', () => {
    expect(draftOf(undefined)).toBe('');
    expect(draftOf(null)).toBe('');
    expect(draftOf(12)).toBe('12');
    expect(draftOf('a')).toBe('a');
  });

  it('compare les valeurs : vide égale vide, une liste se compare terme à terme, `false` est une valeur', () => {
    expect(sameValue(undefined, null)).toBe(true);
    expect(sameValue('', undefined)).toBe(true);
    expect(sameValue([], undefined)).toBe(true);
    expect(sameValue(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameValue(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(sameValue(false, undefined)).toBe(false);
    expect(sameValue(1, 2)).toBe(false);
  });

  it('pose les modifications en attente par-dessus les valeurs, `null` retire le champ', () => {
    expect(overlay({ a: 1, b: 2 }, { a: 5, b: null, c: 'x' })).toEqual({ a: 5, c: 'x' });
  });

  it('le titre est sans espaces autour, vide s’il n’y en a pas', () => {
    expect(titleOf({ title: '  Un titre ' })).toBe('Un titre');
    expect(titleOf({})).toBe('');
    expect(titleOf({ title: 3 })).toBe('');
  });
});

describe('refus du serveur, champ par champ', () => {
  it('chaque détail va au seul champ qu’il nomme', () => {
    const refusal = refusalsOf(
      {
        message: 'Validation',
        details: ['points : valeur inférieure à 10', 'priority : valeur hors liste'],
      },
      ['points', 'priority', 'due'],
    );
    expect(refusal.byField).toEqual({
      points: 'valeur inférieure à 10',
      priority: 'valeur hors liste',
    });
    expect(refusal.general).toBeNull();
  });

  it('reconnaît aussi « champ inconnu : clé » et « Champ non accessible : clé »', () => {
    expect(
      refusalsOf({ message: 'x', details: ['champ inconnu : a', 'Champ non accessible : b'] }, [
        'a',
        'b',
        'c',
      ]).byField,
    ).toEqual({
      a: 'champ inconnu : a',
      b: 'Champ non accessible : b',
    });
  });

  it('un seul champ envoyé : le refus est le sien, nommé ou non', () => {
    expect(refusalsOf({ message: 'Rôle insuffisant', details: [] }, ['points']).byField).toEqual({
      points: 'Rôle insuffisant',
    });
  });

  it('plusieurs champs envoyés et rien de nommé : le message est général, il n’est collé à aucun champ', () => {
    const refusal = refusalsOf({ message: 'Rôle insuffisant', details: [] }, ['a', 'b']);
    expect(refusal.byField).toEqual({});
    expect(refusal.general).toBe('Rôle insuffisant');
  });

  it('un détail qui ne nomme aucun champ envoyé reste général, à côté de ceux qui en nomment un', () => {
    const refusal = refusalsOf(
      { message: 'Validation', details: ['a : trop long', 'autre : obligatoire'] },
      ['a', 'b'],
    );
    expect(refusal.byField).toEqual({ a: 'trop long' });
    expect(refusal.general).toBe('autre : obligatoire');
  });
});

describe('validateur required_fields', () => {
  const def = (validators: unknown): TrackerDefinition =>
    definition({
      fields: [
        field('title'),
        field('owner'),
        field('due', { config: { visibleWhen: { field: 'owner', in: ['x'] } } }),
      ],
      transitions: [
        {
          id: 't',
          name: 'Valider',
          fromStatusId: 's-review',
          toStatusId: 's-done',
          validators,
        } as never,
      ],
    });

  it('liste les champs exigés qui manquent, sans ceux que leur condition masque', () => {
    const d = def([{ type: 'required_fields', fields: ['owner', 'due'] }]);
    expect(missingForTransition(d, { name: 'Valider' }, {}).map((f) => f.key)).toEqual(['owner']);
    expect(missingForTransition(d, { name: 'Valider' }, { owner: 'x' }).map((f) => f.key)).toEqual([
      'due',
    ]);
    expect(missingForTransition(d, { name: 'Valider' }, { owner: 'x', due: '2026-01-01' })).toEqual(
      [],
    );
  });

  it('un autre validateur, ou aucun : rien à dire avant l’envoi (le serveur juge)', () => {
    expect(missingForTransition(def([{ type: 'approval' }]), { name: 'Valider' }, {})).toEqual([]);
    expect(missingForTransition(def(undefined), { name: 'Valider' }, {})).toEqual([]);
  });
});
