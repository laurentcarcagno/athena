import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  api,
  useStreamEvent,
  useTicketChanges,
  type SavedFilter,
  type SearchResult,
  type TrackerDefinition,
  type TrackerOverview,
  type TrackerTypeEntry,
} from '@athena/web-core';
import { readFilters, readTrackerTypes } from './tracker-model';

/** La vue d'ensemble du projet, telle que `GET /v1/projects/:p/overview` la rend (les compteurs des trackers). */
interface ProjectOverview {
  trackers: TrackerOverview[];
}

const enc = encodeURIComponent;

/** Ce que la vue du tracker lit en plus de la liste : sa définition, les compteurs du bandeau de workflow et les types. */
export type TrackerLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'notFound' }
  | {
      status: 'ready';
      def: TrackerDefinition;
      /** Compteurs par statut du bandeau de workflow ; `null` si la vue d'ensemble n'a pas pu être lue. */
      counts: TrackerOverview | null;
      types: TrackerTypeEntry[];
    };

/**
 * Lit la définition du tracker (`GET /v1/projects/:p/trackers/:t`), la vue d'ensemble du projet pour les compteurs
 * (`GET /v1/projects/:p/overview`, facultative) et les types de tracker (`GET /v1/tracker-types`).
 * Un 404 de la définition dit « tracker introuvable ».
 */
export function useTracker(
  project: string,
  tracker: string,
): { state: TrackerLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<TrackerLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    const base = `/v1/projects/${enc(project)}`;
    api<TrackerDefinition>('GET', `${base}/trackers/${enc(tracker)}`)
      .then(async (def) => {
        if (!live) return;
        const [overview, types] = await Promise.all([
          api<ProjectOverview>('GET', `${base}/overview`).catch(() => null),
          api<unknown>('GET', '/v1/tracker-types')
            .then(readTrackerTypes)
            .catch(() => [] as TrackerTypeEntry[]),
        ]);
        if (!live) return;
        setState({
          status: 'ready',
          def,
          counts: overview?.trackers.find((t: TrackerOverview) => t.key === tracker) ?? null,
          types,
        });
      })
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.status === 404) setState({ status: 'notFound' });
        else setState({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [project, tracker, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { state, reload };
}

/**
 * Les filtres enregistrés du tracker (`GET /v1/projects/:p/filters?tracker=…`, la vue par défaut en premier) :
 * personnels et partagés. Une panne vaut « aucun filtre » : la barre de filtres n'est pas bloquée par cette lecture.
 */
export function useFilters(
  project: string,
  tracker: string,
): { filters: SavedFilter[]; reload: () => void } {
  const [run, setRun] = useState(0);
  const [filters, setFilters] = useState<SavedFilter[]>([]);
  useEffect(() => {
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/filters?tracker=${enc(tracker)}`)
      .then((raw) => {
        if (live) setFilters(readFilters(raw));
      })
      .catch(() => {
        if (live) setFilters([]);
      });
    return () => {
      live = false;
    };
  }, [project, tracker, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { filters, reload };
}

export type SearchLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  /** Requête ATQL refusée par le serveur (422) : le message du serveur dit pourquoi. */
  | { status: 'invalid'; message: string }
  | { status: 'ready'; result: SearchResult };

/** Taille de page de la liste dense : le maximum accepté par la recherche du projet (`search.service.ts` : 200). */
export const PAGE_SIZE = 200;

/**
 * Exécute la requête du tracker (`GET /v1/projects/:p/search?q=…`) et la rejoue quand un ticket du projet change par le
 * flux partagé (SSE, `ticket`) ou quand le flux repart (`resync`) : la liste est à jour en direct. `reload` relance une
 * lecture en panne.
 */
export function useTrackerSearch(
  project: string,
  query: string,
): { state: SearchLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<SearchLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<SearchResult>(
      'GET',
      `/v1/projects/${enc(project)}/search?q=${enc(query)}&limit=${PAGE_SIZE}&offset=0`,
    ).then(
      (result) => {
        if (live) setState({ status: 'ready', result });
      },
      (error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.status === 422)
          setState({ status: 'invalid', message: error.readable });
        else
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      },
    );
    return () => {
      live = false;
    };
  }, [project, query, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  // Mise à jour en direct : un ticket du projet a changé (créé, modifié, transition) → on rejoue la requête.
  useTicketChanges(project, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/**
 * Enregistre la vue courante comme filtre (`POST /v1/projects/:p/filters`), supprime un filtre enregistré, et fait d'une vue
 * partagée la vue par défaut du tracker ou la lui retire (`PATCH /v1/projects/:p/filters/:id`, chefs de projet et
 * administrateurs, L85).
 */
export function useFilterWrites(
  project: string,
  tracker: string,
): {
  save: (input: {
    name: string;
    query: string;
    shared: boolean;
    isDefault: boolean;
    view: string;
  }) => Promise<SavedFilter>;
  remove: (id: string) => Promise<void>;
  setDefault: (id: string, isDefault: boolean) => Promise<void>;
} {
  const base = `/v1/projects/${enc(project)}/filters`;
  const save = useCallback(
    async (input: {
      name: string;
      query: string;
      shared: boolean;
      isDefault: boolean;
      view: string;
    }) => {
      const created = await api<SavedFilter>('POST', base, {
        name: input.name,
        query: input.query,
        shared: input.shared || input.isDefault,
        trackerKey: tracker,
        view: input.view,
        ...(input.isDefault ? { isDefault: true } : {}),
      });
      return created;
    },
    [base, tracker],
  );
  const remove = useCallback((id: string) => api<void>('DELETE', `${base}/${enc(id)}`), [base]);
  const setDefault = useCallback(
    (id: string, isDefault: boolean) => api<void>('PATCH', `${base}/${enc(id)}`, { isDefault }),
    [base],
  );
  return { save, remove, setDefault };
}
