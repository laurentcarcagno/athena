import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Mentionable, MentionSearch } from '@athena/ui-v2';
import { api } from '@athena/web-core';

const enc = encodeURIComponent;
/** Délai avant d'interroger l'API après une frappe : une rafale de lettres ne fait qu'une requête. */
export const MENTION_DELAY_MS = 150;

/** Les lignes de `Notify_mentionable` en personnes ; une ligne sans identifiant est écartée, un nom absent devient l'identifiant. */
export function mentionablesOf(rows: unknown): Mentionable[] {
  if (!Array.isArray(rows)) return [];
  const people: Mentionable[] = [];
  for (const row of rows as Array<{ username?: unknown; displayName?: unknown }>) {
    if (typeof row?.username !== 'string' || row.username === '') continue;
    const name =
      typeof row.displayName === 'string' && row.displayName !== ''
        ? row.displayName
        : row.username;
    people.push({ handle: row.username, name });
  }
  return people;
}

/**
 * La recherche des personnes à mentionner sur un ticket (L85) : `GET /v1/projects/:p/artifacts/:clé/mentionable?q=` ne renvoie
 * que les personnes qui peuvent lire le ticket (listes d'ayants droit, contrôle export), 8 au plus. Les réponses sont gardées par
 * texte cherché ; `seen` cumule les personnes rencontrées, pour que l'aperçu nomme celles qui ne sont pas membres du projet.
 * Une recherche en panne ou refusée rend `search` vide : les éditeurs reviennent alors à la liste des membres du projet.
 */
export function useMentionSearch(
  project: string,
  key: string,
  enabled: boolean,
): { search: MentionSearch | undefined; seen: readonly Mentionable[] } {
  const [query, setQuery] = useState<string | null>(null);
  const [answers, setAnswers] = useState<ReadonlyMap<string, readonly Mentionable[]>>(new Map());
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState<readonly Mentionable[]>([]);
  const asked = useRef(new Set<string>());
  // Le ticket courant : une réponse arrivée après un changement de ticket est ignorée.
  const scope = `${project}/${key}`;
  const current = useRef(scope);
  current.current = scope;

  // Un autre ticket : tout repart de zéro.
  useEffect(() => {
    setQuery(null);
    setAnswers(new Map());
    setFailed(false);
    setShown([]);
    asked.current = new Set();
  }, [project, key]);

  useEffect(() => {
    if (!enabled || query === null || failed || asked.current.has(query)) return undefined;
    let live = true;
    const mine = scope;
    const timer = setTimeout(() => {
      asked.current.add(query);
      api<unknown>(
        'GET',
        `/v1/projects/${enc(project)}/artifacts/${enc(key)}/mentionable?q=${enc(query)}`,
      ).then(
        (rows) => {
          if (current.current !== mine) return;
          const people = mentionablesOf(rows);
          setAnswers((previous) => new Map(previous).set(query, people));
          if (live) setShown(people);
        },
        () => {
          if (current.current !== mine) return;
          asked.current.delete(query);
          if (live) setFailed(true);
        },
      );
    }, MENTION_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [enabled, project, key, scope, query, failed]);

  // Une réponse déjà connue s'affiche tout de suite ; sinon les personnes de la recherche précédente restent jusqu'à la réponse.
  const known = query !== null ? answers.get(query) : undefined;
  const results = known ?? shown;
  const pending = query !== null && known === undefined;
  const onQuery = useCallback((next: string) => setQuery(next.slice(0, 64)), []);

  const search = useMemo<MentionSearch | undefined>(
    () => (enabled && !failed ? { results, pending, onQuery } : undefined),
    [enabled, failed, results, pending, onQuery],
  );
  const seen = useMemo(() => {
    const byHandle = new Map<string, Mentionable>();
    for (const people of answers.values())
      for (const person of people) byHandle.set(person.handle, person);
    return [...byHandle.values()];
  }, [answers]);
  return { search, seen };
}

/** La recherche des personnes du ticket ouvert, lue par les éditeurs Markdown de la fiche ; hors d'une fiche, aucune. */
export const MentionSearchContext = createContext<MentionSearch | undefined>(undefined);
