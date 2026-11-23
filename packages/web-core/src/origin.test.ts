import { describe, expect, it } from 'vitest';
import { fromHere, originOf, type LocationLike } from './origin';

const at = (pathname: string, state: unknown = null, search = ''): LocationLike => ({
  pathname,
  search,
  state,
});

describe('origine d’une fiche', () => {
  it('lit l’origine portée par l’état de navigation', () => {
    const state = {
      from: { href: '/p/A/t/BUG/tableau?tri=-key', label: 'Bugs', keys: ['A-1', 'A-2', 3] },
    };
    expect(originOf(at('/p/A/a/A-2', state))).toEqual({
      href: '/p/A/t/BUG/tableau?tri=-key',
      label: 'Bugs',
      keys: ['A-1', 'A-2'],
    });
    expect(originOf(at('/'))).toBeNull();
    expect(originOf(at('/', {}))).toBeNull();
  });

  it('refuse une adresse de retour qui sort de l’application', () => {
    for (const href of [
      'https://exemple.test/',
      '//exemple.test/',
      'javascript:alert(1)',
      '',
      3,
      undefined,
    ])
      expect(originOf(at('/', { from: { href, label: 'x' } })), String(href)).toBeNull();
    expect(originOf(at('/', { from: { href: '/a', label: 3 } }))).toBeNull();
  });

  it('chaîne les origines : revenir de B rend à A sa propre origine', () => {
    const list = fromHere(at('/p/A/t/BUG/tableau', null, '?tri=key'), 'Bugs', ['A-1', 'A-2']);
    expect(list.from).toEqual({
      href: '/p/A/t/BUG/tableau?tri=key',
      label: 'Bugs',
      keys: ['A-1', 'A-2'],
    });
    const a = at('/p/A/a/A-1', list);
    const fromA = fromHere(a, 'A-1');
    expect(fromA.from.from).toEqual(list.from);
    expect(originOf(at('/p/A/a/A-2', fromA))?.from?.label).toBe('Bugs');
  });

  it('borne la chaîne à cinq niveaux', () => {
    let state: unknown = null;
    for (let i = 0; i < 9; i += 1) state = fromHere(at(`/p/A/a/A-${i}`, state), `A-${i}`);
    let depth = 0;
    for (let o = originOf(at('/', state)); o; o = o.from ?? null) depth += 1;
    expect(depth).toBe(5);
  });
});
