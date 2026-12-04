import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@athena/web-core';
import { useT } from '../i18n';
import { useSession } from '../session/session';

/** Plafond d'identifiants par lecture des noms, celui de l'API (`NAMES_LIMIT`). */
export const NAMES_BATCH = 100;

/**
 * Les lignes de `GET /v1/users/names` (ou de toute liste de comptes) en annuaire (identifiant de compte vers nom affiché) : un nom
 * absent devient l'identifiant de connexion ; une ligne sans compte, sans nom ni identifiant de connexion, ou dont le « nom » n'est
 * que l'identifiant de compte (membre sans compte connu), est écartée.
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
      typeof display === 'string' && display !== '' && display !== subject
        ? display
        : typeof username === 'string' && username !== '' && username !== subject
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
   * Le nom d'une personne d'après son identifiant de compte. `''` tant que son nom est demandé, pour qu'aucun identifiant ne
   * s'affiche ; « Compte inconnu » si l'organisation ne connaît pas ce compte ou si la lecture a échoué.
   */
  nameOf: (subject: string | null | undefined) => string;
  /** Vrai si le compte a un nom lu (ou est l'utilisateur connecté) : un avatar ne tire pas d'initiales d'un libellé de repli. */
  known: (subject: string | null | undefined) => boolean;
}

/** Les noms lus une fois par un écran, pour ses éléments profonds (cartes, lignes) ; `null` hors d'un écran qui les fournit. */
export const PeopleNamesContext = createContext<PeopleNames | null>(null);

/**
 * Les noms des personnes à la place de leurs identifiants de compte (D-79, B-26) : chaque identifiant rencontré par `nameOf` est
 * demandé à `GET /v1/users/names?subjects=` (lisible par tous les rôles, nom affiché seulement), par lots de 100 au plus, une seule
 * fois par écran. L'utilisateur connecté se nomme sans lecture.
 */
export function usePeopleNames(): PeopleNames {
  const t = useT().people;
  const { state } = useSession();
  const signedIn = state.status === 'ready';
  const selfSubject = state.status === 'ready' ? state.session.user?.id : undefined;
  const selfName =
    state.status === 'ready' && state.session.user
      ? state.session.user.name || state.session.user.username
      : undefined;

  const [read, setRead] = useState<{
    names: ReadonlyMap<string, string>;
    settled: ReadonlySet<string>;
  }>({ names: new Map(), settled: new Set() });
  // identifiants demandés (en cours ou faits), à demander, et lecture planifiée : des références, car `nameOf` est appelée au rendu
  const asked = useRef(new Set<string>());
  const queue = useRef(new Set<string>());
  const scheduled = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const flush = useCallback(() => {
    scheduled.current = false;
    const wanted = [...queue.current];
    queue.current.clear();
    for (let i = 0; i < wanted.length; i += NAMES_BATCH) {
      const batch = wanted.slice(i, i + NAMES_BATCH);
      void api<unknown>('GET', `/v1/users/names?subjects=${encodeURIComponent(batch.join(','))}`)
        .then(directoryOf, () => new Map<string, string>())
        .then((found) => {
          if (!live.current) return;
          setRead((before) => {
            const names = new Map(before.names);
            for (const [subject, name] of found) names.set(subject, name);
            return { names, settled: new Set([...before.settled, ...batch]) };
          });
        });
    }
  }, []);

  const nameOf = useCallback(
    (subject: string | null | undefined): string => {
      if (typeof subject !== 'string' || subject === '') return '';
      if (subject === selfSubject && selfName) return selfName;
      const name = read.names.get(subject);
      if (name !== undefined) return name;
      if (read.settled.has(subject)) return t.unknownAccount;
      if (signedIn && !asked.current.has(subject)) {
        asked.current.add(subject);
        queue.current.add(subject);
        if (!scheduled.current) {
          scheduled.current = true;
          // hors du rendu : les identifiants d'un même rendu partent ensemble
          setTimeout(flush, 0);
        }
      }
      return '';
    },
    [read, signedIn, selfSubject, selfName, t, flush],
  );
  const known = useCallback(
    (subject: string | null | undefined): boolean =>
      typeof subject === 'string' &&
      subject !== '' &&
      ((subject === selfSubject && !!selfName) || read.names.has(subject)),
    [read, selfSubject, selfName],
  );
  return { nameOf, known };
}
