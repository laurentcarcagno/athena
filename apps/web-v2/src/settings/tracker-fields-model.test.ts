import { describe, expect, it } from 'vitest';
import {
  EMPTY_ADD_FIELD,
  TRACKER_DEFAULT_SECTION,
  TRACKER_SECTIONS,
  addFieldBodyOf,
  canWriteTrackerOf,
  clientImpactOf,
  diffFieldPatch,
  diffSharedField,
  optionsListOf,
  readFieldImpact,
  readFields,
  readFieldTypes,
  readSharedFields,
  readTrackerAdmins,
  rolesListOf,
  sharedFieldBodyOf,
  trackerSectionOf,
  updateFieldBodyOf,
  type AddFieldForm,
  type TrackerField,
  type UpdateFieldForm,
} from './tracker-fields-model';
import {
  FIELD_IMPACT_RESPONSE,
  FIELD_TYPES_RESPONSE,
  SHARED_FIELDS_RESPONSE,
  TRACKER_ADMINS_RESPONSE,
  TRACKER_DEF_RESPONSE,
} from './settings-test-stub';

const TYPES = FIELD_TYPES_RESPONSE;

const severity: TrackerField = {
  key: 'severity',
  label: 'Sévérité',
  type: 'select',
  config: { options: ['mineure', 'majeure'] },
  required: false,
  isContent: true,
  semanticRole: null,
  readRoles: null,
  writeRoles: ['athena-qa'],
};

describe('sections de /p/:p/parametres/trackers/:tracker (contrat urls.md, onglet `?onglet=`)', () => {
  it('les 7 sections du contrat, toutes livrées (L63 : Champs ; L64 : les cinq autres ; L77 : Approbation) ; Champs est l’onglet par défaut', () => {
    expect(TRACKER_SECTIONS.map((s) => s.id)).toEqual([
      'general',
      'champs',
      'statuts',
      'workflow',
      'disposition',
      'administrateurs',
      'approbation',
    ]);
    expect(TRACKER_SECTIONS.filter((s) => s.delivered).map((s) => s.id)).toEqual([
      'general',
      'champs',
      'statuts',
      'workflow',
      'disposition',
      'administrateurs',
      'approbation',
    ]);
    expect(TRACKER_DEFAULT_SECTION).toBe('champs');
    expect(trackerSectionOf('')).toBe('champs');
    expect(trackerSectionOf('?onglet=statuts')).toBe('statuts');
    expect(trackerSectionOf('?onglet=inconnu')).toBe('champs');
  });
});

describe('lecture défensive des réponses (L63)', () => {
  it('readFields lit le tableau fields de la définition, défensivement', () => {
    const fields = readFields(TRACKER_DEF_RESPONSE.fields);
    expect(fields.map((f) => f.key)).toEqual(['title', 'severity', 'assignee']);
    expect(fields[1]).toMatchObject({ type: 'select', writeRoles: ['athena-qa'], isContent: true });
    expect(fields[0]?.semanticRole).toBe('title');
    expect(readFields(null)).toEqual([]);
    expect(readFields([{ key: '' }, 'x', { key: 'ok' }]).map((f) => f.key)).toEqual(['ok']);
  });

  it('readFieldImpact lit l’aperçu de l’API ; readFieldTypes, readSharedFields, readTrackerAdmins idem', () => {
    expect(readFieldImpact(FIELD_IMPACT_RESPONSE)).toEqual({
      artifacts: 2,
      withValue: 1,
      withoutValue: 1,
      isTitle: false,
      canRemoveWithoutPurge: false,
      canBecomeRequired: false,
    });
    expect(readFieldImpact(null)).toBeNull();
    expect(readFieldTypes(['user', 'text', 42])).toEqual(['text', 'user']);
    expect(readSharedFields(SHARED_FIELDS_RESPONSE).map((f) => [f.key, f.scope])).toEqual([
      ['severity', 'project'],
      ['site', 'organization'],
    ]);
    expect(readTrackerAdmins(TRACKER_ADMINS_RESPONSE)).toEqual([
      { subject: 'u9', name: 'Autre Personne', grantedAt: '2026-11-20T10:00:00.000Z' },
    ]);
    expect(readTrackerAdmins('non')).toEqual([]);
  });

  it('clientImpactOf : aperçu calculé côté client (B-19), compte de tickets de la liste, valeurs inconnues', () => {
    const impact = clientImpactOf({ ...severity, semanticRole: 'title' }, 7);
    expect(impact.artifacts).toBe(7);
    expect(impact.isTitle).toBe(true);
    expect(impact.withValue).toBe(-1);
  });
});

describe('corps des écritures sur les champs (schémas zod de l’API figée)', () => {
  const form: AddFieldForm = {
    ...EMPTY_ADD_FIELD,
    key: 'impact_field',
    label: 'Impact',
    type: 'number',
    readRoles: 'athena-pm, athena-qa',
    writeRoles: '',
  };

  it('addFieldBodyOf : corps valide, rôles parsés, liste vide = absente (tous les rôles)', () => {
    expect(addFieldBodyOf(form, TYPES, ['title'])).toEqual({
      key: 'impact_field',
      required: false,
      isContent: true,
      label: 'Impact',
      type: 'number',
      readRoles: ['athena-pm', 'athena-qa'],
    });
  });

  it('addFieldBodyOf : depuis un champ partagé, libellé et type copiés ; select avec valeurs en config', () => {
    const body = addFieldBodyOf(
      {
        ...EMPTY_ADD_FIELD,
        key: 'sev',
        fromShared: 'severity',
        type: 'select',
        options: 'a, b, a',
      },
      TYPES,
      [],
    );
    expect(body).toMatchObject({
      key: 'sev',
      fromShared: 'severity',
      type: 'select',
      config: { options: ['a', 'b'] },
    });
  });

  it('addFieldBodyOf : null si clé invalide, en double, type inconnu, ou rôles invalides', () => {
    expect(addFieldBodyOf({ ...form, key: '9bad' }, TYPES, [])).toBeNull();
    expect(addFieldBodyOf({ ...form, key: 'TITLE' }, TYPES, [])).toBeNull();
    expect(addFieldBodyOf(form, TYPES, ['impact_field'])).toBeNull();
    expect(addFieldBodyOf({ ...form, label: '' }, TYPES, [])).toBeNull();
    expect(addFieldBodyOf({ ...form, type: 'inconnu' }, TYPES, [])).toBeNull();
    expect(addFieldBodyOf({ ...form, readRoles: 'a'.repeat(61) }, TYPES, [])).toBeNull();
    expect(
      addFieldBodyOf(
        { ...form, writeRoles: Array.from({ length: 21 }, (_, i) => `r${i}`).join(',') },
        TYPES,
        [],
      ),
    ).toBeNull();
  });

  it('updateFieldBodyOf : liste de rôles vide = null (tous les rôles), libellé requis', () => {
    const patch: UpdateFieldForm = {
      label: 'Sévérité critique',
      required: true,
      isContent: false,
      readRoles: '',
      writeRoles: 'athena-qa, athena-pm',
    };
    expect(updateFieldBodyOf(patch)).toEqual({
      label: 'Sévérité critique',
      required: true,
      isContent: false,
      readRoles: null,
      writeRoles: ['athena-qa', 'athena-pm'],
    });
    expect(updateFieldBodyOf({ ...patch, label: '' })).toBeNull();
    expect(updateFieldBodyOf({ ...patch, label: 'x'.repeat(101) })).toBeNull();
  });

  it('diffFieldPatch ne rend que les changements', () => {
    const before: TrackerField = { ...severity, required: true };
    const diff = diffFieldPatch(before, {
      label: 'Sévérité',
      required: false,
      isContent: true,
      readRoles: '',
      writeRoles: 'athena-qa',
    });
    expect(diff.label).toBeNull();
    expect(diff.required).toEqual({ from: true, to: false });
    expect(diff.isContent).toBeNull();
    expect(diff.readRoles).toBeNull();
    expect(diff.writeRoles).toBeNull();
  });
});

describe('champs partagés du projet (SharedFieldInput)', () => {
  it('sharedFieldBodyOf : libellé 1–100, type connu, config.options pour une liste', () => {
    expect(
      sharedFieldBodyOf({ label: 'Sévérité commune', type: 'select', options: 'a, b' }, TYPES),
    ).toEqual({
      label: 'Sévérité commune',
      type: 'select',
      config: { options: ['a', 'b'] },
    });
    expect(sharedFieldBodyOf({ label: '', type: 'text', options: '' }, TYPES)).toBeNull();
    expect(sharedFieldBodyOf({ label: 'x', type: 'inconnu', options: '' }, TYPES)).toBeNull();
    expect(sharedFieldBodyOf({ label: 'x', type: 'text', options: '' }, TYPES)?.config).toEqual({});
  });

  it('diffSharedField : avant → après, ou aucun changement', () => {
    const before = readSharedFields(SHARED_FIELDS_RESPONSE)[0]!;
    const same = diffSharedField(
      before,
      { label: before.label, type: before.type, options: '' },
      before.key,
    );
    expect(same.label).toBeNull();
    expect(same.type).toBeNull();
    const changed = diffSharedField(
      before,
      { label: 'Gravité', type: 'multiselect', options: '' },
      before.key,
    );
    expect(changed.label).toEqual({ from: before.label, to: 'Gravité' });
    expect(changed.type).toEqual({ from: 'select', to: 'multiselect' });
  });
});

describe('petites fonctions de parsing', () => {
  it('rolesListOf : séparateurs virgule/point-virgule/espace, doublons retirés, bornes 1–20 × 60', () => {
    expect(rolesListOf('athena-pm, athena-qa; athena-pm')).toEqual(['athena-pm', 'athena-qa']);
    expect(rolesListOf('   ')).toEqual([]);
    expect(rolesListOf(Array.from({ length: 21 }, (_, i) => `r${i}`).join(','))).toBeNull();
    expect(rolesListOf('x'.repeat(61))).toBeNull();
  });

  it('optionsListOf : virgules, espaces, doublons', () => {
    expect(optionsListOf(' a, b ,,a ')).toEqual(['a', 'b']);
  });

  it('canWriteTrackerOf : responsable du projet ou administrateur délégué', () => {
    const admins = readTrackerAdmins(TRACKER_ADMINS_RESPONSE);
    expect(canWriteTrackerOf(true, admins, 'u2')).toBe(true);
    expect(canWriteTrackerOf(false, admins, 'u9')).toBe(true);
    expect(canWriteTrackerOf(false, admins, 'u1')).toBe(false);
  });
});
