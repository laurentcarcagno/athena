import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '@athena/web-core';
import type { Pin, ProjectData, TrackerRow } from './rail-model';
import type { ProjectModule } from './routes';

/**
 * Ce que la coque lit pour composer le rail : les favoris et récents de la personne (`Pin_list`), puis, dans un projet, ses modules
 * (`ProjectOverview_modules`) et ses trackers (`Core_listTrackers`). Chaque lecture a trois issues, que le rail montre :
 * chargement, prêt, panne (avec « Réessayer »). Un refus du rôle (403) n'est pas une panne : la personne n'a simplement pas ces données.
 */
export type Loaded<T> =
  | { status: 'loading' }
  | { status: 'error' }
  /** Le serveur ne connaît pas ce projet (404) : ce n'est pas une panne, « Réessayer » n'y changerait rien. */
  | { status: 'notFound' }
  | { status: 'ready'; value: T };

const PROJECT_MODULES: readonly ProjectModule[] = [
  'overview',
  'trackers',
  'planning',
  'traceability',
  'conformity',
  'documents',
  'code',
  'activity',
  'members',
];
const isProjectModule = (value: unknown): value is ProjectModule =>
  typeof value === 'string' && (PROJECT_MODULES as readonly string[]).includes(value);

const isRefusal = (error: unknown): boolean => error instanceof ApiError && error.status === 403;
const isMissing = (error: unknown): boolean => error instanceof ApiError && error.status === 404;

/** Lit `GET /v1/me/pins` ; une réponse qui n'a pas la forme attendue vaut « aucun favori ». */
export function readPins(raw: unknown): { favorites: Pin[]; recents: Pin[] } {
  const list = (value: unknown): Pin[] =>
    Array.isArray(value)
      ? value.filter(
          (p): p is Pin =>
            !!p &&
            typeof p === 'object' &&
            typeof (p as Pin).id === 'string' &&
            typeof (p as Pin).project === 'string' &&
            typeof (p as Pin).ref === 'string' &&
            typeof (p as Pin).label === 'string' &&
            ['project', 'tracker', 'view', 'item'].includes((p as Pin).kind),
        )
      : [];
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { favorites: list(o['favorites']), recents: list(o['recents']) };
}

/** Lit `GET /v1/projects/:p/modules` ; `null` si la réponse n'a pas la forme attendue. */
export function readModules(raw: unknown): ReadonlySet<ProjectModule> | null {
  const list = (raw as { modules?: unknown } | null)?.modules;
  return Array.isArray(list) ? new Set(list.filter(isProjectModule)) : null;
}

/** Lit `GET /v1/projects/:p/trackers` : clé, nom et catégorie ; une ligne sans clé ni nom est écartée. */
export function readTrackers(raw: unknown): TrackerRow[] | null {
  if (!Array.isArray(raw)) return null;
  const rows: TrackerRow[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (r && typeof r['key'] === 'string' && typeof r['name'] === 'string')
      rows.push({
        key: r['key'],
        name: r['name'],
        category: typeof r['category'] === 'string' ? r['category'] : null,
      });
  }
  return rows;
}

const NO_PINS = { favorites: [] as Pin[], recents: [] as Pin[] };

/**
 * Favoris et récents. `enabled: false` (rôle sans accès, `finance` seul, B-04) : aucun appel, aucun favori. Un refus (403, B-05 : un
 * directeur lit mais n'écrit pas) ou une réponse illisible vaut « aucun favori » : le rail n'est pas bloqué par ces listes.
 */
export function usePins(enabled: boolean): { favorites: Pin[]; recents: Pin[] } {
  const [pins, setPins] = useState(NO_PINS);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    api<unknown>('GET', '/v1/me/pins').then(
      (raw) => {
        if (live) setPins(readPins(raw));
      },
      () => {
        if (live) setPins(NO_PINS);
      },
    );
    return () => {
      live = false;
    };
  }, [enabled]);
  return pins;
}

/**
 * Modules et trackers du projet de l'adresse. Chargés quand la clé change ; `reload` relance (bouton « Réessayer » du rail).
 * `project` absent : rien à charger. Un 404 des modules dit que le projet n'existe pas (ou que la personne n'y a pas accès) :
 * « Projet introuvable », pas une panne. Toute autre panne ou un refus des modules est une erreur : sans eux le rail du projet ne peut pas
 * dire quelles entrées montrer. Les trackers sont facultatifs : sans eux, le rail montre ses entrées et pas la liste des trackers.
 */
export function useProjectData(project: string | undefined): {
  state: Loaded<ProjectData> | null;
  reload: () => void;
} {
  const [state, setState] = useState<Loaded<ProjectData> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!project) {
      setState(null);
      return undefined;
    }
    let live = true;
    setState({ status: 'loading' });
    const key = encodeURIComponent(project);
    Promise.all([
      api<unknown>('GET', `/v1/projects/${key}/modules`),
      api<unknown>('GET', `/v1/projects/${key}/trackers`).catch((error: unknown) => {
        if (isRefusal(error)) return [];
        throw error;
      }),
    ]).then(
      ([rawModules, rawTrackers]) => {
        if (!live) return;
        const modules = readModules(rawModules);
        const trackers = readTrackers(rawTrackers);
        setState(
          modules && trackers
            ? { status: 'ready', value: { project, modules, trackers } }
            : { status: 'error' },
        );
      },
      (error: unknown) => {
        if (live) setState({ status: isMissing(error) ? 'notFound' : 'error' });
      },
    );
    return () => {
      live = false;
    };
  }, [project, attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, reload };
}

/**
 * Les boards configurés du projet (`GET /v1/projects/:p/boards`), pour le sélecteur du fil d'Ariane de
 * `/p/:p/board/:board`. Lus seulement quand le sélecteur peut servir (`enabled`) ; une panne ou un refus vaut
 * « pas de sélecteur » : le fil reste lisible sans lui.
 */
export function useBoardList(
  project: string | undefined,
  enabled: boolean,
): { key: string; name: string }[] | null {
  const [boards, setBoards] = useState<{ key: string; name: string }[] | null>(null);
  useEffect(() => {
    if (!enabled || !project) return undefined;
    let live = true;
    api<unknown>('GET', `/v1/projects/${encodeURIComponent(project)}/boards`).then(
      (raw) => {
        if (!live) return;
        setBoards(
          Array.isArray(raw)
            ? raw.flatMap((row) => {
                const r = row as Record<string, unknown> | null;
                return r &&
                  typeof r['key'] === 'string' &&
                  r['key'] !== '' &&
                  typeof r['name'] === 'string'
                  ? [{ key: r['key'], name: r['name'] }]
                  : [];
              })
            : [],
        );
      },
      () => {
        if (live) setBoards(null);
      },
    );
    return () => {
      live = false;
    };
  }, [project, enabled]);
  return enabled ? boards : null;
}

/** Lit `GET /v1/projects` : clé et nom ; une ligne sans clé est écartée. */
export function readProjects(raw: unknown): { key: string; name: string }[] | null {
  if (!Array.isArray(raw)) return null;
  const rows: { key: string; name: string }[] = [];
  for (const row of raw as Record<string, unknown>[]) {
    if (row && typeof row['key'] === 'string' && row['key'] !== '')
      rows.push({
        key: row['key'],
        name: typeof row['name'] === 'string' && row['name'] !== '' ? row['name'] : row['key'],
      });
  }
  return rows;
}

/**
 * Les projets visibles, pour le sélecteur du fil d'Ariane. Lus une fois, quand le sélecteur peut servir (`enabled`) ; une panne ou un
 * refus vaut « pas de sélecteur » : le fil reste lisible sans lui, aucun avis de panne pour une aide à la navigation.
 */
export function useProjectList(enabled: boolean): { key: string; name: string }[] | null {
  const [projects, setProjects] = useState<{ key: string; name: string }[] | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    api<unknown>('GET', '/v1/projects').then(
      (raw) => {
        if (live) setProjects(readProjects(raw));
      },
      () => {
        if (live) setProjects(null);
      },
    );
    return () => {
      live = false;
    };
  }, [enabled]);
  return enabled ? projects : null;
}
