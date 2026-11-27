import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, errorMessage, useStreamEvent, useTicketChanges } from '@athena/web-core';
import { parseApproval, type ApprovalView, type DecisionKind } from './approval-model';

const enc = encodeURIComponent;

export type ApprovalLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; view: ApprovalView };

export type DecisionResult = { ok: true; view: ApprovalView } | { ok: false; message: string };

export interface TicketApproval {
  load: ApprovalLoad;
  /** Relit l'état du circuit (après une décision, un changement du ticket qui invalide, ou `resync`). */
  reload: () => void;
  /** Décision nominative à l'étape courante (`POST …/approval/decision`) ; la réponse tient le nouvel état du circuit. */
  decide: (decision: DecisionKind, comment: string) => Promise<DecisionResult>;
}

/**
 * Le circuit d'approbation d'un ticket (`GET …/artifacts/:key/approval`). Relu quand le flux annonce un changement de ce ticket
 * (une modification de contenu invalide les décisions en cours) et quand le flux repart (`resync`) ; une décision d'une autre
 * personne n'est pas poussée par le flux, la relecture a lieu à la reconnexion.
 */
export function useTicketApproval(project: string, ticketKey: string): TicketApproval {
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<ApprovalLoad>({ status: 'loading' });
  const base = `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}`;

  useEffect(() => {
    let live = true;
    setLoad({ status: 'loading' });
    api<unknown>('GET', `${base}/approval`).then(
      (raw) => live && setLoad({ status: 'ready', view: parseApproval(raw) }),
      (error: unknown) => live && setLoad({ status: 'error', message: errorMessage(error) }),
    );
    return () => {
      live = false;
    };
  }, [project, ticketKey, run, base]);

  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(project, (change) => {
    if (change.key === ticketKey) reload();
  });
  useStreamEvent('resync', reload);

  const decide = useCallback(
    async (decision: DecisionKind, comment: string): Promise<DecisionResult> => {
      try {
        const raw = await api('POST', `${base}/approval/decision`, { decision, comment });
        const view = parseApproval(raw);
        setLoad({ status: 'ready', view });
        return { ok: true, view };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof ApiError ? error.readable : errorMessage(error),
        };
      }
    },
    [base],
  );

  return { load, reload, decide };
}
