/**
 * Les onglets de la fiche d'un ticket que l'interface livre, et leur place dans l'adresse (`?onglet=`, contrat d'URL `urls.md`). Les autres
 * onglets du contrat (Code, Temps, Discussion, Historique, Approbation, plugins) arrivent avec leurs lots : tant qu'ils ne sont pas
 * livrés, une valeur qu'on ne connaît pas ouvre l'onglet par défaut sans rien dire (l'adresse est gardée telle quelle).
 */
export const TICKET_TABS = ['liens', 'tests'] as const;
export type TicketTab = (typeof TICKET_TABS)[number];

export const DEFAULT_TAB: TicketTab = 'liens';
export const TAB_PARAM = 'onglet';

export const tabOf = (value: string | null | undefined): TicketTab =>
  (TICKET_TABS as readonly string[]).includes(value ?? '') ? (value as TicketTab) : DEFAULT_TAB;

/** L'onglet nommé par la requête (`?onglet=tests`), ou l'onglet par défaut. */
export const tabOfSearch = (search: string): TicketTab =>
  tabOf(new URLSearchParams(search).get(TAB_PARAM));

/** La requête avec cet onglet ; les autres paramètres et leur ordre sont gardés. */
export function searchWithTab(search: string, tab: TicketTab): string {
  const params = new URLSearchParams(search);
  params.set(TAB_PARAM, tab);
  return `?${params.toString()}`;
}
