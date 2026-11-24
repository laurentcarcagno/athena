// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Providers } from '../App';
import { readContext } from './apply';
import { usePreferences } from './provider';
import { STORAGE_KEY } from './storage';

const root = document.documentElement;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface Account {
  session?: unknown;
  preferences?: Response;
  appearance?: Response;
}

function stubApi({
  session = {
    authenticated: true,
    csrf: 'x',
    user: { username: 'ada', name: 'Ada', email: null, roles: [], groups: [] },
  },
  preferences,
  appearance,
}: Account = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/auth/session') return json(200, session);
      if (url === '/v1/me/preferences') return preferences ?? json(200, {});
      if (url === '/v1/appearance')
        return appearance ?? json(200, { defaultTheme: 'athena', allowedThemes: [] });
      return json(404, {});
    }),
  );
}

/** Mode système simulé : `setDark` déclenche l'événement `change` comme le ferait le système. */
function stubSystem(initial: boolean) {
  let dark = initial;
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === '(prefers-color-scheme: dark)' && dark;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  })) as unknown as typeof window.matchMedia;
  return (next: boolean) => {
    dark = next;
    act(() => listeners.forEach((l) => l()));
  };
}

function Probe() {
  const p = usePreferences();
  return (
    <div>
      <output data-testid="account">{p.account}</output>
      <output data-testid="overridden">{String(p.overridden)}</output>
      <button
        onClick={() => p.override({ family: 'encre-contraste', mode: 'dark', density: 'compact' })}
      >
        override
      </button>
      <button onClick={p.clearOverride}>clear</button>
    </div>
  );
}

const mount = () =>
  render(
    <Providers>
      <Probe />
    </Providers>,
  );
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

beforeEach(() => {
  localStorage.clear();
  for (const a of ['data-theme', 'data-mode', 'data-density', 'lang']) root.removeAttribute(a);
});
afterEach(() => vi.unstubAllGlobals());

describe('PreferencesProvider', () => {
  it('pose le dernier réglage connu dès le premier rendu, avant la réponse du compte', () => {
    stubSystem(false);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ family: 'encre-contraste', mode: 'dark', density: 'compact', locale: 'en' }),
    );
    stubApi();
    mount();
    // aucune attente : l'application n'a pas encore reçu la session
    expect(readContext(root)).toEqual({
      theme: 'encre-contraste',
      mode: 'dark',
      density: 'compact',
    });
    expect(root.getAttribute('lang')).toBe('en');
  });

  it('applique les préférences du compte sans rechargement et les garde pour le prochain démarrage', async () => {
    stubSystem(false);
    stubApi({
      preferences: json(200, {
        family: 'encre-contraste',
        theme: 'dark',
        density: 'compact',
        locale: 'en',
      }),
    });
    mount();
    await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
    expect(readContext(root)).toEqual({
      theme: 'encre-contraste',
      mode: 'dark',
      density: 'compact',
    });
    expect(root.getAttribute('lang')).toBe('en');
    expect(stored()).toEqual({
      family: 'encre-contraste',
      mode: 'dark',
      density: 'compact',
      locale: 'en',
    });
  });

  it('suit le mode système quand la personne n’a pas choisi', async () => {
    const setDark = stubSystem(false);
    stubApi({ preferences: json(200, { theme: 'system' }) });
    mount();
    await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
    expect(root.getAttribute('data-mode')).toBe('light');
    setDark(true);
    expect(root.getAttribute('data-mode')).toBe('dark');
    setDark(false);
    expect(root.getAttribute('data-mode')).toBe('light');
    // le réglage gardé garde « système » : c'est le mode, pas son résultat
    expect(stored().mode).toBe('system');
  });

  it('un mode choisi ignore le système', async () => {
    const setDark = stubSystem(false);
    stubApi({ preferences: json(200, { theme: 'light' }) });
    mount();
    await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
    setDark(true);
    expect(root.getAttribute('data-mode')).toBe('light');
  });

  it('prend le thème de l’organisation quand les préférences sont refusées (rôle finance seul)', async () => {
    stubSystem(false);
    stubApi({
      preferences: json(403, { error: 'forbidden', message: 'Rôle insuffisant' }),
      appearance: json(200, { defaultTheme: 'encre-contraste', allowedThemes: [] }),
    });
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ family: 'encre', mode: 'dark', density: 'compact', locale: 'en' }),
    );
    mount();
    await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
    // le compte a répondu : l'ancien réglage gardé ne masque plus le thème de l'organisation
    expect(readContext(root)).toEqual({
      theme: 'encre-contraste',
      mode: 'light',
      density: 'normal',
    });
    // un refus est une réponse : le réglage qui en résulte est gardé pour le prochain démarrage
    expect(stored()).toMatchObject({
      family: 'encre-contraste',
      mode: 'system',
      density: 'normal',
    });
  });

  describe('panne des préférences : le réglage gardé reste appliqué et n’est pas réécrit', () => {
    const KEPT_OTHER = { family: 'encre', mode: 'light', density: 'normal', locale: 'fr' };
    const KEPT = { family: 'encre-contraste', mode: 'dark', density: 'compact', locale: 'en' };
    const outages: [string, Account][] = [
      ['une erreur 500', { preferences: json(500, { error: 'server' }) }],
    ];

    it.each(outages)('après %s', async (_, account) => {
      stubSystem(false);
      stubApi(account);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(KEPT));
      mount();
      await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
      expect(readContext(root)).toEqual({
        theme: 'encre-contraste',
        mode: 'dark',
        density: 'compact',
      });
      expect(root.getAttribute('lang')).toBe('en');
      expect(stored()).toEqual(KEPT);
    });

    it('une panne de l’apparence seule ne fait pas ignorer des préférences bien lues', async () => {
      stubSystem(false);
      stubApi({
        preferences: json(200, {
          family: 'encre-contraste',
          theme: 'dark',
          density: 'compact',
          locale: 'en',
          home: null,
        }),
        appearance: json(503, { error: 'server' }),
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(KEPT_OTHER));
      mount();
      await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
      expect(readContext(root)).toEqual({
        theme: 'encre-contraste',
        mode: 'dark',
        density: 'compact',
      });
      expect(stored()).toMatchObject({ family: 'encre-contraste', mode: 'dark', locale: 'en' });
    });

    it('après une coupure du réseau, sans réglage gardé : les valeurs par défaut, rien d’écrit', async () => {
      stubSystem(false);
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          if (url === '/auth/session') return json(200, { authenticated: true, csrf: 'x' });
          throw new TypeError('réseau');
        }),
      );
      mount();
      await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
      expect(readContext(root)).toEqual({ theme: 'encre', mode: 'light', density: 'normal' });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });
  });

  it('laisse un thème de la v1 de l’organisation sur encre', async () => {
    stubSystem(false);
    stubApi({ appearance: json(200, { defaultTheme: 'athena', allowedThemes: ['athena'] }) });
    mount();
    await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
    expect(root.getAttribute('data-theme')).toBe('encre');
  });

  it('un réglage de page change le contexte sans toucher au compte ni au réglage gardé', async () => {
    stubSystem(false);
    stubApi({ preferences: json(200, { theme: 'light', locale: 'fr' }) });
    mount();
    await waitFor(() => expect(screen.getByTestId('account').textContent).toBe('ready'));
    const before = stored();
    act(() => screen.getByText('override').click());
    expect(readContext(root)).toEqual({
      theme: 'encre-contraste',
      mode: 'dark',
      density: 'compact',
    });
    expect(screen.getByTestId('overridden').textContent).toBe('true');
    expect(stored()).toEqual(before);
    act(() => screen.getByText('clear').click());
    expect(readContext(root)).toEqual({ theme: 'encre', mode: 'light', density: 'normal' });
  });

  it('démarre sans session : pas d’appel aux préférences', async () => {
    stubSystem(true);
    stubApi({ session: { authenticated: false } });
    mount();
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/auth/session', expect.anything()));
    expect(screen.getByTestId('account').textContent).toBe('none');
    expect(fetch).not.toHaveBeenCalledWith('/v1/me/preferences', expect.anything());
    expect(readContext(root)).toEqual({ theme: 'encre', mode: 'dark', density: 'normal' });
  });
});
