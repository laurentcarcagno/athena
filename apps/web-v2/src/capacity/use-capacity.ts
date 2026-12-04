import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, useStreamEvent, useTicketChanges } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import { parseAllocations, type Allocation } from '../reports/charge-model';
import {
  parseAbsences,
  parseAvailabilities,
  parseCapacityView,
  parseTeamDetail,
  parseTeamLoad,
  parseTeams,
  type Absence,
  type Availability,
  type CapacityView,
  type TeamDetail,
  type TeamLoad,
  type TeamView,
} from './capacity-model';

const enc = encodeURIComponent;

/** Le message lisible d'une erreur d'écriture : le détail du serveur, sinon le message. */
export const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Les lectures des écrans Charge et Capacité (`/charge`, `/capacite`, lot L59). Chaque lecture est rejouée
 * quand un ticket change (SSE `ticket`, n'importe quel projet — la charge des équipes en dépend) ou quand le
 * flux repart (`resync`), comme les écrans de portefeuille (L53) et les rapports (L47).
 */

/** Rejoue les lectures des écrans de charge/capacité sur SSE : tout changement de ticket et tout `resync`. */
function useCapacityReload(reload: () => void): void {
  useTicketChanges(undefined, reload);
  useStreamEvent('resync', reload);
}

/**
 * Exécute une lecture des écrans de charge/capacité. `path` nul : aucune lecture, `empty` est posé (utilisé
 * pour la section Équipes quand le module `ppm.portfolios` est inactif ou le rôle insuffisant : aucun appel,
 * le panneau dit « réservé »).
 */
export function useCapacityData<T>(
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
  useCapacityReload(reload);
  return { state, reload };
}

/** `GET /v1/teams` : la liste des équipes visibles du lecteur (le manager ne voit que les siennes). */
export function useTeams(mode = true): { state: WidgetLoad<TeamView[]>; reload: () => void } {
  return useCapacityData<TeamView[]>(mode ? '/v1/teams' : null, [], parseTeams);
}

/** `GET /v1/teams/:key` : la fiche d'une équipe et de ses membres. */
export function useTeamDetail(
  key: string | null,
  mode = true,
): {
  state: WidgetLoad<TeamDetail | null>;
  reload: () => void;
} {
  return useCapacityData<TeamDetail | null>(
    mode && key ? `/v1/teams/${enc(key)}` : null,
    null,
    parseTeamDetail,
  );
}

/** `GET /v1/teams/:key/load` : la charge d'une équipe (tickets ouverts, en retard, reste à faire par personne). */
export function useTeamLoad(
  key: string | null,
  mode = true,
): {
  state: WidgetLoad<TeamLoad | null>;
  reload: () => void;
} {
  return useCapacityData<TeamLoad | null>(
    mode && key ? `/v1/teams/${enc(key)}/load` : null,
    null,
    parseTeamLoad,
  );
}

/** `GET /v1/capacity?from=…&to=…&granularity=…[&team=…]` : la vue de capacité (paramètres dans l'adresse, `capacityPathOf`). */
export function useCapacityView(path: string): {
  state: WidgetLoad<CapacityView>;
  reload: () => void;
} {
  return useCapacityData<CapacityView>(
    path,
    {
      granularity: 'month',
      overloadPercent: 110,
      workdayMinutes: 0,
      periods: [],
      people: [],
      teams: [],
      bottlenecks: [],
    },
    parseCapacityView,
  );
}

/** `GET /v1/capacity/availability?subject=…` : les disponibilités déclarées d'une personne (soi par défaut). */
export function useAvailabilities(
  subject: string,
  mode = true,
): {
  state: WidgetLoad<Availability[]>;
  reload: () => void;
} {
  return useCapacityData<Availability[]>(
    mode && subject ? `/v1/capacity/availability?subject=${enc(subject)}` : null,
    [],
    parseAvailabilities,
  );
}

/** `GET /v1/capacity/absences?subject=…` : les absences déclarées d'une personne (soi par défaut). */
export function useAbsences(
  subject: string,
  mode = true,
): {
  state: WidgetLoad<Absence[]>;
  reload: () => void;
} {
  return useCapacityData<Absence[]>(
    mode && subject ? `/v1/capacity/absences?subject=${enc(subject)}` : null,
    [],
    parseAbsences,
  );
}

/** `GET /v1/projects/:p/allocations` : les allocations en ETP d'un projet (parsées comme le rapport Charge, L52). */
export function useAllocations(project: string | null): {
  state: WidgetLoad<Allocation[]>;
  reload: () => void;
} {
  return useCapacityData<Allocation[]>(
    project ? `/v1/projects/${enc(project)}/allocations` : null,
    [],
    parseAllocations,
  );
}

/** `GET /v1/users` : les comptes de l'organisation, pour le sélecteur d'ajout de membre (admin, pm, pmo). Une 403/404 donne une liste vide. */
export function useUsers(mode = true): {
  state: WidgetLoad<Array<{ subject: string; name: string; username?: string }>>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<
    WidgetLoad<Array<{ subject: string; name: string; username?: string }>>
  >({
    status: 'loading',
  });
  useEffect(() => {
    if (!mode) {
      setState({ status: 'ready', value: [] });
      return undefined;
    }
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', '/v1/users')
      .then((raw) => {
        if (!live) return;
        const rows = Array.isArray(raw)
          ? raw
              .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
              .map((r) => ({
                subject:
                  typeof r['subject'] === 'string' && r['subject'] !== '' ? r['subject'] : null,
                name:
                  (typeof r['displayName'] === 'string' &&
                    r['displayName'] !== '' &&
                    r['displayName']) ||
                  (typeof r['username'] === 'string' && r['username'] !== '' && r['username']) ||
                  null,
                ...(typeof r['username'] === 'string' && r['username'] !== ''
                  ? { username: r['username'] }
                  : {}),
              }))
              .filter(
                (r): r is { subject: string; name: string; username?: string } =>
                  r.subject !== null && r.name !== null,
              )
          : [];
        setState({ status: 'ready', value: rows });
      })
      .catch(() => {
        if (live) setState({ status: 'ready', value: [] });
      });
    return () => {
      live = false;
    };
  }, [mode, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { state, reload };
}
