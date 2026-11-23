import { describe, expect, it } from 'vitest';
import { STORAGE_KEY, readStored, writeStored } from './storage';

const memory = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[STORAGE_KEY, initial]]);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
};

describe('réglage gardé', () => {
  const setting = {
    family: 'encre-contraste',
    mode: 'dark',
    density: 'compact',
    locale: 'en',
  } as const;

  it('se relit tel qu’il a été écrit', () => {
    const s = memory();
    writeStored(setting, s);
    expect(readStored(s)).toEqual(setting);
  });
  it('refuse toute valeur hors liste ou mal formée', () => {
    for (const raw of [
      '',
      'pas du json',
      'null',
      '[]',
      JSON.stringify({ ...setting, family: 'athena' }),
      JSON.stringify({ ...setting, mode: 'sepia' }),
      JSON.stringify({ ...setting, density: 'comfortable' }),
      JSON.stringify({ ...setting, locale: 'de' }),
      JSON.stringify({ family: 'encre' }),
    ])
      expect(readStored(memory(raw)), raw).toBeNull();
  });
  it('fonctionne sans stockage et quand il lève une erreur', () => {
    expect(readStored(undefined)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('plein');
      },
    };
    expect(readStored(broken)).toBeNull();
    expect(() => writeStored(setting, broken)).not.toThrow();
  });
});
