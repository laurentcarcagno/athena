import { createContext, useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { useT } from '../i18n';
import { useSession } from '../session/session';
import { PROJECT_ROLES, hasAny, rolesOf, type Role } from './roles';

/** Les rôles qui lisent l'annuaire des comptes de l'organisation (`Member_users`, `GET /v1/users`). */
export const DIRECTORY_ROLES: readonly Role[] = ['admin', 'pmo', 'pm'];

/**
 * Les lignes de `GET /v1/users` ou de `GET …/members` en annuaire (identifiant de compte vers nom affiché) : un nom absent
 * devient l'identifiant de connexion ; une ligne sans compte, ou sans nom ni identifiant de connexion, est écartée.
 */
export function directoryOf(rows: unknown): Map<string, string> {
  const names = new Map<string, string>();
  if (!Array.isArray(rows)) return names;
  for (const row of rows as Array<Record<string, unknown> | null>) {
    const subject = row?.['subject'];
    if (typeof subject !== 'string' || subject === '') continue;
    const display = row?.['displayName'] ?? row?.['name'];
    const username = row?.['username'];
    const name =
      typeof display === 'string' && display !== ''
        ? display
        : typeof username === 'string' && username !== ''
          ? username
          : null;
    if (name !== null) names.set(subject, name);
  }
  return names;
}

/** Le libellé d'un compte dans une liste de choix : son nom, et son identifiant de connexion s'il en diffère (jamais l'identifiant de compte). */
export const personLabel = (person: { name: string; username?: string | undefined }): string =>
  person.username && person.username !== person.name
    ? `${person.name} (${person.username})`
    : person.name;

export interface PeopleNames {
  /**
   * Le nom d'une personne d'après son identifiant de compte. `''` tant que l'annuaire n'est pas lu, pour qu'aucun identifiant
   * ne s'affiche ; un compte que l'on ne peut pas nommer donne « Personne hors du projet » (sans l'annuaire de l'organisation)
   * ou « Compte inconnu ».
   */
  nameOf: (subject: string | null | undefined) => string;
  /** Vrai si le compte a un nom lu (ou est l'utilisateur connecté) : un avatar ne tire pas d'initiales d'un libellé de repli. */
  known: (subject: string | null | undefined) => boolean;
  ready: boolean;
}

/** Les noms lus une fois par un écran, pour ses éléments profonds (cartes, lignes) ; `null` hors d'un écran qui les fournit. */
export const PeopleNamesContext = createContext<PeopleNames | null>(null);

/**
 * Les noms des personnes à la place de leurs identifiants de compte : l'annuaire de l'organisation (`GET /v1/users`) pour les
 * rôles qui le lisent (administrateur, PMO, chef de projet), et les membres du projet (`GET /v1/projects/:p/members`) quand un
 * projet est donné. Les deux se complètent ; une lecture refusée ou en panne laisse l'autre. Lu une fois par écran.
 */
export function usePeopleNames(project?: string, enabled = true): PeopleNames {
  const t = useT().people;
  const { state } = useSession();
  const roles = rolesOf(state.status === 'ready' ? (state.session.user?.roles ?? []) : []);
  const signedIn = state.status === 'ready';
  const directory = signedIn && hasAny(roles, DIRECTORY_ROLES);
  const members =
    signedIn && project !== undefined && project !== '' && hasAny(roles, PROJECT_ROLES);
  // l'utilisateur connecté se nomme toujours lui-même, même hors de tout annuaire lisible
  const self =
    state.status === 'ready' && state.session.user
      ? {
          subject: state.session.user.id,
          name: state.session.user.name || state.session.user.username,
        }
      : null;

  const [read, setRead] = useState<{ scope: string; names: ReadonlyMap<string, string> } | null>(
    null,
  );
  const scope = `${directory ? 'org' : ''}|${members ? project : ''}`;
  useEffect(() => {
    if (!enabled || !signedIn) return undefined;
    let live = true;
    const reads: Promise<Map<string, string>>[] = [];
    const quiet = (path: string) =>
      api<unknown>('GET', path).then(directoryOf, () => new Map<string, string>());
    if (members) reads.push(quiet(`/v1/projects/${encodeURIComponent(project!)}/members`));
    if (directory) reads.push(quiet('/v1/users'));
    void Promise.all(reads).then((maps) => {
      if (!live) return;
      const names = new Map<string, string>();
      for (const map of maps)
        for (const [subject, name] of map) if (!names.has(subject)) names.set(subject, name);
      setRead({ scope, names });
    });
    return () => {
      live = false;
    };
  }, [enabled, signedIn, scope, members, directory, project]);

  const ready = read !== null && read.scope === scope;
  const names = ready ? read.names : null;
  const nameOf = useCallback(
    (subject: string | null | undefined): string => {
      if (typeof subject !== 'string' || subject === '') return '';
      if (self && subject === self.subject && self.name) return self.name;
      if (!names) return '';
      return names.get(subject) ?? (directory ? t.unknownAccount : t.outsideProject);
    },
    [names, directory, self?.subject, self?.name, t],
  );
  const known = useCallback(
    (subject: string | null | undefined): boolean =>
      typeof subject === 'string' &&
      subject !== '' &&
      ((self !== null && subject === self.subject && self.name !== '') ||
        (names?.has(subject) ?? false)),
    [names, self?.subject, self?.name],
  );
  return { nameOf, known, ready };
}
