import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from './use-settings';
import {
  addCodeRepoBodyOf,
  readCodeRepos,
  readHook,
  readMigrateKeysResult,
  readRebuildResult,
  type CodeRepoDraft,
  type CodeRepoView,
  type HookKind,
  type HookView,
  type MigrateKeysResultView,
  type RebuildResultView,
} from './l66-model';

/**
 * Les lectures et écritures de la section Intégrations de `/p/:p/parametres/integrations` (lot L66, phase J) :
 * dépôts (`GET/POST …/code-repos`), branchement GitLab (`POST …/integrations/gitlab`), source d'historique
 * (`POST …/integrations/history`), reconstruction depuis Git (`POST …/rebuild`) et migration des clés
 * (`POST …/history/migrate-keys`). Toutes les écritures sont réservées au rôle `athena-admin` côté serveur.
 *
 * Règle de la phase J : chaque écriture est précédée, côté interface, de l'aperçu d'impact rendu dans la fenêtre
 * avant le bouton « Valider » (calculé côté client depuis les lectures, B-19/B-22).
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
// Dépôts de code reliés

/** Les dépôts reliés du projet (`GET /v1/projects/:p/code-repos`). */
export function useCodeRepos(project: string, on = true) {
  const [run, reload] = useRunner();
  const state = useLoad(`/v1/projects/${enc(project)}/code-repos`, readCodeRepos, run, on);
  return { state, reload };
}

// ————————————————————————————————————————————————————————————————————————————
// Écritures (réservées à `athena-admin` côté serveur)

/** Les écritures de la section Intégrations. */
export function useIntegrationWrites(project: string, reloadRepos: () => void) {
  const base = `/v1/projects/${enc(project)}`;

  /** `POST …/code-repos` : relie un dépôt ; chaque appel relit la liste. */
  const addRepo = useCallback(
    async (draft: CodeRepoDraft): Promise<CodeRepoView> => {
      const body = addCodeRepoBodyOf(draft);
      if (body === null) throw new Error('Dépôt invalide');
      const raw = await api<unknown>('POST', `${base}/code-repos`, body);
      reloadRepos();
      const list = readCodeRepos([raw]);
      return list[0] ?? body;
    },
    [base, reloadRepos],
  );

  /** `POST …/integrations/gitlab` : crée ou fait tourner le secret du webhook GitLab, affiché une seule fois. */
  const connectGitlab = useCallback(async (): Promise<HookView> => {
    const raw = await api<unknown>('POST', `${base}/integrations/gitlab`);
    const hook = readHook(raw);
    if (hook === null) throw new Error('Réponse illisible');
    return hook;
  }, [base]);

  /** `POST …/integrations/history` : crée ou fait tourner le secret du webhook de la source d'historique. */
  const connectHistory = useCallback(async (): Promise<HookView> => {
    const raw = await api<unknown>('POST', `${base}/integrations/history`);
    const hook = readHook(raw);
    if (hook === null) throw new Error('Réponse illisible');
    return hook;
  }, [base]);

  /** `POST …/rebuild` : reconstruit le projet (vide) depuis le dépôt d'historique Git. */
  const rebuild = useCallback(async (): Promise<RebuildResultView> => {
    const raw = await api<unknown>('POST', `${base}/rebuild`);
    const result = readRebuildResult(raw);
    if (result === null) throw new Error('Réponse illisible');
    return result;
  }, [base]);

  /** `POST …/history/migrate-keys` : renomme dans l'historique les fichiers à l'ancien format de clé. */
  const migrateKeys = useCallback(async (): Promise<MigrateKeysResultView> => {
    const raw = await api<unknown>('POST', `${base}/history/migrate-keys`);
    const result = readMigrateKeysResult(raw);
    if (result === null) throw new Error('Réponse illisible');
    return result;
  }, [base]);

  const connect = useCallback(
    (kind: HookKind): Promise<HookView> => (kind === 'gitlab' ? connectGitlab() : connectHistory()),
    [connectGitlab, connectHistory],
  );

  return { addRepo, connect, connectGitlab, connectHistory, rebuild, migrateKeys };
}
