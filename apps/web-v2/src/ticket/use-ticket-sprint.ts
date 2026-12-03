import { useCallback, useEffect, useState } from 'react';
import { api, useStreamEvent } from '@athena/web-core';
import { readSprints, type SprintOption } from '../tracker/mass-model';
import { readItemSprint, type ItemSprint, type SprintMove } from './sprint-model';

const enc = encodeURIComponent;

export type ItemSprintLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; sprint: ItemSprint | null };

/** Le sprint du ticket (`Agile_itemSprint`), relu quand le flux repart et sur `reload` (après un déplacement). */
export function useTicketSprint(
  project: string,
  key: string,
): { load: ItemSprintLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<ItemSprintLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/artifacts/${enc(key)}/sprint`).then(
      (raw) => live && setLoad({ status: 'ready', sprint: readItemSprint(raw) }),
      () => live && setLoad({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [project, key, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useStreamEvent('resync', reload);
  return { load, reload };
}

export type OpenSprintsLoad =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; sprints: SprintOption[] };

/** Les sprints ouverts du projet (`GET …/sprints`), lus quand la fenêtre de déplacement s'ouvre. */
export function useOpenSprints(project: string, enabled: boolean): OpenSprintsLoad {
  const [load, setLoad] = useState<OpenSprintsLoad>({ status: 'idle' });
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    setLoad({ status: 'loading' });
    api<unknown>('GET', `/v1/projects/${enc(project)}/sprints`).then(
      (raw) => live && setLoad({ status: 'ready', sprints: readSprints(raw) }),
      () => live && setLoad({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [project, enabled]);
  return load;
}

/** Applique un déplacement : retrait du sprint courant, puis ajout au sprint choisi. */
export async function applySprintMove(
  project: string,
  key: string,
  move: SprintMove,
): Promise<void> {
  const base = `/v1/projects/${enc(project)}`;
  if (move.remove !== null)
    await api('DELETE', `${base}/sprints/${enc(move.remove)}/items/${enc(key)}`);
  if (move.add !== null)
    await api('POST', `${base}/sprints/${enc(move.add)}/items`, { artifact: key });
}
