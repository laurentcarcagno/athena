import { useCallback, useEffect, useState } from 'react';
import { api, type TrackerDefinition } from '@athena/web-core';
import { readableOf } from './use-settings';
import {
  readFieldImpact,
  readFieldTypes,
  readFields,
  readSharedFields,
  readTrackerAdmins,
  type FieldImpactView,
  type SharedFieldView,
  type TrackerAdminView,
} from './tracker-fields-model';

/**
 * Les lectures et écritures de l'écran Paramètres du tracker (lot L63) et de la section Champs partagés du projet :
 * définition du tracker (`GET /v1/projects/:p/trackers/:t`), liste des trackers (compteur de tickets), types de
 * champ (`GET /v1/field-types`), administrateurs délégués (`GET …/admins`), aperçu d'impact de l'API
 * (`GET …/fields/:f/impact`, réservée à `athena-admin`), champs (`POST/PATCH/DELETE …/fields…`) et champs partagés
 * du projet (`GET/PUT/DELETE /v1/projects/:p/shared-fields…`).
 *
 * Toute écriture est précédée, côté interface, de l'aperçu d'impact rendu dans la fenêtre avant le bouton
 * « Valider » (règle de la phase J ; aperçu de l'API quand elle le permet, calculé côté client sinon — B-19, D-58).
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

/** Un tracker du projet, tel que `GET /v1/projects/:p/trackers` le rend (avec son compte de tickets). */
export interface TrackerRow {
  key: string;
  name: string;
  typeKey: string | null;
  artifacts: number;
  category: string | null;
}

const readTrackers = (raw: unknown): TrackerRow[] => {
  if (!Array.isArray(raw)) return [];
  const out: TrackerRow[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const key = typeof r['key'] === 'string' ? r['key'] : '';
    if (key === '') continue;
    out.push({
      key,
      name: typeof r['name'] === 'string' ? r['name'] : key,
      typeKey: typeof r['typeKey'] === 'string' ? r['typeKey'] : null,
      artifacts:
        typeof r['artifacts'] === 'number' && Number.isFinite(r['artifacts'])
          ? Math.max(0, r['artifacts'])
          : 0,
      category: typeof r['category'] === 'string' ? r['category'] : null,
    });
  }
  return out;
};

/** La définition du tracker (`GET /v1/projects/:p/trackers/:t`), avec ses champs lus défensivement. */
export function useTrackerDef(project: string, tracker: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(
    `/v1/projects/${enc(project)}/trackers/${enc(tracker)}`,
    (raw) => {
      const def = (raw ?? {}) as TrackerDefinition;
      return { ...def, fields: readFields(def.fields) };
    },
    run,
    on,
  );
  return { state, reload };
}

/** La liste des trackers du projet, avec le compte de tickets de chacun (`GET /v1/projects/:p/trackers`). */
export function useTrackers(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/trackers`, readTrackers, run, on);
  return { state, reload };
}

/** Les types de champ proposés (`GET /v1/field-types`) : natifs et fournis par les plugins. */
export function useFieldTypes(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/field-types', readFieldTypes, run, on);
  return { state, reload };
}

/** Les administrateurs délégués du tracker (`GET …/trackers/:t/admins`). */
export function useTrackerAdmins(project: string, tracker: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(
    `/v1/projects/${enc(project)}/trackers/${enc(tracker)}/admins`,
    readTrackerAdmins,
    run,
    on,
  );
  return { state, reload };
}

/**
 * L'aperçu d'impact de l'API pour un champ (`GET …/fields/:f/impact`, réservée à `athena-admin`) : lu quand
 * `on` (l'acteur est administrateur) ; sinon l'aperçu est calculé côté client (`clientImpactOf`, B-19).
 */
export function useFieldImpact(
  project: string,
  tracker: string,
  fieldKey: string | null,
  on = true,
) {
  const [run, reload] = useRunner();
  const enabled = fieldKey !== null && on;
  const path = `/v1/projects/${enc(project)}/trackers/${enc(tracker)}/fields/${enc(fieldKey ?? '')}/impact`;
  const state = useLoad(path, readFieldImpact, run, enabled);
  return { state, reload };
}

/** Les champs partagés du projet et de l'organisation (`GET /v1/projects/:p/shared-fields`). */
export function useSharedFields(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/shared-fields`, readSharedFields, run, on);
  return { state, reload };
}

/** Les écritures sur les champs du tracker ; chaque appel relit la définition. */
export function useFieldWrites(
  project: string,
  tracker: string,
  reload: () => void,
): {
  add: (body: Record<string, unknown>) => Promise<void>;
  update: (fieldKey: string, body: Record<string, unknown>) => Promise<void>;
  remove: (fieldKey: string, purge: boolean) => Promise<void>;
} {
  const base = `/v1/projects/${enc(project)}/trackers/${enc(tracker)}`;
  const add = useCallback(
    async (body: Record<string, unknown>) => {
      await api('POST', `${base}/fields`, body);
      reload();
    },
    [base, reload],
  );
  const update = useCallback(
    async (fieldKey: string, body: Record<string, unknown>) => {
      await api('PATCH', `${base}/fields/${enc(fieldKey)}`, body);
      reload();
    },
    [base, reload],
  );
  const remove = useCallback(
    async (fieldKey: string, purge: boolean) => {
      await api('DELETE', `${base}/fields/${enc(fieldKey)}${purge ? '?purge=true' : ''}`);
      reload();
    },
    [base, reload],
  );
  return { add, update, remove };
}

/** Les écritures sur la bibliothèque de champs partagés du projet ; chaque appel relit la liste. */
export function useSharedFieldWrites(
  project: string,
  reload: () => void,
): {
  put: (
    key: string,
    body: { label: string; type: string; config: Record<string, unknown> },
  ) => Promise<void>;
  remove: (key: string) => Promise<void>;
} {
  const base = `/v1/projects/${enc(project)}/shared-fields`;
  const put = useCallback(
    async (key: string, body: { label: string; type: string; config: Record<string, unknown> }) => {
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
  return { put, remove };
}

export type { FieldImpactView, SharedFieldView, TrackerAdminView };
