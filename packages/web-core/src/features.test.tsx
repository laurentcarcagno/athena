import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFeatures, setFeatures, useFeature } from './features';

afterEach(() => {
  act(() => setFeatures(null));
  vi.unstubAllGlobals();
});

const probe = () =>
  renderHook(() => ({
    portfolios: useFeature('ppm.portfolios'),
    finance: useFeature('ppm.finance'),
  }));

describe('interrupteurs de fonctionnalité', () => {
  it('tant qu’ils sont inconnus, tout est actif : on n’efface rien sur une simple attente', () => {
    expect(probe().result.current).toEqual({ portfolios: true, finance: true });
  });

  it('suit la valeur de l’organisation et se met à jour sans rechargement', () => {
    const { result } = probe();
    act(() => setFeatures({ 'ppm.portfolios': false, 'ppm.finance': true }));
    expect(result.current).toEqual({ portfolios: false, finance: true });
    act(() => setFeatures({ 'ppm.portfolios': true, 'ppm.finance': false }));
    expect(result.current).toEqual({ portfolios: true, finance: false });
  });

  it('un module que l’organisation ne cite pas reste actif', () => {
    const { result } = probe();
    act(() => setFeatures({ 'ppm.portfolios': false }));
    expect(result.current.finance).toBe(true);
  });

  it('se charge depuis l’API ; un échec ne retire rien', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ 'ppm.portfolios': false }), { status: 200 })),
    );
    const { result } = probe();
    await act(() => loadFeatures());
    await waitFor(() => expect(result.current.portfolios).toBe(false));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 500 })),
    );
    await act(() => loadFeatures());
    expect(result.current).toEqual({ portfolios: true, finance: true });
  });

  it('une réponse qui n’est pas un objet vaut « inconnu »', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('null', { status: 200 })),
    );
    const { result } = probe();
    await act(() => loadFeatures());
    expect(result.current.portfolios).toBe(true);
  });
});
