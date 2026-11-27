/**
 * Les onglets de la fiche d'un ticket que l'interface livre, et leur place dans l'adresse (`?onglet=`, contrat d'URL `urls.md`). Les autres
 * onglets du contrat (Historique, Approbation, plugins) arrivent avec leurs lots : tant qu'ils ne sont pas
 * livrés, une valeur qu'on ne connaît pas ouvre l'onglet par défaut sans rien dire (l'adresse est gardée telle quelle).
 */
export const TICKET_TABS = ['liens', 'tests', 'code', 'temps', 'discussion'] as const;
export type TicketTab = (typeof TICKET_TABS)[number];

export const DEFAULT_TAB: TicketTab = 'liens';
/** Paramètre de la page complète (`/p/:p/a/:clé?onglet=tests`). */
export const TAB_PARAM = 'onglet';
/**
 * Paramètre du tiroir (`?ticket=SAT1-REQ-0042&ticketOnglet=tests`) : `onglet` est aussi le nom des sections de l'écran dessous (Capacité,
 * Boîte de réception…), le tiroir ne doit pas l'écraser. Il part avec `ticket` quand le tiroir se ferme.
 */
export const DRAWER_TAB_PARAM = 'ticketOnglet';

export const tabOf = (value: string | null | undefined): TicketTab =>
  (TICKET_TABS as readonly string[]).includes(value ?? '') ? (value as TicketTab) : DEFAULT_TAB;

/** L'onglet nommé par la requête (`?onglet=tests`), ou l'onglet par défaut. */
export const tabOfSearch = (search: string, param: string = TAB_PARAM): TicketTab =>
  tabOf(new URLSearchParams(search).get(param));

/** La requête avec cet onglet ; les autres paramètres et leur ordre sont gardés. */
export function searchWithTab(search: string, tab: TicketTab, param: string = TAB_PARAM): string {
  const params = new URLSearchParams(search);
  params.set(param, tab);
  return `?${params.toString()}`;
}
