import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import { useReportData } from './use-reports';
import { parseSearchKeys } from './tracabilite-model';
import {
  backportRowsOf,
  backportScanPathOf,
  BACKPORT_SCAN_LIMIT,
  doraPathOf,
  EMPTY_DORA,
  EMPTY_PIPELINES,
  parseDora,
  parsePipelineView,
  reposViewOf,
  type BackportRow,
  type DoraView,
  type PipelineView,
  type ReposView,
} from './livraison-model';

const enc = encodeURIComponent;

/**
 * Les lectures du rapport Livraison (`/p/:p/rapports/livraison`, L51, module `code`) : dépôts
 * (`GET …/code-repos`, 503 « GitLab non configuré » dit « indisponible » plutôt qu'en erreur), pipelines
 * (`GET …/pipelines`), indicateurs DORA (`GET …/dora?days=…&incident=…`) et rétroportages du projet
 * (balayage borné des tickets puis `GET …/artifacts/:key/backports`, comme les suspects L48). Chaque lecture
 * est rejouée quand un ticket du projet change (SSE `ticket`) ou quand le flux repart (`resync`), comme le
 * rapport Avancement (L47).
 */

/** `GET /v1/projects/:p/code-repos` : les dépôts reliés ; une 503 devient l'état « indisponible » (GitLab non configuré). */
export function useCodeRepos(p: string): {
  state: WidgetLoad<ReposView>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WidgetLoad<ReposView>>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', `/v1/projects/${enc(p)}/code-repos`)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: reposViewOf(raw) });
      })
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.status === 503)
          setState({ status: 'ready', value: { unavailable: true, repos: [] } });
        else
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
  }, [p, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(p, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/** `GET /v1/projects/:p/pipelines` : les 12 dernières exécutions de chaque dépôt relié. */
export function usePipelines(p: string): {
  state: WidgetLoad<PipelineView>;
  reload: () => void;
} {
  return useReportData<PipelineView>(
    `/v1/projects/${enc(p)}/pipelines`,
    EMPTY_PIPELINES,
    (raw) => parsePipelineView(raw),
    p,
  );
}

/**
 * `GET /v1/projects/:p/dora?days=…&incident=…` : les indicateurs DORA sur la fenêtre demandée
 * (`?jours=` de l'adresse) et le tracker d'incidents (`?incident=`).
 */
export function useDora(
  p: string,
  days: number,
  incident: string,
): { state: WidgetLoad<DoraView>; reload: () => void } {
  return useReportData<DoraView>(
    doraPathOf(p, days, incident),
    EMPTY_DORA,
    (raw) => parseDora(raw),
    p,
  );
}

export type BackportsLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rows: BackportRow[] };

/**
 * Les rétroportages du projet : `GET …/search?q=ORDER BY updated DESC` donne les tickets les plus récents
 * (au plus `BACKPORT_SCAN_LIMIT`), puis `GET …/artifacts/:key/backports` est lu pour chacun — l'API n'expose
 * pas de lecture projet des rétroportages (API figée). Rejoué sur SSE comme les autres lectures du rapport.
 */
export function useBackportRows(p: string): { state: BackportsLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<BackportsLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    const read = async () => {
      const search = await api<unknown>('GET', backportScanPathOf(p));
      const keys = parseSearchKeys(search).slice(0, BACKPORT_SCAN_LIMIT);
      const entries: { key: string; raw: unknown }[] = [];
      for (const key of keys) {
        const raw = await api<unknown>(
          'GET',
          `/v1/projects/${enc(p)}/artifacts/${enc(key)}/backports`,
        ).catch(() => []);
        entries.push({ key, raw });
      }
      return backportRowsOf(entries);
    };
    read()
      .then((rows) => {
        if (live) setState({ status: 'ready', rows });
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
  }, [p, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(p, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}
