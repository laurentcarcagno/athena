import { api, type FeatureState } from '@athena/web-core';
import { BASENAME } from '../router';
import { TICKET_PARAM, searchWith } from './drawer/ticket-param';
import type { Role } from './roles';

/**
 * Bascule entre l'ancienne et la nouvelle interface (B-01, lot L22). Un seul interrupteur, `ui.v2`, celui de l'**organisation**
 * (`GET /v1/features`, `PUT /v1/admin/features/ui.v2`) : actif, l'ancienne interface renvoie chaque personne vers `/v2/` + son adresse ;
 * inactif, elle reste sur l'ancienne. Tant que l'ancienne interface existe (jusqu'à L72), la v2 propose « Revenir à l'ancienne
 * interface » dans le menu du profil :
 *
 *  - `ui.v2` actif : la bascule est celle de toute l'organisation. Seule l'administration peut la poser, avec une confirmation qui le
 *    dit ; une autre personne ne voit pas l'entrée (elle la verrait mener à un retour vers la v2, règle 7 du plan) ;
 *  - `ui.v2` inactif (la v2 est ouverte par son adresse) : l'entrée est pour tout le monde, elle ouvre l'ancienne interface, sans rien
 *    écrire ;
 *  - interrupteurs inconnus (chargement, erreur) ou refusés au compte : pas d'entrée, comme pour le rail.
 *
 * Une clé absente de la réponse (API plus ancienne que la refonte) vaut « inactif » : on ne suppose jamais la v2 active.
 */
export const V2_FEATURE = 'ui.v2';

/** L'adresse de l'ancienne interface quand on ignore la page courante : la racine du site, tant que la v2 est servie sous un préfixe (`/v2/`). */
export const LEGACY_HREF = '/';

/**
 * Le chemin équivalent de la page courante dans l'ancienne interface (décision de l'utilisateur, D-36) : la v2 garde toutes les
 * adresses de l'ancienne (`urls.md`), l'adresse du routeur (sans préfixe `/v2`) est donc la bonne, avec sa requête et son fragment.
 * Seul le tiroir de ticket (`?ticket=`), qui n'existe que dans la v2, est retiré.
 */
export function legacyHref(where: { pathname: string; search?: string; hash?: string }): string {
  const { pathname, search = '', hash = '' } = where;
  const kept = new URLSearchParams(search).has(TICKET_PARAM) ? searchWith(search, null) : search;
  return `${pathname.startsWith('/') ? pathname : `/${pathname}`}${kept}${hash}`;
}

export type LegacyOffer = 'direct' | 'confirm';

export function legacyOffer(input: {
  features: FeatureState;
  roles: ReadonlySet<Role>;
  /** Préfixe du routeur ; `/` quand la v2 est servie à la racine, c'est-à-dire que l'ancienne interface est retirée. */
  basename?: string;
}): LegacyOffer | null {
  if ((input.basename ?? BASENAME) === '/') return null;
  if (input.features.status !== 'ready') return null;
  if (input.features.features[V2_FEATURE] === true)
    return input.roles.has('admin') ? 'confirm' : null;
  return 'direct';
}

/** Rend l'ancienne interface à l'organisation : la clé `ui.v2` passe à inactive. L'échec est celui de l'API (refus, réseau). */
export async function turnOffV2(): Promise<void> {
  await api('PUT', `/v1/admin/features/${V2_FEATURE}`, { enabled: false });
}
