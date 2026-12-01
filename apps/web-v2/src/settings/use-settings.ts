import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '@athena/web-core';
import {
  accessListBodyOf,
  exportMembersBodyOf,
  markingBodyOf,
  memberBodyOf,
  readAccessLists,
  readExportControl,
  readMarking,
  readMembers,
  readUsers,
  type AccessListView,
  type ExportControl,
  type ExportControlView,
  type MarkingView,
  type MemberRole,
  type MemberView,
  type UserView,
} from './settings-model';

/**
 * Les lectures et écritures de l'écran Paramètres du projet (lot L62) : membres (`GET/PUT/DELETE …/members…`),
 * comptes de l'organisation (`GET /v1/users`), listes d'ayants droit (`GET/PUT/DELETE …/access-lists`),
 * contrôle export (`GET/PUT …/export-control`) et marquage d'un ticket (`PUT …/artifacts/{key}/marking`).
 *
 * L'écriture des membres renvoie la liste à jour (`Member_set` rend `members`), relue ici. Toute écriture est
 * précédée, côté interface, de l'aperçu d'impact calculé depuis les lectures (règle de la phase J, D-57, B-19).
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const LOADING: Load<never> = { status: 'loading' };

export const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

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

/** Les membres du projet (`GET /v1/projects/{project}/members`). */
export function useMembers(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/members`, readMembers, run, on);
  return { state, reload };
}

/** Les comptes connus de l'organisation (`GET /v1/users`), pour choisir une personne à ajouter. */
export function useUsers(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/users', readUsers, run, on);
  return { state, reload };
}

/** Les listes d'ayants droit du projet et de ses trackers (`GET …/access-lists`). */
export function useAccessLists(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/access-lists`, readAccessLists, run, on);
  return { state, reload };
}

/** Le contrôle export du projet (`GET …/export-control`) : ayants droit du marquage et tickets marqués. */
export function useExportControl(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/export-control`, readExportControl, run, on);
  return { state, reload };
}

/** Les écritures sur les membres du projet ; chaque appel relit la liste. */
export function useMemberWrites(project: string, reload: () => void) {
  const base = `/v1/projects/${enc(project)}/members`;
  const set = useCallback(
    async (subject: string, role: MemberRole): Promise<MemberView[]> => {
      const body = memberBodyOf(role);
      if (body === null) throw new Error('Rôle invalide');
      const raw = await api<unknown>('PUT', `${base}/${enc(subject)}`, body);
      reload();
      return readMembers(raw);
    },
    [base, reload],
  );
  const remove = useCallback(
    async (subject: string): Promise<void> => {
      await api('DELETE', `${base}/${enc(subject)}`);
      reload();
    },
    [base, reload],
  );
  return { set, remove };
}

/** Les écritures sur l'accès : listes d'ayants droit et contrôle export. */
export function useAccessWrites(
  project: string,
  onChanged: () => void,
): {
  setList: (tracker: string | null, members: readonly string[]) => Promise<void>;
  removeList: (tracker: string | null) => Promise<void>;
  setExportMembers: (members: readonly string[]) => Promise<void>;
} {
  const base = `/v1/projects/${enc(project)}`;
  const setList = useCallback(
    async (tracker: string | null, members: readonly string[]) => {
      const body = accessListBodyOf(tracker, members);
      if (body === null) throw new Error('Liste invalide');
      await api('PUT', `${base}/access-lists`, body);
      onChanged();
    },
    [base, onChanged],
  );
  const removeList = useCallback(
    async (tracker: string | null) => {
      const query = tracker === null ? '' : `?tracker=${enc(tracker)}`;
      await api('DELETE', `${base}/access-lists${query}`);
      onChanged();
    },
    [base, onChanged],
  );
  const setExportMembers = useCallback(
    async (members: readonly string[]) => {
      const body = exportMembersBodyOf(members);
      if (body === null) throw new Error('Liste invalide');
      await api('PUT', `${base}/export-control`, body);
      onChanged();
    },
    [base, onChanged],
  );
  return { setList, removeList, setExportMembers };
}

/**
 * Le marquage de contrôle export d'un ticket (`PUT /v1/projects/{project}/artifacts/{key}/marking`, réservé à
 * `athena-admin` et `athena-pm`, audité, sous verrou d'édition comme les autres écritures du ticket).
 */
export async function putMarking(
  project: string,
  key: string,
  value: ExportControl | null,
): Promise<MarkingView> {
  const body = markingBodyOf(value);
  if (body === null) throw new Error('Niveau de contrôle export invalide');
  const raw = await api<unknown>(
    'PUT',
    `/v1/projects/${enc(project)}/artifacts/${enc(key)}/marking`,
    body,
  );
  const view = readMarking(raw);
  if (view === null) throw new Error('Réponse illisible');
  return view;
}

export type { AccessListView, ExportControlView };
