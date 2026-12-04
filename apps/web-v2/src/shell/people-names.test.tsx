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

/** Une session `roles`, les membres de NOVA et l'annuaire de l'organisation ; les lectures demandées sont consignées. */
function stub(roles: string[], users: number = 200) {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      asked.push(url);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'me-1',
            username: 'ada',
            name: 'Ada Lovelace',
            email: null,
            roles,
            groups: [],
          },
        });
      if (url === '/v1/projects/NOVA/members')
        return json(200, [
          { subject: 'u-1', username: 'alice', displayName: 'Alice Martin', role: 'member' },
          { subject: 'u-2', username: 'bob', displayName: '', role: 'member' },
        ]);
      if (url === '/v1/users')
        return users === 200
          ? json(200, [
              { subject: 'u-1', username: 'alice', displayName: 'Alice M.' },
              { subject: 'u-9', username: 'zoe', displayName: 'Zoé Durand' },
            ])
          : json(users, { error: 'forbidden', message: 'Refusé' });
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
  it('chef de projet : membres du projet puis annuaire de l’organisation ; un compte inconnu ne montre jamais son identifiant', async () => {
    const asked = stub(['athena-pm', 'athena-team-member']);
    const { result } = renderHook(() => usePeopleNames('NOVA'), { wrapper });
    // tant que rien n'est lu : aucun identifiant à l'écran
    expect(result.current.nameOf('u-1')).toBe('');
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(asked).toContain('/v1/projects/NOVA/members');
    expect(asked).toContain('/v1/users');
    // le nom du projet l'emporte sur celui de l'annuaire ; un nom vide prend l'identifiant de connexion
    expect(result.current.nameOf('u-1')).toBe('Alice Martin');
    expect(result.current.nameOf('u-2')).toBe('bob');
    expect(result.current.nameOf('u-9')).toBe('Zoé Durand');
    expect(result.current.nameOf('me-1')).toBe('Ada Lovelace');
    expect(result.current.nameOf('d668eeb1-805d-453a-ad95-e0bb408aa7df')).toBe('Compte inconnu');
    expect(result.current.nameOf(null)).toBe('');
    expect(result.current.known('u-9')).toBe(true);
    expect(result.current.known('me-1')).toBe(true);
    expect(result.current.known('d668eeb1-805d-453a-ad95-e0bb408aa7df')).toBe(false);
    expect(result.current.known(null)).toBe(false);
  });

  it('membre d’équipe : les membres seulement, une personne hors du projet est dite telle', async () => {
    const asked = stub(['athena-team-member']);
    const { result } = renderHook(() => usePeopleNames('NOVA'), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(asked).not.toContain('/v1/users');
    expect(result.current.nameOf('u-1')).toBe('Alice Martin');
    expect(result.current.nameOf('u-9')).toBe('Personne hors du projet');
  });

  it('un annuaire refusé laisse les membres du projet ; sans projet ni annuaire lisible, rien n’est lu', async () => {
    stub(['athena-pm'], 403);
    const { result } = renderHook(() => usePeopleNames('NOVA'), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.nameOf('u-1')).toBe('Alice Martin');

    const asked = stub(['athena-team-member']);
    const idle = renderHook(() => usePeopleNames(), { wrapper });
    await waitFor(() => expect(idle.result.current.ready).toBe(true));
    expect(asked.filter((url) => url !== '/auth/session')).toEqual([]);
    expect(idle.result.current.nameOf('me-1')).toBe('Ada Lovelace');
  });

  it('désactivé : aucune lecture', async () => {
    const asked = stub(['athena-admin']);
    const { result } = renderHook(() => usePeopleNames('NOVA', false), { wrapper });
    await waitFor(() => expect(asked).toContain('/auth/session'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked.filter((url) => url !== '/auth/session')).toEqual([]);
    expect(result.current.ready).toBe(false);
  });
});
