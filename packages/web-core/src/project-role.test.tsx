import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from './api';
import {
  forgetProjectRoles,
  isOrgManager,
  useProjectManager,
  useProjectManagerState,
} from './project-role';

// Un chef de projet n'agit que sur les projets dont il est responsable : les formulaires de gestion ne s'affichent pas ailleurs.

const session = (roles: string[], username = 'claire', id = 'sub-claire'): Session => ({
  authenticated: true,
  user: { id, username, name: 'Claire', email: null, roles, groups: [] },
});
let members: Array<{ subject: string; username: string; role: string }> = [];
let membersCalls = 0;

beforeEach(() => {
  forgetProjectRoles();
  members = [];
  membersCalls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (/\/members$/.test(input)) {
        membersCalls++;
        return ok(members);
      }
      return ok([]);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('responsable du projet', () => {
  it('l’administrateur l’est toujours, sans appel réseau ; un simple utilisateur, jamais', () => {
    expect(
      renderHook(() => useProjectManager('LUM', session(['athena-admin']))).result.current,
    ).toBe(true);
    expect(
      renderHook(() => useProjectManager('LUM', session(['athena-team-member']))).result.current,
    ).toBe(false);
    expect(
      renderHook(() => useProjectManagerState('LUM', session(['athena-qa', 'athena-team-member'])))
        .result.current,
    ).toBe(false);
    expect(membersCalls).toBe(0);
  });

  it('sans projet ou sans session, personne n’est responsable', () => {
    expect(
      renderHook(() => useProjectManagerState(undefined, session(['athena-pm']))).result.current,
    ).toBe(false);
    expect(renderHook(() => useProjectManagerState('LUM', undefined)).result.current).toBe(false);
    expect(membersCalls).toBe(0);
  });

  it('un chef de projet l’est s’il est « manager » du projet, pas s’il en est un simple membre', async () => {
    members = [{ subject: 'sub-claire', username: 'claire', role: 'manager' }];
    const yes = renderHook(() =>
      useProjectManagerState('LUM', session(['athena-pm', 'athena-team-member'])),
    );
    expect(yes.result.current).toBeUndefined(); // en cours de chargement : aucun formulaire ne clignote
    expect(renderHook(() => useProjectManager('LUM', session(['athena-pm']))).result.current).toBe(
      false,
    );
    await waitFor(() => expect(yes.result.current).toBe(true));
    forgetProjectRoles();
    members = [
      { subject: 'sub-claire', username: 'claire', role: 'member' },
      { subject: 'sub-marc', username: 'marc', role: 'manager' },
    ];
    const no = renderHook(() =>
      useProjectManagerState('OTH', session(['athena-pm', 'athena-team-member'])),
    );
    await waitFor(() => expect(no.result.current).toBe(false));
  });

  it('se reconnaît aussi par son nom d’utilisateur', async () => {
    members = [{ subject: 'autre-id', username: 'claire', role: 'manager' }];
    const r = renderHook(() => useProjectManagerState('LUM', session(['athena-pm'])));
    await waitFor(() => expect(r.result.current).toBe(true));
  });

  it('met la réponse en cache par projet et par personne', async () => {
    members = [{ subject: 'sub-claire', username: 'claire', role: 'manager' }];
    const first = renderHook(() => useProjectManagerState('LUM', session(['athena-pm'])));
    await waitFor(() => expect(first.result.current).toBe(true));
    const second = renderHook(() => useProjectManagerState('LUM', session(['athena-pm'])));
    expect(second.result.current).toBe(true); // immédiat, sans nouvel appel
    expect(membersCalls).toBe(1);
    const other = renderHook(() =>
      useProjectManagerState('LUM', session(['athena-pm'], 'marc', 'sub-marc')),
    );
    await waitFor(() => expect(other.result.current).toBe(false));
    expect(membersCalls).toBe(2);
  });

  it('encode la clé du projet dans l’adresse', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = renderHook(() => useProjectManagerState('A/B ?x', session(['athena-pm'])));
    await waitFor(() => expect(r.result.current).toBe(false));
    expect(fetchMock.mock.calls[0]![0]).toBe('/v1/projects/A%2FB%20%3Fx/members');
  });

  it('un échec de chargement vaut « pas responsable »', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 500 })),
    );
    const r = renderHook(() => useProjectManagerState('LUM', session(['athena-pm'])));
    await waitFor(() => expect(r.result.current).toBe(false));
  });

  it('une liste de membres illisible vaut « pas responsable »', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"erreur":1}', { status: 200 })),
    );
    const r = renderHook(() => useProjectManagerState('LUM', session(['athena-pm'])));
    await waitFor(() => expect(r.result.current).toBe(false));
  });

  it('administrateur ou chef de projet de l’organisation', () => {
    expect(isOrgManager(['athena-admin'])).toBe(true);
    expect(isOrgManager(['athena-pm'])).toBe(true);
    expect(isOrgManager(['athena-manager', 'athena-team-member'])).toBe(false);
  });
});
