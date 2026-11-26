import { act, render } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFeatures, useRedirectToV2 } from './lib/features';
import { keepsLegacy, leaveToV2, v2Address, V2_LANDING } from './lib/ui-switch';

vi.mock('./lib/ui-switch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/ui-switch')>()),
  leaveToV2: vi.fn(),
}));

/** Bascule vers la nouvelle interface (refonte, B-01, lot L22) : le même chemin sous `/v2/`, sur un « oui » explicite seulement. */
let go: (to: string) => void = () => undefined;
function Probe() {
  const location = useLocation();
  go = useNavigate();
  useRedirectToV2(location);
  return null;
}
/** Une page de l'ancienne interface à l'adresse donnée (le routeur la porte, comme dans l'application). */
const at = (to: string) => render(<MemoryRouter initialEntries={[to]}><Probe /></MemoryRouter>);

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

describe('pages gardées dans l’ancienne interface', () => {
  it('seule l’administration (et son ancien nom) est gardée, sur le segment entier', () => {
    expect(['/admin', '/admin/', '/admin/ppm', '/org', '/org/x'].map(keepsLegacy)).toEqual([true, true, true, true, true]);
    expect(['/', '/p/ARI', '/administration', '/orgs', '/p/ARI/admin', '/projets'].map(keepsLegacy)).toEqual([false, false, false, false, false, false]);
  });
  it('l’arrivée après activation est un écran de la nouvelle interface, jamais /v2/admin tant qu’il n’est pas livré', () => {
    expect(V2_LANDING).toBe('/v2/');
  });
});

describe('renvoi vers la nouvelle interface', () => {
  beforeEach(() => vi.mocked(leaveToV2).mockClear());
  afterEach(() => act(() => setFeatures(null)));

  it('interrupteurs inconnus, `ui.v2` inactif ou absent : on reste sur cette interface', () => {
    at('/p/ARI');
    expect(leaveToV2).not.toHaveBeenCalled();
    act(() => setFeatures({ 'ppm.portfolios': true }));
    act(() => setFeatures({ 'ppm.portfolios': true, 'ui.v2': false }));
    expect(leaveToV2).not.toHaveBeenCalled();
  });

  it('`ui.v2` actif : la même adresse sous `/v2/`, une seule fois', () => {
    at('/p/ARI/t/BUG/tableau?filtre=ouvert#liste');
    act(() => setFeatures({ 'ui.v2': true }));
    expect(leaveToV2).toHaveBeenCalledTimes(1);
    expect(leaveToV2).toHaveBeenCalledWith('/v2/p/ARI/t/BUG/tableau?filtre=ouvert#liste');
    act(() => setFeatures({ 'ui.v2': true, 'ppm.roadmap': false }));
    expect(leaveToV2).toHaveBeenCalledTimes(1);
  });

  it('déjà actif quand la page s’ouvre : renvoyé tout de suite', () => {
    act(() => setFeatures({ 'ui.v2': true }));
    at('/');
    expect(leaveToV2).toHaveBeenCalledWith('/v2/');
  });

  it('sortie de secours : les pages d’administration ne sont jamais renvoyées, clé active ou non', () => {
    act(() => setFeatures({ 'ui.v2': true }));
    for (const path of ['/admin', '/admin?onglet=ppm', '/admin/ppm', '/org']) {
      const view = at(path);
      view.unmount();
    }
    expect(leaveToV2).not.toHaveBeenCalled();
    // une autre page dont le nom commence pareil est renvoyée
    at('/administration');
    expect(leaveToV2).toHaveBeenCalledWith('/v2/administration');
  });

  it('quitter l’administration pour une autre page renvoie vers la nouvelle interface (la page ouverte, clé déjà lue)', () => {
    act(() => setFeatures({ 'ui.v2': true }));
    at('/admin');
    expect(leaveToV2).not.toHaveBeenCalled();
    act(() => go('/p/ARI/t/BUG'));
    expect(leaveToV2).toHaveBeenCalledTimes(1);
    expect(leaveToV2).toHaveBeenCalledWith('/v2/p/ARI/t/BUG');
  });

  it('administration : la clé écrite avec la page ouverte ne la renvoie pas', () => {
    at('/admin');
    act(() => setFeatures({ 'ui.v2': true }));
    expect(leaveToV2).not.toHaveBeenCalled();
  });

  it('l’administration qui rend l’ancienne interface à l’organisation n’est plus renvoyée', () => {
    at('/p/ARI');
    act(() => setFeatures({ 'ui.v2': false }));
    expect(leaveToV2).not.toHaveBeenCalled();
  });
});
