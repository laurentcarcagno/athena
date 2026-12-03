import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '@athena/web-core';
import {
  readPreview,
  readTemplateList,
  readTemplateOne,
  readDefaults,
  type Template,
  type TemplateDefault,
  type TemplateInput,
  type TemplatePreview,
  type TemplateType,
} from './admin-model';
import { readTemplateCatalog, type CatalogKind } from './template-editor-model';

/**
 * Les lectures et écritures de l'administration des gabarits de tableaux de bord (L40) : la liste des gabarits
 * et les défauts (`GET /v1/dashboard-templates`), les écritures (`POST`, `DELETE …/:key`, `POST …/:key/duplicate`,
 * `PUT …/:key/hidden`, `PUT/DELETE …/defaults/:type/:role`) et l'aperçu (`POST …/:key/preview`). Réservé à
 * l'administrateur : la route le garantit, un refus reste un état d'erreur nommé.
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const LOADING: Load<never> = { status: 'loading' };

export const messageOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

const BASE = '/v1/dashboard-templates';

/** La liste des gabarits (livrés puis d'organisation) et les défauts par type × rôle. */
export function useTemplates(): {
  state: Load<{ templates: Template[]; defaults: TemplateDefault[] }>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] =
    useState<Load<{ templates: Template[]; defaults: TemplateDefault[] }>>(LOADING);
  useEffect(() => {
    let live = true;
    setState(LOADING);
    api<unknown>('GET', BASE)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: readTemplateList(raw) });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: messageOf(error) });
      });
    return () => {
      live = false;
    };
  }, [run]);
  return { state, reload: useCallback(() => setRun((n) => n + 1), []) };
}

/** Les écritures de l'administration des gabarits. Chaque appel relit la liste (les défauts suivent). */
export function useTemplateWrites(reload: () => void) {
  const create = useCallback(
    async (input: TemplateInput): Promise<Template> => {
      const made = await api<unknown>('POST', BASE, input);
      reload();
      const t = readTemplateOne(made);
      if (!t) throw new Error('Réponse illisible');
      return t;
    },
    [reload],
  );

  const duplicate = useCallback(
    async (key: string, name?: string): Promise<Template> => {
      const made = await api<unknown>('POST', `${BASE}/${encodeURIComponent(key)}/duplicate`, {
        ...(name === undefined ? {} : { name }),
      });
      reload();
      const t = readTemplateOne(made);
      if (!t) throw new Error('Réponse illisible');
      return t;
    },
    [reload],
  );

  const remove = useCallback(
    async (key: string): Promise<void> => {
      await api<void>('DELETE', `${BASE}/${encodeURIComponent(key)}`);
      reload();
    },
    [reload],
  );

  /** Masque ou réaffiche un gabarit livré (les gabarits d'organisation se suppriment). */
  const setHidden = useCallback(
    async (key: string, hidden: boolean): Promise<Template> => {
      const updated = await api<unknown>('PUT', `${BASE}/${encodeURIComponent(key)}/hidden`, {
        hidden,
      });
      reload();
      const t = readTemplateOne(updated);
      if (!t) throw new Error('Réponse illisible');
      return t;
    },
    [reload],
  );

  /** Désigne le gabarit par défaut d'un type et d'un rôle (P5). */
  const setDefault = useCallback(
    async (type: TemplateType, role: string, templateKey: string): Promise<TemplateDefault[]> => {
      const raw = await api<unknown>(
        'PUT',
        `${BASE}/defaults/${encodeURIComponent(type)}/${encodeURIComponent(role)}`,
        {
          template: templateKey,
        },
      );
      reload();
      return readDefaults(raw);
    },
    [reload],
  );

  /** Enregistre un gabarit d'organisation modifié (L82, `PUT …/:key`) ; les livrés se dupliquent d'abord. */
  const update = useCallback(
    async (key: string, input: TemplateInput): Promise<Template> => {
      const raw = await api<unknown>('PUT', `${BASE}/${encodeURIComponent(key)}`, input);
      reload();
      const t = readTemplateOne(raw);
      if (!t) throw new Error('Réponse illisible');
      return t;
    },
    [reload],
  );

  const clearDefault = useCallback(
    async (type: TemplateType, role: string): Promise<void> => {
      await api<void>(
        'DELETE',
        `${BASE}/defaults/${encodeURIComponent(type)}/${encodeURIComponent(role)}`,
      );
      reload();
    },
    [reload],
  );

  return { create, duplicate, remove, setHidden, setDefault, clearDefault, update };
}

/** Un gabarit lu à part (L82, `GET …/:key`) pour l'éditeur ; `key` nul : aucune lecture. */
export function useTemplateOne(key: string | null): {
  state: Load<Template> | null;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<Load<Template> | null>(null);
  useEffect(() => {
    if (key === null) {
      setState(null);
      return undefined;
    }
    let live = true;
    setState(LOADING);
    api<unknown>('GET', `${BASE}/${encodeURIComponent(key)}`)
      .then((raw) => {
        const t = readTemplateOne(raw);
        if (live)
          setState(
            t ? { status: 'ready', value: t } : { status: 'error', message: 'Réponse illisible' },
          );
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: messageOf(error) });
      });
    return () => {
      live = false;
    };
  }, [key, run]);
  return { state, reload: useCallback(() => setRun((n) => n + 1), []) };
}

/**
 * Les cartes posables dans un gabarit de ce type pour ces rôles (L82, `GET …/catalog?type=&roles=`) : les genres permis à
 * chacun des rôles. Relu quand les rôles changent ; `null` tant que la lecture n'a pas répondu (ou sans rôle, ou en panne).
 */
export function useTemplateCatalog(
  type: TemplateType | null,
  roles: readonly string[],
): CatalogKind[] | null {
  const [kinds, setKinds] = useState<CatalogKind[] | null>(null);
  const list = roles.join(',');
  useEffect(() => {
    if (type === null || list === '') {
      setKinds(null);
      return undefined;
    }
    let live = true;
    setKinds(null);
    api<unknown>(
      'GET',
      `${BASE}/catalog?type=${encodeURIComponent(type)}&roles=${encodeURIComponent(list)}`,
    ).then(
      (raw) => {
        if (live) setKinds(readTemplateCatalog(raw));
      },
      () => {
        if (live) setKinds(null);
      },
    );
    return () => {
      live = false;
    };
  }, [type, list]);
  return kinds;
}

/** L'aperçu d'un gabarit (`POST …/:key/preview`), relancé quand la cible change ; `null` tant qu'aucun gabarit n'est choisi. */
export function useTemplatePreview(
  key: string | null,
  target: { project?: string; portfolio?: string },
): { state: Load<TemplatePreview>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<Load<TemplatePreview>>(LOADING);
  const body = JSON.stringify(target);
  useEffect(() => {
    if (key === null) {
      setState(LOADING);
      return undefined;
    }
    let live = true;
    setState(LOADING);
    api<unknown>('POST', `${BASE}/${encodeURIComponent(key)}/preview`, target)
      .then((raw) => {
        if (!live) return;
        const preview = readPreview(raw);
        setState(
          preview === null
            ? { status: 'error', message: 'Réponse illisible' }
            : { status: 'ready', value: preview },
        );
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: messageOf(error) });
      });
    return () => {
      live = false;
    };
  }, [key, body, run]);
  return { state, reload: useCallback(() => setRun((n) => n + 1), []) };
}

/** Les portefeuilles visibles de l'administrateur (`GET /v1/me/dashboard/portfolios`), cible de l'aperçu. */
export function usePortfolios(enabled: boolean): {
  state: Load<Array<{ key: string; name: string; projects: string[] }>>;
  reload: () => void;
} {
  const [run, setRun] = useState(0);
  const [state, setState] =
    useState<Load<Array<{ key: string; name: string; projects: string[] }>>>(LOADING);
  useEffect(() => {
    if (!enabled) {
      setState(LOADING);
      return undefined;
    }
    let live = true;
    setState(LOADING);
    api<unknown>('GET', '/v1/me/dashboard/portfolios')
      .then((raw) => {
        if (!live || !raw || typeof raw !== 'object') return;
        const list = (raw as Record<string, unknown>)['portfolios'];
        if (!Array.isArray(list)) return;
        const out = list
          .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
          .map((p) => ({
            key: typeof p['key'] === 'string' ? p['key'] : '',
            name: typeof p['name'] === 'string' ? p['name'] : '',
            projects: Array.isArray(p['projects'])
              ? p['projects'].filter((x): x is string => typeof x === 'string')
              : [],
          }))
          .filter((p) => p.key !== '');
        setState({ status: 'ready', value: out });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: messageOf(error) });
      });
    return () => {
      live = false;
    };
  }, [enabled, run]);
  return { state, reload: useCallback(() => setRun((n) => n + 1), []) };
}
