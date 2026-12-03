import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from './use-settings';
import {
  readProjectLinkTypes,
  readProjectRules,
  type LinkTypeBody,
  type ProjectLinkTypeView,
  type ProjectRuleView,
} from './project-links-model';

export { useCoverageRules as useOrgCoverageRules } from '../admin/use-l67-admin';

/**
 * Les lectures et écritures du lot L76 : types de lien du projet (`GET/POST /v1/projects/:p/link-types`) et règles
 * de couverture applicables au projet (`GET /v1/projects/:p/coverage`, `POST/PUT/DELETE …/coverage-rules[/:key]`).
 * Chaque écriture relit sa liste.
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const LOADING: Load<never> = { status: 'loading' };

const enc = encodeURIComponent;

function useLoad<T>(path: string, read: (raw: unknown) => T, run: number): Load<T> {
  const [state, setState] = useState<Load<T>>(LOADING);
  useEffect(() => {
    let live = true;
    setState(LOADING);
    api<unknown>('GET', path)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: read(raw) });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: readableOf(error) });
      });
    return () => {
      live = false;
    };
  }, [path, run]); // `read` est une fonction pure, stable
  return state;
}

function useRunner(): [number, () => void] {
  const [run, setRun] = useState(0);
  return [run, useCallback(() => setRun((n) => n + 1), [])];
}

/** Les types de lien du projet et ceux de l'organisation qu'il reprend. */
export function useProjectLinkTypes(project: string): {
  state: Load<ProjectLinkTypeView[]>;
  reload: () => void;
} {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/link-types`, readProjectLinkTypes, run);
  return { state, reload };
}

/** `POST /v1/projects/:p/link-types` ; la liste est relue. */
export function useCreateProjectLinkType(project: string, reload: () => void) {
  return useCallback(
    async (body: LinkTypeBody): Promise<void> => {
      await api('POST', `/v1/projects/${enc(project)}/link-types`, body);
      reload();
    },
    [project, reload],
  );
}

/** Les règles de couverture applicables au projet (`GET /v1/projects/:p/coverage`, sans les résultats). */
export function useProjectRules(project: string): {
  state: Load<ProjectRuleView[]>;
  reload: () => void;
} {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/coverage`, readProjectRules, run);
  return { state, reload };
}

/** Les écritures sur les règles du projet (réservées à `athena-admin` côté serveur) ; la liste est relue. */
export function useProjectRuleWrites(project: string, reload: () => void) {
  const base = `/v1/projects/${enc(project)}/coverage-rules`;
  const create = useCallback(
    async (body: Record<string, unknown>) => {
      await api('POST', base, body);
      reload();
    },
    [base, reload],
  );
  const update = useCallback(
    async (key: string, body: Record<string, unknown>) => {
      await api('PUT', `${base}/${enc(key)}`, body);
      reload();
    },
    [base, reload],
  );
  const remove = useCallback(
    async (key: string) => {
      await api('DELETE', `${base}/${enc(key)}`);
      reload();
    },
    [base, reload],
  );
  return { create, update, remove };
}
