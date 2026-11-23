import { describe, expect, it } from 'vitest';
import {
  contextOf,
  languageOf,
  resolveDensity,
  resolveFamily,
  resolveMode,
  resolveSetting,
  type AccountPreferences,
  type OrganizationAppearance,
} from './model';

const none: AccountPreferences = {
  home: null,
  locale: null,
  theme: null,
  density: null,
  family: null,
};
const open: OrganizationAppearance = { defaultTheme: 'encre', allowedThemes: [] };

describe('resolveFamily', () => {
  it('prend le choix de la personne quand c’est une famille de la v2', () => {
    expect(resolveFamily('encre-contraste', open)).toBe('encre-contraste');
  });
  it('prend le thème par défaut de l’organisation sans choix personnel', () => {
    expect(resolveFamily(null, { defaultTheme: 'encre-contraste', allowedThemes: [] })).toBe(
      'encre-contraste',
    );
  });
  it('retombe sur encre pour un nom inconnu, y compris un thème de la v1', () => {
    expect(resolveFamily('nord', open)).toBe('encre');
    expect(resolveFamily(null, { defaultTheme: 'athena', allowedThemes: [] })).toBe('encre');
    expect(resolveFamily(null, null)).toBe('encre');
  });
  it('respecte la liste des thèmes autorisés, une liste vide autorisant tout', () => {
    const only = { defaultTheme: 'encre', allowedThemes: ['encre'] };
    expect(resolveFamily('encre-contraste', only)).toBe('encre');
    expect(resolveFamily('encre-contraste', { ...open, allowedThemes: ['encre-contraste'] })).toBe(
      'encre-contraste',
    );
    expect(resolveFamily('encre-contraste', open)).toBe('encre-contraste');
  });
  it('un choix personnel refusé laisse la main au thème par défaut s’il est proposé', () => {
    const org = { defaultTheme: 'encre-contraste', allowedThemes: ['encre-contraste'] };
    expect(resolveFamily('encre', org)).toBe('encre-contraste');
  });
  it('sans apparence connue, aucune restriction', () => {
    expect(resolveFamily('encre-contraste', null)).toBe('encre-contraste');
  });
});

describe('densité, langue, mode', () => {
  it('lit « comfortable » comme normale', () => {
    expect(resolveDensity('comfortable')).toBe('normal');
    expect(resolveDensity('compact')).toBe('compact');
    expect(resolveDensity(null)).toBe('normal');
  });
  it('choisit la première langue française ou anglaise du navigateur', () => {
    expect(languageOf(['de-DE', 'en-GB', 'fr'])).toBe('en');
    expect(languageOf(['fr-CA'])).toBe('fr');
    expect(languageOf(['de', 'es'])).toBe('fr');
    expect(languageOf([])).toBe('fr');
  });
  it('résout le mode système avec prefers-color-scheme', () => {
    expect(resolveMode('system', true)).toBe('dark');
    expect(resolveMode('system', false)).toBe('light');
    expect(resolveMode('light', true)).toBe('light');
    expect(resolveMode('dark', false)).toBe('dark');
  });
});

describe('resolveSetting', () => {
  const base = { appearance: open, stored: null, languages: ['fr-FR'] } as const;
  it('applique les préférences du compte', () => {
    expect(
      resolveSetting({
        ...base,
        preferences: {
          ...none,
          family: 'encre-contraste',
          theme: 'dark',
          density: 'compact',
          locale: 'en',
        },
      }),
    ).toEqual({ family: 'encre-contraste', mode: 'dark', density: 'compact', locale: 'en' });
  });
  it('une préférence absente prend la valeur par défaut, pas le réglage gardé', () => {
    const stored = {
      family: 'encre-contraste',
      mode: 'dark',
      density: 'compact',
      locale: 'en',
    } as const;
    expect(resolveSetting({ ...base, preferences: none, stored })).toEqual({
      family: 'encre',
      mode: 'system',
      density: 'normal',
      locale: 'fr',
    });
  });
  it('garde le dernier réglage tant que le compte n’a pas répondu', () => {
    const stored = {
      family: 'encre-contraste',
      mode: 'light',
      density: 'compact',
      locale: 'en',
    } as const;
    expect(resolveSetting({ ...base, preferences: null, stored })).toEqual(stored);
  });
  it('sans compte ni réglage gardé : thème de l’organisation, mode système, densité normale', () => {
    expect(
      resolveSetting({
        preferences: null,
        appearance: { defaultTheme: 'encre-contraste', allowedThemes: [] },
        stored: null,
        languages: ['en-US'],
      }),
    ).toEqual({ family: 'encre-contraste', mode: 'system', density: 'normal', locale: 'en' });
  });
  it('contextOf résout le mode et garde thème et densité', () => {
    expect(
      contextOf({ family: 'encre', mode: 'system', density: 'compact', locale: 'fr' }, true),
    ).toEqual({ theme: 'encre', mode: 'dark', density: 'compact' });
  });
});
