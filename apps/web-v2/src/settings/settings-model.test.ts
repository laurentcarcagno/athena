import { describe, expect, it } from 'vitest';
import {
  accessListBodyOf,
  diffSubjects,
  exportMembersBodyOf,
  markingBodyOf,
  memberBodyOf,
  readAccessLists,
  readExportControl,
  readMarking,
  readMembers,
  readUsers,
  sectionOf,
  SETTINGS_SECTIONS,
  subjectsOf,
} from './settings-model';
import {
  ACCESS_LISTS_RESPONSE,
  EXPORT_CONTROL_RESPONSE,
  MEMBERS_RESPONSE,
  USERS_RESPONSE,
} from './settings-test-stub';

describe('sections de /p/:p/parametres/:s (contrat urls.md)', () => {
  it('les 15 sections du contrat, avec membres, acces (L62), trackers et champs-partages (L63), boards, automatisations, baselines et approbations (L65), integrations (L66), Import (L69), general et gabarit (L75), types-de-lien et regles-de-couverture (L76) livrées', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.segment)).toEqual([
      'general',
      'membres',
      'acces',
      'gabarit',
      'approbations',
      'trackers',
      'boards',
      'champs-partages',
      'types-de-lien',
      'regles-de-couverture',
      'baselines',
      'automatisations',
      'integrations',
      'code',
      'import',
    ]);
    expect(SETTINGS_SECTIONS.filter((s) => s.delivered).map((s) => s.segment)).toEqual([
      'general',
      'membres',
      'acces',
      'gabarit',
      'approbations',
      'trackers',
      'boards',
      'champs-partages',
      'types-de-lien',
      'regles-de-couverture',
      'baselines',
      'automatisations',
      'integrations',
      'import',
    ]);
  });

  it('sectionOf : section connue, ou null (page introuvable)', () => {
    expect(sectionOf('membres')?.delivered).toBe(true);
    expect(sectionOf('acces')?.readRoles).toEqual(['admin', 'pm']);
    expect(sectionOf('zzz')).toBeNull();
  });
});

describe('corps des écritures (schémas de l’API figée)', () => {
  it('memberBodyOf : manager|member, sinon null', () => {
    expect(memberBodyOf('manager')).toEqual({ role: 'manager' });
    expect(memberBodyOf('member')).toEqual({ role: 'member' });
    expect(memberBodyOf('admin')).toBeNull();
  });

  it('accessListBodyOf : au moins une personne, 500 au plus, sans doublon, tracker en clé valide', () => {
    expect(accessListBodyOf(null, ['u1', 'u2'])).toEqual({ tracker: null, members: ['u1', 'u2'] });
    expect(accessListBodyOf('BUG', ['u1', 'u1', ' u2 '])).toEqual({
      tracker: 'BUG',
      members: ['u1', 'u2'],
    });
    expect(accessListBodyOf(null, [])).toBeNull();
    expect(accessListBodyOf('bug', ['u1'])).toBeNull();
    expect(
      accessListBodyOf(
        null,
        Array.from({ length: 501 }, (_, i) => `u${i}`),
      ),
    ).toBeNull();
  });

  it('exportMembersBodyOf : 500 au plus, la liste vide est acceptée (le serveur la refuse si des tickets sont marqués)', () => {
    expect(exportMembersBodyOf([])).toEqual({ members: [] });
    expect(exportMembersBodyOf(['u1'])).toEqual({ members: ['u1'] });
    expect(exportMembersBodyOf(Array.from({ length: 501 }, (_, i) => `u${i}`))).toBeNull();
  });

  it('markingBodyOf : ITAR|EAR|dual_use|null, sinon null', () => {
    expect(markingBodyOf('ITAR')).toEqual({ exportControl: 'ITAR' });
    expect(markingBodyOf(null)).toEqual({ exportControl: null });
    expect(markingBodyOf('SECRET')).toBeNull();
  });
});

describe('lecture des réponses', () => {
  it('readMembers / readUsers : formes illisibles ramenées à vide ou valeurs sûres', () => {
    expect(readMembers(MEMBERS_RESPONSE)).toHaveLength(2);
    expect(readMembers(MEMBERS_RESPONSE)[0]).toMatchObject({ subject: 'u1', role: 'manager' });
    expect(readMembers(null)).toEqual([]);
    expect(
      readMembers([
        { subject: '', role: 'manager' },
        { subject: 'x', role: 'zzz' },
      ]),
    ).toEqual([
      { subject: 'x', username: 'x', displayName: 'x', email: null, role: 'member', addedBy: '' },
    ]);
    expect(readUsers(USERS_RESPONSE).map((u) => u.subject)).toEqual(['u1', 'u2', 'u3']);
  });

  it('readAccessLists : portée projet ou tracker', () => {
    const lists = readAccessLists(ACCESS_LISTS_RESPONSE);
    expect(lists).toEqual([
      {
        scope: 'tracker',
        tracker: 'BUG',
        members: [{ subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' }],
      },
    ]);
    expect(readAccessLists([{ scope: 'project', tracker: null, members: [] }])).toEqual([
      { scope: 'project', tracker: null, members: [] },
    ]);
    expect(readAccessLists('nimp')).toEqual([]);
  });

  it('readExportControl : membres et compte de tickets marqués', () => {
    expect(readExportControl(EXPORT_CONTROL_RESPONSE)).toEqual({
      members: [{ subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' }],
      marked: 2,
    });
    expect(readExportControl({})).toEqual({ members: [], marked: 0 });
  });

  it('readMarking : clé, niveau et version', () => {
    expect(readMarking({ key: 'ARI-BUG-0001', exportControl: 'ITAR', version: 7 })).toEqual({
      key: 'ARI-BUG-0001',
      exportControl: 'ITAR',
      version: 7,
    });
    expect(
      readMarking({ key: 'ARI-BUG-0001', exportControl: null, version: 8 })?.exportControl,
    ).toBeNull();
    expect(readMarking({ exportControl: 'ITAR' })).toBeNull();
  });
});

describe('aperçu d’impact (règle de la phase J, calculé depuis les lectures)', () => {
  it('diffSubjects : ajoutés et retirés', () => {
    expect(diffSubjects(['a', 'b'], ['b', 'c'])).toEqual({ added: ['c'], removed: ['a'] });
    expect(diffSubjects(['a'], ['a'])).toEqual({ added: [], removed: [] });
  });

  it('subjectsOf : les sujets dans l’ordre', () => {
    expect(subjectsOf([{ subject: 'u1' }, { subject: 'u2' }])).toEqual(['u1', 'u2']);
  });
});
