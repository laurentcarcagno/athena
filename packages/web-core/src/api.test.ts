import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  ApiError,
  currentUser,
  errorMessage,
  loadSession,
  loginUrl,
  logout,
  RateLimitedError,
  setWriteActivity,
  UnauthorizedError,
  upload,
} from './api';
import { setCoreLocale } from './messages';

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };
const reply = ({ status = 200, body, headers }: Reply = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body ?? {}), {
    status,
    ...(headers ? { headers } : {}),
  });

let calls: Array<{ url: string; init: RequestInit }>;
let replies: Reply[];
/** Quand `gates` existe, chaque appel attend qu'on libère sa barrière (dans l'ordre des appels). */
let gates: Array<() => void> | null;

beforeEach(() => {
  calls = [];
  replies = [];
  gates = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      if (gates === null) return reply(replies.shift());
      const open = gates;
      await new Promise<void>((resolve) => open.push(resolve));
      return reply(replies.shift());
    }),
  );
});

afterEach(async () => {
  setWriteActivity(null);
  setCoreLocale('fr');
  gates = null;
  replies = [{ body: { logoutUrl: '/x' } }];
  await logout(); // oublie le jeton CSRF et le compte entre deux tests
  vi.unstubAllGlobals();
});

const headersOf = (index: number) => calls[index]!.init.headers as Record<string, string>;

describe('session', () => {
  it('garde le jeton CSRF et le compte connecté', async () => {
    replies = [
      {
        body: {
          authenticated: true,
          csrf: 'jeton',
          user: { username: 'alice', name: 'Alice', email: null, roles: [], groups: [] },
        },
      },
    ];
    await loadSession();
    expect(currentUser()).toEqual({ id: 'alice', name: 'Alice' });
    replies = [{ status: 204 }];
    await api('POST', '/v1/x', { a: 1 });
    expect(headersOf(1)['X-CSRF-Token']).toBe('jeton');
  });

  it('préfère l’identifiant du compte à son nom d’utilisateur', async () => {
    replies = [
      {
        body: {
          authenticated: true,
          user: {
            id: 'sub-1',
            username: 'alice',
            name: 'Alice',
            email: null,
            roles: [],
            groups: [],
          },
        },
      },
    ];
    await loadSession();
    expect(currentUser()?.id).toBe('sub-1');
  });

  it('une session sans compte efface le compte', async () => {
    replies = [{ body: { authenticated: false } }];
    await loadSession();
    expect(currentUser()).toBeNull();
  });

  it('trop de requêtes à la lecture de la session : jamais une déconnexion', async () => {
    replies = [{ status: 429, headers: { 'Retry-After': '7' } }];
    await expect(loadSession()).rejects.toMatchObject({ status: 429, retryAfter: 7 });
  });

  it('la déconnexion rend l’adresse de sortie et oublie le jeton', async () => {
    replies = [{ body: { authenticated: true, csrf: 'jeton' } }];
    await loadSession();
    replies = [{ body: { logoutUrl: 'https://identite.test/sortie' } }];
    expect(await logout()).toBe('https://identite.test/sortie');
    expect(headersOf(1)['X-CSRF-Token']).toBe('jeton');
    replies = [{ status: 204 }];
    await api('DELETE', '/v1/x');
    expect(headersOf(2)['X-CSRF-Token']).toBeUndefined();
    expect(currentUser()).toBeNull();
  });

  it('l’adresse de connexion garde l’adresse de retour complète, préfixe compris', () => {
    expect(loginUrl('/v2/p/SAT1?tri=-key')).toBe(
      '/auth/login?returnTo=%2Fv2%2Fp%2FSAT1%3Ftri%3D-key',
    );
  });
});

describe('appels JSON', () => {
  it('une lecture n’envoie ni corps ni jeton', async () => {
    replies = [{ body: { n: 1 } }];
    expect(await api('GET', '/v1/projects')).toEqual({ n: 1 });
    expect(calls[0]!.init.method).toBe('GET');
    expect(calls[0]!.init.body).toBeUndefined();
    expect(headersOf(0)).toEqual({ Accept: 'application/json' });
    expect(calls[0]!.init.credentials).toBe('include');
  });

  it('une écriture envoie son corps en JSON', async () => {
    replies = [{ body: { ok: true } }];
    await api('PATCH', '/v1/x', { a: 1 });
    expect(calls[0]!.init.body).toBe('{"a":1}');
    expect(headersOf(0)['Content-Type']).toBe('application/json');
  });

  it('204 donne undefined', async () => {
    replies = [{ status: 204 }];
    expect(await api('DELETE', '/v1/x')).toBeUndefined();
  });

  it('une erreur de l’API porte son message, son code et ses détails', async () => {
    replies = [
      {
        status: 422,
        body: {
          error: 'validation',
          message: 'Données invalides.',
          details: ['titre : requis', 'clé : trop longue'],
        },
      },
    ];
    const error = (await api('POST', '/v1/x', {}).catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect([error.status, error.code]).toEqual([422, 'validation']);
    expect(error.readable).toBe('Données invalides. titre : requis ; clé : trop longue');
    expect(errorMessage(error)).toBe(error.readable);
  });

  it('423 : l’erreur porte le verrou (ticket, titulaire, depuis quand, jusqu’à quand), et seulement pour un 423', async () => {
    const lock = {
      key: 'ARI-BUG-0001',
      holder: 'u-alice',
      holderName: 'Alice Martin',
      since: '2026-11-26T10:00:00.000Z',
      expiresAt: '2026-11-26T10:05:00.000Z',
    };
    replies = [
      {
        status: 423,
        body: {
          error: 'locked',
          message: 'Le ticket ARI-BUG-0001 est en cours de modification par Alice Martin.',
          details: [],
          lock,
        },
      },
      {
        status: 422,
        body: { error: 'validation', message: 'Données invalides.', details: [], lock },
      },
    ];
    const locked = (await api('PATCH', '/v1/x', {}).catch((e: unknown) => e)) as ApiError;
    expect([locked.status, locked.code, locked.lock]).toEqual([423, 'locked', lock]);
    const other = (await api('PATCH', '/v1/x', {}).catch((e: unknown) => e)) as ApiError;
    expect(other.lock).toBeUndefined();
  });

  it('keepalive : la requête survit à la fermeture de la page', async () => {
    replies = [{ status: 204 }, { status: 204 }];
    await api('DELETE', '/v1/x/lock', undefined, { keepalive: true });
    await api('DELETE', '/v1/y/lock');
    expect(calls[0]!.init.keepalive).toBe(true);
    expect(calls[1]!.init.keepalive).toBeUndefined();
  });

  it('sans message du serveur, le message de repli suit la langue', async () => {
    replies = [{ status: 500 }];
    expect((await api('GET', '/v1/x').catch((e: unknown) => e)) as ApiError).toMatchObject({
      message: 'Erreur.',
      code: 'error',
    });
    setCoreLocale('en');
    replies = [{ status: 500 }];
    expect((await api('GET', '/v1/x').catch((e: unknown) => e)) as ApiError).toMatchObject({
      message: 'Error.',
    });
  });

  it('401 : session expirée', async () => {
    replies = [{ status: 401 }];
    const error = await api('GET', '/v1/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnauthorizedError);
    expect((error as UnauthorizedError).message).toBe('Session expirée.');
  });

  it('429 : jamais une déconnexion, attente bornée entre 1 et 120 secondes, 20 par défaut', async () => {
    const wait = async (headers?: Record<string, string>) => {
      replies = [{ status: 429, body: { message: 'Doucement.' }, ...(headers ? { headers } : {}) }];
      const error = (await api('GET', '/v1/x').catch((e: unknown) => e)) as RateLimitedError;
      expect(error).toBeInstanceOf(RateLimitedError);
      expect(error.message).toBe('Doucement.');
      return error.retryAfter;
    };
    expect(await wait({ 'Retry-After': '5' })).toBe(5);
    expect(await wait({ 'Retry-After': '9999' })).toBe(120);
    expect(await wait({ 'Retry-After': '0' })).toBe(20);
    expect(await wait()).toBe(20);
  });

  it('une erreur qui n’en est pas une d’API reçoit le message générique', () => {
    expect(errorMessage(new TypeError('réseau'))).toBe('Une erreur est survenue. Réessayez.');
  });
});

describe('écritures identiques en cours', () => {
  it('un double clic ne produit qu’une requête, les deux appelants ont la même réponse', async () => {
    gates = [];
    replies = [{ body: { id: 1 } }, { body: { id: 2 } }];
    const first = api('POST', '/v1/x', { a: 1 });
    const second = api('POST', '/v1/x', { a: 1 });
    const other = api('POST', '/v1/x', { a: 2 });
    expect(first).toBe(second);
    expect(first).not.toBe(other);
    await vi.waitFor(() => expect(gates).toHaveLength(2));
    expect(calls).toHaveLength(2);
    gates.forEach((open) => open());
    await Promise.all([first, other]);
    expect(await second).toEqual({ id: 1 });
    // Une fois la première terminée, la même écriture repart.
    gates = null;
    replies = [{ body: { id: 3 } }];
    await api('POST', '/v1/x', { a: 1 });
    expect(calls).toHaveLength(3);
  });

  it('le suivi d’activité encadre chaque écriture, jamais une lecture', async () => {
    const events: string[] = [];
    setWriteActivity({ begin: () => events.push('début'), end: () => events.push('fin') });
    replies = [{ body: {} }, { body: {} }, { status: 500 }];
    await api('GET', '/v1/x');
    expect(events).toEqual([]);
    await api('PUT', '/v1/x', {});
    await api('PUT', '/v1/y', {}).catch(() => undefined);
    expect(events).toEqual(['début', 'fin', 'début', 'fin']);
  });

  it('sans suivi branché, les écritures partent sans rien signaler', async () => {
    replies = [{ body: {} }];
    await expect(api('PUT', '/v1/x', {})).resolves.toEqual({});
  });
});

describe('envoi de fichier', () => {
  it('envoie le fichier brut avec son nom et son type', async () => {
    replies = [{ body: { authenticated: true, csrf: 'jeton' } }, { body: { id: 'f1' } }];
    await loadSession();
    const file = new File(['abc'], 'plan é.pdf', { type: 'application/pdf' });
    expect(await upload('/v1/attachments', file)).toEqual({ id: 'f1' });
    expect(calls[1]!.url).toBe('/v1/attachments?name=plan%20%C3%A9.pdf');
    expect(headersOf(1)).toMatchObject({
      'Content-Type': 'application/octet-stream',
      'X-File-Type': 'application/pdf',
      'X-CSRF-Token': 'jeton',
    });
    expect(calls[1]!.init.body).toBe(file);
  });

  it('401 et erreurs se comportent comme pour un appel JSON', async () => {
    const file = new File(['abc'], 'a.txt', { type: 'text/plain' });
    replies = [{ status: 401 }];
    await expect(upload('/v1/x', file)).rejects.toBeInstanceOf(UnauthorizedError);
    replies = [{ status: 429, body: { message: 'Doucement.' }, headers: { 'Retry-After': '9' } }];
    await expect(upload('/v1/x', file)).rejects.toMatchObject({
      message: 'Doucement.',
      retryAfter: 9,
      status: 429,
    });
    replies = [{ status: 413, body: { error: 'too_large', message: 'Fichier trop gros.' } }];
    await expect(upload('/v1/x', file, 'PUT')).rejects.toMatchObject({
      status: 413,
      code: 'too_large',
    });
  });
});
