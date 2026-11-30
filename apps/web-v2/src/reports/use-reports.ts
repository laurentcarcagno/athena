import { useCallback, useEffect, useState } from 'react';
import { api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import {
  readDash,
  readFlow,
  readQuality,
  readVelocity,
  type DashBoard,
  type FlowDay,
  type Quality,
  type Velocity,
} from '../dashboard/widget-model';

const enc = encodeURIComponent;

/**
 * Exécute une lecture du rapport Avancement (`/p/:p/rapports/avancement`, L47) et la rejoue quand un ticket du
 * projet change (SSE) ou quand le flux repart (`resync`) — même comportement que la vue d'ensemble (L41) et les
 * cartes du moteur de tableaux de bord. `path` nul : aucune lecture, `empty` est posé.
 */
export function useReportData<T>(
  path: string | null,
  empty: T,
  read: (raw: unknown) => T | null,
  project: string,
): { state: WidgetLoad<T>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WidgetLoad<T>>({ status: 'loading' });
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
        if (live)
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

/** `GET /v1/projects/:p/velocity?last=10` : engagé / réalisé par sprint clos. */
export function useProjectVelocity(
  p: string,
  last = 10,
): { state: WidgetLoad<Velocity>; reload: () => void } {
  return useReportData<Velocity>(
    `/v1/projects/${enc(p)}/velocity?last=${last}`,
    { sprints: [], average: 0, forecast: 0 },
    readVelocity,
    p,
  );
}

/** `GET /v1/projects/:p/flow?days=…` : flux cumulé sur la période demandée (`?jours=` de l'adresse). */
export function useProjectFlow(
  p: string,
  days: number,
): { state: WidgetLoad<FlowDay[]>; reload: () => void } {
  return useReportData<FlowDay[]>(`/v1/projects/${enc(p)}/flow?days=${days}`, [], readFlow, p);
}

/** `GET /v1/projects/:p/dashboard` : la répartition courante par catégorie de statut (tuiles d'indicateurs). */
export function useProjectDash(p: string): { state: WidgetLoad<DashBoard>; reload: () => void } {
  return useReportData<DashBoard>(
    `/v1/projects/${enc(p)}/dashboard`,
    { byCategory: { todo: 0, in_progress: 0, done: 0 } },
    readDash,
    p,
  );
}

/** `GET /v1/projects/:p/quality` : les mesures qualité (SonarQube) du projet. */
export function useProjectQuality(p: string): { state: WidgetLoad<Quality>; reload: () => void } {
  return useReportData<Quality>(
    `/v1/projects/${enc(p)}/quality`,
    { connected: false, provider: null, measures: null },
    readQuality,
    p,
  );
}
