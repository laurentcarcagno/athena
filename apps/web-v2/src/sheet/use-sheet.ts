import { readKpis, type Kpis } from '../dashboard/widget-model';
import type { WidgetLoad } from '../dashboard/use-widgets';
import {
  readMeta,
  readStatusNotes,
  type ProjectMeta,
  type StatusNote,
} from '../overview/overview-model';
import { parseTemplateStatus, type TemplateStatus } from '../reports/conformite-model';
import { readRiskHits, type RiskHit } from '../reports/risques-model';
import { useReportData } from '../reports/use-reports';
import { readLifecycleState, sheetRiskSearchPathOf, type LifecycleState } from './sheet-model';

const enc = encodeURIComponent;

/**
 * Les lectures de la fiche projet imprimable (`/p/:p/fiche`, L52) : KPI (`GET …/kpis`), méta (`…/meta`),
 * dernière note de statut (`…/status-notes?limit=1`), état du cycle de vie (`…/lifecycle`), gabarit appliqué
 * avec ses phases (`…/template`) et risques principaux (`…/search?q=type = risk ORDER BY criticality DESC`).
 * Chaque lecture est rejouée quand un ticket du projet change (SSE `ticket`) ou quand le flux repart
 * (`resync`), comme les autres écrans.
 */

/** `GET /v1/projects/:p/kpis` : infos générales, avancement, indicateurs et santé du projet. */
export function useSheetKpis(p: string): { state: WidgetLoad<Kpis>; reload: () => void } {
  return useReportData<Kpis>(
    `/v1/projects/${enc(p)}/kpis`,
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
    p,
  );
}

/** `GET /v1/projects/:p/meta` : dates de référence, sponsor, description. */
export function useSheetMeta(p: string): {
  state: WidgetLoad<ProjectMeta>;
  reload: () => void;
} {
  return useReportData<ProjectMeta>(
    `/v1/projects/${enc(p)}/meta`,
    {
      plannedStart: null,
      plannedEnd: null,
      sponsorSubject: null,
      sponsorName: null,
      description: '',
      capacityGranularity: null,
      updatedAt: null,
    },
    readMeta,
    p,
  );
}

/** `GET /v1/projects/:p/status-notes?limit=1` : la dernière note de statut fait foi. */
export function useSheetNote(p: string): {
  state: WidgetLoad<StatusNote[]>;
  reload: () => void;
} {
  return useReportData<StatusNote[]>(
    `/v1/projects/${enc(p)}/status-notes?limit=1`,
    [],
    readStatusNotes,
    p,
  );
}

/** `GET /v1/projects/:p/lifecycle` : l'état courant du projet dans son cycle de vie. */
export function useSheetLifecycle(p: string): {
  state: WidgetLoad<LifecycleState | null>;
  reload: () => void;
} {
  return useReportData<LifecycleState | null>(
    `/v1/projects/${enc(p)}/lifecycle`,
    null,
    readLifecycleState,
    p,
  );
}

/** `GET /v1/projects/:p/template` : phases datées et revues du gabarit appliqué au projet. */
export function useSheetTemplate(p: string): {
  state: WidgetLoad<TemplateStatus | null>;
  reload: () => void;
} {
  return useReportData<TemplateStatus | null>(
    `/v1/projects/${enc(p)}/template`,
    null,
    parseTemplateStatus,
    p,
  );
}

/** `GET /v1/projects/:p/search?q=type = risk ORDER BY criticality DESC&limit=50` : le registre des risques. */
export function useSheetRisks(p: string): {
  state: WidgetLoad<RiskHit[]>;
  reload: () => void;
} {
  return useReportData<RiskHit[]>(sheetRiskSearchPathOf(p), [], readRiskHits, p);
}
