import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationRow } from '@athena/ui-v2';
import { ApiError, api, sharedEventStream } from '@athena/web-core';
import type { Dictionary } from '../../i18n';
import type { ScreenId } from '../routes';

/**
 * Les notifications de la personne, pour la cloche : le nombre de non lues (en direct, par le flux `GET /v1/me/events`) et les
 * dernières notifications (`GET /v1/me/notifications`). Le flux est ouvert par la coque pour les rôles qui le lisent ; un compte que
 * l'API refuse (`finance` seul, B-04) ne l'ouvre pas et n'a pas de cloche.
 *
 * Le serveur envoie `notification` (une nouvelle, sans contenu : on relit la liste) puis `unread` (le nombre exact). Après une
 * reconnexion, `resync` : des événements ont pu être perdus, on relit. Marquer lu est optimiste ; un échec relit la liste.
 */

export type NotificationEvent =
  | 'transition'
  | 'mention'
  | 'suspect'
  | 'comment'
  | 'approval'
  | 'weather'
  | 'decision';

/** Une notification, telle que `GET /v1/me/notifications` la rend (`NotificationView`). */
export interface NotificationItem {
  id: string;
  event: string;
  project: string;
  key: string;
  actorName: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationList {
  unread: number;
  items: NotificationItem[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

/** Lit la réponse de l'API ; `null` si elle n'a pas la forme attendue. Une ligne sans identifiant ni date est écartée. */
export function readNotifications(raw: unknown): NotificationList | null {
  if (!isRecord(raw) || !Array.isArray(raw['items'])) return null;
  const unread = raw['unread'];
  const items: NotificationItem[] = [];
  for (const row of raw['items'] as unknown[]) {
    if (!isRecord(row)) continue;
    const { id, event, project, key, actorName, actor, read, createdAt } = row;
    if (typeof id !== 'string' || typeof createdAt !== 'string') continue;
    items.push({
      id,
      event: typeof event === 'string' ? event : '',
      project: typeof project === 'string' ? project : '',
      key: typeof key === 'string' ? key : '',
      actorName:
        typeof actorName === 'string' && actorName !== ''
          ? actorName
          : typeof actor === 'string'
            ? actor
            : '',
      read: read === true,
      createdAt,
    });
  }
  return {
    unread:
      typeof unread === 'number' && Number.isFinite(unread)
        ? Math.max(0, Math.floor(unread))
        : items.filter((i) => !i.read).length,
    items,
  };
}

type BellLabels = Dictionary['shell']['bar']['bell'];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** « il y a 12 min » : le temps écoulé, au plus grossier qui reste exact. Une date illisible ou future vaut « à l'instant ». */
export function ago(iso: string, now: number, labels: BellLabels): string {
  const elapsed = now - Date.parse(iso);
  if (!Number.isFinite(elapsed) || elapsed < MINUTE) return labels.justNow;
  if (elapsed < HOUR) return labels.minutes(Math.floor(elapsed / MINUTE));
  if (elapsed < DAY) return labels.hours(Math.floor(elapsed / HOUR));
  return labels.days(Math.floor(elapsed / DAY));
}

/** Les lignes du panneau. Une ligne mène au ticket (ou au projet) seulement si l'écran existe : règle 7. */
export function rowsOf(
  items: readonly NotificationItem[],
  labels: BellLabels,
  now: number,
  isDelivered: (screen: ScreenId) => boolean,
): NotificationRow[] {
  return items.map((item) => {
    const subject = item.key || item.project;
    const phrase = Object.hasOwn(labels.events, item.event)
      ? labels.events[item.event as NotificationEvent]
      : labels.events.other;
    const actor = item.actorName || labels.someone;
    const href =
      item.project && item.key && isDelivered('ticket')
        ? `/p/${encodeURIComponent(item.project)}/a/${encodeURIComponent(item.key)}`
        : item.project && !item.key && isDelivered('overview')
          ? `/p/${encodeURIComponent(item.project)}`
          : undefined;
    return {
      id: item.id,
      text: phrase(actor, subject),
      identifier: subject,
      meta: ago(item.createdAt, now, labels),
      unread: !item.read,
      ...(href ? { href } : {}),
    };
  });
}

export type NotificationsStatus = 'loading' | 'ready' | 'error' | 'unavailable';

export interface NotificationsState {
  status: NotificationsStatus;
  unread: number;
  items: readonly NotificationItem[];
  /**
   * Une notification vient d'arriver en direct : `id` change à chaque arrivée (la barre réannonce même si le nombre est le même) et
   * `count` est le nombre de non lues **après** l'arrivée, celui que le serveur envoie juste derrière (`unread`).
   */
  announced: { id: number; count: number } | null;
}

const FIRST: NotificationsState = { status: 'loading', unread: 0, items: [], announced: null };
const PAGE = 20;
const isRefused = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 403 || error.status === 404);

/**
 * Charge les notifications et suit le flux. `enabled: false` : aucun appel, aucune ouverture du flux, état « indisponible » (la barre
 * n'a pas de cloche).
 */
export function useNotifications(enabled: boolean): NotificationsState & {
  reload: () => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
} {
  const [state, setState] = useState<NotificationsState>(() =>
    enabled ? FIRST : { ...FIRST, status: 'unavailable' },
  );
  // Une lecture plus ancienne ne remplace pas une plus récente (deux rechargements qui se croisent).
  const generation = useRef(0);

  const load = useCallback(() => {
    const mine = ++generation.current;
    api<unknown>('GET', `/v1/me/notifications?limit=${PAGE}`).then(
      (raw) => {
        if (mine !== generation.current) return;
        const list = readNotifications(raw);
        setState((s) =>
          list
            ? { ...s, status: 'ready', unread: list.unread, items: list.items }
            : { ...s, status: 'error' },
        );
      },
      (error: unknown) => {
        if (mine !== generation.current) return;
        setState((s) => ({ ...s, status: isRefused(error) ? 'unavailable' : 'error' }));
      },
    );
  }, []);

  // Le chargement : à l'ouverture, ou quand `enabled` change.
  useEffect(() => {
    if (!enabled) {
      setState({ ...FIRST, status: 'unavailable' });
      return undefined;
    }
    setState(FIRST);
    load();
    return () => {
      generation.current += 1;
    };
  }, [enabled, load]);

  // Le flux : ouvert tant que l'API répond. Un refus de la liste (403, 404) le ferme : il ne servirait qu'à rouvrir en boucle une
  // connexion que le serveur refuse aussi.
  const refused = state.status === 'unavailable';
  useEffect(() => {
    if (!enabled || refused) return undefined;
    const stream = sharedEventStream();
    // `notification` précède `unread` : l'arrivée est annoncée quand le nombre exact est connu, pas avant.
    let arrival = false;
    const offs = [
      stream.on('unread', ({ count }) => {
        if (typeof count !== 'number' || !Number.isFinite(count)) return;
        const exact = Math.max(0, Math.floor(count));
        const announce = arrival;
        arrival = false;
        setState((s) => ({
          ...s,
          unread: exact,
          announced: announce ? { id: (s.announced?.id ?? 0) + 1, count: exact } : s.announced,
        }));
      }),
      stream.on('notification', () => {
        arrival = true;
        load();
      }),
      stream.on('resync', load),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [enabled, refused, load]);

  const markRead = useCallback(
    (id: string) => {
      setState((s) => {
        const target = s.items.find((item) => item.id === id);
        if (!target || target.read) return s;
        return {
          ...s,
          unread: Math.max(0, s.unread - 1),
          items: s.items.map((item) => (item.id === id ? { ...item, read: true } : item)),
        };
      });
      api<unknown>('POST', '/v1/me/notifications/read', { ids: [id], read: true }).catch(load);
    },
    [load],
  );

  const markAllRead = useCallback(() => {
    setState((s) => ({ ...s, unread: 0, items: s.items.map((item) => ({ ...item, read: true })) }));
    api<unknown>('POST', '/v1/me/notifications/read', { all: true, read: true }).catch(load);
  }, [load]);

  return { ...state, reload: load, markRead, markAllRead };
}
