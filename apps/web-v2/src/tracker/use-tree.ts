import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, useStreamEvent, useTicketChanges, type Artifact } from '@athena/web-core';
import { linksOf, parseLinkTypes, parseTreePage, parentLinkOf, type TreeNode } from './tree-model';

const enc = encodeURIComponent;

export type TreeLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; roots: TreeNode[]; total: number };

/**
 * L'arbre d'un tracker, niveau par niveau : les racines (`GET /v1/projects/:p/trackers/:t/tree`), puis les enfants
 * d'un nœud déplié (`?parent=<clé>`). `loadChildren` charge un niveau (une seule fois par clé) ; `reload` relit les
 * racines et tous les niveaux déjà chargés — après un rattachement, ou en direct quand un ticket du projet change
 * par le flux partagé (SSE : `link.created`/`link.deleted` portent la clé du ticket d'où part le lien) ou quand le
 * flux repart (`resync`).
 */
export function useTree(
  project: string,
  tracker: string,
): {
  state: TreeLoad;
  /** Les enfants chargés, par clé de parent. */
  children: Readonly<Record<string, TreeNode[]>>;
  loadChildren: (key: string) => void;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<TreeLoad>({ status: 'loading' });
  const [children, setChildren] = useState<Readonly<Record<string, TreeNode[]>>>({});
  /** Les niveaux chargés (clés de parent), relus à chaque `reload`. */
  const loaded = useRef<Set<string>>(new Set());
  const base = `/v1/projects/${enc(project)}/trackers/${enc(tracker)}/tree`;

  const readLevel = useCallback(
    (parent: string | null): Promise<TreeNode[]> => {
      const url = parent === null ? base : `${base}?parent=${enc(parent)}`;
      return api<unknown>('GET', url).then((raw) => parseTreePage(raw).items);
    },
    [base],
  );

  // Changement de tracker : on repart de zéro.
  useEffect(() => {
    loaded.current = new Set();
    setChildren({});
  }, [base]);

  // Racines, et à chaque relance tous les niveaux déjà chargés (ils ont pu changer : rattachement, création…).
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    readLevel(null).then(
      (roots) => {
        if (!live) return;
        setState({ status: 'ready', roots, total: roots.length });
        const keys = [...loaded.current];
        if (keys.length === 0) return;
        void Promise.all(
          keys.map((key) =>
            readLevel(key)
              .then((items) => [key, items] as const)
              .catch(() => null),
          ),
        ).then((pages) => {
          if (!live) return;
          setChildren((current) => {
            const next: Record<string, TreeNode[]> = { ...current };
            for (const page of pages) if (page) next[page[0]] = page[1];
            return next;
          });
        });
      },
      () => {
        if (live) setState({ status: 'error' });
      },
    );
    return () => {
      live = false;
    };
  }, [base, run, readLevel]);

  const loadChildren = useCallback(
    (key: string) => {
      if (loaded.current.has(key)) return;
      loaded.current.add(key);
      readLevel(key).then(
        (items) => setChildren((current) => ({ ...current, [key]: items })),
        () => {
          loaded.current.delete(key);
        },
      );
    },
    [readLevel],
  );

  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(project, reload);
  useStreamEvent('resync', reload);
  return { state, children, loadChildren, reload };
}

/** Les types de lien du projet (`GET …/link-types`), lus une fois ; `null` tant que non lus, `[]` en panne. */
export function useLinkTypes(project: string): { types: ReturnType<typeof parseLinkTypes> | null } {
  const [types, setTypes] = useState<ReturnType<typeof parseLinkTypes> | null>(null);
  useEffect(() => {
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/link-types`)
      .then((raw) => {
        if (live) setTypes(parseLinkTypes(raw));
      })
      .catch(() => {
        if (live) setTypes([]);
      });
    return () => {
      live = false;
    };
  }, [project]);
  return useMemo(() => ({ types }), [types]);
}

export interface AttachOutcome {
  child: string;
  parent: string | null;
  /** L'ancien lien parent supprimé, s'il y en avait un dans ce tracker. */
  removed: string | null;
}

/**
 * Rattache `childKey` sous `parentKey` (ou à la racine quand `parentKey` est nul) dans le tracker, avec l'API
 * existante : `POST …/artifacts/:child/links {to, type}` avec le type hiérarchique du projet, puis
 * `DELETE …/links/:id` de l'ancien lien parent du même tracker. Le nouveau lien est créé **avant** l'ancien
 * supprimé : un cycle refusé par le serveur (409) ou un verrou d'autrui (423, D-39) laisse l'arbre inchangé et le
 * message du serveur est remonté tel quel. Le verrou porte sur le ticket d'où part le lien (D-39), jamais pris ici
 * (D-40).
 */
export async function attachChild(
  project: string,
  tracker: string,
  childKey: string,
  parentKey: string | null,
  typeKey: string,
): Promise<AttachOutcome> {
  const base = `/v1/projects/${enc(project)}`;
  const links = linksOf(await api<unknown>('GET', `${base}/artifacts/${enc(childKey)}/links`));
  const old = parentLinkOf(links, parentKey ?? undefined);
  // L'ancien parent ne part que s'il est dans ce tracker : un lien hiérarchique vers un autre tracker ne compte
  // pas dans cet arbre et ne doit pas être touché.
  let oldInTracker = false;
  if (old?.other) {
    try {
      const other = await api<Artifact>('GET', `${base}/artifacts/${enc(old.other)}`);
      oldInTracker = other.trackerKey === tracker;
    } catch {
      oldInTracker = false;
    }
  }
  if (parentKey !== null) {
    await api('POST', `${base}/artifacts/${enc(childKey)}/links`, { to: parentKey, type: typeKey });
  }
  let removed: string | null = null;
  if (old && oldInTracker) {
    await api('DELETE', `${base}/links/${enc(old.id)}`);
    removed = old.id;
  }
  return { child: childKey, parent: parentKey, removed };
}
