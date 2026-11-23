import { describe, expect, it } from 'vitest';
import { BASENAME, returnToOf, routerBasename } from './router';

describe('préfixe du routeur', () => {
  it('retire la barre finale de BASE_URL, la racine restant `/`', () => {
    expect(routerBasename('/v2/')).toBe('/v2');
    expect(routerBasename('/v2')).toBe('/v2');
    expect(routerBasename('/')).toBe('/');
    expect(routerBasename('')).toBe('/');
    expect(routerBasename('/a/b/')).toBe('/a/b');
  });

  it('ajoute la barre initiale d’un préfixe relatif', () => {
    expect(routerBasename('v2/')).toBe('/v2');
    expect(routerBasename('./')).toBe('/.');
  });

  it('lit le préfixe de la construction : `/v2/` par défaut, donc `/v2`', () => {
    expect(import.meta.env.BASE_URL).toBe('/v2/');
    expect(BASENAME).toBe('/v2');
  });
});

describe('adresse de retour', () => {
  it('garde le chemin, la recherche et l’ancre, préfixe compris', () => {
    expect(returnToOf({ pathname: '/v2/p/SAT1', search: '?tri=-key', hash: '#haut' })).toBe(
      '/v2/p/SAT1?tri=-key#haut',
    );
    expect(returnToOf({ pathname: '/v2/', search: '', hash: '' })).toBe('/v2/');
  });
});
