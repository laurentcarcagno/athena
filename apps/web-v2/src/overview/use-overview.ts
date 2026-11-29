import { useCallback, useEffect, useState } from 'react';
import { api, useStreamEvent, useTicketChanges, type SearchResult } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import {
  readActivity,
  readKpis,
  readOverview,
  readReleases,
  type ActivityFeed,
  type Kpis,
  type ReleaseView,
  type TrackerOverview,
} from '../dashboard/widget-model';
import {
  MY_OPEN_QUERY,
  readMeta,
  readStatusNotes,
  type ProjectMeta,
  type StatusNote,
} from './overview-model';

const enc = encodeURIComponent;

/**
 * Exécute une lecture de la vue d'ensemble et la rejoue quand un ticket du projet change (SSE) ou quand le flux repart
 * (`resync`) — même comportement que les cartes du moteur de tableaux de bord. `path` nul : aucune lecture, `empty` est posé.
 */
function useOverviewData<T>(
  path: string | null,
  empty: T,
  read: (raw: unknown) => T | null,
  project: string,
): { state: WidgetLoad<T>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WidgetLoad<T>>({ status: 'loading' });
  useEffect(() => {
    if (path === null) {
      setState({ status: 'ready', value: empty });
      return undefined;
    }
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', path)
      .then((raw) => {
        if (!live) return;
        const value = read(raw);
        setState(
          value === null
            ? { status: 'error', message: 'forme illisible' }
            : { status: 'ready', value },
        );
      })
      .catch((error: unknown) => {
        if (live)
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
  }, [path, run]); // eslint-disable-line react-hooks/exhaustive-deps -- `read` est stable (module)
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(project, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/** `GET /v1/projects/:p/meta` : dates de référence, sponsor, description. */
export function useProjectMeta(p: string): { state: WidgetLoad<ProjectMeta>; reload: () => void } {
  return useOverviewData<ProjectMeta>(
    `/v1/projects/${enc(p)}/meta`,
    {
      plannedStart: null,
      plannedEnd: null,
      sponsorSubject: null,
      sponsorName: null,
      description: '',
      capacityGranularity: null,
      updatedAt: null,
    },
    (raw) => readMeta(raw),
    p,
  );
}

/** `GET /v1/projects/:p/status-notes?limit=5` : les notes de statut, la dernière fait foi. */
export function useStatusNotes(p: string): { state: WidgetLoad<StatusNote[]>; reload: () => void } {
  return useOverviewData<StatusNote[]>(
    `/v1/projects/${enc(p)}/status-notes?limit=5`,
    [],
    (raw) => readStatusNotes(raw),
    p,
  );
}

/** `GET /v1/projects/:p/kpis` : infos générales, avancement, indicateurs, santé, sprint. */
export function useProjectKpis(p: string): { state: WidgetLoad<Kpis>; reload: () => void } {
  return useOverviewData<Kpis>(
    `/v1/projects/${enc(p)}/kpis`,
    {
      project: { key: p, name: '', createdAt: '', members: 0, managers: [] },
      progress: { total: 0, done: 0, inProgress: 0, todo: 0, percent: 0 },
      late: 0,
      blocked: 0,
      dueSoon: 0,
      open: 0,
      workload: [],
      velocity: { average: 0, forecast: 0, sprints: 0 },
      sprint: null,
      health: { state: 'ok', reasons: [] },
    },
    readKpis,
    p,
  );
}

/** `GET /v1/projects/:p/overview` : avancement par tracker (compteurs par statut). */
export function useProjectTrackers(p: string): {
  state: WidgetLoad<{ trackers: TrackerOverview[] }>;
  reload: () => void;
} {
  return useOverviewData<{ trackers: TrackerOverview[] }>(
    `/v1/projects/${enc(p)}/overview`,
    { trackers: [] },
    readOverview,
    p,
  );
}

/** `GET /v1/projects/:p/activity?limit=8` : le flux d'activité récent du projet. */
export function useProjectActivity(
  p: string,
  limit = 8,
): { state: WidgetLoad<ActivityFeed>; reload: () => void } {
  return useOverviewData<ActivityFeed>(
    `/v1/projects/${enc(p)}/activity?limit=${limit}`,
    { items: [], next: null },
    readActivity,
    p,
  );
}

/** `GET /v1/projects/:p/roadmap` : les versions du projet (jalons à venir). */
export function useProjectReleases(p: string): {
  state: WidgetLoad<ReleaseView[]>;
  reload: () => void;
} {
  return useOverviewData<ReleaseView[]>(`/v1/projects/${enc(p)}/roadmap`, [], readReleases, p);
}

/** `GET /v1/projects/:p/search?q=…` : les tickets ouverts assignés à la personne connectée (« à traiter par moi »). */
export function useMyOpenTickets(
  p: string,
  limit = 6,
): { state: WidgetLoad<SearchResult>; reload: () => void } {
  return useOverviewData<SearchResult>(
    `/v1/projects/${enc(p)}/search?q=${enc(MY_OPEN_QUERY)}&limit=${limit}&offset=0`,
    { total: 0, hits: [] },
    (raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const o = raw as Record<string, unknown>;
      if (!Array.isArray(o['hits'])) return null;
      return o as unknown as SearchResult;
    },
    p,
  );
}
