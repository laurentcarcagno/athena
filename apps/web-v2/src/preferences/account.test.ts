import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAccountSettings, readAppearance, readPreferences } from './account';

afterEach(() => vi.unstubAllGlobals());

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('lecture des réponses de l’API', () => {
  it('garde les valeurs connues et met les autres à null', () => {
    expect(
      readPreferences({
        home: 'work',
        locale: 'en',
        theme: 'dark',
        density: 'comfortable',
        family: 'encre',
      }),
    ).toEqual({
      home: 'work',
      locale: 'en',
      theme: 'dark',
      density: 'comfortable',
      family: 'encre',
    });
    expect(
      readPreferences({ home: 'x', locale: 'de', theme: 'sepia', density: 'tiny', family: '' }),
    ).toEqual({ home: null, locale: null, theme: null, density: null, family: null });
    expect(readPreferences(null)).toBeNull();
    expect(readPreferences('x')).toBeNull();
  });
  it('lit l’apparence de l’organisation', () => {
    expect(readAppearance({ defaultTheme: 'athena', allowedThemes: ['athena', 3, ''] })).toEqual({
      defaultTheme: 'athena',
      allowedThemes: ['athena'],
    });
    expect(readAppearance({})).toEqual({ defaultTheme: '', allowedThemes: [] });
    expect(readAppearance(undefined)).toBeNull();
  });
});

describe('loadAccountSettings', () => {
  it('charge les deux réponses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/v1/me/preferences')
          ? json(200, { theme: 'dark', family: 'encre-contraste' })
          : json(200, { defaultTheme: 'encre', allowedThemes: [] }),
      ),
    );
    const settings = await loadAccountSettings();
    expect(settings.preferences?.theme).toBe('dark');
    expect(settings.appearance?.defaultTheme).toBe('encre');
    expect(settings.outage).toBe(false);
  });
  it('garde l’apparence quand les préférences sont refusées (rôle finance seul)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/v1/me/preferences')
          ? json(403, { error: 'forbidden', message: 'Rôle insuffisant' })
          : json(200, { defaultTheme: 'encre-contraste', allowedThemes: [] }),
      ),
    );
    const settings = await loadAccountSettings();
    expect(settings.preferences).toBeNull();
    expect(settings.appearance?.defaultTheme).toBe('encre-contraste');
    expect(settings.outage, 'un refus du rôle n’est pas une panne').toBe(false);
  });
  it('un refus de l’apparence n’est pas une panne non plus', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/v1/appearance') ? json(403, { error: 'forbidden' }) : json(200, {}),
      ),
    );
    const settings = await loadAccountSettings();
    expect(settings.appearance).toBeNull();
    expect(settings.outage).toBe(false);
  });
  it.each([500, 502, 503])('une réponse %i est une panne', async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/v1/me/preferences')
          ? json(status, { error: 'server' })
          : json(200, { defaultTheme: 'encre', allowedThemes: [] }),
      ),
    );
    const settings = await loadAccountSettings();
    expect(settings.preferences).toBeNull();
    expect(settings.outage).toBe(true);
  });
  it('une réponse qui n’a pas la forme attendue est une panne', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/v1/me/preferences')
          ? json(200, null)
          : json(200, { defaultTheme: 'encre', allowedThemes: [] }),
      ),
    );
    expect((await loadAccountSettings()).outage).toBe(true);
  });
  it('rend null pour les deux et signale la panne quand le réseau tombe', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('réseau'))),
    );
    expect(await loadAccountSettings()).toEqual({
      preferences: null,
      appearance: null,
      outage: true,
      preferencesOutage: true,
      appearanceOutage: true,
    });
  });
});
