import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from './use-settings';
import {
  readTrackerTemplateChoices,
  readTrackerTypeChoices,
  type TrackerBody,
  type TrackerTemplateChoice,
  type TrackerTypeChoice,
} from './tracker-create-model';

/**
 * Les lectures et l'écriture de « Créer un tracker » (L74) : gabarits de tracker (`GET /v1/tracker-templates`) et
 * types de tracker (`GET /v1/tracker-types`), lus à l'ouverture de la fenêtre, puis `POST /v1/projects/:p/trackers`.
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

/** Les gabarits de tracker (`GET /v1/tracker-templates`), lus quand `on` passe à vrai. */
export function useTrackerTemplateChoices(on: boolean): {
  state: Load<TrackerTemplateChoice[]>;
  reload: () => void;
} {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/tracker-templates', readTrackerTemplateChoices, run, on);
  return { state, reload };
}

/** Les types de tracker (`GET /v1/tracker-types`), lus quand `on` passe à vrai. */
export function useTrackerTypeChoices(on: boolean): {
  state: Load<TrackerTypeChoice[]>;
  reload: () => void;
} {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/tracker-types', readTrackerTypeChoices, run, on);
  return { state, reload };
}

/** `POST /v1/projects/:p/trackers` : crée le tracker ; `reload` relit la liste (et le rail). */
export function useCreateTracker(project: string, reload: () => void) {
  return useCallback(
    async (body: TrackerBody): Promise<string> => {
      const raw = await api<unknown>('POST', `/v1/projects/${enc(project)}/trackers`, body);
      reload();
      if (raw && typeof raw === 'object' && typeof (raw as { key?: unknown }).key === 'string')
        return (raw as { key: string }).key;
      return body.key;
    },
    [project, reload],
  );
}
