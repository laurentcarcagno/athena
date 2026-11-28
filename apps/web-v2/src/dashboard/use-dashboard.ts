import { useCallback, useEffect, useState } from 'react';
import { api, useStreamEvent } from '@athena/web-core';
import {
  readCatalog,
  readLayout,
  readTabs,
  scopeQueryOf,
  type CatalogEntry,
  type DashboardScope,
  type Layout,
  type TabInfo,
  type Widget,
} from './dashboard-model';

/** L'adresse d'une opération du tableau de bord, portée et onglet en paramètres de requête. */
export function dashboardPath(scope: DashboardScope, tab: string, suffix = ''): string {
  const params = new URLSearchParams(scopeQueryOf(scope));
  if (tab) params.set('tab', tab);
  const query = params.toString();
  return `/v1/me/dashboard${suffix}${query ? `?${query}` : ''}`;
}

export type LayoutLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; layout: Layout };

/**
 * La disposition de l'onglet courant (`GET /v1/me/dashboard?…&tab=…`), relue quand le flux repart (`resync`) : une
 * autre personne ne partage pas cette disposition, mais un rechargement propre reste à jour. Une panne vaut un état
 * d'erreur avec « Réessayer » ; une réponse illisible vaut une disposition vide.
 */
export function useDashboardLayout(
  scope: DashboardScope,
  tab: string,
): {
  state: LayoutLoad;
  reload: () => void;
  /** Pose une disposition lue ailleurs (la réponse du `PUT`) sans relire. */
  adopt: (layout: Layout) => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<LayoutLoad>({ status: 'loading' });
  const path = dashboardPath(scope, tab);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', path)
      .then((raw) => {
        if (!live) return;
        const layout = readLayout(raw);
        setState(
          layout === null
            ? { status: 'ready', layout: { widgets: [], isDefault: true } }
            : { status: 'ready', layout },
        );
      })
      .catch((error: unknown) => {
        if (!live) return;
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      });
    return () => {
      live = false;
    };
  }, [path, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  const adopt = useCallback((layout: Layout) => setState({ status: 'ready', layout }), []);
  useStreamEvent('resync', reload);
  return { state, reload, adopt };
}

/** Les onglets de la portée (`GET /v1/me/dashboard/tabs?…`) : l'onglet principal d'abord, puis les onglets nommés. */
export function useDashboardTabs(scope: DashboardScope): { tabs: TabInfo[]; reload: () => void } {
  const [run, setRun] = useState(0);
  const [tabs, setTabs] = useState<TabInfo[]>([{ id: '', title: null }]);
  const path = dashboardPath(scope, '', '/tabs');
  useEffect(() => {
    let live = true;
    api<unknown>('GET', path)
      .then((raw) => {
        if (!live) return;
        const list = readTabs(raw);
        setTabs(list.length > 0 ? list : [{ id: '', title: null }]);
      })
      .catch(() => {
        if (live) setTabs([{ id: '', title: null }]);
      });
    return () => {
      live = false;
    };
  }, [path, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { tabs, reload };
}

/** Le catalogue des cartes du rôle (`GET /v1/me/dashboard/catalog`), lu quand l'organisation est ouverte. */
export function useCatalog(enabled: boolean): { catalog: CatalogEntry[]; reload: () => void } {
  const [run, setRun] = useState(0);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    api<unknown>('GET', '/v1/me/dashboard/catalog')
      .then((raw) => {
        if (live) setCatalog(readCatalog(raw));
      })
      .catch(() => {
        if (live) setCatalog([]);
      });
    return () => {
      live = false;
    };
  }, [enabled, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { catalog, reload };
}

/** Les écritures du tableau de bord : disposition (PUT/DELETE) et onglets (POST/PATCH/DELETE). */
export function useDashboardWrites() {
  const save = useCallback(
    (scope: DashboardScope, tab: string, widgets: Widget[]) =>
      api<Layout>('PUT', dashboardPath(scope, tab), { widgets }),
    [],
  );
  const reset = useCallback(
    (scope: DashboardScope, tab: string) => api<void>('DELETE', dashboardPath(scope, tab)),
    [],
  );
  const createTab = useCallback(
    (scope: DashboardScope, title: string) =>
      api<TabInfo>('POST', dashboardPath(scope, '', '/tabs'), { title }),
    [],
  );
  const renameTab = useCallback(
    (scope: DashboardScope, id: string, title: string) =>
      api<TabInfo>(
        'PATCH',
        dashboardPath(scope, '', `/tabs/${encodeURIComponent(id === '' ? 'main' : id)}`),
        { title },
      ),
    [],
  );
  const deleteTab = useCallback(
    (scope: DashboardScope, id: string) =>
      api<void>('DELETE', dashboardPath(scope, '', `/tabs/${encodeURIComponent(id)}`)),
    [],
  );
  return { save, reset, createTab, renameTab, deleteTab };
}
