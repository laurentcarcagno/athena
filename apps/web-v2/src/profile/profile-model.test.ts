import { describe, expect, it } from 'vitest';
import {
  DIGEST_HOURS,
  FALLBACK_TIMEZONES,
  NOTIFY_EVENTS,
  PAT_EXPIRY_CHOICES,
  PROFILE_DEFAULT_ONGLET,
  PROFILE_ONGLETS,
  canWriteProfile,
  defaultTimezoneOf,
  digestBodyOf,
  favoriteIdsOf,
  isNotifyEvent,
  moveId,
  ongletOf,
  orderBodyOf,
  patBodyOf,
  preferenceBodyOf,
  prefBodyOf,
  readDigest,
  readNotifyPrefs,
  readPat,
  readPatCreated,
  readPats,
  themeChoicesOf,
  timezoneChoicesOf,
  withOnglet,
} from './profile-model';
import { rolesOf } from '../shell/roles';

describe('onglets de /profil', () => {
  it('lit ?onglet= et retombe sur les préférences', () => {
    expect(ongletOf('')).toBe(PROFILE_DEFAULT_ONGLET);
    expect(ongletOf('?onglet=jetons')).toBe('jetons');
    expect(ongletOf('?onglet=donnees')).toBe('donnees');
    expect(ongletOf('?onglet=notifications')).toBe('notifications');
    expect(ongletOf('?onglet=bidon')).toBe(PROFILE_DEFAULT_ONGLET);
    expect(ongletOf('?onglet=')).toBe(PROFILE_DEFAULT_ONGLET);
    expect(PROFILE_ONGLETS).toEqual(['preferences', 'notifications', 'jetons', 'donnees']);
  });

  it('l’onglet par défaut n’est pas écrit dans l’adresse', () => {
    expect(withOnglet('', 'preferences')).toBe('');
    expect(withOnglet('', 'jetons')).toBe('?onglet=jetons');
    expect(withOnglet('?onglet=jetons&x=1', 'donnees')).toBe('?onglet=donnees&x=1');
    expect(withOnglet('?x=1', 'preferences')).toBe('?x=1');
  });
});

describe('rôles du profil', () => {
  it('le directeur et finance seul n’écrivent pas (B-04, B-05)', () => {
    expect(canWriteProfile(rolesOf(['athena-admin']))).toBe(true);
    expect(canWriteProfile(rolesOf(['athena-pm', 'athena-team-member']))).toBe(true);
    expect(canWriteProfile(rolesOf(['athena-pmo']))).toBe(true);
    expect(canWriteProfile(rolesOf(['athena-manager']))).toBe(true);
    expect(canWriteProfile(rolesOf(['athena-qa']))).toBe(true);
    expect(canWriteProfile(rolesOf(['athena-team-member']))).toBe(true);
    expect(canWriteProfile(rolesOf(['athena-director']))).toBe(false);
    expect(canWriteProfile(rolesOf(['athena-finance']))).toBe(false);
  });
});

describe('préférences (PUT /v1/me/preferences)', () => {
  it('transmet les clés valides, null efface', () => {
    expect(preferenceBodyOf({ theme: 'dark' })).toEqual({ theme: 'dark' });
    expect(preferenceBodyOf({ theme: null })).toEqual({ theme: null });
    expect(preferenceBodyOf({ home: 'projects', locale: 'en', density: 'compact' })).toEqual({
      home: 'projects',
      locale: 'en',
      density: 'compact',
    });
    expect(preferenceBodyOf({ family: 'encre-contraste' })).toEqual({ family: 'encre-contraste' });
    expect(preferenceBodyOf({ family: null })).toEqual({ family: null });
  });

  it('écarte les valeurs invalides, null si aucune clé', () => {
    expect(preferenceBodyOf({})).toBeNull();
    expect(preferenceBodyOf({ theme: 'bidon' as never })).toEqual({ theme: null });
    expect(preferenceBodyOf({ family: 'Pas Valide!' })).toEqual({ family: null });
    expect(preferenceBodyOf({ family: 'a' })).toEqual({ family: null }); // trop court (2 caractères min)
    expect(preferenceBodyOf({ home: 'x' as never })).toEqual({ home: null });
    expect(preferenceBodyOf({ density: 'comfortable' })).toEqual({ density: 'comfortable' });
  });

  it('propose les thèmes autorisés de l’organisation (liste vide : tous)', () => {
    expect(themeChoicesOf(null).length).toBeGreaterThan(0);
    const all = themeChoicesOf(null);
    expect(themeChoicesOf({ defaultTheme: 'encre', allowedThemes: [] })).toEqual(all);
    expect(themeChoicesOf({ defaultTheme: 'encre', allowedThemes: ['encre'] })).toEqual(['encre']);
    expect(themeChoicesOf({ defaultTheme: 'athena', allowedThemes: ['athena'] })).toEqual([]);
  });
});

describe('notifications par événement', () => {
  it('les sept événements de l’API', () => {
    expect(NOTIFY_EVENTS).toEqual([
      'transition',
      'mention',
      'suspect',
      'comment',
      'approval',
      'weather',
      'decision',
    ]);
    expect(isNotifyEvent('mention')).toBe(true);
    expect(isNotifyEvent('bidon')).toBe(false);
  });

  it('readNotifyPrefs : défaut true, valeurs booléennes reprises, le reste ignoré', () => {
    expect(readNotifyPrefs(null)).toBeNull();
    expect(readNotifyPrefs([])).toBeNull();
    expect(readNotifyPrefs({})).toEqual({
      transition: true,
      mention: true,
      suspect: true,
      comment: true,
      approval: true,
      weather: true,
      decision: true,
    });
    expect(
      readNotifyPrefs({ mention: false, decision: false, bidon: false, comment: 'x' }),
    ).toMatchObject({
      mention: false,
      decision: false,
      comment: true,
    });
  });

  it('prefBodyOf', () => {
    expect(prefBodyOf(false)).toEqual({ enabled: false });
  });
});

describe('résumé par courriel', () => {
  it('readDigest valide la forme', () => {
    expect(readDigest(null)).toBeNull();
    expect(readDigest({})).toBeNull();
    expect(
      readDigest({
        enabled: true,
        hour: 8,
        timezone: 'Europe/Paris',
        locale: 'fr',
        available: true,
      }),
    ).toEqual({ enabled: true, hour: 8, timezone: 'Europe/Paris', locale: 'fr', available: true });
    expect(readDigest({ enabled: true, hour: 24, timezone: 'UTC', locale: 'fr' })).toBeNull();
    expect(readDigest({ enabled: true, hour: 8.5, timezone: 'UTC', locale: 'fr' })).toBeNull();
    expect(readDigest({ enabled: true, hour: 8, timezone: '', locale: 'fr' })).toBeNull();
    expect(readDigest({ enabled: true, hour: 8, timezone: 'UTC', locale: 'de' })).toBeNull();
    expect(readDigest({ enabled: true, hour: 8, timezone: 'UTC', locale: 'fr' })).toMatchObject({
      available: false,
    });
  });

  it('digestBodyOf reprend DigestInput (heure 0–23, fuseau 1–64, fr|en)', () => {
    expect(DIGEST_HOURS).toHaveLength(24);
    expect(
      digestBodyOf({ enabled: true, hour: 8, timezone: 'Europe/Paris', locale: 'fr' }),
    ).toEqual({
      enabled: true,
      hour: 8,
      timezone: 'Europe/Paris',
      locale: 'fr',
    });
    expect(digestBodyOf({ enabled: true, hour: -1, timezone: 'UTC', locale: 'fr' })).toBeNull();
    expect(digestBodyOf({ enabled: true, hour: 23.5, timezone: 'UTC', locale: 'fr' })).toBeNull();
    expect(
      digestBodyOf({ enabled: true, hour: 8, timezone: 'x'.repeat(65), locale: 'fr' }),
    ).toBeNull();
    expect(
      digestBodyOf({ enabled: true, hour: 8, timezone: 'UTC', locale: 'en' as const }),
    ).toMatchObject({
      locale: 'en',
    });
  });

  it('fuseaux : liste du navigateur ou repli, défaut = fuseau du navigateur', () => {
    expect(timezoneChoicesOf(null)).toEqual(FALLBACK_TIMEZONES);
    expect(timezoneChoicesOf([])).toEqual(FALLBACK_TIMEZONES);
    expect(timezoneChoicesOf(['UTC', 'Europe/Paris'])).toEqual(['UTC', 'Europe/Paris']);
    const choices = timezoneChoicesOf(['UTC', 'Europe/Paris']);
    expect(['UTC', 'Europe/Paris']).toContain(defaultTimezoneOf(choices));
    expect(defaultTimezoneOf(['UTC'])).toBe('UTC');
  });
});

describe('jetons d’accès personnels', () => {
  it('readPats écarte les lignes illisibles', () => {
    expect(readPats(null)).toBeNull();
    expect(readPats({})).toBeNull();
    expect(readPats([])).toEqual([]);
    const view = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'CI',
      scope: 'read',
      prefix: 'athp_abcdef',
      expiresAt: '2027-01-01T00:00:00.000Z',
      lastUsedAt: null,
      revokedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(readPats([view, { id: 3 }, null])).toEqual([view]);
    expect(readPat({ ...view, scope: 'admin' })).toBeNull();
  });

  it('patBodyOf reprend PatInput (nom 1–100, portée, 1–365 jours)', () => {
    expect(PAT_EXPIRY_CHOICES).toEqual([7, 30, 90, 180, 365]);
    expect(patBodyOf({ name: '  CI  ', scope: 'write', expiresInDays: 90 })).toEqual({
      name: 'CI',
      scope: 'write',
      expiresInDays: 90,
    });
    expect(patBodyOf({ name: '   ', scope: 'read', expiresInDays: 30 })).toBeNull();
    expect(patBodyOf({ name: 'x'.repeat(101), scope: 'read', expiresInDays: 30 })).toBeNull();
    expect(patBodyOf({ name: 'x', scope: 'admin' as never, expiresInDays: 30 })).toBeNull();
    expect(patBodyOf({ name: 'x', scope: 'read', expiresInDays: 0 })).toBeNull();
    expect(patBodyOf({ name: 'x', scope: 'read', expiresInDays: 366 })).toBeNull();
    expect(patBodyOf({ name: 'x', scope: 'read', expiresInDays: 30.5 })).toBeNull();
  });

  it('readPatCreated : le jeton en clair et sa ligne', () => {
    const view = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'CI',
      scope: 'read',
      prefix: 'athp_abc',
      expiresAt: '2027-01-01T00:00:00.000Z',
      lastUsedAt: null,
      revokedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(readPatCreated({ token: 'athp_secret', view })).toEqual({ token: 'athp_secret', view });
    expect(readPatCreated({ token: '', view })).toBeNull();
    expect(readPatCreated({ token: 'athp_secret' })).toBeNull();
  });
});

describe('favoris, ordre', () => {
  const ids = [
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
  ];

  it('favoriteIdsOf garde l’ordre rendu', () => {
    expect(favoriteIdsOf([{ id: ids[0]! }, { id: ids[1]! }])).toEqual([ids[0], ids[1]]);
  });

  it('moveId décale d’une position, sans effet en bout de liste', () => {
    expect(moveId(ids, ids[1]!, -1)).toEqual([ids[1], ids[0], ids[2]]);
    expect(moveId(ids, ids[1]!, 1)).toEqual([ids[0], ids[2], ids[1]]);
    expect(moveId(ids, ids[0]!, -1)).toEqual(ids);
    expect(moveId(ids, ids[2]!, 1)).toEqual(ids);
    expect(moveId(ids, 'inconnu', 1)).toEqual(ids);
    expect(ids).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
    ]); // l’entrée n’est pas modifiée
  });

  it('orderBodyOf : 1 à 100 UUID', () => {
    expect(orderBodyOf(ids)).toEqual({ ids });
    expect(orderBodyOf([])).toBeNull();
    expect(orderBodyOf(['pas-un-uuid'])).toBeNull();
    expect(orderBodyOf(Array.from({ length: 101 }, () => ids[0]!))).toBeNull();
  });
});
