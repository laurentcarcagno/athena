// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { ApiError } from '@athena/web-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refusesTitles, useTicketSearch } from './palette-data';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

afterEach(() => vi.unstubAllGlobals());

describe('refus qui vise le titre', () => {
  it('seul un 422 qui nomme le titre en est un (message, code ou détails)', () => {
    expect(
      refusesTitles(
        new ApiError('Requête invalide', 422, 'validation', ['Champ non accessible : title']),
      ),
    ).toBe(true);
    expect(refusesTitles(new ApiError('Champ non accessible : title', 422, 'validation', []))).toBe(
      true,
    );
    expect(refusesTitles(new ApiError('x', 422, 'Champ non accessible : title', []))).toBe(true);
    expect(
      refusesTitles(new ApiError('Requête trop longue', 422, 'validation', ['q : 2000 au plus'])),
    ).toBe(false);
    expect(refusesTitles(new ApiError('Champ non accessible : title', 500, 'x', []))).toBe(false);
    expect(refusesTitles(new Error('title'))).toBe(false);
    expect(refusesTitles(undefined)).toBe(false);
  });
});

describe('recherche de tickets : le refus du titre ne dure que pour le rôle qui l’a appris', () => {
  it('un changement de rôle (portée) remet à zéro : la recherche nomme de nouveau le titre', async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = decodeURIComponent(String(input));
        asked.push(url);
        return url.includes('title ~')
          ? json(422, {
              error: 'validation',
              message: 'Requête invalide',
              details: ['Champ non accessible : title'],
            })
          : json(200, { total: 0, hits: [] });
      }),
    );
    const { rerender } = renderHook(({ raw, scope }) => useTicketSearch(true, raw, true, scope), {
      initialProps: { raw: 'logiciel', scope: 'athena-team-member' },
    });
    // Premier refus : une requête avec le titre, une relance sur la clé seule.
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(asked[0]).toContain('title ~');
    expect(asked[1]).not.toContain('title ~');
    // Même rôle, autre saisie : le titre n'est plus nommé.
    rerender({ raw: 'logiciels', scope: 'athena-team-member' });
    await waitFor(() => expect(asked).toHaveLength(3));
    expect(asked[2]).not.toContain('title ~');
    // Autre rôle : la lecture du titre est peut-être permise, la saisie suivante le redemande.
    rerender({ raw: 'logiciels', scope: 'athena-admin' });
    rerender({ raw: 'logicielss', scope: 'athena-admin' });
    await waitFor(() => expect(asked.length).toBeGreaterThan(3));
    expect(asked.slice(3).some((u) => u.includes('title ~'))).toBe(true);
  });
});
