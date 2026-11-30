import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, useStreamEvent, useTicketChanges } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import { useShell } from '../shell/shell-context';
import { canReadFeatures } from '../shell/roles';
import { moduleResolver } from '../shell/rail-model';
import {
  parseActions,
  parseAlerts,
  parseDecisions,
  parseDependencyGraph,
  parseEarnedValue,
  parseGates,
  parseHealthTable,
  parseMilestoneTrend,
  parseObjectiveFlow,
  parsePortfolioRisks,
  parsePortfolioSummaries,
  parsePortfolioSummary,
  parseRanking,
  parseReviewDossier,
  parseReviews,
  parseRoadmap,
  parseScenarioEvaluation,
  parseScenarioList,
  parseSnapshotCompare,
  parseSnapshotDetail,
  parseSnapshots,
  parseTrend,
  parseUsageReport,
  readPpmRetention,
  type ActionTracking,
  type DependencyGraphView,
  type EarnedValueRowView,
  type HealthTable,
  type MilestoneTrend,
  type ObjectiveFlowView,
  type PortfolioAlert,
  type PortfolioDecision,
  type PortfolioGates,
  type PortfolioRoadmap,
  type PortfolioSummary,
  type PortfolioTrend,
  type PpmRetention,
  type RankingView,
  type ReviewDossier,
  type ReviewView,
  type RiskMatrix,
  type ScenarioEvaluationView,
  type ScenarioListView,
  type SnapshotComparison,
  type SnapshotDetail,
  type SnapshotView,
  type UsageRowView,
} from './portfolio-model';

const enc = encodeURIComponent;

/** Les rôles de pilotage qui lisent les lectures réservées du portefeuille (`alerts`, `risks`, `roadmap`, `gates`, `milestone-trend`, `snapshots`, `reviews` : admin, pm, pmo, director — pas la finance seule). */
export const PILOTAGE_ROLES = ['admin', 'pm', 'pmo', 'director'] as const;

/** Les rôles qui écrivent sur le portefeuille (instantané manuel, revue, rétention) : admin et pmo (comme l'API). */
export const WRITE_ROLES = ['admin', 'pmo'] as const;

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

/** `GET /v1/portfolios/summary` : la liste des portefeuilles avec leurs totaux (santé, avancement). `mode` faux (L58 : onglet journal d'usage) : aucune lecture. */
export function usePortfolioSummaries(mode = true): {
  state: WidgetLoad<PortfolioSummary[]>;
  reload: () => void;
} {
  return usePortfolioData<PortfolioSummary[]>(
    mode ? '/v1/portfolios/summary' : null,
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

// — Instantanés, comparaison et rétention (L55) ————————————————————————————————

/** `GET /v1/portfolios/:clé/snapshots` (L55) : la liste des instantanés, du plus récent au plus ancien. Mêmes rôles que les alertes. */
export function useSnapshots(
  key: string,
  mode: boolean,
): { state: WidgetLoad<SnapshotView[] | null>; reload: () => void } {
  return useReservedData<SnapshotView[]>(
    mode && key ? `/v1/portfolios/${enc(key)}/snapshots` : null,
    parseSnapshots,
  );
}

/**
 * `GET /v1/portfolios/:clé/snapshots/:id` (L55) : un instantané figé — ses lignes et ses totaux.
 * `id` vide : aucune lecture. Mêmes rôles que les alertes.
 */
export function useSnapshot(
  key: string,
  mode: boolean,
  id: string,
): { state: WidgetLoad<SnapshotDetail | null>; reload: () => void } {
  return useReservedData<SnapshotDetail>(
    mode && key && id ? `/v1/portfolios/${enc(key)}/snapshots/${enc(id)}` : null,
    parseSnapshotDetail,
  );
}

/**
 * `GET /v1/portfolios/:clé/snapshots/compare?a=…&b=…` (L55) : la comparaison de deux instantanés.
 * `query` nul : aucune lecture. Mêmes rôles que les alertes.
 */
export function useSnapshotCompare(
  key: string,
  mode: boolean,
  query: string | null,
): { state: WidgetLoad<SnapshotComparison | null>; reload: () => void } {
  return useReservedData<SnapshotComparison>(
    mode && key && query ? `/v1/portfolios/${enc(key)}/snapshots/compare${query}` : null,
    parseSnapshotCompare,
  );
}

/** `GET /v1/ppm-settings` (L55) : les durées de rétention de l'organisation, pour préremplir le réglage du portefeuille. Lecture de tous les rôles. */
export function usePpmRetention(): { state: WidgetLoad<PpmRetention | null>; reload: () => void } {
  return usePortfolioData<PpmRetention | null>('/v1/ppm-settings', null, readPpmRetention);
}

// — Revues et dossier de revue (L55) ——————————————————————————————————————————

/** `GET /v1/portfolios/:clé/reviews` (L55) : la liste des revues, de la plus récente à la plus ancienne. Mêmes rôles que les alertes. */
export function useReviews(
  key: string,
  mode: boolean,
): { state: WidgetLoad<ReviewView[] | null>; reload: () => void } {
  return useReservedData<ReviewView[]>(
    mode && key ? `/v1/portfolios/${enc(key)}/reviews` : null,
    parseReviews,
  );
}

/**
 * `GET /v1/portfolios/:clé/reviews/:id` (L55) : le dossier de revue — la revue et l'instantané figé à sa création
 * (jamais les données du jour), imprimable par le navigateur. `id` vide : aucune lecture. Mêmes rôles que les alertes.
 */
export function useReviewDossier(
  key: string,
  mode: boolean,
  id: string,
): { state: WidgetLoad<ReviewDossier | null>; reload: () => void } {
  return useReservedData<ReviewDossier>(
    mode && key && id ? `/v1/portfolios/${enc(key)}/reviews/${enc(id)}` : null,
    parseReviewDossier,
  );
}

// — Suivi des actions et décisions (L56) —————————————————————————————————————————

/**
 * `GET /v1/portfolios/:clé/actions` (L56) : le suivi des actions du portefeuille — ouvertes, en retard
 * (échéance dépassée), closes par projet, et la liste des retards. Mêmes rôles que les alertes.
 */
export function useActions(
  key: string,
  mode: boolean,
): { state: WidgetLoad<ActionTracking | null>; reload: () => void } {
  return useReservedData<ActionTracking>(
    mode && key ? `/v1/portfolios/${enc(key)}/actions` : null,
    parseActions,
  );
}

/**
 * `GET /v1/portfolios/:clé/decisions[?project=…&kind=…]` (L56) : le journal des décisions, du plus récent au plus
 * ancien. `query` est la chaîne déduite de l'adresse (`decisionsQueryOf`). Mêmes rôles que les alertes.
 */
export function useDecisions(
  key: string,
  mode: boolean,
  query: string,
): { state: WidgetLoad<PortfolioDecision[] | null>; reload: () => void } {
  return useReservedData<PortfolioDecision[]>(
    mode && key ? `/v1/portfolios/${enc(key)}/decisions${query}` : null,
    parseDecisions,
  );
}

// — Dépendances, objectifs, scoring, scénarios et valeur acquise (L57) —————————————————————————

/** Les rôles qui lisent la valeur acquise (`earned-value` : admin, pmo, director, finance — la finance y a accès). */
export const EV_ROLES = ['admin', 'pmo', 'director', 'finance'] as const;

/**
 * L'état du module `ppm.demand` (L57) : `null` tant que les interrupteurs ne sont pas lus (rôles qui les lisent),
 * sinon la valeur de `moduleResolver` — un rôle qui ne peut pas lire les interrupteurs (ex. finance seule) les
 * tient pour actifs, comme le rail.
 */
export function useDemandModule(): boolean | null {
  const shell = useShell();
  if (canReadFeatures(shell.roles) && shell.features.status !== 'ready') return null;
  return moduleResolver(shell.features, shell.roles)('ppm.demand');
}

/**
 * L'état d'une lecture du module `ppm.demand` (L57) : chargement, panne, module inactif (`off` — l'API répond
 * 404, comme si la route n'existait pas), ou prêt (`value` nul = réservé à d'autres rôles, 403).
 */
export type DemandLoad<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'off' }
  | { status: 'ready'; value: T | null };

/**
 * Une lecture derrière le module `ppm.demand` (objectifs, scoring, scénarios, valeur acquise, L57) :
 * `mode` faux (rôle hors contrat) → prêt avec `value` nul (« réservé », sans appel) ; `moduleOn` faux →
 * « off » sans appel (interrupteur lu faux), `null` → chargement (interrupteurs pas encore lus) ; sinon
 * lecture comme `useReservedData` — mais une 404 dit « off » (module inactif) et une 403 « réservé ».
 * `path` nul : aucune lecture.
 */
function useDemandData<T>(
  path: string | null,
  mode: boolean,
  moduleOn: boolean | null,
  read: (raw: unknown) => T | null,
): { state: DemandLoad<T>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<DemandLoad<T>>({ status: 'loading' });
  useEffect(() => {
    if (!mode) {
      setState({ status: 'ready', value: null });
      return undefined;
    }
    if (moduleOn === null) {
      setState({ status: 'loading' });
      return undefined;
    }
    if (moduleOn === false || path === null) {
      setState({ status: 'off' });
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
        if (error instanceof ApiError && error.status === 404) setState({ status: 'off' });
        else if (error instanceof ApiError && error.status === 403)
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
  }, [path, mode, moduleOn, run]); // eslint-disable-line react-hooks/exhaustive-deps -- `read` est stable (module)
  const reload = useCallback(() => setRun((n) => n + 1), []);
  usePortfolioReload(reload);
  return { state, reload };
}

/**
 * `GET /v1/portfolios/:clé/dependencies` (L57) : le graphe des dépendances entre projets du portefeuille —
 * matrice, liens avec leur marge, criticité. Module toujours actif. Mêmes rôles que les alertes.
 */
export function useDependencies(
  key: string,
  mode: boolean,
): { state: WidgetLoad<DependencyGraphView | null>; reload: () => void } {
  return useReservedData<DependencyGraphView>(
    mode && key ? `/v1/portfolios/${enc(key)}/dependencies` : null,
    parseDependencyGraph,
  );
}

/** `GET /v1/portfolios/:clé/objectives` (L57) : le flux objectifs → projets du portefeuille. Module `ppm.demand`. */
export function useObjectiveFlow(
  key: string,
  mode: boolean,
  moduleOn: boolean | null,
): { state: DemandLoad<ObjectiveFlowView>; reload: () => void } {
  return useDemandData<ObjectiveFlowView>(
    mode && key ? `/v1/portfolios/${enc(key)}/objectives` : null,
    mode,
    moduleOn,
    parseObjectiveFlow,
  );
}

/**
 * `GET /v1/portfolios/:clé/ranking[?version=…]` (L57) : le modèle de scoring de la version demandée et le
 * classement des demandes. `query` est la chaîne déduite de l'adresse (`rankingQueryOf`). Module `ppm.demand`.
 */
export function useRanking(
  key: string,
  mode: boolean,
  moduleOn: boolean | null,
  query: string,
): { state: DemandLoad<RankingView>; reload: () => void } {
  return useDemandData<RankingView>(
    mode && key ? `/v1/portfolios/${enc(key)}/ranking${query}` : null,
    mode,
    moduleOn,
    parseRanking,
  );
}

/** `GET /v1/portfolios/:clé/scenarios` (L57) : la liste des scénarios « et si ». Module `ppm.demand`. */
export function useScenarios(
  key: string,
  mode: boolean,
  moduleOn: boolean | null,
): { state: DemandLoad<ScenarioListView[]>; reload: () => void } {
  return useDemandData<ScenarioListView[]>(
    mode && key ? `/v1/portfolios/${enc(key)}/scenarios` : null,
    mode,
    moduleOn,
    parseScenarioList,
  );
}

/**
 * `GET /v1/portfolios/:clé/scenarios/:id/evaluate` (L57) : l'évaluation d'un scénario en lecture seule (rien
 * n'est écrit dans le plan). `id` vide : aucune lecture. Module `ppm.demand`.
 */
export function useScenarioEvaluate(
  key: string,
  mode: boolean,
  moduleOn: boolean | null,
  id: string,
): { state: DemandLoad<ScenarioEvaluationView>; reload: () => void } {
  return useDemandData<ScenarioEvaluationView>(
    mode && key && id ? `/v1/portfolios/${enc(key)}/scenarios/${enc(id)}/evaluate` : null,
    mode && id !== '',
    moduleOn,
    parseScenarioEvaluation,
  );
}

/**
 * `GET /v1/portfolios/:clé/earned-value` (L57) : la valeur acquise (BAC, PV, EV, AC, CPI, SPI) par projet du
 * portefeuille — lecture réservée à admin, pmo, director et finance. Module `ppm.demand`.
 */
export function useEarnedValue(
  key: string,
  mode: boolean,
  moduleOn: boolean | null,
): { state: DemandLoad<EarnedValueRowView[]>; reload: () => void } {
  return useDemandData<EarnedValueRowView[]>(
    mode && key ? `/v1/portfolios/${enc(key)}/earned-value` : null,
    mode,
    moduleOn,
    parseEarnedValue,
  );
}

// — Demandes (conversion en projet, refus) et journal d'usage (L58) ————————————————————————————

/**
 * `GET /v1/portfolios/:clé/ranking` (L58, section Demandes) : le classement des demandes, **dernière version**
 * du modèle (sans `?version=` — la version se règle dans la section Scoring). Module `ppm.demand`.
 */
export function useDemandes(
  key: string,
  mode: boolean,
  moduleOn: boolean | null,
): { state: DemandLoad<RankingView>; reload: () => void } {
  return useDemandData<RankingView>(
    mode && key ? `/v1/portfolios/${enc(key)}/ranking` : null,
    mode,
    moduleOn,
    parseRanking,
  );
}

/**
 * `GET /v1/portfolios/usage?days=…` (L58, journal d'usage de `/portefeuilles?onglet=journal-usage`) : les
 * compteurs quotidiens d'accès par rôle et route (KPI 6, sans identité ni contenu). Module `ppm.portfolios`
 * (toujours actif) ; réservé à admin et pmo : `mode` faux → prêt avec `null` (« réservé », sans appel),
 * 403/404 → « réservé » aussi.
 */
export function useUsageReport(
  days: number,
  mode: boolean,
): { state: WidgetLoad<UsageRowView[] | null>; reload: () => void } {
  return useReservedData<UsageRowView[]>(
    mode ? `/v1/portfolios/usage?days=${days}` : null,
    parseUsageReport,
  );
}
