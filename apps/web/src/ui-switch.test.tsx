import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFeatures, useRedirectToV2 } from './lib/features';
import { leaveToV2, v2Address } from './lib/ui-switch';

vi.mock('./lib/ui-switch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/ui-switch')>()),
  leaveToV2: vi.fn(),
}));

/** Bascule vers la nouvelle interface (refonte, B-01, lot L22) : le même chemin sous `/v2/`, sur un « oui » explicite seulement. */
function Probe() {
  useRedirectToV2();
  return null;
}

describe('adresse de la nouvelle interface', () => {
  it('garde le chemin, la requête et le fragment, sous le préfixe', () => {
    expect(v2Address({ pathname: '/p/ARI/t/BUG/board', search: '?filtre=a%20b', hash: '#haut' })).toBe('/v2/p/ARI/t/BUG/board?filtre=a%20b#haut');
    expect(v2Address({ pathname: '/', search: '', hash: '' })).toBe('/v2/');
    expect(v2Address({ pathname: '/administration' })).toBe('/v2/administration');
  });
  it('ne boucle jamais : une adresse déjà sous le préfixe n’est pas renvoyée', () => {
    expect(v2Address({ pathname: '/v2' })).toBeNull();
    expect(v2Address({ pathname: '/v2/p/ARI' })).toBeNull();
    expect(v2Address({ pathname: '/v2x' })).toBe('/v2/v2x');
  });
});

describe('renvoi vers la nouvelle interface', () => {
  beforeEach(() => vi.mocked(leaveToV2).mockClear());
  afterEach(() => act(() => setFeatures(null)));

  it('interrupteurs inconnus, `ui.v2` inactif ou absent : on reste sur cette interface', () => {
    window.history.pushState({}, '', '/p/ARI');
    render(<Probe />);
    expect(leaveToV2).not.toHaveBeenCalled();
    act(() => setFeatures({ 'ppm.portfolios': true }));
    act(() => setFeatures({ 'ppm.portfolios': true, 'ui.v2': false }));
    expect(leaveToV2).not.toHaveBeenCalled();
  });

  it('`ui.v2` actif : la même adresse sous `/v2/`, une seule fois', () => {
    window.history.pushState({}, '', '/p/ARI/t/BUG/tableau?filtre=ouvert#liste');
    render(<Probe />);
    act(() => setFeatures({ 'ui.v2': true }));
    expect(leaveToV2).toHaveBeenCalledTimes(1);
    expect(leaveToV2).toHaveBeenCalledWith('/v2/p/ARI/t/BUG/tableau?filtre=ouvert#liste');
    act(() => setFeatures({ 'ui.v2': true, 'ppm.roadmap': false }));
    expect(leaveToV2).toHaveBeenCalledTimes(1);
  });

  it('déjà actif quand la page s’ouvre : renvoyé tout de suite', () => {
    window.history.pushState({}, '', '/');
    act(() => setFeatures({ 'ui.v2': true }));
    render(<Probe />);
    expect(leaveToV2).toHaveBeenCalledWith('/v2/');
  });

  it('l’administration qui rend l’ancienne interface à l’organisation n’est plus renvoyée', () => {
    window.history.pushState({}, '', '/p/ARI');
    render(<Probe />);
    act(() => setFeatures({ 'ui.v2': false }));
    expect(leaveToV2).not.toHaveBeenCalled();
  });
});
