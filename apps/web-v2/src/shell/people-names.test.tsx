// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../session/session';
import { directoryOf, personLabel, usePeopleNames } from './people-names';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

afterEach(() => vi.unstubAllGlobals());

/** Une session, et les noms de l'organisation (`GET /v1/users/names`) ; les lectures demandées sont consignées. */
function stub(options: { fail?: boolean } = {}) {
  const asked: string[] = [];
  const directory: Record<string, { username: string; displayName: string }> = {
    'u-1': { username: 'alice', displayName: 'Alice Martin' },
    'u-2': { username: 'bob', displayName: '' },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'me-1',
            username: 'ada',
            name: 'Ada Lovelace',
            email: null,
            roles: ['athena-team-member'],
            groups: [],
          },
        });
      asked.push(url);
      if (url.startsWith('/v1/users/names?')) {
        if (options.fail) return json(500, { error: 'panne', message: 'Panne' });
        const subjects = (new URL(url, 'http://x').searchParams.get('subjects') ?? '').split(',');
        return json(
          200,
          subjects
            .filter((s) => directory[s])
            .map((s) => ({
              subject: s,
              name: directory[s]!.displayName || directory[s]!.username,
            })),
        );
      }
      return json(404, {});
    }),
  );
  return asked;
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <SessionProvider>{children}</SessionProvider>
);

describe('annuaire des personnes', () => {
  it('un compte devient son nom, à défaut son identifiant de connexion ; une ligne sans compte ni nom est écartée', () => {
    const names = directoryOf([
      { subject: 'a', displayName: 'Alice', username: 'alice' },
      { subject: 'b', displayName: '', username: 'bob' },
      { subject: 'c', name: 'Chloé' },
      { subject: '', displayName: 'Personne' },
      { subject: 'd' },
      // membre sans compte connu : l'API rend l'identifiant comme nom, il est écarté
      { subject: '4f556003-dbdf', displayName: '4f556003-dbdf', username: '4f556003-dbdf' },
      null,
    ]);
    expect([...names]).toEqual([
      ['a', 'Alice'],
      ['b', 'bob'],
      ['c', 'Chloé'],
    ]);
    expect(directoryOf({ not: 'a list' }).size).toBe(0);
  });

  it('le libellé d’un choix nomme la personne et son identifiant de connexion, jamais son identifiant de compte', () => {
    expect(personLabel({ name: 'Alice Martin', username: 'alice' })).toBe('Alice Martin (alice)');
    expect(personLabel({ name: 'bob', username: 'bob' })).toBe('bob');
    expect(personLabel({ name: 'Zoé' })).toBe('Zoé');
  });
});

describe('noms des personnes d’un écran', () => {
  it('les identifiants rencontrés partent ensemble vers la lecture des noms ; aucun identifiant ne s’affiche, même inconnu', async () => {
    const asked = stub();
    const { result } = renderHook(
      () => {
        const people = usePeopleNames();
        return {
          people,
          shown: ['u-1', 'u-2', 'd668eeb1-805d-453a-ad95-e0bb408aa7df', 'me-1'].map(people.nameOf),
        };
      },
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.shown).toEqual([
        'Alice Martin',
        'bob',
        'Compte inconnu',
        'Ada Lovelace',
      ]),
    );
    // une seule lecture, l'utilisateur connecté n'y est pas
    expect(asked).toEqual([
      `/v1/users/names?subjects=${encodeURIComponent('u-1,u-2,d668eeb1-805d-453a-ad95-e0bb408aa7df')}`,
    ]);
    expect(result.current.people.known('u-1')).toBe(true);
    expect(result.current.people.known('me-1')).toBe(true);
    expect(result.current.people.known('d668eeb1-805d-453a-ad95-e0bb408aa7df')).toBe(false);
    expect(result.current.people.nameOf(null)).toBe('');
  });

  it('plus de 100 identifiants : plusieurs lectures de 100 au plus', async () => {
    const asked = stub();
    const many = Array.from({ length: 150 }, (_, i) => `x-${i}`);
    const { result } = renderHook(() => many.map(usePeopleNames().nameOf), { wrapper });
    await waitFor(() => expect(result.current.every((n) => n === 'Compte inconnu')).toBe(true));
    expect(asked).toHaveLength(2);
    expect(asked.map((u) => decodeURIComponent(u).split('=')[1]!.split(',').length)).toEqual([
      100, 50,
    ]);
  });

  it('une lecture en panne laisse « Compte inconnu », jamais l’identifiant', async () => {
    stub({ fail: true });
    const { result } = renderHook(() => usePeopleNames().nameOf('u-1'), { wrapper });
    await waitFor(() => expect(result.current).toBe('Compte inconnu'));
  });
});
