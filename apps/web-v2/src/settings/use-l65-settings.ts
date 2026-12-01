import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from './use-settings';
import {
  baselineBodyOf,
  boardBodyOf,
  decisionBodyOf,
  readApprovals,
  readBaselineDiff,
  readBaselineExport,
  readBaselines,
  readBoards,
  readRuleRuns,
  readRules,
  requiredBodyOf,
  ruleBodyOf,
  type ApprovalObjectView,
  type BaselineDiffView,
  type BaselineView,
  type BoardDraft,
  type BoardRow,
  type RuleDraft,
  type RuleRunView,
  type RuleView,
} from './l65-model';

/**
 * Les lectures et écritures des quatre sections livrées en L65 sur `/p/:p/parametres/:s` : boards
 * (`GET/POST …/boards`), automatisations (`GET/POST …/automations`, `POST /v1/automations/:id/:state`,
 * `GET /v1/automations/:id/runs`), baselines (`GET/POST …/baselines`, `GET …/baselines-diff[/export]`) et
 * approbations (`GET …/approvals`, `PUT …/required`, `POST …/decision`).
 *
 * Règle de la phase J : chaque écriture est précédée, côté interface, de l'aperçu d'impact rendu dans la fenêtre
 * avant le bouton « Valider » (calculé côté client depuis les lectures, B-19/B-21).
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

// ————————————————————————————————————————————————————————————————————————————
// Boards

/** Les boards configurés du projet (`GET /v1/projects/:p/boards`). */
export function useBoards(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/boards`, readBoards, run, on);
  return { state, reload };
}

/** `POST …/boards` : crée un board ; chaque appel relit la liste. */
export function useBoardWrites(project: string, reload: () => void) {
  const base = `/v1/projects/${enc(project)}/boards`;
  const create = useCallback(
    async (draft: BoardDraft): Promise<string> => {
      const body = boardBodyOf(draft);
      if (body === null) throw new Error('Board invalide');
      const raw = await api<unknown>('POST', base, body);
      reload();
      if (raw && typeof raw === 'object' && typeof (raw as { key?: unknown }).key === 'string')
        return (raw as { key: string }).key;
      return body.key;
    },
    [base, reload],
  );
  return { create };
}

// ————————————————————————————————————————————————————————————————————————————
// Automatisations

/** Les règles du projet (`GET …/automations`). */
export function useRules(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/automations`, readRules, run, on);
  return { state, reload };
}

/** Les écritures sur les règles : création (`POST …/automations`) et activation (`POST /v1/automations/:id/:state`). */
export function useRuleWrites(project: string, reload: () => void) {
  const base = `/v1/projects/${enc(project)}/automations`;
  const create = useCallback(
    async (draft: RuleDraft): Promise<string> => {
      const body = ruleBodyOf(draft);
      if (body === null) throw new Error('Règle invalide');
      const raw = await api<unknown>('POST', base, body);
      reload();
      if (raw && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'string')
        return (raw as { id: string }).id;
      return '';
    },
    [base, reload],
  );
  const toggle = useCallback(
    async (ruleId: string, enable: boolean): Promise<void> => {
      await api('POST', `/v1/automations/${enc(ruleId)}/${enable ? 'enable' : 'disable'}`);
      reload();
    },
    [reload],
  );
  return { create, toggle };
}

/** Les exécutions d'une règle (`GET /v1/automations/:id/runs`), chargées à la demande. */
export function useRuleRuns(ruleId: string | null) {
  const [state, setState] = useState<Load<RuleRunView[]>>(LOADING);
  useEffect(() => {
    if (ruleId === null) return;
    let live = true;
    setState(LOADING);
    api<unknown>('GET', `/v1/automations/${enc(ruleId)}/runs`)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: readRuleRuns(raw) });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: readableOf(error) });
      });
    return () => {
      live = false;
    };
  }, [ruleId]);
  return state;
}

// ————————————————————————————————————————————————————————————————————————————
// Baselines

/** Les baselines du projet (`GET …/baselines`). */
export function useBaselines(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/baselines`, readBaselines, run, on);
  return { state, reload };
}

/** `POST …/baselines` : fige une baseline ; chaque appel relit la liste. */
export function useBaselineWrites(project: string, reload: () => void) {
  const base = `/v1/projects/${enc(project)}/baselines`;
  const create = useCallback(
    async (name: string): Promise<BaselineView> => {
      const body = baselineBodyOf(name);
      if (body === null) throw new Error('Nom invalide');
      const raw = await api<unknown>('POST', base, body);
      reload();
      const list = readBaselines([raw]);
      return (
        list[0] ?? {
          name: body.name,
          gitTag: '',
          gitSha: '',
          docShas: {},
          createdBy: '',
          createdAt: '',
        }
      );
    },
    [base, reload],
  );
  return { create };
}

/** `GET …/baselines-diff?from=&to=` : la comparaison de deux baselines, chargée à la demande. */
export async function fetchBaselineDiff(
  project: string,
  from: string,
  to: string,
): Promise<BaselineDiffView> {
  const raw = await api<unknown>(
    'GET',
    `/v1/projects/${enc(project)}/baselines-diff?from=${enc(from)}&to=${enc(to)}`,
  );
  const diff = readBaselineDiff(raw);
  if (diff === null) throw new Error('Réponse illisible');
  return diff;
}

/** `GET …/baselines-diff/export?from=&to=` : la comparaison en CSV marqué, téléchargée. */
export async function fetchBaselineExport(
  project: string,
  from: string,
  to: string,
): Promise<{ filename: string; csv: string }> {
  const raw = await api<unknown>(
    'GET',
    `/v1/projects/${enc(project)}/baselines-diff/export?from=${enc(from)}&to=${enc(to)}`,
  );
  const out = readBaselineExport(raw);
  if (out === null) throw new Error('Réponse illisible');
  return out;
}

// ————————————————————————————————————————————————————————————————————————————
// Approbations

/** Les objets approuvables du projet (`GET …/approvals`). */
export function useApprovals(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/approvals`, readApprovals, run, on);
  return { state, reload };
}

/** Les écritures sur les approbations : exigence (`PUT …/required`) et décision (`POST …/decision`). */
export function useApprovalWrites(project: string, reload: () => void) {
  const base = `/v1/projects/${enc(project)}/approvals`;
  const setRequired = useCallback(
    async (type: string, ref: string, required: boolean): Promise<void> => {
      await api('PUT', `${base}/${enc(type)}/${enc(ref)}/required`, requiredBodyOf(required));
      reload();
    },
    [base, reload],
  );
  const decide = useCallback(
    async (
      type: string,
      ref: string,
      decision: 'approved' | 'rejected',
      comment: string,
    ): Promise<ApprovalObjectView | null> => {
      const body = decisionBodyOf(decision, comment);
      if (body === null) throw new Error('Décision invalide');
      const raw = await api<unknown>('POST', `${base}/${enc(type)}/${enc(ref)}/decision`, body);
      reload();
      const list = readApprovals([raw]);
      return list[0] ?? null;
    },
    [base, reload],
  );
  return { setRequired, decide };
}

export type { BoardRow, RuleView };
