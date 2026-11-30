import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import { readFinance, type Finance } from '../dashboard/widget-model';
import type { WidgetLoad } from '../dashboard/use-widgets';
import { useReportData } from './use-reports';
import {
  chargeWindowOf,
  parseAllocations,
  parsePlannedVsConsumed,
  parseTimeCost,
  plannedVsConsumedPathOf,
  type Allocation,
  type PlannedVsConsumed,
  type TimeCost,
} from './charge-model';

const enc = encodeURIComponent;

/**
 * Les lectures du rapport Charge (`/p/:p/rapports/charge`, L52) : allocations du projet
 * (`GET …/allocations`), planifié contre consommé (`GET …/planned-vs-consumed?from=…&to=…&granularity=month`,
 * fenêtre de six mois autour d'aujourd'hui) et, selon les rôles et le module `ppm.finance`, les finances du
 * projet (`GET /v1/finance/projects/:p`) et le coût du temps passé (`GET …/time-cost`). Chaque lecture est
 * rejouée quand un ticket du projet change (SSE `ticket`) ou quand le flux repart (`resync`), comme les
 * autres rapports (L47-L51).
 */

/** `GET /v1/projects/:p/allocations` : les allocations du projet (personnes et besoins génériques, en ETP). */
export function useAllocations(p: string): {
  state: WidgetLoad<Allocation[]>;
  reload: () => void;
} {
  return useReportData<Allocation[]>(`/v1/projects/${enc(p)}/allocations`, [], parseAllocations, p);
}

/**
 * `GET /v1/projects/:p/planned-vs-consumed?from=…&to=…&granularity=month` : planifié contre consommé sur la
 * fenêtre de six mois autour d'aujourd'hui (`chargeWindowOf`).
 */
export function usePlannedVsConsumed(
  p: string,
  today: Date = new Date(),
): { state: WidgetLoad<PlannedVsConsumed>; reload: () => void } {
  return useReportData<PlannedVsConsumed>(
    plannedVsConsumedPathOf(p, chargeWindowOf(today)),
    { periods: [], byPerson: [] },
    parsePlannedVsConsumed,
    p,
  );
}

/**
 * L'état des finances du projet dans le rapport Charge : lecture, panne, module `ppm.finance` inactif
 * (l'API répond 404, ou la lecture n'est pas demandée), ou refus 403 (réservé à la finance et au pilotage).
 */
export type FinanceLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'off' }
  | { status: 'forbidden' }
  | { status: 'ready'; value: Finance };

const EMPTY_FINANCE: Finance = {
  project: '',
  lines: [],
  totals: { budget: 0, committed: 0, actual: 0, forecast: 0, eac: 0, variance: 0 },
  alerts: [],
  curve: [],
};

/**
 * `GET /v1/finance/projects/:p` : les finances du projet, lues seulement quand le module `ppm.finance` est
 * actif (`mode` vrai) ; `mode` faux : l'état « off » sans appel ; `mode` nul : chargement (interrupteurs
 * pas encore lus). Une 404 dit « off » (module inactif), une 403 « forbidden ».
 */
export function useProjectFinance(
  p: string,
  mode: boolean | null,
): {
  state: FinanceLoad;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<FinanceLoad>(
    mode === null ? { status: 'loading' } : mode ? { status: 'loading' } : { status: 'off' },
  );
  useEffect(() => {
    if (mode === null) {
      setState({ status: 'loading' });
      return undefined;
    }
    if (mode === false) {
      setState({ status: 'off' });
      return undefined;
    }
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', `/v1/finance/projects/${enc(p)}`)
      .then((raw) => {
        if (!live) return;
        const value = readFinance(raw);
        setState(
          value === null
            ? { status: 'error', message: 'forme illisible' }
            : { status: 'ready', value },
        );
      })
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.status === 404) setState({ status: 'off' });
        else if (error instanceof ApiError && error.status === 403)
          setState({ status: 'forbidden' });
        else
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
  }, [p, mode, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(p, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/**
 * `GET /v1/finance/projects/:p/time-cost` : le coût du temps passé, lu seulement par la finance,
 * l'administrateur et le PMO (`mode` vrai) ; sinon aucune lecture et l'état « off ». Une 403/404 dit « off ».
 */
export function useTimeCost(
  p: string,
  mode: boolean,
): {
  state: WidgetLoad<TimeCost | null>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WidgetLoad<TimeCost | null>>({ status: 'loading' });
  useEffect(() => {
    if (!mode) {
      setState({ status: 'ready', value: null });
      return undefined;
    }
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', `/v1/finance/projects/${enc(p)}/time-cost`)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: parseTimeCost(raw) });
      })
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && (error.status === 403 || error.status === 404))
          setState({ status: 'ready', value: null });
        else
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
  }, [p, mode, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(p, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

export { EMPTY_FINANCE };
