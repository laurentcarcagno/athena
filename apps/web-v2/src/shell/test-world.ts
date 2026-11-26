import { vi } from 'vitest';
import { DELIVERED_SCREENS, type ScreenId } from './routes';

/**
 * Le monde des tests de la coque : l'API de développement simulée (session, préférences, interrupteurs, favoris, modules et trackers
 * d'un projet, un ticket) et ce qu'il faut pour ouvrir une adresse ou livrer un écran le temps d'un test. Partagé par `Shell.test.tsx`
 * et `urls.test.tsx`.
 */

/** Livre un écran le temps d'un test : `DELIVERED_SCREENS` est un `Set` ordinaire, l'API le déclare en lecture seule. */
export const deliver = (...screens: ScreenId[]) => {
  const set = DELIVERED_SCREENS as Set<ScreenId>;
  // Un écran déjà livré (la fiche ticket, L23) le reste : l'annulation ne retire que ce que cet appel a ajouté.
  const added = screens.filter((s) => !set.has(s));
  added.forEach((s) => set.add(s));
  return () => added.forEach((s) => set.delete(s));
};

/** Retire un écran livré le temps d'un test (pour essayer son squelette) ; l'annulation le remet. */
export const undeliver = (...screens: ScreenId[]) => {
  const set = DELIVERED_SCREENS as Set<ScreenId>;
  const removed = screens.filter((s) => set.has(s));
  removed.forEach((s) => set.delete(s));
  return () => removed.forEach((s) => set.add(s));
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export interface World {
  roles?: string[];
  protectionLevel?: string;
  features?: Response | Record<string, boolean>;
  modules?: string[] | Response;
  trackers?: unknown;
  pins?: unknown;
}

/** L'API de développement, simulée : session, préférences, interrupteurs, favoris, modules et trackers du projet. */
export function stubApi(world: World = {}) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(url);
    if (url === '/auth/session')
      return json(200, {
        authenticated: true,
        csrf: 'x',
        user: {
          username: 'ada',
          name: 'Ada',
          email: null,
          roles: world.roles ?? ['athena-pm', 'athena-team-member'],
          groups: [],
        },
        ...(world.protectionLevel ? { protectionLevel: world.protectionLevel } : {}),
      });
    if (url === '/v1/features') {
      const features = world.features ?? {};
      return features instanceof Response ? features.clone() : json(200, features);
    }
    if (url === '/v1/me/pins') return json(200, world.pins ?? { favorites: [], recents: [] });
    if (/^\/v1\/projects\/[^/]+\/modules$/.test(url)) {
      const modules = world.modules ?? ['overview', 'trackers', 'planning', 'activity', 'members'];
      return modules instanceof Response ? modules.clone() : json(200, { modules });
    }
    if (/^\/v1\/projects\/[^/]+\/trackers$/.test(url)) return json(200, world.trackers ?? []);
    const artifact = /^\/v1\/projects\/[^/]+\/artifacts\/([^/]+)$/.exec(url);
    if (artifact)
      return json(200, {
        id: 'a1',
        key: decodeURIComponent(artifact[1]!),
        trackerKey: 'SRS',
        status: 'review',
        version: 3,
        values: { title: 'Délai de reprise' },
      });
    if (/^\/v1\/projects\/[^/]+\/trackers\/SRS$/.test(url))
      return json(200, {
        key: 'SRS',
        name: 'Exigences logicielles',
        fields: [],
        statuses: [{ id: 's1', key: 'review', name: 'En revue', category: 'doing' }],
        transitions: [],
      });
    return json(404, {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls };
}

export const open = (path: string) => window.history.pushState({}, '', `/v2${path}`);
