import { useCallback } from 'react';
import { ApiError, api, errorMessage } from '@athena/web-core';
import {
  precedesBodyOf,
  readApplyResult,
  type ApplyResult,
  type TaskChange,
} from './gantt-edit-model';

const enc = encodeURIComponent;

/** Le message lisible d'une erreur d'écriture : le détail du serveur (422 cycle, 423 verrou), sinon le message. */
export const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.status === 423 && error.lock
      ? `${error.message} (${error.lock.holderName ?? error.lock.holder})`
      : error.readable
    : errorMessage(error);

/**
 * Les écritures d'édition du Gantt (lot L45) : `Planning_editTask` (glisser, étirer, clavier — le serveur
 * replanifie les successeurs sous le même lot), `Planning_apply` (replanification en un commit, après un
 * lien), `Planning_setLag` (décalage d'un lien, action « Lier à… »), plus la création et le retrait du lien
 * « précède » lui-même (`Core_link` / `Core_unlink`). Chaque appel rend le résultat du lot ou lève une
 * erreur lisible (422 cycle de dépendances, 423 verrou) ; l'appelant recharge le planning et annonce.
 */
export function useGanttEdit(project: string) {
  const base = `/v1/projects/${enc(project)}`;

  /** `PATCH …/schedule/tasks/:key` : début, fin ou durée (exactement un champ) + replanification sous le même lot. */
  const editTask = useCallback(
    async (key: string, change: TaskChange): Promise<ApplyResult> => {
      const raw = await api<unknown>('PATCH', `${base}/schedule/tasks/${enc(key)}`, change);
      return readApplyResult(raw) ?? { moved: 0, keys: [], batch: null };
    },
    [base],
  );

  /** `POST …/schedule/apply` : écrit les dates calculées des tickets qui bougent, en un seul commit. */
  const apply = useCallback(async (): Promise<ApplyResult> => {
    const raw = await api<unknown>('POST', `${base}/schedule/apply`);
    return readApplyResult(raw) ?? { moved: 0, keys: [], batch: null };
  }, [base]);

  /** `PATCH …/schedule/links/:id` : décalage d'un lien « précède » en jours ouvrés, puis replanification. */
  const setLag = useCallback(
    async (id: string, lagDays: number): Promise<ApplyResult> => {
      const raw = await api<unknown>('PATCH', `${base}/schedule/links/${enc(id)}`, { lagDays });
      return readApplyResult(raw) ?? { moved: 0, keys: [], batch: null };
    },
    [base],
  );

  /** `POST …/artifacts/:from/links` : crée le lien « précède » `from` → `to` (422 si cycle). Renvoie l'id du lien. */
  const createLink = useCallback(
    async (from: string, to: string, lagDays: number): Promise<string> => {
      const raw = await api<unknown>(
        'POST',
        `${base}/artifacts/${enc(from)}/links`,
        precedesBodyOf(to, lagDays),
      );
      const id = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)['id'] : null;
      return typeof id === 'string' ? id : '';
    },
    [base],
  );

  /** `DELETE …/links/:id` : retire un lien (sans confirmation : il se recrée d'un geste, « Lier à… »). */
  const removeLink = useCallback(
    async (id: string): Promise<void> => {
      await api<unknown>('DELETE', `${base}/links/${enc(id)}`);
    },
    [base],
  );

  return { editTask, apply, setLag, createLink, removeLink };
}
