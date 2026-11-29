import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import {
  readBacklog,
  readBurndown,
  readSprint,
  readSprints,
  type BacklogItem,
  type BurndownPoint,
  type SprintRow,
  type SprintView,
} from './backlog-model';

const enc = encodeURIComponent;

/** État de chargement d'une lecture : chargement, prêt avec valeur, erreur avec message, ou introuvable (404). */
export type BacklogLoad<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; message: string }
  | { status: 'notFound' };

/**
 * Exécute une lecture du backlog et la rejoue quand un ticket du projet change (SSE) ou quand le flux repart (`resync`) —
 * même comportement que la vue d'ensemble (L41) et le board (L31). `path` nul : aucune lecture, `empty` est posé.
 */
function useBacklogData<T>(
  path: string | null,
  empty: T,
  read: (raw: unknown) => T | null,
  project: string,
): { state: BacklogLoad<T>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<BacklogLoad<T>>({ status: 'loading' });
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

/** `GET /v1/projects/:p/backlog` : les tickets du backlog, dans l'ordre du rang (migration 048). */
export function useBacklog(project: string): {
  state: BacklogLoad<BacklogItem[]>;
  reload: () => void;
} {
  return useBacklogData<BacklogItem[]>(
    `/v1/projects/${enc(project)}/backlog`,
    [],
    (raw) => readBacklog(raw) ?? [],
    project,
  );
}

/** `GET /v1/projects/:p/sprints` : la liste des sprints du projet (actif, planifiés, clos). */
export function useSprints(project: string): {
  state: BacklogLoad<SprintRow[]>;
  reload: () => void;
} {
  return useBacklogData<SprintRow[]>(
    `/v1/projects/${enc(project)}/sprints`,
    [],
    (raw) => readSprints(raw) ?? [],
    project,
  );
}

/** `GET /v1/projects/:p/sprints/:id` : la vue d'un sprint (contenu, dates, points). `id` nul : aucune lecture. */
export function useSprint(
  project: string,
  id: string | null,
): { state: BacklogLoad<SprintView>; reload: () => void } {
  return useBacklogData<SprintView>(
    id === null ? null : `/v1/projects/${enc(project)}/sprints/${enc(id)}`,
    {
      id: id ?? '',
      name: '',
      goal: '',
      state: 'planned',
      startsOn: null,
      endsOn: null,
      items: [],
      totalPoints: 0,
      donePoints: 0,
    },
    (raw) => readSprint(raw),
    project,
  );
}

/** `GET /v1/projects/:p/sprints/:id/burndown` : le burndown du sprint. `id` nul : aucune lecture. */
export function useBurndown(
  project: string,
  id: string | null,
): { state: BacklogLoad<BurndownPoint[]>; reload: () => void } {
  return useBacklogData<BurndownPoint[]>(
    id === null ? null : `/v1/projects/${enc(project)}/sprints/${enc(id)}/burndown`,
    [],
    (raw) => readBurndown(raw) ?? [],
    project,
  );
}
