import { usePlanningData, type VersionsLoad } from './use-versions';
import {
  readBaselines,
  readCalendar,
  readSchedule,
  type BaselineChoice,
  type GanttSchedule,
  type OrgCalendar,
} from './gantt-model';

const enc = encodeURIComponent;

/**
 * `GET /v1/projects/:p/schedule[?baseline=…]` : le planning calculé du projet (T-0161) — tâches, liens, chemin
 * critique, et calque de la baseline demandée avec l'écart en jours ouvrés. Relu en direct (SSE `ticket` du projet
 * et `resync`), comme les autres vues du planning.
 */
export function useSchedule(
  project: string,
  baseline: string | null,
): { state: VersionsLoad<GanttSchedule>; reload: () => void } {
  return usePlanningData<GanttSchedule>(
    `/v1/projects/${enc(project)}/schedule${baseline === null ? '' : `?baseline=${enc(baseline)}`}`,
    { tasks: [], links: [], projectEnd: null, criticalPath: [], moved: 0, baseline: null },
    (raw) => readSchedule(raw),
    project,
  );
}

/** `GET /v1/projects/:p/schedule/baselines` : les baselines qui ont figé un planning du projet. */
export function useBaselines(project: string): {
  state: VersionsLoad<BaselineChoice[]>;
  reload: () => void;
} {
  return usePlanningData<BaselineChoice[]>(
    `/v1/projects/${enc(project)}/schedule/baselines`,
    [],
    (raw) => readBaselines(raw) ?? [],
    project,
  );
}

/** `GET /v1/calendar` : le calendrier ouvré de l'organisation (légende du Gantt). */
export function useCalendar(): { state: VersionsLoad<OrgCalendar>; reload: () => void } {
  return usePlanningData<OrgCalendar>(
    '/v1/calendar',
    { workDays: [], holidays: [] },
    (raw) => readCalendar(raw),
    '', // pas de rechargement SSE par projet : le calendrier est d'organisation
  );
}
