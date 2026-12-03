import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from '../settings/use-settings';
import {
  projectBodyOf,
  readCreatedProject,
  readCreationTemplates,
  readProjects,
  type CreatedProject,
  type CreationTemplate,
  type ProjectDraft,
  type ProjectRow,
} from './projects-model';

/**
 * Les lectures et l'écriture de l'écran Projets (L73) : `GET /v1/projects`, `GET /v1/project-templates`
 * (administrateur, lu seulement quand la fenêtre de création s'ouvre) et `POST /v1/projects`.
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const LOADING: Load<never> = { status: 'loading' };

/** `GET …` avec état chargement/erreur/prêt et rechargement. */
function useLoad<T>(path: string, read: (raw: unknown) => T, run: number, on = true): Load<T> {
  const [state, setState] = useState<Load<T>>(LOADING);
  useEffect(() => {
    if (!on) return;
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
  }, [path, run, on]); // `read` est une fonction pure, stable
  return state;
}

function useRunner(): [number, () => void] {
  const [run, setRun] = useState(0);
  return [run, useCallback(() => setRun((n) => n + 1), [])];
}

/** Les projets visibles (`GET /v1/projects`). */
export function useProjectList(): { state: Load<ProjectRow[]>; reload: () => void } {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/projects', readProjects, run);
  return { state, reload };
}

/** Les gabarits de projet (`GET /v1/project-templates`, administrateur) ; lus quand `on` passe à vrai. */
export function useCreationTemplates(on: boolean): {
  state: Load<CreationTemplate[]>;
  reload: () => void;
} {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/project-templates', readCreationTemplates, run, on);
  return { state, reload };
}

/** `POST /v1/projects` : crée le projet ; la liste est relue. */
export function useCreateProject(reload: () => void) {
  return useCallback(
    async (
      draft: ProjectDraft,
      existingKeys: ReadonlySet<string>,
      templates: readonly CreationTemplate[],
    ): Promise<CreatedProject> => {
      const body = projectBodyOf(draft, existingKeys, templates);
      if (body === null) throw new Error('Projet invalide');
      const raw = await api<unknown>('POST', '/v1/projects', body);
      reload();
      return readCreatedProject(raw, body);
    },
    [reload],
  );
}
