/**
 * Où l'on se trouve dans un projet, lu dans l'adresse (contrat d'URL, `docs/ui-v2/urls.md`). Sert à déduire la cible de création
 * et l'entrée du rail à marquer. Réécrit d'après le contrat : le test lit le tableau des routes et des redirections du contrat
 * et vérifie chacune.
 *
 * Adresses d'un projet : `/p/:p/…`. Le tracker se lit dans `/p/:p/t/:tracker/:vue`, `/p/:p/parametres/trackers/:tracker` et
 * l'ancienne `/p/:p/trackers/:tracker/config` (redirection qui reste valable). Toute autre adresse d'un projet n'a pas de tracker.
 * Un ticket (`/p/:p/a/:clé`) n'a pas non plus de tracker ici : la clé n'est pas décodée, le tracker du ticket vient de l'API.
 */
export interface Place {
  project: string;
  tracker?: string;
}

const decode = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

/** Retire le préfixe de l'application, s'il y en a un ; l'adresse hors préfixe est renvoyée telle quelle. */
export function withoutBasename(pathname: string, basename: string): string {
  const base = basename.replace(/\/+$/, '');
  if (!base) return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
}

/** Segments décodés d'une adresse, sans requête ni ancre ni segment vide. */
export const segmentsOf = (pathname: string, basename = ''): string[] =>
  withoutBasename(pathname.split(/[?#]/, 1)[0] ?? '', basename)
    .split('/')
    .filter((segment) => segment !== '')
    .map(decode);

/** Projet (et tracker) de l'adresse, ou `null` hors d'un projet. `basename` : préfixe de l'application, si `pathname` le porte. */
export function placeOf(pathname: string, basename = ''): Place | null {
  const [root, project, area, a, b] = segmentsOf(pathname, basename);
  if (root !== 'p' || !project) return null;
  const tracker =
    area === 't' && a
      ? a
      : area === 'parametres' && a === 'trackers' && b
        ? b
        : area === 'trackers' && a && a !== 'new' && b === 'config'
          ? a
          : undefined;
  return tracker ? { project, tracker } : { project };
}
