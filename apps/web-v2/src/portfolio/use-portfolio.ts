import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import {
  parseAlerts,
  parseGates,
  parseHealthTable,
  parseMilestoneTrend,
  parsePortfolioRisks,
  parsePortfolioSummaries,
  parsePortfolioSummary,
  parseRoadmap,
  parseTrend,
  type HealthTable,
  type MilestoneTrend,
  type PortfolioAlert,
  type PortfolioGates,
  type PortfolioRoadmap,
  type PortfolioSummary,
  type PortfolioTrend,
  type RiskMatrix,
} from './portfolio-model';

const enc = encodeURIComponent;

/** Les rôles de pilotage qui lisent les lectures réservées du portefeuille (`alerts`, `risks`, `roadmap`, `gates`, `milestone-trend` : admin, pm, pmo, director — pas la finance seule). */
export const PILOTAGE_ROLES = ['admin', 'pm', 'pmo', 'director'] as const;

/** Rejoue les lectures des écrans de portefeuille sur SSE : tout changement de ticket (`ticket`, n'importe quel
 * projet — la santé d'un portefeuille en dépend) et tout `resync`, comme les rapports (L47) et les cartes (L35). */
function usePortfolioReload(reload: () => void): void {
  useTicketChanges(undefined, reload);
  useStreamEvent('resync', reload);
}

/**
 * Exécute une lecture des écrans de portefeuille (`/portefeuilles`, `/portefeuilles/:clé`, L53). `path` nul :
 * aucune lecture, `empty` est posé.
 */
export function usePortfolioData<T>(
  path: string | null,
  empty: T,
  read: (raw: unknown) => T | null,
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
  usePortfolioReload(reload);
  return { state, reload };
}

/**
 * Une lecture réservée à certains rôles (`alerts`, `risks` : admin, pm, pmo, director — la finance seule ne les
 * obtient pas). `path` nul : aucune lecture, l'état « ready » avec `null` (panneau dit « réservé »). Une 403 ou
 * une 404 dit la même chose.
 */
function useReservedData<T>(
  path: string | null,
  read: (raw: unknown) => T | null,
): { state: WidgetLoad<T | null>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WidgetLoad<T | null>>({ status: 'loading' });
  useEffect(() => {
    if (path === null) {
      setState({ status: 'ready', value: null });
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
  }, [path, run]); // eslint-disable-line react-hooks/exhaustive-deps -- `read` est stable (module)
  const reload = useCallback(() => setRun((n) => n + 1), []);
  usePortfolioReload(reload);
  return { state, reload };
}

/** `GET /v1/portfolios/summary` : la liste des portefeuilles avec leurs totaux (santé, avancement). */
export function usePortfolioSummaries(): {
  state: WidgetLoad<PortfolioSummary[]>;
  reload: () => void;
} {
  return usePortfolioData<PortfolioSummary[]>(
    '/v1/portfolios/summary',
    [],
    parsePortfolioSummaries,
  );
}

/** `GET /v1/portfolios/:clé` : l'en-tête du portefeuille (et ses projets rattachés). */
export function usePortfolio(key: string): {
  state: WidgetLoad<PortfolioSummary | null>;
  reload: () => void;
} {
  return usePortfolioData<PortfolioSummary | null>(
    key ? `/v1/portfolios/${enc(key)}` : null,
    null,
    parsePortfolioSummary,
  );
}

const EMPTY_HEALTH: HealthTable = {
  portfolio: { key: '', name: '', description: '', owner: null, projects: 0 },
  rows: [],
  totals: {
    projects: 0,
    byHealth: { ok: 0, attention: 0, critical: 0 },
    progress: 0,
    open: 0,
    late: 0,
    blocked: 0,
    gaps: 0,
  },
  hiddenByState: 0,
};

/** `GET /v1/portfolios/:clé/health` : le tableau de santé (santé forcée et note, phase, prochaine revue, risque maximal). */
export function useHealthTable(key: string): {
  state: WidgetLoad<HealthTable>;
  reload: () => void;
} {
  return usePortfolioData<HealthTable>(
    key ? `/v1/portfolios/${enc(key)}/health` : null,
    EMPTY_HEALTH,
    parseHealthTable,
  );
}

/** `GET /v1/portfolios/:clé/trend` : l'instantané précédent, pour les flèches de tendance. */
export function useTrend(key: string): { state: WidgetLoad<PortfolioTrend>; reload: () => void } {
  return usePortfolioData<PortfolioTrend>(
    key ? `/v1/portfolios/${enc(key)}/trend` : null,
    { previous: null },
    parseTrend,
  );
}

/**
 * `GET /v1/portfolios/:clé/alerts` : le centre d'alertes, lu seulement pour un rôle de pilotage (`mode` vrai
 * et `key` posée) — l'API réserve cette lecture à admin, pm, pmo et director.
 */
export function useAlerts(
  key: string,
  mode: boolean,
): { state: WidgetLoad<PortfolioAlert[] | null>; reload: () => void } {
  return useReservedData<PortfolioAlert[]>(
    mode && key ? `/v1/portfolios/${enc(key)}/alerts` : null,
    parseAlerts,
  );
}

/** `GET /v1/portfolios/:clé/risks` : la matrice des risques consolidés, mêmes rôles que les alertes. */
export function usePortfolioRisks(
  key: string,
  mode: boolean,
): { state: WidgetLoad<RiskMatrix | null>; reload: () => void } {
  return useReservedData<RiskMatrix>(
    mode && key ? `/v1/portfolios/${enc(key)}/risks` : null,
    parsePortfolioRisks,
  );
}

/**
 * `GET /v1/portfolios/:clé/roadmap[?includeClosed=1][&baseline=…]` (L54) : la roadmap consolidée — phases, revues,
 * versions et réel contre baseline. `query` est la chaîne déduite de l'adresse (`roadmapQueryOf`). Lecture réservée
 * aux rôles de pilotage, comme les alertes.
 */
export function useRoadmap(
  key: string,
  mode: boolean,
  query: string,
): { state: WidgetLoad<PortfolioRoadmap | null>; reload: () => void } {
  return useReservedData<PortfolioRoadmap>(
    mode && key ? `/v1/portfolios/${enc(key)}/roadmap${query}` : null,
    parseRoadmap,
  );
}

/** `GET /v1/portfolios/:clé/gates` (L54) : le tableau de passage des gates, mêmes rôles que les alertes. */
export function useGates(
  key: string,
  mode: boolean,
): { state: WidgetLoad<PortfolioGates | null>; reload: () => void } {
  return useReservedData<PortfolioGates>(
    mode && key ? `/v1/portfolios/${enc(key)}/gates` : null,
    parseGates,
  );
}

/**
 * `GET /v1/portfolios/:clé/milestone-trend/:projet` (L54) : la courbe de tendance des jalons (MTA) d'un projet.
 * `projet` vide : aucune lecture. Mêmes rôles que les alertes.
 */
export function useMilestoneTrend(
  key: string,
  mode: boolean,
  project: string,
): { state: WidgetLoad<MilestoneTrend | null>; reload: () => void } {
  return useReservedData<MilestoneTrend>(
    mode && key && project ? `/v1/portfolios/${enc(key)}/milestone-trend/${enc(project)}` : null,
    parseMilestoneTrend,
  );
}
