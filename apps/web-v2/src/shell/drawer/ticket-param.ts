import { ticketPath } from '../bar/palette-model';
import { DRAWER_TAB_PARAM } from '../../ticket/tabs';

/**
 * Le ticket ouvert dans le tiroir est dans l'adresse : `?ticket=SAT1-REQ-0042` (contrat d'URL, `urls.md`). Recharger la page, copier
 * l'adresse ou revenir en arrière retrouve le tiroir. Le reste de la requête (filtre, tri, onglet) est conservé.
 */
export const TICKET_PARAM = 'ticket';

/** `PROJET-TRACKER-0042` : la clé d'un projet et celle d'un tracker (deux à dix caractères, capitale d'abord), puis un numéro. */
const KEY = /^([A-Z][A-Z0-9]{1,9})-[A-Z][A-Z0-9]{1,9}-\d+$/;

/** La clé du ticket de la requête, ou `null` : absente ou mal formée (rien ne s'ouvre, la page reste telle qu'elle est). */
export function ticketOf(search: string): string | null {
  const value = new URLSearchParams(search).get(TICKET_PARAM);
  return value !== null && KEY.test(value) ? value : null;
}

/** La clé du projet d'un ticket : son premier segment. */
export const projectOf = (key: string): string | null => KEY.exec(key)?.[1] ?? null;

/** La requête avec ce ticket (ou sans ticket si `key` est `null`) ; les autres paramètres et leur ordre sont gardés. */
export function searchWith(search: string, key: string | null): string {
  const params = new URLSearchParams(search);
  if (key === null) {
    params.delete(TICKET_PARAM);
    // l'onglet du tiroir part avec lui (le paramètre `onglet` de l'écran dessous n'est pas touché)
    params.delete(DRAWER_TAB_PARAM);
  } else params.set(TICKET_PARAM, key);
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** La page complète du ticket (`/p/:p/a/:clé`), ou `null` si la clé n'a pas de projet lisible. */
export function pageOf(key: string): string | null {
  const project = projectOf(key);
  return project === null ? null : ticketPath(project, key);
}
