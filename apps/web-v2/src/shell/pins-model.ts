import type { Role } from './roles';
import type { Pin, PinKind } from './rail-model';

/**
 * Favoris et récents, écriture (L81, phase L) : `PUT /v1/me/pins/favorite` (`Pin_favorite`, corps `PinEntry` + `favorite`)
 * et `POST /v1/me/pins/visit` (`Pin_visit`, corps `PinEntry`). `PinEntry` de l'API : `kind` (projet, tracker, vue, ticket),
 * `project` (clé `^[A-Z][A-Z0-9]{1,9}$`), `ref` (1 à 120 caractères ; la clé du projet, du tracker ou du ticket, ou
 * `TRACKER:identifiant` pour une vue) et `label` (1 à 160 caractères, le nom montré par le rail).
 */

export interface PinEntry {
  kind: PinKind;
  project: string;
  ref: string;
  label: string;
}

/** Les rôles qui écrivent leurs favoris et leurs visites (un directeur lit seulement, B-05 ; un compte `finance` seul n'a pas de rail, B-04). */
export const PIN_WRITE_ROLES: readonly Role[] = [
  'admin',
  'pm',
  'pmo',
  'manager',
  'qa',
  'team-member',
];

const PROJECT_RE = /^[A-Z][A-Z0-9]{1,9}$/;
export const PIN_REF_MAX = 120;
export const PIN_LABEL_MAX = 160;

/**
 * L'entrée d'un favori ou d'une visite, ou `null` si l'API la refuserait (clé de projet invalide, `ref` vide ou trop longue).
 * Le libellé est ramené à une ligne et coupé à 160 caractères ; vide, il vaut `ref`.
 */
export function pinEntryOf(
  kind: PinKind,
  project: string,
  ref: string,
  label: string,
): PinEntry | null {
  if (!PROJECT_RE.test(project) || ref === '' || ref.length > PIN_REF_MAX) return null;
  const line = label.replace(/\s+/g, ' ').trim() || ref;
  const cut = line.length > PIN_LABEL_MAX ? `${line.slice(0, PIN_LABEL_MAX - 1)}…` : line;
  return { kind, project, ref, label: cut };
}

/** La même cible : sorte, projet et `ref` (le libellé peut changer). */
export const samePin = (
  a: Pick<PinEntry, 'kind' | 'project' | 'ref'>,
  b: Pick<PinEntry, 'kind' | 'project' | 'ref'>,
): boolean => a.kind === b.kind && a.project === b.project && a.ref === b.ref;

/** Une clé stable pour une cible (effets, mémoïsation). */
export const pinKeyOf = (entry: Pick<PinEntry, 'kind' | 'project' | 'ref'>): string =>
  `${entry.kind}|${entry.project}|${entry.ref}`;

export interface PinLists {
  favorites: Pin[];
  recents: Pin[];
}

/**
 * Les listes après avoir mis ou retiré une cible des favoris, avant la relecture de l'API : un nouveau favori se range à la fin
 * (comme `position = max + 1` côté API) et quitte les récents ; un favori retiré disparaît de la liste des favoris.
 */
export function withFavorite(lists: PinLists, entry: PinEntry, favorite: boolean): PinLists {
  const favorites = lists.favorites.filter((p) => !samePin(p, entry));
  const recents = lists.recents.filter((p) => !samePin(p, entry));
  if (!favorite) return { favorites, recents: lists.recents };
  const known =
    lists.favorites.find((p) => samePin(p, entry)) ?? lists.recents.find((p) => samePin(p, entry));
  return {
    favorites: [
      ...favorites,
      { ...(known ?? { id: `local:${pinKeyOf(entry)}` }), ...entry, favorite: true },
    ],
    recents,
  };
}
