import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from './use-settings';
import {
  readLifecycle,
  readMetaView,
  readTemplatePhases,
  type LifecycleView,
  type MetaPatch,
  type MetaView,
  type PhaseDatesDraft,
  type TemplatePhasesView,
} from './project-general-model';

/**
 * Les lectures et écritures du lot L75 : méta du projet (`GET/PATCH /v1/projects/:p/meta`), phases du gabarit
 * (`GET /v1/projects/:p/template`, `PUT …/template/phases/:phase`) et cycle de vie (`GET /v1/projects/:p/lifecycle`,
 * `POST …/lifecycle/transition`). Chaque écriture relit sa source.
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const LOADING: Load<never> = { status: 'loading' };

const enc = encodeURIComponent;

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

/** La méta du projet (`GET /v1/projects/:p/meta`). */
export function useMeta(project: string): { state: Load<MetaView>; reload: () => void } {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/meta`, readMetaView, run);
  return { state, reload };
}

/** `PATCH /v1/projects/:p/meta` : les seuls champs changés ; la méta est relue. */
export function useMetaWrite(project: string, reload: () => void) {
  return useCallback(
    async (patch: MetaPatch): Promise<void> => {
      await api('PATCH', `/v1/projects/${enc(project)}/meta`, patch);
      reload();
    },
    [project, reload],
  );
}

/** Les phases du gabarit du projet et leurs dates (`GET /v1/projects/:p/template`). */
export function useTemplatePhases(project: string): {
  state: Load<TemplatePhasesView>;
  reload: () => void;
} {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/template`, readTemplatePhases, run);
  return { state, reload };
}

/** `PUT /v1/projects/:p/template/phases/:phase` : les dates changées d'une phase ; les phases sont relues. */
export function usePhaseDatesWrite(project: string, reload: () => void) {
  return useCallback(
    async (phase: string, body: Partial<PhaseDatesDraft>): Promise<void> => {
      await api('PUT', `/v1/projects/${enc(project)}/template/phases/${enc(phase)}`, body);
      reload();
    },
    [project, reload],
  );
}

/** Le cycle de vie du projet (`GET /v1/projects/:p/lifecycle`) ; `null` si la réponse est illisible. */
export function useLifecycle(project: string): {
  state: Load<LifecycleView | null>;
  reload: () => void;
} {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/lifecycle`, readLifecycle, run);
  return { state, reload };
}

/** `POST /v1/projects/:p/lifecycle/transition` ; le cycle de vie est relu. */
export function useLifecycleTransition(project: string, reload: () => void) {
  return useCallback(
    async (body: { to: string; reason: string }): Promise<void> => {
      await api('POST', `/v1/projects/${enc(project)}/lifecycle/transition`, body);
      reload();
    },
    [project, reload],
  );
}
