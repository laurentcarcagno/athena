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

/** Quitte cette interface pour la nouvelle. Isolée pour que les tests la remplacent (`location.replace` ne se simule pas dans jsdom) ; `replace` pour que « Précédent » ne ramène pas ici et ne boucle pas. */
export function leaveToV2(address: string): void {
  window.location.replace(address);
}
