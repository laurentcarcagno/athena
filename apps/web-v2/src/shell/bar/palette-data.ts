import { useEffect, useRef, useState } from 'react';
import {
  ApiError,
  api,
  type Artifact,
  type SearchResult,
  type TrackerDefinition,
} from '@athena/web-core';
import { readProjects } from '../data';
import { ticketQuery, type TicketHit, type TransitionChoice } from './palette-model';

/**
 * Ce que la palette lit sur le serveur : les tickets de la saisie (`GET /v1/search`, tous les projets que la personne peut lire), les
 * projets visibles et, pour le ticket du dessus, les transitions qu'elle peut faire. Rien n'est lu palette fermée.
 */

/** Attente après la dernière frappe : une clé tapée d'un trait ne lance qu'une recherche. */
export const SEARCH_DELAY_MS = 150;
/** Nombre de tickets demandés : la palette n'est pas la page de recherche, elle la ramène à la clé qu'on cherche. */
export const SEARCH_LIMIT = 12;

export interface TicketSearch {
  hits: readonly TicketHit[];
  /** La réponse à la saisie du moment n'est pas encore là (attente de la frappe comprise). */
  busy: boolean;
  /** La dernière recherche a échoué ; les tickets déjà là restent affichés. */
  failed: boolean;
}

const NO_HITS: readonly TicketHit[] = [];

/**
 * Le refus qui vise un titre en lecture restreinte (422, « Champ non accessible : title »). Un autre 422 (requête trop longue,
 * `LIMITS.maxLength`) n'a rien à voir avec les titres : il est une panne, la recherche par titre n'est pas coupée pour la session.
 */
export const refusesTitles = (error: unknown): boolean =>
  error instanceof ApiError &&
  error.status === 422 &&
  [error.message, error.code, ...error.details].some((text) => /\btitle\b/i.test(text));

/**
 * Les tickets que la saisie cherche. Une réponse qui arrive après une saisie plus récente est jetée. Une recherche qui échoue dit sa
 * panne (`failed`) sans vider la liste : les autres lignes de la palette restent utilisables.
 */
export function useTicketSearch(
  isOpen: boolean,
  raw: string,
  enabled: boolean,
  /** Ce qui change les titres lisibles (les rôles de la session) : le refus appris ne vaut plus, la prochaine saisie le réapprend. */
  scope = '',
): TicketSearch {
  const query = isOpen && enabled ? ticketQuery(raw) : null;
  // La saisie du moment, lue par la recherche quand son attente est écoulée (la relance sur la clé seule en a besoin).
  const typed = useRef(raw);
  typed.current = raw;
  // Appris au premier refus : un titre est en lecture restreinte pour ce rôle, toute requête qui le nomme est refusée.
  const titlesRefused = useRef(false);
  useEffect(() => {
    titlesRefused.current = false;
  }, [scope]);
  const [answer, setAnswer] = useState<{
    query: string | null;
    hits: readonly TicketHit[];
    failed: boolean;
  }>({ query: null, hits: NO_HITS, failed: false });

  useEffect(() => {
    if (query === null) {
      setAnswer((current) =>
        current.query === null && current.hits.length === 0 && !current.failed
          ? current
          : { query: null, hits: NO_HITS, failed: false },
      );
      return undefined;
    }
    let live = true;
    const ask = (titles: boolean) =>
      api<SearchResult>(
        'GET',
        `/v1/search?q=${encodeURIComponent(ticketQuery(typed.current, titles) ?? query)}&limit=${SEARCH_LIMIT}`,
      );
    const timer = setTimeout(() => {
      // Le serveur refuse toute la requête (422) dès qu'un titre est en lecture restreinte : on relance sur la clé seule, et la suite
      // de la session ne nomme plus le titre. Toute autre panne est une panne.
      ask(!titlesRefused.current)
        .catch((error: unknown) => {
          if (titlesRefused.current || !refusesTitles(error)) throw error;
          titlesRefused.current = true;
          return ask(false);
        })
        .then(
          (result) => {
            if (live)
              setAnswer({
                query,
                hits: Array.isArray(result.hits) ? result.hits : NO_HITS,
                failed: false,
              });
          },
          () => {
            if (live) setAnswer((current) => ({ query, hits: current.hits, failed: true }));
          },
        );
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  if (query === null) return { hits: NO_HITS, busy: false, failed: false };
  return { hits: answer.hits, busy: answer.query !== query, failed: answer.failed };
}

/** Les projets visibles, lus à chaque ouverture ; une panne ou un refus vaut « aucun projet » (les autres lignes restent). */
export function usePaletteProjects(
  isOpen: boolean,
  enabled: boolean,
): readonly { key: string; name: string }[] {
  const [projects, setProjects] = useState<readonly { key: string; name: string }[]>([]);
  useEffect(() => {
    if (!isOpen || !enabled) return undefined;
    let live = true;
    api<unknown>('GET', '/v1/projects').then(
      (raw) => {
        if (live) setProjects(readProjects(raw) ?? []);
      },
      () => {
        if (live) setProjects([]);
      },
    );
    return () => {
      live = false;
    };
  }, [isOpen, enabled]);
  return projects;
}

const base = (hit: TicketHit): string => `/v1/projects/${encodeURIComponent(hit.project ?? '')}`;

/**
 * Les transitions que la personne peut faire sur ce ticket, depuis son état courant : celles du tracker dont l'état de départ est le
 * sien (ou aucun), et dont la condition de rôle, s'il y en a une, est remplie. Le serveur reste juge (`Core_transition`). Les
 * définitions de tracker sont gardées le temps de la vie du crochet : elles ne changent pas pendant une saisie.
 */
export async function readTransitions(
  hit: TicketHit,
  rawRoles: readonly string[],
  definitions: Map<string, Promise<TrackerDefinition>>,
): Promise<{ choices: TransitionChoice[]; version: number }> {
  const cacheKey = `${hit.project}/${hit.tracker}`;
  let definition = definitions.get(cacheKey);
  if (!definition) {
    definition = api<TrackerDefinition>(
      'GET',
      `${base(hit)}/trackers/${encodeURIComponent(hit.tracker)}`,
    );
    definitions.set(cacheKey, definition);
    // Une lecture ratée ne reste pas en mémoire : la saisie suivante la retente.
    definition.catch(() => definitions.delete(cacheKey));
  }
  const [artifact, def] = await Promise.all([
    api<Artifact>('GET', `${base(hit)}/artifacts/${encodeURIComponent(hit.key)}`),
    definition,
  ]);
  const current = def.statuses.find((s) => s.key === artifact.status);
  const choices: TransitionChoice[] = [];
  for (const transition of def.transitions) {
    if (current === undefined) break;
    if (transition.fromStatusId !== null && transition.fromStatusId !== current.id) continue;
    const allowed = (transition.conditions ?? []).every(
      (condition) =>
        condition.type !== 'role' || (condition.roles ?? []).some((r) => rawRoles.includes(r)),
    );
    const to = def.statuses.find((s) => s.id === transition.toStatusId);
    if (allowed && to) choices.push({ name: transition.name, toStatus: to.name });
  }
  return { choices, version: artifact.version };
}

/**
 * Les transitions du ticket du dessus, quand la saisie a abouti (`ready`) et que la personne peut écrire. Une lecture qui échoue vaut
 * « aucune transition » : l'action n'est simplement pas offerte.
 */
export function useTransitions(
  top: TicketHit | undefined,
  rawRoles: readonly string[],
  enabled: boolean,
): readonly TransitionChoice[] {
  const [state, setState] = useState<{ id: string; choices: readonly TransitionChoice[] }>({
    id: '',
    choices: [],
  });
  const definitions = useRef(new Map<string, Promise<TrackerDefinition>>());
  const id = top ? `${top.project}/${top.key}` : '';
  useEffect(() => {
    if (!enabled || !top) return undefined;
    let live = true;
    readTransitions(top, rawRoles, definitions.current).then(
      ({ choices }) => {
        if (live) setState({ id, choices });
      },
      () => {
        if (live) setState({ id, choices: [] });
      },
    );
    return () => {
      live = false;
    };
    // `top` est désigné par `id` : un autre objet pour le même ticket ne relance pas la lecture.
  }, [enabled, id, rawRoles]);
  return enabled && state.id === id ? state.choices : [];
}

/** Fait la transition : relit la version du ticket, puis l'envoie. L'erreur du serveur (version, droit, validateur) remonte telle quelle. */
export async function runTransition(hit: TicketHit, name: string): Promise<void> {
  const artifact = await api<Artifact>(
    'GET',
    `${base(hit)}/artifacts/${encodeURIComponent(hit.key)}`,
  );
  await api('POST', `${base(hit)}/artifacts/${encodeURIComponent(hit.key)}/transitions`, {
    name,
    version: artifact.version,
  });
}
