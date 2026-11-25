import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FeatureState } from '@athena/web-core';
import { legacyOffer, turnOffV2, V2_FEATURE } from './legacy';
import { rolesOf } from './roles';

const ready = (features: Record<string, boolean>): FeatureState => ({ status: 'ready', features });
const as = (...raw: string[]) => rolesOf(raw);

describe('legacyOffer : qui peut revenir à l’ancienne interface', () => {
  it('la clé est celle du plan et de l’API', () => {
    expect(V2_FEATURE).toBe('ui.v2');
  });

  it('v2 ouverte par son adresse (clé inactive ou absente) : tout le monde, sans rien écrire', () => {
    for (const roles of [
      as('athena-admin'),
      as('athena-pm', 'athena-team-member'),
      as('athena-qa'),
    ]) {
      expect(legacyOffer({ features: ready({ 'ui.v2': false }), roles })).toBe('direct');
      expect(legacyOffer({ features: ready({}), roles })).toBe('direct');
    }
  });

  it('clé active : l’administration seule, avec confirmation ; les autres ne voient rien', () => {
    const features = ready({ 'ui.v2': true });
    expect(legacyOffer({ features, roles: as('athena-admin') })).toBe('confirm');
    expect(legacyOffer({ features, roles: as('athena-admin', 'athena-pm') })).toBe('confirm');
    for (const role of [
      'athena-pm',
      'athena-pmo',
      'athena-director',
      'athena-manager',
      'athena-qa',
      'athena-team-member',
    ])
      expect(legacyOffer({ features, roles: as(role) }), role).toBeNull();
  });

  it('interrupteurs inconnus ou illisibles : aucune entrée', () => {
    expect(legacyOffer({ features: { status: 'loading' }, roles: as('athena-admin') })).toBeNull();
    expect(legacyOffer({ features: { status: 'error' }, roles: as('athena-admin') })).toBeNull();
  });

  it('v2 servie à la racine (ancienne interface retirée) : plus d’entrée', () => {
    expect(
      legacyOffer({ features: ready({}), roles: as('athena-admin'), basename: '/' }),
    ).toBeNull();
    expect(legacyOffer({ features: ready({}), roles: as('athena-admin'), basename: '/v2' })).toBe(
      'direct',
    );
  });
});

describe('turnOffV2', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('écrit ui.v2 = false pour l’organisation', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url === '/auth/session'
        ? new Response(
            JSON.stringify({ authenticated: true, csrf: 'x', user: { roles: ['athena-admin'] } }),
          )
        : new Response(JSON.stringify({ 'ui.v2': false }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await turnOffV2();
    const call = fetchMock.mock.calls.find(([url]) => url === '/v1/admin/features/ui.v2');
    expect(call).toBeTruthy();
    expect(call![1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ enabled: false }),
    });
  });
});
