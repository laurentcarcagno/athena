import { useCallback, useEffect, useRef, useState } from 'react';
import { api, useStreamEvent } from '@athena/web-core';
import {
  parseCoverage,
  parseCitations,
  parseDocTree,
  parseDocuments,
  parseIndexResult,
  parseNodeDetail,
  parseSearchHits,
  parseWritebackResult,
  type Citation,
  type Coverage,
  type DocSummary,
  type DocTree,
  type IndexResult,
  type NodeDetail,
  type SearchHit,
  type WritebackResult,
} from './documents-model';

const enc = encodeURIComponent;

export type Load<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T };

/**
 * La liste des documents indexés du projet (`GET /v1/projects/:p/docs`), relue à la demande et quand le flux
 * partagé repart (`resync`). Les événements de liens documentaires ne passent pas par le flux `ticket` : une
 * citation ajoutée ailleurs n'est visible qu'après un `resync` ou un rechargement.
 */
export function useDocuments(project: string): {
  state: Load<DocSummary[]>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<Load<DocSummary[]>>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', `/v1/projects/${enc(project)}/docs`)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: parseDocuments(raw) });
      })
      .catch(() => {
        if (live) setState({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [project, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/** L'arbre complet d'un document (`GET …/docs/:doc/tree`), dans l'ordre de lecture. */
export function useDocTree(
  project: string,
  docId: string,
): {
  state: Load<DocTree>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<Load<DocTree>>({ status: 'loading' });
  const base = `/v1/projects/${enc(project)}/docs/${enc(docId)}/tree`;
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', base)
      .then((raw) => {
        const tree = parseDocTree(raw);
        if (live) setState(tree === null ? { status: 'error' } : { status: 'ready', value: tree });
      })
      .catch(() => {
        if (live) setState({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [base, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/** Recherche par UID (exact, préfixe) ou texte (`GET …/docs/search?q=…[&doc=…]`), déclenchée à la soumission. */
export function useDocSearch(project: string): {
  hits: SearchHit[] | null;
  searching: boolean;
  searchError: boolean;
  search: (query: string, docId?: string) => void;
} {
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const seq = useRef(0);
  const search = useCallback(
    (query: string, docId?: string) => {
      const q = query.trim();
      const id = ++seq.current;
      if (q === '') {
        setHits(null);
        setSearchError(false);
        return;
      }
      setSearching(true);
      setSearchError(false);
      const params = new URLSearchParams({ q });
      if (docId) params.set('doc', docId);
      api<unknown>('GET', `/v1/projects/${enc(project)}/docs/search?${params.toString()}`)
        .then((raw) => {
          if (id !== seq.current) return;
          setHits(parseSearchHits(raw));
          setSearching(false);
        })
        .catch(() => {
          if (id !== seq.current) return;
          setHits(null);
          setSearchError(true);
          setSearching(false);
        });
    },
    [project],
  );
  return { hits, searching, searchError, search };
}

/** Couverture d'une source (`GET …/docs/:source/coverage?tracker=…`), relue quand la source ou le tracker change. */
export function useCoverage(
  project: string,
  source: string | null,
  tracker: string,
): Load<Coverage> | { status: 'idle' } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<Load<Coverage> | { status: 'idle' }>({ status: 'idle' });
  const base = source === null ? null : `/v1/projects/${enc(project)}/docs/${enc(source)}/coverage`;
  useEffect(() => {
    if (base === null) {
      setState({ status: 'idle' });
      return;
    }
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', `${base}?tracker=${enc(tracker)}`)
      .then((raw) => {
        const coverage = parseCoverage(raw);
        if (live)
          setState(coverage === null ? { status: 'error' } : { status: 'ready', value: coverage });
      })
      .catch(() => {
        if (live) setState({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [base, tracker, run]);
  useStreamEvent(
    'resync',
    useCallback(() => {
      if (base !== null) setRun((n) => n + 1);
    }, [base]),
  );
  return state;
}

/** Le détail d'un nœud (`GET …/docs/nodes/:uid?source=…`), chargé une fois par UID. */
export function useNodeDetail(
  project: string,
  uid: string | null,
  source: string | null,
): Load<NodeDetail> | { status: 'idle' } {
  const [state, setState] = useState<Load<NodeDetail> | { status: 'idle' }>({ status: 'idle' });
  const key = uid === null || source === null ? null : `${source}:${uid}`;
  useEffect(() => {
    if (key === null) {
      setState({ status: 'idle' });
      return;
    }
    let live = true;
    setState({ status: 'loading' });
    const [sourceName, nodeUid] = [source, uid] as [string, string];
    api<unknown>(
      'GET',
      `/v1/projects/${enc(project)}/docs/nodes/${enc(nodeUid)}?source=${enc(sourceName)}`,
    )
      .then((raw) => {
        const detail = parseNodeDetail(raw);
        if (live)
          setState(detail === null ? { status: 'error' } : { status: 'ready', value: detail });
      })
      .catch(() => {
        if (live) setState({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [project, key]);
  return state;
}

/** Les artefacts qui citent une exigence (`GET …/docs/nodes/:uid/citations?source=…`), chargés à l'ouverture. */
export function useCitations(
  project: string,
  uid: string | null,
  source: string | null,
  open: boolean,
): { citations: Citation[] | null; error: boolean } {
  const [citations, setCitations] = useState<Citation[] | null>(null);
  const [error, setError] = useState(false);
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (!open || uid === null || source === null) return;
    if (loaded.current === `${source}:${uid}`) return;
    loaded.current = `${source}:${uid}`;
    let live = true;
    api<unknown>(
      'GET',
      `/v1/projects/${enc(project)}/docs/nodes/${enc(uid)}/citations?source=${enc(source)}`,
    )
      .then((raw) => {
        if (live) setCitations(parseCitations(raw));
      })
      .catch(() => {
        if (live) {
          setCitations(null);
          setError(true);
        }
      });
    return () => {
      live = false;
    };
  }, [project, uid, source, open]);
  return { citations, error };
}

/** Les trackers du projet (`GET …/trackers`), pour choisir le tracker de la couverture. */
export function useProjectTrackers(project: string): Load<{ key: string; name: string }[]> {
  const [state, setState] = useState<Load<{ key: string; name: string }[]>>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/trackers`)
      .then((raw) => {
        const rows = Array.isArray(raw)
          ? raw
              .filter(
                (row): row is Record<string, unknown> =>
                  typeof row === 'object' &&
                  row !== null &&
                  typeof (row as { key?: unknown }).key === 'string',
              )
              .map((row) => ({
                key: row['key'] as string,
                name: typeof row['name'] === 'string' ? row['name'] : (row['key'] as string),
              }))
          : [];
        if (live) setState({ status: 'ready', value: rows });
      })
      .catch(() => {
        if (live) setState({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [project]);
  return state;
}

/**
 * Synchronise une source depuis un dépôt GitLab (`POST …/docs/:source/sync`) : le serveur récupère les fichiers
 * `.sdoc` et les indexe. Réservé à l'administrateur (le serveur refuse sinon).
 */
export async function syncSource(
  project: string,
  source: string,
  input: { repo: string; ref: string; path?: string },
): Promise<IndexResult> {
  const raw = await api<unknown>('POST', `/v1/projects/${enc(project)}/docs/${enc(source)}/sync`, {
    repo: input.repo,
    ref: input.ref,
    ...(input.path ? { path: input.path } : {}),
  });
  return parseIndexResult(raw);
}

/**
 * Réécrit dans la source (`POST …/docs/:source/writeback`) : le serveur reporte les liens saisis dans Athena dans les
 * fichiers `.sdoc` par une merge request, jamais une écriture directe. Réservé à l'administrateur.
 */
export async function writebackSource(
  project: string,
  source: string,
  input: { repo: string; ref: string },
): Promise<WritebackResult> {
  const raw = await api<unknown>(
    'POST',
    `/v1/projects/${enc(project)}/docs/${enc(source)}/writeback`,
    {
      repo: input.repo,
      ref: input.ref,
    },
  );
  return parseWritebackResult(raw);
}
