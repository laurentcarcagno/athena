import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, useStreamEvent } from '@athena/web-core';
import type { WidgetLoad } from '../dashboard/use-widgets';
import { readProjects } from '../shell/data';
import { parseTimeCost, type TimeCost } from '../reports/charge-model';
import {
  parseCategories,
  parseRates,
  readFinance,
  type CategoryView,
  type Finance,
  type RateView,
} from './finance-model';

const enc = encodeURIComponent;

/** Le message lisible d'une erreur d'écriture : le détail du serveur, sinon le message. */
export const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Les lectures de l'écran Finances (`/finances`, lot L60). Chaque lecture est rejouée quand le flux repart
 * (SSE `resync`) — les données financières ne dépendent pas des tickets, contrairement aux rapports (L47)
 * et à la charge (L59) ; les écritures rechargent explicitement. `mode` faux : aucun appel, l'état « off »
 * (utilisé quand le rôle n'ouvre pas les sections, `urls.md` : admin, pmo, finance).
 */

/** L'état d'une lecture de l'écran Finances : chargement, panne, module inactif (404), refus (403) ou lu. */
export type FinanceLoad<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'off' }
  | { status: 'forbidden' }
  | { status: 'ready'; value: T };

/**
 * Exécute une lecture de l'écran Finances. `path` nul : aucune lecture, l'état « off ». Une 404 dit
 * « off » (module `ppm.finance` inactif — le cas d'un compte `finance` seul qui ne peut pas lire les
 * interrupteurs, B-04), une 403 « forbidden ».
 */
export function useFinanceData<T>(
  path: string | null,
  read: (raw: unknown) => T | null,
): { state: FinanceLoad<T>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<FinanceLoad<T>>({ status: 'loading' });
  useEffect(() => {
    if (path === null) {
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
          setState({ status: 'forbidden' });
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
  useStreamEvent('resync', reload);
  return { state, reload };
}

/** `GET /v1/finance/categories` : les catégories de coût de l'organisation. */
export function useCategories(mode = true): {
  state: FinanceLoad<CategoryView[]>;
  reload: () => void;
} {
  return useFinanceData<CategoryView[]>(mode ? '/v1/finance/categories' : null, parseCategories);
}

/** `GET /v1/finance/rates` : les taux en vigueur, par personne ou par profil. */
export function useRates(mode = true): { state: FinanceLoad<RateView[]>; reload: () => void } {
  return useFinanceData<RateView[]>(mode ? '/v1/finance/rates' : null, parseRates);
}

/**
 * `GET /v1/finance/projects/:p` : budget, engagé, réel, prévision, EAC, alertes et courbe en S du projet
 * (parsé par `readFinance`, comme le rapport Charge L52).
 */
export function useProjectFinance(
  project: string | null,
  mode = true,
): { state: FinanceLoad<Finance>; reload: () => void } {
  return useFinanceData<Finance>(
    mode && project ? `/v1/finance/projects/${enc(project)}` : null,
    readFinance,
  );
}

/**
 * `GET /v1/finance/projects/:p/time-cost` : le coût du temps passé du projet (minutes du worklog × taux
 * personnel en vigueur le jour saisi ; les minutes sans taux sont comptées à part), lu par `parseTimeCost`
 * comme le rapport Charge L52. Dans l'écran Finances, les mêmes rôles que les sections (admin, pmo, finance)
 * le lisent.
 */
export function useTimeCost(
  project: string | null,
  mode = true,
): { state: FinanceLoad<TimeCost>; reload: () => void } {
  return useFinanceData<TimeCost>(
    mode && project ? `/v1/finance/projects/${enc(project)}/time-cost` : null,
    parseTimeCost,
  );
}

/**
 * `GET /v1/projects` : les projets visibles, pour le sélecteur `?projet=` de l'onglet Projet. Un refus
 * (403, compte `finance` seul, B-04) vaut « liste indisponible » : `refused` vrai, le projet se saisit
 * alors à la main dans l'adresse.
 */
export function useProjects(mode = true): {
  state: WidgetLoad<Array<{ key: string; name: string }>>;
  refused: boolean;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WidgetLoad<Array<{ key: string; name: string }>>>({
    status: 'loading',
  });
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (!mode) {
      setState({ status: 'ready', value: [] });
      setRefused(false);
      return undefined;
    }
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', '/v1/projects')
      .then((raw) => {
        if (!live) return;
        const value = readProjects(raw);
        setState(
          value === null
            ? { status: 'error', message: 'forme illisible' }
            : { status: 'ready', value },
        );
      })
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          setState({ status: 'ready', value: [] });
          setRefused(true);
        } else
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
  }, [mode, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useStreamEvent('resync', reload);
  return { state, refused, reload };
}
