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
    // la vue d'ensemble du projet (L41) et le rapport Avancement (L47) : méta, notes de statut, KPI, avancement,
    // activité, versions, vélocité, flux cumulé, répartition, qualité, recherche du projet
    const overview =
      /^\/v1\/projects\/([^/]+)\/(meta|status-notes|kpis|overview|activity|roadmap|velocity|flow|dashboard|quality)(\?.*)?$/.exec(
        url,
      );
    if (overview) {
      const key = decodeURIComponent(overview[1]!);
      const what = overview[2]!;
      if (what === 'velocity') return json(200, { sprints: [], average: 0, forecast: 0 });
      if (what === 'flow') return json(200, []);
      if (what === 'dashboard')
        return json(200, { byCategory: { todo: 0, in_progress: 0, done: 0 } });
      if (what === 'quality')
        return json(200, { connected: false, provider: null, measures: null });
      if (what === 'kpis')
        return json(200, {
          project: { key, name: `Projet ${key}`, createdAt: '', members: 3, managers: [] },
          progress: { total: 0, done: 0, inProgress: 0, todo: 0, percent: 0 },
          late: 0,
          blocked: 0,
          dueSoon: 0,
          open: 0,
          workload: [],
          velocity: { average: 0, forecast: 0, sprints: 0 },
          sprint: null,
          health: { state: 'ok', reasons: [] },
        });
      if (what === 'meta')
        return json(200, {
          plannedStart: null,
          plannedEnd: null,
          sponsorSubject: null,
          sponsorName: null,
          description: '',
          capacityGranularity: null,
          updatedAt: null,
        });
      if (what === 'status-notes') return json(200, []);
      if (what === 'overview') return json(200, { trackers: [] });
      if (what === 'activity') return json(200, { items: [], next: null, people: [] });
      return json(200, []);
    }
    if (/^\/v1\/projects\/[^/]+\/search\?/.test(url)) return json(200, { total: 0, hits: [] });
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
