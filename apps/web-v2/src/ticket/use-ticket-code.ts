import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage, useStreamEvent } from '@athena/web-core';
import {
  parseBackports,
  parseCodeRefs,
  parseRepos,
  type Backport,
  type CodeRef,
  type CodeRepo,
} from './code-model';

const enc = encodeURIComponent;

export type CodeLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; refs: CodeRef[] };

export type BackportsLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; rows: Backport[] };

/** Les dépôts du projet : `unavailable` quand GitLab n'est pas configuré ou que la personne n'a pas le droit de les lire. */
export type ReposLoad =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; repos: CodeRepo[] };

export interface TicketCode {
  load: CodeLoad;
  backports: BackportsLoad;
  repos: ReposLoad;
  /** Relit les trois lectures sans repasser par l'état de chargement (les listes restent affichées). */
  reload: () => void;
  /** Relit seulement si la dernière lecture date de plus de `maxAgeMs` (à l'ouverture de l'onglet : le serveur reçoit les événements de GitLab). */
  refresh: (maxAgeMs: number) => void;
}

/**
 * Le code d'un ticket : références GitLab, rétroportages et dépôts du projet (`code-refs`, `backports`, `code-repos`). Le flux
 * temps réel ne dit rien des événements de GitLab (commit, merge, pipeline) : la lecture se refait quand le flux repart (`resync`),
 * après chaque action de l'onglet et quand on revient sur l'onglet (`refresh`).
 */
export function useTicketCode(project: string, ticketKey: string): TicketCode {
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<CodeLoad>({ status: 'loading' });
  const [backports, setBackports] = useState<BackportsLoad>({ status: 'loading' });
  const [repos, setRepos] = useState<ReposLoad>({ status: 'loading' });
  const readAt = useRef(0);

  useEffect(() => {
    let live = true;
    const base = `/v1/projects/${enc(project)}`;
    const mine = `${base}/artifacts/${enc(ticketKey)}`;
    api<unknown>('GET', `${mine}/code-refs`).then(
      (raw) => {
        if (!live) return;
        readAt.current = Date.now();
        setLoad({ status: 'ready', refs: parseCodeRefs(raw) });
      },
      (error: unknown) => live && setLoad({ status: 'error', message: errorMessage(error) }),
    );
    api<unknown>('GET', `${mine}/backports`).then(
      (raw) => live && setBackports({ status: 'ready', rows: parseBackports(raw) }),
      () => live && setBackports({ status: 'error' }),
    );
    api<unknown>('GET', `${base}/code-repos`).then(
      (raw) => live && setRepos({ status: 'ready', repos: parseRepos(raw) }),
      () => live && setRepos({ status: 'unavailable' }),
    );
    return () => {
      live = false;
    };
  }, [project, ticketKey, run]);

  const reload = useCallback(() => setRun((n) => n + 1), []);
  const refresh = useCallback(
    (maxAgeMs: number) => {
      if (Date.now() - readAt.current > maxAgeMs) reload();
    },
    [reload],
  );
  useStreamEvent('resync', reload);
  return { load, backports, repos, reload, refresh };
}
