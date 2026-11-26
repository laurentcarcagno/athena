/**
 * Bascule vers la nouvelle interface (refonte, B-01, lot L22). L'interrupteur `ui.v2` de l'organisation (`GET /v1/features`) est
 * inactif par défaut ; actif, cette interface renvoie chaque personne vers la nouvelle, servie sous `/v2/` à la même origine
 * (le cookie de session reste valable), à la même adresse : `/p/ARI` devient `/v2/p/ARI`. La nouvelle interface garde toutes les
 * adresses de celle-ci (contrat d'URL, `docs/ui-v2/urls.md`) et propose « Revenir à l'ancienne interface » tant que celle-ci existe.
 */
export const V2_FEATURE = 'ui.v2';
export const V2_PREFIX = '/v2';

/**
 * L'adresse de la nouvelle interface pour une adresse de celle-ci ; `null` quand l'adresse est déjà sous le préfixe (jamais de
 * boucle de redirection, même si cette interface était servie là par erreur).
 */
export function v2Address(where: { pathname: string; search?: string; hash?: string }): string | null {
  const { pathname, search = '', hash = '' } = where;
  if (pathname === V2_PREFIX || pathname.startsWith(`${V2_PREFIX}/`)) return null;
  return `${V2_PREFIX}${pathname.startsWith('/') ? pathname : `/${pathname}`}${search}${hash}`;
}

/**
 * Sortie de secours (décision de l'utilisateur, D-36) : les pages d'administration de cette interface ne sont jamais renvoyées vers
 * la nouvelle, même quand `ui.v2` est actif. L'administration peut ainsi toujours décocher « Nouvelle interface », y compris quand la
 * nouvelle interface ne répond pas ou n'offre pas encore l'écran. `/org` est l'ancien nom de `/admin` (redirigé par le routeur).
 */
export function keepsLegacy(pathname: string): boolean {
  return ['/admin', '/org'].some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

/**
 * Où l'administration arrive après avoir activé la nouvelle interface : un écran livré de celle-ci. L'administration de la v2 n'est
 * pas livrée (`/v2/admin` n'a que son squelette) : l'arrivée est l'accueil de la v2, à remplacer par l'écran d'administration quand
 * il sera livré.
 */
export const V2_LANDING = `${V2_PREFIX}/`;

/** Quitte cette interface pour la nouvelle. Isolée pour que les tests la remplacent (`location.replace` ne se simule pas dans jsdom) ; `replace` pour que « Précédent » ne ramène pas ici et ne boucle pas. */
export function leaveToV2(address: string): void {
  window.location.replace(address);
}
