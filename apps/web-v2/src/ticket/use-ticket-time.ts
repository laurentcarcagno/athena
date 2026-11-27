import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage, useStreamEvent } from '@athena/web-core';
import { parseWorklog, type Worklog } from './time-model';
import { useWorklogChanges } from '../shell/bar/worklog-signal';

const enc = encodeURIComponent;

export type TimeLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | ({ status: 'ready' } & Worklog);

export interface TicketTime {
  load: TimeLoad;
  reload: () => void;
}

/**
 * Le temps passé sur un ticket (`Worklog_forTicket`). Relu après chaque saisie ou retrait (de l'onglet, ou de la fenêtre « Terminer le
 * chronomètre » : `worklog-signal.ts`) et quand le flux repart (`resync`) : l'API n'émet aucun événement pour le temps passé.
 */
export function useTicketTime(project: string, ticketKey: string): TicketTime {
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<TimeLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}/worklog`).then(
      (raw) => live && setLoad({ status: 'ready', ...parseWorklog(raw) }),
      (error: unknown) => live && setLoad({ status: 'error', message: errorMessage(error) }),
    );
    return () => {
      live = false;
    };
  }, [project, ticketKey, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useStreamEvent('resync', reload);
  useWorklogChanges(project, ticketKey, reload);
  return { load, reload };
}
