import { useEffect, useState } from 'react';
import { api } from '@athena/web-core';

/**
 * Les personnes que l'on peut choisir dans un champ « personne » et mentionner (`@…`) dans un texte riche (L27) : les membres du
 * projet (`Member_list`, `GET …/members`). Lues une fois par fiche, et seulement quand un champ « personne » modifiable en a besoin
 * ou quand la personne peut écrire (éditeur de commentaire). Une lecture refusée ou en panne laisse le champ en lecture seule et
 * les mentions sans liste : la fiche dit pourquoi au lieu d'offrir une liste vide.
 */
export interface Person {
  /** L'identifiant du compte : c'est lui que le champ garde. */
  id: string;
  name: string;
  /** L'identifiant de connexion (`username`) : c'est lui que la mention `@…` écrit dans un texte Markdown (L27). */
  handle: string;
}

export type People =
  | { status: 'idle' | 'loading' | 'failed' }
  | { status: 'ready'; people: readonly Person[] };

interface MemberRow {
  subject?: unknown;
  displayName?: unknown;
  username?: unknown;
}

/** Les lignes de l'API en personnes : un compte sans identifiant est écarté, un nom absent se remplace par l'identifiant de connexion. */
export function peopleOf(rows: unknown): Person[] {
  if (!Array.isArray(rows)) return [];
  const people: Person[] = [];
  for (const row of rows as MemberRow[]) {
    if (typeof row?.subject !== 'string' || row.subject === '') continue;
    const name =
      typeof row.displayName === 'string' && row.displayName !== ''
        ? row.displayName
        : typeof row.username === 'string' && row.username !== ''
          ? row.username
          : row.subject;
    people.push({
      id: row.subject,
      name,
      handle: typeof row.username === 'string' && row.username !== '' ? row.username : row.subject,
    });
  }
  return people;
}

export function useProjectPeople(project: string, needed: boolean): People {
  const [read, setRead] = useState<{ project: string; people: People } | null>(null);
  useEffect(() => {
    if (!needed) return undefined;
    let live = true;
    api<unknown>('GET', `/v1/projects/${encodeURIComponent(project)}/members`).then(
      (rows) => live && setRead({ project, people: { status: 'ready', people: peopleOf(rows) } }),
      () => live && setRead({ project, people: { status: 'failed' } }),
    );
    return () => {
      live = false;
    };
  }, [project, needed]);
  if (!needed) return { status: 'idle' };
  return read && read.project === project ? read.people : { status: 'loading' };
}
