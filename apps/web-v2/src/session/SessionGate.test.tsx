// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { fr } from '../i18n/fr';
import { leaveTo } from './navigate';

vi.mock('./navigate', () => ({ leaveTo: vi.fn() }));

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
const ADA = {
  authenticated: true,
  csrf: 'x',
  user: { username: 'ada', name: 'Ada', email: null, roles: [], groups: [] },
};
/** Les réponses de `/auth/session`, dans l'ordre ; les autres adresses n'existent pas. */
const stubSession = (...replies: (Response | Error)[]) => {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/v1/me/preferences' || url === '/v1/appearance') return json(404, {});
    const reply = replies.length > 1 ? replies.shift()! : replies[0]!;
    if (reply instanceof Error) throw reply;
    return reply.clone();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

beforeEach(() => {
  localStorage.clear();
  vi.mocked(leaveTo).mockClear();
  window.history.pushState({}, '', '/v2/profil?tri=-key#haut');
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('accès à l’application', () => {
  it('annonce le chargement tant que la session n’est pas connue', async () => {
    stubSession(json(200, ADA));
    render(<App />);
    expect(screen.getByRole('status').textContent).toBe(fr.session.loading);
    await screen.findByRole('heading', { name: fr.shell.screens.profile });
  });

  it('montre la coque et l’écran demandé à une personne connectée, sans la renvoyer à l’identification', async () => {
    stubSession(json(200, ADA));
    render(<App />);
    await screen.findByRole('heading', { name: fr.shell.screens.profile });
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it('renvoie une personne anonyme vers l’identification, avec l’adresse complète, préfixe compris', async () => {
    stubSession(json(200, { authenticated: false }));
    render(<App />);
    await waitFor(() => expect(leaveTo).toHaveBeenCalledTimes(1));
    expect(leaveTo).toHaveBeenCalledWith('/auth/login?returnTo=%2Fv2%2Fprofil%3Ftri%3D-key%23haut');
    expect(screen.getByRole('status').textContent).toBe(fr.session.redirecting);
    expect(screen.queryByRole('heading', { name: fr.shell.screens.profile })).toBeNull();
  });

  it('signale une panne du serveur et propose de réessayer, sans renvoyer à l’identification', async () => {
    const fetchMock = stubSession(new TypeError('réseau'), json(200, ADA));
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toBe(fr.session.unavailableHint);
    expect(screen.getByRole('heading', { name: fr.session.unavailable })).toBeTruthy();
    expect(leaveTo).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: fr.session.retry }));
    await screen.findByRole('heading', { name: fr.shell.screens.profile });
    expect(fetchMock.mock.calls.filter(([url]) => url === '/auth/session')).toHaveLength(2);
  });

  it('prend une réponse qui n’est pas une session pour une panne', async () => {
    stubSession(new Response('<html>502</html>', { status: 502 }));
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toBe(fr.session.unavailableHint);
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it('indique le délai d’un refus 429 (Retry-After)', async () => {
    stubSession(json(429, { message: 'Trop de requêtes.' }, { 'Retry-After': '7' }));
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toBe(fr.session.rateLimited(7));
    expect(screen.getByRole('button', { name: fr.session.retry })).toBeTruthy();
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it('rend la galerie des jetons sans exiger de session (développement)', async () => {
    window.history.pushState({}, '', '/v2/_galerie');
    stubSession(json(200, { authenticated: false }));
    render(<App />);
    // la galerie est un chargement différé : la première transformation du fichier peut dépasser la seconde par défaut sous charge
    await screen.findByRole('heading', { level: 1 }, { timeout: 10_000 });
    await waitFor(() => expect(screen.queryByText(fr.session.loading)).toBeNull());
    expect(screen.queryByText(fr.session.redirecting)).toBeNull();
    expect(leaveTo).not.toHaveBeenCalled();
  });
});
