import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  api,
  useStreamEvent,
  useTicketChanges,
  type TrackerDefinition,
} from '@athena/web-core';
import { readBoardView, readBoards, type BoardRow } from './board-model';

const enc = encodeURIComponent;

export type BoardListLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; boards: BoardRow[] };

/** La liste des boards configurés du projet (`GET /v1/projects/:p/boards`) ; une panne vaut « aucun ». */
export function useBoards(project: string): { state: BoardListLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<BoardListLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', `/v1/projects/${enc(project)}/boards`).then(
      (raw) => {
        if (live) setState({ status: 'ready', boards: readBoards(raw) });
      },
      () => {
        if (live) setState({ status: 'error' });
      },
    );
    return () => {
      live = false;
    };
  }, [project, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { state, reload };
}

export type BoardLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'notFound' }
  | { status: 'ready'; view: NonNullable<ReturnType<typeof readBoardView>> };

/**
 * La vue d'un board (`GET /v1/projects/:p/boards/:board`, clé `~TRACKER` pour le board virtuel d'un tracker),
 * relue quand un ticket du projet change par le flux partagé (SSE) ou quand le flux repart (`resync`).
 * `reload` relance une lecture en panne.
 */
export function useBoard(
  project: string,
  boardKey: string,
): { state: BoardLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<BoardLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', `/v1/projects/${enc(project)}/boards/${enc(boardKey)}`).then(
      (raw) => {
        if (!live) return;
        const view = readBoardView(raw);
        if (view === null) setState({ status: 'error' });
        else setState({ status: 'ready', view });
      },
      (error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.status === 404) setState({ status: 'notFound' });
        else setState({ status: 'error' });
      },
    );
    return () => {
      live = false;
    };
  }, [project, boardKey, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  // Mise à jour en direct : un ticket du projet a changé (créé, modifié, transition) → on relit le board.
  useTicketChanges(project, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/**
 * Les définitions des trackers d'un board (`GET /v1/projects/:p/trackers/:t` pour chacun), pour la barre de masse
 * (transitions et champ responsable du tracker de chaque carte sélectionnée). Une définition illisible est
 * simplement absente : la carte reste, l'action la refusera nommément.
 */
export function useBoardDefs(
  project: string,
  trackerKeys: readonly string[],
): ReadonlyMap<string, TrackerDefinition> {
  const [defs, setDefs] = useState<ReadonlyMap<string, TrackerDefinition>>(new Map());
  const signature = trackerKeys.join('\n');
  useEffect(() => {
    let live = true;
    const keys = signature.split('\n').filter(Boolean);
    if (keys.length === 0) {
      setDefs(new Map());
      return undefined;
    }
    void Promise.all(
      keys.map((key) =>
        api<TrackerDefinition>('GET', `/v1/projects/${enc(project)}/trackers/${enc(key)}`).catch(
          () => null,
        ),
      ),
    ).then((loaded) => {
      if (!live) return;
      const map = new Map<string, TrackerDefinition>();
      keys.forEach((key, i) => {
        const def = loaded[i];
        if (def) map.set(key, def);
      });
      setDefs(map);
    });
    return () => {
      live = false;
    };
  }, [project, signature]);
  return defs;
}
