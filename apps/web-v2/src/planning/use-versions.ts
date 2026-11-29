import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import {
  readReleaseItems,
  readReleaseNotes,
  readRoadmap,
  type ReleaseItem,
  type ReleaseView,
} from './planning-model';

const enc = encodeURIComponent;

/** État de chargement d'une lecture : chargement, prêt avec valeur, erreur avec message, ou introuvable (404). */
export type VersionsLoad<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; message: string }
  | { status: 'notFound' };

/**
 * Exécute une lecture du planning et la rejoue quand un ticket du projet change (SSE) ou quand le flux repart
 * (`resync`) — même comportement que la vue d'ensemble (L41), le backlog (L42) et le Gantt (L44). `path` nul :
 * aucune lecture, `empty` est posé.
 */
export function usePlanningData<T>(
  path: string | null,
  empty: T,
  read: (raw: unknown) => T | null,
  project: string,
): { state: VersionsLoad<T>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<VersionsLoad<T>>({ status: 'loading' });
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
        if (!live) return;
        if (error instanceof ApiError && error.status === 404) setState({ status: 'notFound' });
        else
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

/** `GET /v1/projects/:p/roadmap` : les versions du projet, triées par date (T-0117). */
export function useRoadmap(project: string): {
  state: VersionsLoad<ReleaseView[]>;
  reload: () => void;
} {
  return usePlanningData<ReleaseView[]>(
    `/v1/projects/${enc(project)}/roadmap`,
    [],
    (raw) => readRoadmap(raw) ?? [],
    project,
  );
}

/** `GET /v1/projects/:p/releases/:id/items` : le contenu d'une version. `id` nul : aucune lecture. */
export function useReleaseItems(
  project: string,
  id: string | null,
): { state: VersionsLoad<ReleaseItem[]>; reload: () => void } {
  return usePlanningData<ReleaseItem[]>(
    id === null ? null : `/v1/projects/${enc(project)}/releases/${enc(id)}/items`,
    [],
    (raw) => readReleaseItems(raw) ?? [],
    project,
  );
}

/** `GET /v1/projects/:p/releases/:id/notes` : les notes de version (Markdown). `id` nul : aucune lecture. */
export function useReleaseNotes(
  project: string,
  id: string | null,
): { state: VersionsLoad<string>; reload: () => void } {
  return usePlanningData<string>(
    id === null ? null : `/v1/projects/${enc(project)}/releases/${enc(id)}/notes`,
    '',
    (raw) => readReleaseNotes(raw) ?? '',
    project,
  );
}
