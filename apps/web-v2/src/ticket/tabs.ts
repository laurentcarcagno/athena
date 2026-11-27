import { hasArtifactTab } from './artifact-tabs';

/**
 * Les onglets de la fiche d'un ticket que l'interface livre, et leur place dans l'adresse (`?onglet=`, contrat d'URL `urls.md`).
 * Les onglets de plugins (`plugin-<id>`, emplacement `artifactTab`) suivent, enregistrés par `registerArtifactTab` ; tant qu'aucun
 * n'est enregistré, une valeur `plugin-…` inconnue ouvre l'onglet par défaut sans rien dire (l'adresse est gardée telle quelle).
 */
export const TICKET_TABS = [
  'liens',
  'tests',
  'code',
  'temps',
  'discussion',
  'historique',
  'approbation',
] as const;
export type SystemTab = (typeof TICKET_TABS)[number];
/** Onglet du système, ou onglet de plugin (`plugin-<id>` enregistré). */
export type TicketTab = SystemTab | `plugin-${string}`;

export const DEFAULT_TAB: SystemTab = 'liens';
/** Paramètre de la page complète (`/p/:p/a/:clé?onglet=tests`). */
export const TAB_PARAM = 'onglet';
/**
 * Paramètre du tiroir (`?ticket=SAT1-REQ-0042&ticketOnglet=tests`) : `onglet` est aussi le nom des sections de l'écran dessous (Capacité,
 * Boîte de réception…), le tiroir ne doit pas l'écraser. Il part avec `ticket` quand le tiroir se ferme.
 */
export const DRAWER_TAB_PARAM = 'ticketOnglet';

export const tabOf = (value: string | null | undefined): TicketTab => {
  if ((TICKET_TABS as readonly string[]).includes(value ?? '')) return value as SystemTab;
  if (typeof value === 'string' && value.startsWith('plugin-') && hasArtifactTab(value))
    return value as TicketTab;
  return DEFAULT_TAB;
};

/** L'onglet nommé par la requête (`?onglet=tests`), ou l'onglet par défaut. */
export const tabOfSearch = (search: string, param: string = TAB_PARAM): TicketTab =>
  tabOf(new URLSearchParams(search).get(param));

/** La requête avec cet onglet ; les autres paramètres et leur ordre sont gardés. */
export function searchWithTab(search: string, tab: TicketTab, param: string = TAB_PARAM): string {
  const params = new URLSearchParams(search);
  params.set(param, tab);
  return `?${params.toString()}`;
}
