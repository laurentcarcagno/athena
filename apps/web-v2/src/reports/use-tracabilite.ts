import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, errorMessage, useStreamEvent, useTicketChanges } from '@athena/web-core';
import { useReportData } from './use-reports';
import {
  parseCoverage,
  parseMatrix,
  parseSearchKeys,
  readLinkTypeOptions,
  readTrackerOptions,
  suspectLinksOf,
  SUSPECT_ATQL,
  type CoverageRuleResult,
  type LinkTypeOption,
  type MatrixData,
  type MatrixPick,
  type SuspectLink,
  type TrackerOption,
} from './tracabilite-model';

const enc = encodeURIComponent;

/**
 * Les lectures du rapport Traçabilité (`/p/:p/rapports/tracabilite`, L48) : règles de couverture, trackers,
 * types de lien, matrice entre deux trackers et liens suspects. Chaque lecture est rejouée quand un ticket du
 * projet change (SSE `ticket`) ou quand le flux repart (`resync`), comme le rapport Avancement (L47).
 */

/** `GET /v1/projects/:p/coverage` : les règles de l'organisation et du projet avec leur taux. */
export function useCoverage(p: string) {
  return useReportData<CoverageRuleResult[]>(
    `/v1/projects/${enc(p)}/coverage`,
    [],
    (raw) => parseCoverage(raw),
    p,
  );
}

/** `GET /v1/projects/:p/trackers` : les trackers du projet (sélecteurs de la matrice). */
export function useTrackerOptions(p: string) {
  return useReportData<TrackerOption[]>(
    `/v1/projects/${enc(p)}/trackers`,
    [],
    (raw) => readTrackerOptions(raw),
    p,
  );
}

/** `GET /v1/projects/:p/link-types` : les types de lien du projet (sélecteur de la matrice). */
export function useLinkTypeOptions(p: string) {
  return useReportData<LinkTypeOption[]>(
    `/v1/projects/${enc(p)}/link-types`,
    [],
    (raw) => readLinkTypeOptions(raw),
    p,
  );
}

/**
 * `GET /v1/projects/:p/matrix?rows=…&cols=…&type=…` : la matrice entre deux trackers (première tuile de
 * 500 lignes × 200 colonnes). `pick` nul : aucune lecture.
 */
export function useMatrix(p: string, pick: MatrixPick | null) {
  const path = useMemo(() => {
    if (!pick || !pick.type) return null;
    const q = new URLSearchParams({
      rows: pick.rows,
      cols: pick.cols,
      type: pick.type,
      offset: '0',
      rowOffset: '0',
    });
    return `/v1/projects/${enc(p)}/matrix?${q}`;
  }, [p, pick]);
  return useReportData<MatrixData | null>(path, null, (raw) => parseMatrix(raw), p);
}

/** Combien de tickets suspects sont lus (un lien suspect = un ticket rendu par `suspect()`). */
const SUSPECT_READS = 50;

export type SuspectsLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; links: SuspectLink[] };

/**
 * Les liens suspects du projet : `GET …/search?q=suspect()` donne les items touchés, puis
 * `GET …/artifacts/:key/links` est lu pour chacun (au plus `SUSPECT_READS`) pour ne garder que les liens
 * marqués `suspect`. Rejoué sur SSE comme les autres lectures du rapport.
 */
export function useSuspects(p: string): { state: SuspectsLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<SuspectsLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    const read = async () => {
      const search = await api<unknown>(
        'GET',
        `/v1/projects/${enc(p)}/search?q=${encodeURIComponent(SUSPECT_ATQL)}&limit=200`,
      );
      const keys = parseSearchKeys(search).slice(0, SUSPECT_READS);
      const found: SuspectLink[] = [];
      for (const key of keys) {
        const links = await api<unknown>(
          'GET',
          `/v1/projects/${enc(p)}/artifacts/${enc(key)}/links`,
        ).catch(() => []);
        found.push(...suspectLinksOf(key, links));
      }
      return found;
    };
    read()
      .then((links) => {
        if (live) setState({ status: 'ready', links });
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

/** `POST /v1/projects/:p/links/:id/clear-suspect` pour chaque lien sélectionné, puis la lecture est relancée. */
export async function acquitSuspects(
  p: string,
  ids: readonly string[],
): Promise<{ ok: number; failed: string | null }> {
  let ok = 0;
  let failed: string | null = null;
  for (const id of ids) {
    try {
      await api('POST', `/v1/projects/${enc(p)}/links/${enc(id)}/clear-suspect`);
      ok += 1;
    } catch (error: unknown) {
      failed = errorMessage(error);
    }
  }
  return { ok, failed };
}

/**
 * `POST /v1/projects/:p/artifacts/:key/links` depuis une cellule vide de la matrice : le lien est créé dans
 * le sens lignes → colonnes ; si le type n'autorise que l'autre sens (422), l'autre sens est essayé, comme la v1.
 */
export async function createMatrixLink(
  p: string,
  rowKey: string,
  colKey: string,
  type: string,
): Promise<void> {
  try {
    await api('POST', `/v1/projects/${enc(p)}/artifacts/${enc(rowKey)}/links`, {
      to: colKey,
      type,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status !== 422) throw error;
    await api('POST', `/v1/projects/${enc(p)}/artifacts/${enc(colKey)}/links`, {
      to: rowKey,
      type,
    });
  }
}
