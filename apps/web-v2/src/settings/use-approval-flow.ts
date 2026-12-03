import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from './use-settings';
import { readFlow, type FlowBody, type FlowView } from './approval-flow-model';

/**
 * Le circuit d'approbation d'un tracker (lot L77) : `GET /v1/projects/:p/trackers/:t/approval-flow` et son
 * remplacement (`PUT`), qui rend le circuit enregistré.
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const enc = encodeURIComponent;

export function useApprovalFlow(
  project: string,
  tracker: string,
): {
  state: Load<FlowView>;
  reload: () => void;
  save: (body: FlowBody) => Promise<void>;
} {
  const path = `/v1/projects/${enc(project)}/trackers/${enc(tracker)}/approval-flow`;
  const [state, setState] = useState<Load<FlowView>>({ status: 'loading' });
  const [run, setRun] = useState(0);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', path)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: readFlow(raw) });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: readableOf(error) });
      });
    return () => {
      live = false;
    };
  }, [path, run]);
  const save = useCallback(
    async (body: FlowBody): Promise<void> => {
      const saved = await api<unknown>('PUT', path, body);
      setState({ status: 'ready', value: readFlow(saved) });
    },
    [path],
  );
  return { state, reload, save };
}
