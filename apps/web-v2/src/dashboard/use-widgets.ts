import { useCallback, useEffect, useState } from 'react';
import { api, useStreamEvent, useTicketChanges, type SearchResult } from '@athena/web-core';
import { parseFacets, type Facets } from '../search/search-model';
import { readNotifications, type NotificationList } from '../shell/bar/notifications';
import {
  CARD_FEED_LIMIT,
  CARD_LIST_LIMIT,
  CARD_MENTION_LIMIT,
  fieldOf,
  projectsParamOf,
  readActivity,
  type ActivityFeed,
} from './widget-model';
import { projectOf, type DashboardScope, type Widget } from './dashboard-model';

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
