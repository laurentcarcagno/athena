/**
 * Écrans de l'interface v2 : le glossaire et les routes du contrat d'URL (prompt § 3.1, § 3.2 et § 8.1), plus « Aucun écran » pour
 * un appel de machine à machine. Une ligne d'inventaire, un parcours ou une ligne de `urls.md` commence par l'un de ces noms.
 */
export const SCREENS = [
  'Administration',
  'Aide',
  'Aucun écran',
  'Backlog',
  'Barre de vues du projet',
  'Barre haute',
  'Boîte de réception',
  'Board',
  'Capacité',
  'Charge',
  'Connexion',
  'Coque',
  'Création contextuelle',
  'Documents',
  'Fiche projet imprimable',
  'Fiche ticket',
  'Finances',
  'Mon travail',
  'Page du sprint',
  'Page introuvable',
  'Paramètres du projet',
  'Paramètres du tracker',
  'Planning',
  'Portefeuille',
  'Portefeuilles',
  'Profil',
  'Projets',
  'Rail',
  'Rail du projet',
  'Rapports',
  'Recherche',
  'Recherche du projet',
  'Trackers',
  'Versions',
  'Vue Arbre du tracker',
  'Vue d’ensemble du projet',
  'Vues du tracker',
] as const;

/** Le nom d'écran qui commence `text` (suivi d'une fin de texte ou d'un séparateur), s'il existe. */
export function screenOf(text: string): string | undefined {
  return SCREENS.find((name) => text === name || new RegExp(`^${name}(?=[ ,:;(])`).test(text));
}
