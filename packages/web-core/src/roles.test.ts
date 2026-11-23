import { afterEach, describe, expect, it } from 'vitest';
import { CORE_MESSAGES, ROLE_KEYS, setCoreLocale, coreMessages } from './messages';
import { primaryRole } from './roles';

afterEach(() => setCoreLocale('fr'));

describe('rôle principal', () => {
  it('prend le plus étendu des rôles portés', () => {
    expect(primaryRole(['athena-team-member', 'athena-admin'])).toEqual({
      label: 'Administrateur',
      kind: 'admin',
    });
    expect(primaryRole(['athena-pm', 'athena-pmo'])).toEqual({ label: 'PMO', kind: 'director' });
    expect(primaryRole(['athena-pm', 'athena-director'])).toEqual({
      label: 'Directeur',
      kind: 'director',
    });
    expect(primaryRole(['athena-manager', 'athena-pm'])).toEqual({
      label: 'Chef de projet',
      kind: 'manager',
    });
    expect(primaryRole(['athena-manager', 'athena-qa'])).toEqual({
      label: 'Manager',
      kind: 'lead',
    });
  });

  it('un compte finance seul n’est pas un membre d’équipe', () => {
    expect(primaryRole(['athena-finance'])).toEqual({ label: 'Finance', kind: 'user' });
    expect(primaryRole(['athena-finance', 'athena-qa'])).toEqual({
      label: 'Finance',
      kind: 'user',
    });
  });

  it('retombe sur le membre d’équipe, y compris sans aucun rôle', () => {
    expect(primaryRole(['athena-qa'])).toEqual({ label: 'Assurance qualité', kind: 'user' });
    expect(primaryRole(['athena-team-member'])).toEqual({ label: 'Membre d’équipe', kind: 'user' });
    expect(primaryRole([])).toEqual({ label: 'Membre d’équipe', kind: 'user' });
  });

  it('suit la langue des messages', () => {
    setCoreLocale('en');
    expect(primaryRole(['athena-pm']).label).toBe('Project manager');
  });
});

describe('messages de la logique partagée', () => {
  it('le français et l’anglais ont les mêmes clés, toutes renseignées', () => {
    const keys = (value: object) => Object.keys(value).sort();
    expect(keys(CORE_MESSAGES.en)).toEqual(keys(CORE_MESSAGES.fr));
    for (const locale of ['fr', 'en'] as const) {
      expect(Object.keys(CORE_MESSAGES[locale].roleNames).sort()).toEqual([...ROLE_KEYS].sort());
      for (const [key, value] of Object.entries(CORE_MESSAGES[locale])) {
        if (typeof value === 'string') expect(value.trim(), `${locale}.${key}`).not.toBe('');
      }
      for (const name of Object.values(CORE_MESSAGES[locale].roleNames))
        expect(name.trim()).not.toBe('');
      expect(CORE_MESSAGES[locale].busyBody(12)).toContain('12');
    }
  });

  it('le français et l’anglais ne disent pas la même chose', () => {
    expect(CORE_MESSAGES.fr.generic).not.toBe(CORE_MESSAGES.en.generic);
    setCoreLocale('en');
    expect(coreMessages().sessionExpired).toBe('Session expired.');
  });
});
