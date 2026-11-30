import { useCallback, useEffect, useRef, useState } from 'react';
import { api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import { useReportData } from './use-reports';
import {
  parseRiskMatrix,
  readRiskHits,
  RISK_ATQL,
  type RiskHit,
  type RiskMatrix,
} from './risques-model';
import {
  activityPathOf,
  filtersKeyOf,
  parseActivityFeed,
  type ActivityFeed,
  type ActivityFilters,
} from './activite-model';

const enc = encodeURIComponent;

/**
 * Les lectures des rapports Risques et Activité (`/p/:p/rapports/risques` et `…/activite`, L50) : la matrice 5 × 5
 * des risques ouverts notés (`GET …/risk-matrix`), le registre (`GET …/search?q=type = risk ORDER BY criticality
 * DESC`) et le flux d'activité (`GET …/activity`). Chaque lecture est rejouée quand un ticket du projet change
 * (SSE `ticket`) ou quand le flux repart (`resync`), comme le rapport Avancement (L47).
 */

/** `GET /v1/projects/:p/risk-matrix` : les cases probabilité × impact des risques ouverts, et les dix plus critiques. */
export function useRiskMatrix(p: string): {
  state: WidgetLoad<RiskMatrix | null>;
  reload: () => void;
} {
  return useReportData<RiskMatrix | null>(
    `/v1/projects/${enc(p)}/risk-matrix`,
    null,
    (raw) => parseRiskMatrix(raw),
    p,
  );
}

/** `GET /v1/projects/:p/search?q=type = risk ORDER BY criticality DESC&limit=200` : le registre des risques. */
export function useRiskList(p: string): { state: WidgetLoad<RiskHit[]>; reload: () => void } {
  return useReportData<RiskHit[]>(
    `/v1/projects/${enc(p)}/search?q=${enc(RISK_ATQL)}&limit=200&offset=0`,
    [],
    (raw) => readRiskHits(raw),
    p,
  );
}

// — Flux d'activité (`GET /v1/projects/:p/activity`) ————————————————————————————

export type ActivityLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: ActivityFeed; loadingMore: boolean; error?: string };

/**
 * Le flux d'activité du rapport Activité : première page lue avec les filtres de l'adresse, « plus anciens » charge
 * la page suivante par curseur et l'ajoute. Rejoué sur SSE (`ticket`, `resync`) comme les autres lectures des
 * rapports ; un changement de filtre repart de la première page.
 */
export function useActivity(
  p: string,
  filters: ActivityFilters,
): { state: ActivityLoad; reload: () => void; more: () => void } {
  const key = filtersKeyOf(filters);
  const [run, setRun] = useState(0);
  const [state, setState] = useState<ActivityLoad>({ status: 'loading' });
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', activityPathOf(p, filters, null))
      .then((raw) => {
        if (!live) return;
        const value = parseActivityFeed(raw);
        setState(
          value === null
            ? { status: 'error', message: 'forme illisible' }
            : { status: 'ready', value, loadingMore: false },
        );
      })
      .catch((error: unknown) => {
        if (live)
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- les filtres ne comptent que par leur clé
  }, [p, key, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  const more = useCallback(() => {
    const current = stateRef.current;
    if (current.status !== 'ready' || !current.value.next || current.loadingMore) return;
    const before = current.value.next;
    setState({ ...current, loadingMore: true });
    api<unknown>('GET', activityPathOf(p, filters, before))
      .then((raw) => {
        const page = parseActivityFeed(raw);
        setState((cur) => {
          if (cur.status !== 'ready') return cur;
          if (page === null) return { status: 'error', message: 'forme illisible' };
          return {
            status: 'ready',
            value: {
              items: [...cur.value.items, ...page.items],
              next: page.next,
              people: cur.value.people,
            },
            loadingMore: false,
          };
        });
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        setState((cur) =>
          cur.status === 'ready'
            ? { status: 'ready', value: cur.value, loadingMore: false, error: message }
            : cur,
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- les filtres ne comptent que par leur clé
  }, [p, key]);
  useTicketChanges(p, reload);
  useStreamEvent('resync', reload);
  return { state, reload, more };
}
