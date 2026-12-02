/**
 * Préfixe du routeur, tiré de `import.meta.env.BASE_URL` : `/` (la v2 est servie à la racine depuis le retrait de la v1, L72).
 * React Router attend un préfixe sans barre finale (`/v2` s'il y en avait un) ; la racine reste `/`.
 */
export function routerBasename(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export const BASENAME = routerBasename(import.meta.env.BASE_URL);

/** Adresse complète de la page courante, préfixe compris, à retrouver après la connexion (le BFF la renvoie telle quelle). */
export const returnToOf = (location: Pick<Location, 'pathname' | 'search' | 'hash'>): string =>
  `${location.pathname}${location.search}${location.hash}`;
