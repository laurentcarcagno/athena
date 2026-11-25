import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, type Artifact, type TrackerDefinition } from '@athena/web-core';
import { projectOf } from './ticket-param';

/**
 * Ce que le tiroir lit d'un ticket : le ticket (`GET /v1/projects/:p/artifacts/:clé`) et la définition de son tracker, pour nommer son
 * statut. La définition est facultative : sans elle (refus, panne) le tiroir écrit le ticket avec la clé de son statut. Le tiroir ne
 * décide rien des droits : un 403 et un 404 sont dits tels que le serveur les rend.
 */
export type TicketState =
  | { status: 'loading' }
  | { status: 'ready'; artifact: Artifact; tracker: TrackerDefinition | null }
  | { status: 'missing' }
  | { status: 'forbidden' }
  | { status: 'error' };

const LOADING: TicketState = { status: 'loading' };

export async function readTicket(key: string): Promise<TicketState> {
  const project = projectOf(key);
  if (project === null) return { status: 'missing' };
  const base = `/v1/projects/${encodeURIComponent(project)}`;
  try {
    const artifact = await api<Artifact>('GET', `${base}/artifacts/${encodeURIComponent(key)}`);
    const tracker = await api<TrackerDefinition>(
      'GET',
      `${base}/trackers/${encodeURIComponent(artifact.trackerKey)}`,
    ).catch(() => null);
    return { status: 'ready', artifact, tracker };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { status: 'missing' };
    if (error instanceof ApiError && error.status === 403) return { status: 'forbidden' };
    return { status: 'error' };
  }
}

interface Read {
  key: string;
  run: number;
  value: TicketState;
}

/** Le ticket de cette clé, relu quand elle change ; `reload` relance une lecture en panne. */
export function useTicket(key: string): { state: TicketState; reload: () => void } {
  const [run, setRun] = useState(0);
  const [read, setRead] = useState<Read | null>(null);
  useEffect(() => {
    let live = true;
    void readTicket(key).then((value) => {
      if (live) setRead({ key, run, value });
    });
    return () => {
      live = false;
    };
  }, [key, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  // Une autre clé que celle lue, ou une relance en route : le tiroir attend.
  return { state: read && read.key === key && read.run === run ? read.value : LOADING, reload };
}
