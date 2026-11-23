// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEMES } from '@athena/tokens-v2';
import { readContext } from './apply';
import { contextOf, resolveSetting, type Stored } from './model';
import { STORAGE_KEY, readStored } from './storage';

/**
 * `public/theme-boot.js` est un script classique, servi comme fichier, qui pose le thème avant le premier rendu. Ce test l'exécute
 * et le compare aux fonctions de l'application : les deux doivent donner le même contexte pour le même réglage gardé.
 */
const SOURCE = readFileSync(
  join(import.meta.dirname, '..', '..', 'public', 'theme-boot.js'),
  'utf8',
);

function boot(raw: string | null, { dark, languages }: { dark: boolean; languages: string[] }) {
  localStorage.clear();
  if (raw !== null) localStorage.setItem(STORAGE_KEY, raw);
  const root = document.documentElement;
  for (const a of ['data-theme', 'data-mode', 'data-density', 'lang']) root.removeAttribute(a);
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(languages);
  window.matchMedia = ((query: string) => ({
    matches: dark && query === '(prefers-color-scheme: dark)',
  })) as typeof window.matchMedia;
  new Function(SOURCE)();
  return { context: readContext(root), lang: root.getAttribute('lang') };
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('theme-boot.js', () => {
  it('donne le même contexte que l’application pour chaque réglage gardé', () => {
    for (const family of THEMES)
      for (const mode of ['system', 'light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const)
          for (const locale of ['fr', 'en'] as const)
            for (const dark of [true, false]) {
              const stored: Stored = { family, mode, density, locale };
              const got = boot(JSON.stringify(stored), { dark, languages: ['de'] });
              const expected = contextOf(
                resolveSetting({
                  preferences: null,
                  appearance: null,
                  stored: readStored({ getItem: () => JSON.stringify(stored) }),
                  languages: ['de'],
                }),
                dark,
              );
              expect(got.context, JSON.stringify({ stored, dark })).toEqual(expected);
              expect(got.lang).toBe(locale);
            }
  });

  it('retombe sur les valeurs par défaut quand rien n’est gardé ou que la valeur est invalide', () => {
    for (const raw of [
      null,
      '',
      'pas du json',
      '{"family":"athena","mode":"dark","density":"normal","locale":"fr"}',
      '{"family":"encre","mode":"sepia","density":"normal","locale":"fr"}',
      '{"family":"encre","mode":"dark","density":"comfortable","locale":"fr"}',
      '{"family":"encre","mode":"dark","density":"normal","locale":"de"}',
    ]) {
      const expected = contextOf(
        resolveSetting({ preferences: null, appearance: null, stored: null, languages: ['en-GB'] }),
        true,
      );
      const got = boot(raw, { dark: true, languages: ['en-GB'] });
      expect(got.context, String(raw)).toEqual(expected);
      expect(got.lang, String(raw)).toBe('en');
    }
  });

  it('suit le mode système quand le navigateur ne sait pas répondre', () => {
    localStorage.clear();
    window.matchMedia = (() => {
      throw new Error('indisponible');
    }) as unknown as typeof window.matchMedia;
    new Function(SOURCE)();
    expect(readContext(document.documentElement)?.mode).toBe('light');
  });

  it('survit à un stockage qui lève une erreur', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    new Function(SOURCE)();
    expect(readContext(document.documentElement)?.theme).toBe('encre');
  });

  it('cite exactement les familles de thème des jetons', () => {
    const listed = /var THEMES = \[([^\]]*)\]/.exec(SOURCE)?.[1] ?? '';
    expect([...listed.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...THEMES]);
    expect(SOURCE).toContain(`'${STORAGE_KEY}'`);
  });
});
