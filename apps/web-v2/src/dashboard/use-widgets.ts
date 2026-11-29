import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useStreamEvent, useTicketChanges, type SearchResult } from '@athena/web-core';
import { parseFacets, type Facets } from '../search/search-model';
import { readNotifications, type NotificationList } from '../shell/bar/notifications';
import { readPins } from '../shell/data';
import type { Pin } from '../shell/rail-model';
import {
  CARD_FEED_LIMIT,
  CARD_LIST_LIMIT,
  CARD_MENTION_LIMIT,
  fieldOf,
  plusDaysStr,
  projectsParamOf,
  readActivity,
  readApprovals,
  readCapacity,
  readDash,
  readDecisions,
  readFinance,
  readFlow,
  readGates,
  readKpis,
  readOverview,
  readPhaseStatus,
  readPipelines,
  readPlatformStatus,
  readPortfolioHealth,
  readPortfolioRoadmap,
  readQuality,
  readRanking,
  readReleases,
  readRiskMatrix,
  readVelocity,
  todayStr,
  type ActivityFeed,
  type ApprovalItem,
  type CapacityView,
  type DashBoard,
  type DecisionRow,
  type Finance,
  type FlowDay,
  type GateRow,
  type Kpis,
  type PhaseStatus,
  type Pipelines,
  type PlatformStatus,
  type PortfolioHealth,
  type Quality,
  type Ranked,
  type ReleaseView,
  type RoadmapProject,
  type RiskMatrix,
  type TrackerOverview,
  type Velocity,
} from './widget-model';
import { portfolioOf, projectOf, type DashboardScope, type Widget } from './dashboard-model';

const enc = encodeURIComponent;

export type WidgetLoad<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

/** Exécute une lecture de carte et la rejoue quand un ticket change (SSE) ou quand le flux repart (`resync`). `path` nul : aucune lecture, la valeur `empty` est posée. */
function useWidgetData<T>(
  path: string | null,
  empty: T,
  read: (raw: unknown) => T | null,
  project: string | undefined,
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

/**
 * La liste d'une carte `search` (`GET /v1/search?q=…&project=…`, ou la recherche du projet quand la carte vise un
 * projet), bornée à `CARD_LIST_LIMIT` lignes. Une requête refusée (422) vaut un état d'erreur nommé.
 */
export function useWidgetSearch(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<SearchResult>; reload: () => void } {
  const p = projectOf(widget, scope);
  const projects = projectsParamOf(widget, scope);
  const query = widget.query ?? '';
  const path = p
    ? `/v1/projects/${enc(p)}/search?q=${enc(query)}&limit=${CARD_LIST_LIMIT}&offset=0`
    : `/v1/search?q=${enc(query)}&limit=${CARD_LIST_LIMIT}&offset=0${projects ? `&project=${enc(projects)}` : ''}`;
  return useWidgetData<SearchResult>(
    path,
    { total: 0, hits: [] },
    (raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const o = raw as Record<string, unknown>;
      if (!Array.isArray(o['hits']) || !Number.isFinite(o['total'])) return null;
      return o as unknown as SearchResult;
    },
    p || undefined,
  );
}

/** La répartition d'une carte graphique (`GET /v1/search/facets?q=…&field=…&project=…`) : total et buckets. */
export function useWidgetFacets(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<Facets>; reload: () => void } {
  const p = projectOf(widget, scope);
  const projects = projectsParamOf(widget, scope);
  const params = new URLSearchParams({ q: widget.query ?? '', field: fieldOf(widget) });
  const perimeter = p || projects;
  if (perimeter) params.set('project', perimeter);
  const path = `/v1/search/facets?${params.toString()}`;
  return useWidgetData<Facets>(
    path,
    { field: fieldOf(widget), total: 0, buckets: [], others: 0 },
    parseFacets,
    p || undefined,
  );
}

/** Le fil d'activité d'une carte `activity` (`GET /v1/projects/:p/activity?limit=…`) ; sans projet, vide. */
export function useWidgetActivity(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<ActivityFeed>; reload: () => void } {
  const p = projectOf(widget, scope);
  const path = p ? `/v1/projects/${enc(p)}/activity?limit=${CARD_FEED_LIMIT}` : null;
  return useWidgetData<ActivityFeed>(path, { items: [], next: null }, readActivity, p || undefined);
}

/** Les mentions de la personne (`GET /v1/me/notifications?event=mention&limit=…`), les plus récentes d'abord. */
export function useWidgetMentions(): { state: WidgetLoad<NotificationList>; reload: () => void } {
  const path = `/v1/me/notifications?event=mention&limit=${CARD_MENTION_LIMIT}`;
  return useWidgetData<NotificationList>(
    path,
    { unread: 0, items: [] },
    readNotifications,
    undefined,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Cartes de pilotage (L37)

/** Combine plusieurs lectures : erreur si l'une échoue, chargement tant qu'une lecture charge, prêt sinon. */
function combine<T extends readonly unknown[]>(...loads: WidgetLoad<unknown>[]): WidgetLoad<T> {
  if (loads.some((l) => l.status === 'error')) {
    const first = loads.find((l) => l.status === 'error') as { status: 'error'; message: string };
    return { status: 'error', message: first.message };
  }
  if (loads.some((l) => l.status === 'loading')) return { status: 'loading' };
  return {
    status: 'ready',
    value: loads.map((l) => (l as { status: 'ready'; value: unknown }).value) as unknown as T,
  };
}

/** La lecture d'une carte qui vise un projet : `null` sans projet (contenu vide). */
function projectPath(widget: Widget, scope: DashboardScope, suffix: string): string | null {
  const p = projectOf(widget, scope);
  return p ? `/v1/projects/${enc(p)}${suffix}` : null;
}

/** `GET /v1/me/approvals` : les tickets qui attendent ma décision. */
export function useWidgetApprovals(): {
  state: WidgetLoad<{ items: ApprovalItem[] }>;
  reload: () => void;
} {
  return useWidgetData<{ items: ApprovalItem[] }>(
    '/v1/me/approvals',
    { items: [] },
    readApprovals,
    undefined,
  );
}

/** `GET /v1/me/pins` : les favoris ou les récents. */
export function useWidgetPins(kind: 'favorites' | 'recents'): {
  state: WidgetLoad<Pin[]>;
  reload: () => void;
} {
  return useWidgetData<Pin[]>(
    '/v1/me/pins',
    [],
    (raw) => {
      const pins = readPins(raw);
      return pins[kind];
    },
    undefined,
  );
}

/** `GET /v1/projects/:p/kpis` : infos générales, avancement, indicateurs, santé, sprint. */
export function useWidgetKpis(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<Kpis>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<Kpis>(
    projectPath(widget, scope, '/kpis'),
    {
      project: { key: p, name: '', createdAt: '', members: 0, managers: [] },
      progress: { total: 0, done: 0, inProgress: 0, todo: 0, percent: 0 },
      late: 0,
      blocked: 0,
      dueSoon: 0,
      open: 0,
      workload: [],
      velocity: { average: 0, forecast: 0, sprints: 0 },
      sprint: null,
      health: { state: 'ok', reasons: [] },
    },
    readKpis,
    p || undefined,
  );
}

/** `GET /v1/projects/:p/overview` : les trackers et leurs compteurs par statut. */
export function useWidgetOverview(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<{ trackers: TrackerOverview[] }>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<{ trackers: TrackerOverview[] }>(
    projectPath(widget, scope, '/overview'),
    { trackers: [] },
    readOverview,
    p || undefined,
  );
}

/** `GET /v1/projects/:p/flow?days=7` : le flux cumulé sur 7 jours. */
export function useWidgetFlow(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<FlowDay[]>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<FlowDay[]>(
    projectPath(widget, scope, '/flow?days=7'),
    [],
    readFlow,
    p || undefined,
  );
}

/** `GET /v1/projects/:p/dashboard` : la répartition par catégorie de statut. */
export function useWidgetDash(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<DashBoard>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<DashBoard>(
    projectPath(widget, scope, '/dashboard'),
    { byCategory: { todo: 0, in_progress: 0, done: 0 } },
    readDash,
    p || undefined,
  );
}

/** `GET /v1/projects/:p/velocity` : engagé / réalisé par sprint. */
export function useWidgetVelocity(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<Velocity>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<Velocity>(
    projectPath(widget, scope, '/velocity'),
    { sprints: [], average: 0, forecast: 0 },
    readVelocity,
    p || undefined,
  );
}

/** `GET /v1/projects/:p/roadmap` : les versions du projet. */
export function useWidgetReleases(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<ReleaseView[]>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<ReleaseView[]>(
    projectPath(widget, scope, '/roadmap'),
    [],
    readReleases,
    p || undefined,
  );
}

/** `GET /v1/projects/:p/pipelines` : les pipelines CI du projet. */
export function useWidgetPipelines(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<Pipelines>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<Pipelines>(
    projectPath(widget, scope, '/pipelines'),
    { configured: false, successRate: null, running: false, repos: [] },
    readPipelines,
    p || undefined,
  );
}

/** `GET /v1/projects/:p/quality` : les mesures qualité (SonarQube) du projet. */
export function useWidgetQuality(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<Quality>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<Quality>(
    projectPath(widget, scope, '/quality'),
    { connected: false, provider: null, measures: null },
    readQuality,
    p || undefined,
  );
}

/** `GET /v1/finance/projects/:p` : les finances d'un projet. */
export function useWidgetFinance(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<Finance>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<Finance>(
    p ? `/v1/finance/projects/${enc(p)}` : null,
    {
      project: p,
      lines: [],
      totals: { budget: 0, committed: 0, actual: 0, forecast: 0, eac: 0, variance: 0 },
      alerts: [],
      curve: [],
    },
    readFinance,
    p || undefined,
  );
}

/** `GET /v1/me/dashboard/portfolios` : les portefeuilles visibles et leurs projets. */
export function useWidgetPortfolios(): {
  state: WidgetLoad<Array<{ key: string; name: string; projects: string[] }>>;
  reload: () => void;
} {
  return useWidgetData<Array<{ key: string; name: string; projects: string[] }>>(
    '/v1/me/dashboard/portfolios',
    [],
    (raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const o = raw as Record<string, unknown>;
      if (!Array.isArray(o['portfolios'])) return null;
      return o['portfolios']
        .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
        .map((p) => ({
          key: typeof p['key'] === 'string' ? p['key'] : '',
          name: typeof p['name'] === 'string' ? p['name'] : '',
          projects: Array.isArray(p['projects'])
            ? p['projects'].filter((x): x is string => typeof x === 'string')
            : [],
        }))
        .filter((p) => p.key !== '');
    },
    undefined,
  );
}

/**
 * Les finances d'un portefeuille : la liste de ses projets (`/v1/me/dashboard/portfolios`) puis une lecture par projet
 * (`/v1/finance/projects/:p`). Sans portefeuille, vide.
 */
export function useWidgetPortfolioFinance(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<Finance[]>; reload: () => void } {
  const q = portfolioOf(widget, scope);
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WidgetLoad<Finance[]>>({ status: 'loading' });
  useEffect(() => {
    if (!q) {
      setState({ status: 'ready', value: [] });
      return undefined;
    }
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', '/v1/me/dashboard/portfolios')
      .then((raw) => {
        const list =
          raw &&
          typeof raw === 'object' &&
          Array.isArray((raw as Record<string, unknown>)['portfolios'])
            ? ((raw as Record<string, unknown>)['portfolios'] as unknown[])
            : [];
        const found = list.find(
          (p) => p && typeof p === 'object' && (p as Record<string, unknown>)['key'] === q,
        ) as Record<string, unknown> | undefined;
        const projects = Array.isArray(found?.['projects'])
          ? (found['projects'] as unknown[]).filter((x): x is string => typeof x === 'string')
          : [];
        return Promise.all(
          projects.map((p) =>
            api<unknown>('GET', `/v1/finance/projects/${enc(p)}`)
              .then((r) => readFinance(r))
              .catch(() => null),
          ),
        );
      })
      .then((rows) => {
        if (live)
          setState({ status: 'ready', value: rows.filter((r): r is Finance => r !== null) });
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
  }, [q, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/** `GET /v1/capacity?from=…&to=…&granularity=week` : charge contre capacité sur douze semaines. */
export function useWidgetCapacity(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<CapacityView>; reload: () => void } {
  const now = Date.now();
  const path = `/v1/capacity?from=${todayStr(now)}&to=${plusDaysStr(now, 83)}&granularity=week`;
  return useWidgetData<CapacityView>(
    path,
    { periods: [], teams: [], bottlenecks: [] },
    readCapacity,
    projectOf(widget, scope) || undefined,
  );
}

/** `GET /v1/projects/:p/template` : phase en cours, prochaine revue et critères de passage. */
export function useWidgetPhase(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<PhaseStatus>; reload: () => void } {
  const p = projectOf(widget, scope);
  return useWidgetData<PhaseStatus>(
    projectPath(widget, scope, '/template'),
    {
      templateKey: null,
      phaseCheck: null,
      phases: [],
    },
    readPhaseStatus,
    p || undefined,
  );
}

/** `GET /v1/portfolios/:q/health` : la santé de chaque projet du portefeuille. */
export function useWidgetPortfolioHealth(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<PortfolioHealth>; reload: () => void } {
  const q = portfolioOf(widget, scope);
  return useWidgetData<PortfolioHealth>(
    q ? `/v1/portfolios/${enc(q)}/health` : null,
    {
      portfolio: { key: q, name: q, projects: 0 },
      rows: [],
      totals: {
        projects: 0,
        byHealth: { ok: 0, attention: 0, critical: 0 },
        gaps: 0,
        late: 0,
        blocked: 0,
        open: 0,
        progress: 0,
      },
      hiddenByState: 0,
    },
    readPortfolioHealth,
    undefined,
  );
}

/** `GET /v1/portfolios/:q/gates` + `/decisions` : les prochaines revues et les décisions. */
export function useWidgetGates(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<{ gates: GateRow[]; decisions: DecisionRow[] }>; reload: () => void } {
  const q = portfolioOf(widget, scope);
  const gates = useWidgetData<{ rows: GateRow[] }>(
    q ? `/v1/portfolios/${enc(q)}/gates` : null,
    { rows: [] },
    readGates,
    undefined,
  );
  const decisions = useWidgetData<DecisionRow[]>(
    q ? `/v1/portfolios/${enc(q)}/decisions` : null,
    [],
    readDecisions,
    undefined,
  );
  const state = useMemo<WidgetLoad<{ gates: GateRow[]; decisions: DecisionRow[] }>>(() => {
    const c = combine<[{ rows: GateRow[] }, DecisionRow[]]>(gates.state, decisions.state);
    if (c.status !== 'ready') return c;
    return { status: 'ready', value: { gates: c.value[0].rows, decisions: c.value[1] } };
  }, [gates.state, decisions.state]);
  const reload = useCallback(() => {
    gates.reload();
    decisions.reload();
  }, [gates, decisions]);
  return { state, reload };
}

/** `GET /v1/portfolios/:q/ranking` : les demandes de projet en cours, scorées. */
export function useWidgetRanking(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<{ requests: Ranked[] }>; reload: () => void } {
  const q = portfolioOf(widget, scope);
  return useWidgetData<{ requests: Ranked[] }>(
    q ? `/v1/portfolios/${enc(q)}/ranking` : null,
    { requests: [] },
    readRanking,
    undefined,
  );
}

/** `GET /v1/portfolios/:q/roadmap` : les jalons de tous les projets du portefeuille. */
export function useWidgetPortfolioRoadmap(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<RoadmapProject[]>; reload: () => void } {
  const q = portfolioOf(widget, scope);
  return useWidgetData<RoadmapProject[]>(
    q ? `/v1/portfolios/${enc(q)}/roadmap` : null,
    [],
    (raw) => readPortfolioRoadmap(raw)?.projects ?? null,
    undefined,
  );
}

/** Matrice des risques : du projet (`/v1/projects/:p/risk-matrix`) ou du portefeuille (`/v1/portfolios/:q/risks`). */
export function useWidgetRiskMatrix(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<RiskMatrix>; reload: () => void } {
  const p = projectOf(widget, scope);
  const q = portfolioOf(widget, scope);
  const path = p
    ? `/v1/projects/${enc(p)}/risk-matrix`
    : q
      ? `/v1/portfolios/${enc(q)}/risks`
      : null;
  return useWidgetData<RiskMatrix>(
    path,
    { cells: [], top: [], total: 0 },
    readRiskMatrix,
    p || undefined,
  );
}

/** Indicateurs (`indicators`) : flux cumulé 7 jours + répartition par catégorie, combinés. */
export function useWidgetIndicators(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<[FlowDay[], DashBoard]>; reload: () => void } {
  const flow = useWidgetFlow(widget, scope);
  const dash = useWidgetDash(widget, scope);
  const state = useMemo(
    () => combine<[FlowDay[], DashBoard]>(flow.state, dash.state),
    [flow.state, dash.state],
  );
  const reload = useCallback(() => {
    flow.reload();
    dash.reload();
  }, [flow, dash]);
  return { state, reload };
}

/** Badges (`badges`) : dernier état de pipeline, dernière version publiée, porte qualité. */
export function useWidgetBadges(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<[Pipelines, Quality, ReleaseView[]]>; reload: () => void } {
  const pipelines = useWidgetPipelines(widget, scope);
  const quality = useWidgetQuality(widget, scope);
  const releases = useWidgetReleases(widget, scope);
  const state = useMemo(
    () =>
      combine<[Pipelines, Quality, ReleaseView[]]>(pipelines.state, quality.state, releases.state),
    [pipelines.state, quality.state, releases.state],
  );
  const reload = useCallback(() => {
    pipelines.reload();
    quality.reload();
    releases.reload();
  }, [pipelines, quality, releases]);
  return { state, reload };
}

/** Roadmap d'un projet (`roadmap`) : versions + état des phases (revues), combinés. */
export function useWidgetProjectRoadmap(
  widget: Widget,
  scope: DashboardScope,
): { state: WidgetLoad<[ReleaseView[], PhaseStatus]>; reload: () => void } {
  const releases = useWidgetReleases(widget, scope);
  const phase = useWidgetPhase(widget, scope);
  const state = useMemo(
    () => combine<[ReleaseView[], PhaseStatus]>(releases.state, phase.state),
    [releases.state, phase.state],
  );
  const reload = useCallback(() => {
    releases.reload();
    phase.reload();
  }, [releases, phase]);
  return { state, reload };
}

/** `GET /v1/admin/platform-status` : l'état de la plateforme (administrateur). */
export function useWidgetPlatformOps(): { state: WidgetLoad<PlatformStatus>; reload: () => void } {
  return useWidgetData<PlatformStatus>(
    '/v1/admin/platform-status',
    {
      history: { pending: 0, oldestMinutes: null, reconcileErrors: 0 },
      webhooks: { failed: 0, late: 0 },
      plugins: { installed: 0, disabled: 0 },
      tokens: { expiring: 0 },
    },
    readPlatformStatus,
    undefined,
  );
}
