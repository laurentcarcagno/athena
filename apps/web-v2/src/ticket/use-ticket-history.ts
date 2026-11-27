import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  api,
  errorMessage,
  useStreamEvent,
  useTicketChanges,
  type LockInfo,
} from '@athena/web-core';
import {
  parseBaselines,
  parseRevisions,
  type BaselineView,
  type HistoryRevision,
} from './history-model';

const enc = encodeURIComponent;

export type HistoryLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rows: readonly HistoryRevision[] };

export type BaselinesLoad =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; rows: readonly BaselineView[] };

export type RestoreResult = { ok: true } | { ok: false; message: string };

export interface TicketHistory {
  load: HistoryLoad;
  /** Relit l'historique (après une restauration, un événement du flux, ou un changement de version). */
  reload: () => void;
  /**
   * Restaure une révision (`POST …/restore`) : jamais une réécriture, le serveur crée une révision. L'écriture est verrouillée :
   * le verrou est pris avant l'envoi (`engage`) et un `423` est remonté à la fiche (`onLocked`).
   */
  restore: (version: number) => Promise<RestoreResult>;
}

/**
 * L'historique d'un ticket (`Core_history`), relu quand sa version change (une modification enregistrée en ajoute une révision),
 * quand le flux annonce un changement de ce ticket et quand le flux repart (`resync`).
 */
export function useTicketHistory(
  project: string,
  ticketKey: string,
  version: number,
  options: {
    engage?: () => Promise<boolean>;
    onLocked?: (info: LockInfo) => void;
  } = {},
): TicketHistory {
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<HistoryLoad>({ status: 'loading' });
  const base = `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}`;

  useEffect(() => {
    let live = true;
    setLoad({ status: 'loading' });
    api<unknown>('GET', `${base}/history`).then(
      (raw) => live && setLoad({ status: 'ready', rows: parseRevisions(raw) }),
      (error: unknown) => live && setLoad({ status: 'error', message: errorMessage(error) }),
    );
    return () => {
      live = false;
    };
  }, [project, ticketKey, version, run, base]);

  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(project, (change) => {
    if (change.key === ticketKey) reload();
  });
  useStreamEvent('resync', reload);

  const restore = useCallback(
    async (target: number): Promise<RestoreResult> => {
      if (options.engage) {
        const taken = await options.engage();
        if (!taken) return { ok: false, message: '' };
      }
      try {
        await api('POST', `${base}/restore`, { version: target, expectedVersion: version });
        return { ok: true };
      } catch (error) {
        if (error instanceof ApiError && error.status === 423 && error.lock) {
          options.onLocked?.(error.lock);
          return { ok: false, message: error.readable };
        }
        return {
          ok: false,
          message: error instanceof ApiError ? error.readable : errorMessage(error),
        };
      }
    },
    [base, version, options],
  );

  return { load, reload, restore };
}

/**
 * Les baselines du projet, pour dire quelles révisions y sont incluses (onglet Historique). L'historique GitLab n'étant pas
 * forcément configuré, une lecture refusée ou en panne donne `unavailable` : l'onglet s'affiche sans les mentions de baseline,
 * jamais en erreur.
 */
export function useBaselines(project: string): BaselinesLoad {
  const [load, setLoad] = useState<BaselinesLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/baselines`).then(
      (raw) => live && setLoad({ status: 'ready', rows: parseBaselines(raw) }),
      () => live && setLoad({ status: 'unavailable' }),
    );
    return () => {
      live = false;
    };
  }, [project]);
  return load;
}
