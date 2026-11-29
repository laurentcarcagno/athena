import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, sharedEventStream } from '@athena/web-core';
import {
  listQuery,
  readInboxList,
  readProjects,
  readSubscriptions,
  type InboxEvent,
  type InboxItem,
  type InboxList,
  type InboxSubscription,
} from './inbox-model';

/**
 * Les lectures de la Boîte de réception (L39) : la liste des notifications (rechargée en direct par le flux `GET /v1/me/events`
 * : `notification` à l'arrivée, `resync` après une reconnexion), les écritures de lecture (`POST /v1/me/notifications/read`,
 * optimistes, rechargées en cas d'échec), et les abonnements d'un projet (`GET/POST /v1/projects/:p/subscriptions`,
 * `DELETE /v1/subscriptions/:id`).
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const LOADING: Load<never> = { status: 'loading' };

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const isRefused = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 403 || error.status === 404);

export interface InboxState {
  status: 'loading' | 'error' | 'unavailable' | 'ready';
  unread: number;
  items: readonly InboxItem[];
}

/**
 * La liste des notifications, filtrée par `type` et `etat` (`listQuery`). Le flux partagé la recharge à l'arrivée d'une
 * notification et après une reconnexion ; `unread` met à jour le compteur seul. Un refus (403/404, compte `finance` seul, B-04)
 * vaut « indisponible » : pas de liste, pas de cloche.
 */
export function useInbox(
  type: InboxEvent | null,
  unreadOnly: boolean,
  enabled: boolean,
): {
  state: InboxState;
  reload: () => void;
  setRead: (id: string, read: boolean) => void;
  markAllRead: () => void;
} {
  const [state, setState] = useState<InboxState>(() =>
    enabled
      ? { status: 'loading', unread: 0, items: [] }
      : { status: 'unavailable', unread: 0, items: [] },
  );
  const query = listQuery(type, unreadOnly);
  // Une lecture plus ancienne ne remplace pas une plus récente (deux rechargements qui se croisent).
  const generation = useRef(0);

  const load = useCallback(() => {
    const mine = ++generation.current;
    api<unknown>('GET', query).then(
      (raw) => {
        if (mine !== generation.current) return;
        const list: InboxList | null = readInboxList(raw);
        setState((s) =>
          list
            ? { status: 'ready', unread: list.unread, items: list.items }
            : { ...s, status: 'error' },
        );
      },
      (error: unknown) => {
        if (mine !== generation.current) return;
        setState((s) => ({
          ...s,
          status: isRefused(error) ? 'unavailable' : 'error',
        }));
      },
    );
  }, [query]);

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'unavailable', unread: 0, items: [] });
      return undefined;
    }
    setState({ status: 'loading', unread: 0, items: [] });
    load();
    return () => {
      generation.current += 1;
    };
  }, [enabled, load]);

  // Le flux partagé : `notification` relance la lecture, `unread` met le compteur, `resync` relance après une coupure.
  const refused = state.status === 'unavailable';
  useEffect(() => {
    if (!enabled || refused) return undefined;
    const stream = sharedEventStream();
    const offs = [
      stream.on('notification', load),
      stream.on('unread', ({ count }) => {
        if (typeof count !== 'number' || !Number.isFinite(count)) return;
        setState((s) => ({ ...s, unread: Math.max(0, Math.floor(count)) }));
      }),
      stream.on('resync', load),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [enabled, refused, load]);

  /** Marque une notification lue (ou non lue) : mise à jour optimiste, écriture consignée, relecture en cas d'échec. */
  const setRead = useCallback(
    (id: string, read: boolean) => {
      setState((s) => {
        const target = s.items.find((item) => item.id === id);
        if (!target || target.read === read) return s;
        return {
          ...s,
          unread: Math.max(0, s.unread + (read ? -1 : 1)),
          items: s.items.map((item) => (item.id === id ? { ...item, read } : item)),
        };
      });
      api<unknown>('POST', '/v1/me/notifications/read', { ids: [id], read }).catch(load);
    },
    [load],
  );

  /** Tout marquer comme lu. */
  const markAllRead = useCallback(() => {
    setState((s) => ({ ...s, unread: 0, items: s.items.map((item) => ({ ...item, read: true })) }));
    api<unknown>('POST', '/v1/me/notifications/read', { all: true, read: true }).catch(load);
  }, [load]);

  return { state, reload: load, setRead, markAllRead };
}

/** Les projets visibles (`GET /v1/projects`), pour le sélecteur de l'onglet Abonnements. */
export function useProjects(enabled: boolean): {
  state: Load<{ key: string; name: string }[]>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<Load<{ key: string; name: string }[]>>(LOADING);
  useEffect(() => {
    if (!enabled) {
      setState(LOADING);
      return;
    }
    let live = true;
    setState(LOADING);
    api<unknown>('GET', '/v1/projects')
      .then((raw) => {
        if (live) setState({ status: 'ready', value: readProjects(raw) });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: messageOf(error) });
      });
    return () => {
      live = false;
    };
  }, [enabled, run]);
  return { state, reload: useCallback(() => setRun((n) => n + 1), []) };
}

/** Les abonnements de la personne sur un projet, et leurs écritures (ajout, retrait). */
export function useSubscriptions(project: string | null): {
  state: Load<InboxSubscription[]>;
  reload: () => void;
  subscribe: (scope: 'item' | 'tracker' | 'view', ref: string) => Promise<void>;
  unsubscribe: (id: string) => Promise<void>;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<Load<InboxSubscription[]>>(LOADING);
  const path =
    project === null ? null : `/v1/projects/${encodeURIComponent(project)}/subscriptions`;
  useEffect(() => {
    if (path === null) {
      setState(LOADING);
      return;
    }
    let live = true;
    setState(LOADING);
    api<unknown>('GET', path)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: readSubscriptions(raw) });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: messageOf(error) });
      });
    return () => {
      live = false;
    };
  }, [path, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);

  const subscribe = useCallback(
    async (scope: 'item' | 'tracker' | 'view', ref: string) => {
      if (path === null) throw new Error('projet non choisi');
      await api<unknown>('POST', path, { scope, ref });
      reload();
    },
    [path, reload],
  );

  const unsubscribe = useCallback(
    async (id: string) => {
      await api<unknown>('DELETE', `/v1/subscriptions/${encodeURIComponent(id)}`);
      reload();
    },
    [reload],
  );

  return { state, reload, subscribe, unsubscribe };
}
