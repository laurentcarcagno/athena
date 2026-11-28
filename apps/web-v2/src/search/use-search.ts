import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  api,
  useStreamEvent,
  useTicketChanges,
  type SearchResult,
  type TrackerDefinition,
} from '@athena/web-core';
import { readProjects } from '../shell/data';
import {
  parseFacets,
  readSavedSearches,
  type Facets,
  type SavedSearch,
  type SearchScope,
} from './search-model';

export type { SearchScope };

const enc = encodeURIComponent;

/** Taille de page de la recherche : le maximum accepté par le serveur (`search.service.ts` : 200). */
export const SEARCH_PAGE_SIZE = 200;

/** Nombre de durées gardées pour le p95 affiché (critère du lot : p95 < 500 ms). */
export const TIMING_WINDOW = 50;

export type SearchLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  /** Requête ATQL refusée par le serveur (422) : le message du serveur dit pourquoi, avec la position. */
  | { status: 'invalid'; message: string }
  | { status: 'ready'; result: SearchResult };

/**
 * Exécute la recherche (`GET /v1/search?q=…[&project=…]`, ou `GET /v1/projects/:p/search?q=…` dans un projet) et la rejoue
 * quand un ticket change par le flux partagé (SSE `ticket`, tous projets ou seulement `project`) ou quand le flux repart
 * (`resync`). Chaque appel est chronométré : `last` et `p95` des dernières durées sont exposés (critère p95 < 500 ms).
 *
 * `fallback` est la requête de repli du texte libre (sans la clause plein texte) : un 422 qui la concerne la relance.
 */
export function useSearch(
  project: string | null,
  query: string,
  fallback: string | null,
  projectsParam: string,
): { state: SearchLoad; reload: () => void; lastMs: number | null; p95Ms: number | null } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<SearchLoad>({ status: 'loading' });
  const durations = useRef<number[]>([]);
  const [timings, setTimings] = useState<{ lastMs: number | null; p95Ms: number | null }>({
    lastMs: null,
    p95Ms: null,
  });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    const ask = (q: string) => {
      const base =
        project !== null
          ? `/v1/projects/${enc(project)}/search?q=${enc(q)}&limit=${SEARCH_PAGE_SIZE}&offset=0`
          : `/v1/search?q=${enc(q)}&limit=${SEARCH_PAGE_SIZE}&offset=0${projectsParam ? `&project=${enc(projectsParam)}` : ''}`;
      const started = performance.now();
      return api<SearchResult>('GET', base).then((result) => {
        if (live) {
          const ms = performance.now() - started;
          durations.current = [...durations.current.slice(-(TIMING_WINDOW - 1)), ms];
          const list = durations.current;
          setTimings({
            lastMs: ms,
            p95Ms: list.length > 0 ? sortedP95(list) : null,
          });
        }
        return result;
      });
    };
    ask(query)
      .catch((error: unknown) => {
        if (fallback === null || !isFulltextRefusal(error)) throw error;
        return ask(fallback);
      })
      .then(
        (result) => {
          if (live) setState({ status: 'ready', result });
        },
        (error: unknown) => {
          if (!live) return;
          if (error instanceof ApiError && error.status === 422)
            setState({ status: 'invalid', message: error.readable });
          else
            setState({
              status: 'error',
              message: error instanceof Error ? error.message : String(error),
            });
        },
      );
    return () => {
      live = false;
    };
  }, [project, query, fallback, projectsParam, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  // Mise à jour en direct : un ticket a changé (créé, modifié, transition) → on rejoue la requête.
  useTicketChanges(project ?? undefined, reload);
  useStreamEvent('resync', reload);
  return { state, reload, lastMs: timings.lastMs, p95Ms: timings.p95Ms };
}

/** Le p95 d'une liste de durées (copie triée faite ici pour garder la réf stable). */
function sortedP95(list: readonly number[]): number {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)]!;
}

/** Le 422 qui vise le plein texte (`text ~`) quand des champs sont à lecture restreinte : on relance sans cette clause. */
function isFulltextRefusal(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 422 &&
    [error.message, error.code, ...error.details].some((text) => /plein texte|\btext\b/i.test(text))
  );
}

export type FacetLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; facets: Facets };

/** Le panneau de facettes (`GET /v1/search/facets?q=…&field=…[&project=…]`) de la requête courante. */
export function useFacets(
  project: string | null,
  where: string,
  field: string,
  projectsParam: string,
): { state: FacetLoad; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<FacetLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    const params = new URLSearchParams({ q: where, field });
    if (project !== null) params.set('project', project);
    else if (projectsParam) params.set('project', projectsParam);
    api<unknown>('GET', `/v1/search/facets?${params.toString()}`)
      .then((raw) => {
        const facets = parseFacets(raw);
        if (live) setState(facets === null ? { status: 'error' } : { status: 'ready', facets });
      })
      .catch(() => {
        if (live) setState({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [project, where, field, projectsParam, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { state, reload };
}

/**
 * Le périmètre de l'auto-complétion : la liste des projets de l'organisation (recherche globale) ou les trackers du projet
 * et leurs définitions (recherche du projet, champs et statuts proposés). Une panne vaut « aucun périmètre » : la recherche
 * n'est pas bloquée.
 */
export function useSearchScope(project: string | null): { scope: SearchScope | null } {
  const [scope, setScope] = useState<SearchScope | null>(null);
  useEffect(() => {
    let live = true;
    setScope(null);
    if (project === null) {
      api<unknown>('GET', '/v1/projects')
        .then((raw) => {
          if (live)
            setScope({
              projects: (readProjects(raw) ?? []).map((p) => p.key),
              trackers: [],
              fields: [],
              statuses: [],
            });
        })
        .catch(() => {
          if (live) setScope({ projects: [], trackers: [], fields: [], statuses: [] });
        });
      return () => {
        live = false;
      };
    }
    const base = `/v1/projects/${enc(project)}`;
    api<unknown>('GET', `${base}/trackers`)
      .then(async (raw) => {
        const rows = Array.isArray(raw)
          ? raw.filter(
              (r): r is { key: string; name: string } =>
                !!r && typeof r === 'object' && typeof (r as { key?: unknown }).key === 'string',
            )
          : [];
        const trackers = rows.map((r) => r.key);
        const defs = await Promise.all(
          rows
            .slice(0, 10)
            .map((r) =>
              api<TrackerDefinition>('GET', `${base}/trackers/${enc(r.key)}`).catch(() => null),
            ),
        );
        if (!live) return;
        const fields: SearchScope['fields'] = [];
        const statuses: SearchScope['statuses'] = [];
        const seenFields = new Set<string>();
        const seenStatuses = new Set<string>();
        for (const def of defs) {
          if (!def) continue;
          for (const f of def.fields ?? []) {
            if (f.semanticRole === 'title' || seenFields.has(f.key)) continue;
            seenFields.add(f.key);
            fields.push({ key: f.key, label: f.label || f.key });
          }
          for (const s of def.statuses ?? []) {
            if (seenStatuses.has(s.key)) continue;
            seenStatuses.add(s.key);
            statuses.push({ key: s.key, name: s.name });
          }
        }
        setScope({ projects: [], trackers, fields, statuses });
      })
      .catch(() => {
        if (live) setScope({ projects: [], trackers: [], fields: [], statuses: [] });
      });
    return () => {
      live = false;
    };
  }, [project]);
  return { scope };
}

/** Les recherches enregistrées (`GET /v1/searches`), relues à la demande ; une panne vaut « aucune ». `enabled: false` : aucun appel (l'écran ne les affiche pas, ex. hors édition). */
export function useSavedSearches(enabled = true): {
  saved: SavedSearch[];
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [saved, setSaved] = useState<SavedSearch[]>([]);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    api<unknown>('GET', '/v1/searches')
      .then((raw) => {
        if (live) setSaved(readSavedSearches(raw));
      })
      .catch(() => {
        if (live) setSaved([]);
      });
    return () => {
      live = false;
    };
  }, [run, enabled]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { saved, reload };
}

/** Enregistre la recherche courante (`POST /v1/searches`) et supprime une recherche enregistrée (`DELETE /v1/searches/:id`). */
export function useSavedSearchWrites(): {
  create: (input: { name: string; query: string; projects?: string[] }) => Promise<SavedSearch>;
  remove: (id: string) => Promise<void>;
} {
  const create = useCallback(
    async (input: { name: string; query: string; projects?: string[] }) =>
      api<SavedSearch>('POST', '/v1/searches', {
        name: input.name,
        query: input.query,
        ...(input.projects && input.projects.length > 0 ? { projects: input.projects } : {}),
      }),
    [],
  );
  const remove = useCallback((id: string) => api<void>('DELETE', `/v1/searches/${enc(id)}`), []);
  return { create, remove };
}
