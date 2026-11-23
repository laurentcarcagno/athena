import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFeatures, setFeatures, useFeature, useFeatureState } from './features';

afterEach(() => {
  act(() => setFeatures(null));
  vi.unstubAllGlobals();
});

const probe = () =>
  renderHook(() => ({
    portfolios: useFeature('ppm.portfolios'),
    finance: useFeature('ppm.finance'),
    state: useFeatureState().status,
  }));

const reply = (status: number, body: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );

describe('interrupteurs de fonctionnalité', () => {
  it('tant qu’ils sont inconnus, rien n’est montré : aucune entrée visible ne mène à un refus (règle 7)', () => {
    expect(probe().result.current).toEqual({
      portfolios: false,
      finance: false,
      state: 'loading',
    });
  });

  it('suit la valeur de l’organisation et se met à jour sans rechargement', () => {
    const { result } = probe();
    act(() => setFeatures({ 'ppm.portfolios': false, 'ppm.finance': true }));
    expect(result.current).toEqual({ portfolios: false, finance: true, state: 'ready' });
    act(() => setFeatures({ 'ppm.portfolios': true, 'ppm.finance': false }));
    expect(result.current).toEqual({ portfolios: true, finance: false, state: 'ready' });
  });

  it('un module que l’organisation ne cite pas est actif une fois la liste connue', () => {
    const { result } = probe();
    act(() => setFeatures({ 'ppm.portfolios': false }));
    expect(result.current.finance).toBe(true);
  });

  it('se charge depuis l’API : chargement, puis valeurs', async () => {
    reply(200, JSON.stringify({ 'ppm.portfolios': false }));
    const { result } = probe();
    expect(result.current.state).toBe('loading');
    await act(() => loadFeatures());
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current).toEqual({ portfolios: false, finance: true, state: 'ready' });
  });

  it('un échec de lecture est une erreur, pas un « tout actif » : rien n’est montré', async () => {
    reply(500, '{}');
    const { result } = probe();
    await act(() => loadFeatures());
    expect(result.current).toEqual({ portfolios: false, finance: false, state: 'error' });
  });

  it('une réponse qui n’est pas un objet est une erreur', async () => {
    reply(200, 'null');
    const { result } = probe();
    await act(() => loadFeatures());
    expect(result.current.state).toBe('error');
    expect(result.current.portfolios).toBe(false);
  });

  it('« Réessayer » repasse par le chargement puis par les valeurs', async () => {
    reply(500, '{}');
    const { result } = probe();
    await act(() => loadFeatures());
    expect(result.current.state).toBe('error');

    let release: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (release = resolve))),
    );
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = loadFeatures();
    });
    expect(result.current.state).toBe('loading');
    await act(async () => {
      release(new Response(JSON.stringify({ 'ppm.finance': false }), { status: 200 }));
      await pending;
    });
    expect(result.current).toEqual({ portfolios: true, finance: false, state: 'ready' });
  });

  it('un rechargement qui échoue après un succès signale l’erreur', async () => {
    const { result } = probe();
    act(() => setFeatures({ 'ppm.portfolios': true }));
    reply(503, '{}');
    await act(() => loadFeatures());
    expect(result.current.state).toBe('error');
    expect(result.current.portfolios).toBe(false);
  });
});
