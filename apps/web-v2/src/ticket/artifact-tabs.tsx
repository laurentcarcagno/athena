import type { ReactNode } from 'react';

/**
 * L'emplacement `artifactTab` des plugins dans la fiche ticket (planche Ticket : « Équipement · plugin » après les onglets du
 * système). L'API n'offre pas encore ce point d'extension (B-02, C5 du plan) : l'emplacement est stable et vide.
 *
 * `registerArtifactTab({ id, label, render })` enregistre l'onglet d'un plugin — son `id` vaut `plugin-<identifiant>`, valeur de
 * `?onglet=` reconnue par `tabs.ts` — et rend la fonction qui le retire. Les onglets de plugins se placent toujours après ceux du
 * système (`orderTabs`), quel que soit l'ordre d'enregistrement. Rien ne s'enregistre aujourd'hui : aucun onglet de plugin
 * n'apparaît, et une adresse `?onglet=plugin-…` inconnue ouvre l'onglet par défaut.
 */
export interface ArtifactTabContext {
  project: string;
  ticketKey: string;
}

export interface ArtifactTabSpec {
  /** `plugin-<identifiant>` : la valeur de `?onglet=` qui ouvre l'onglet. */
  id: string;
  label: string;
  render: (context: ArtifactTabContext) => ReactNode;
}

const ID = /^plugin-[a-z0-9][a-z0-9-]{0,60}$/;

const registry = new Map<string, ArtifactTabSpec>();

/** Enregistre l'onglet d'un plugin ; la fonction rendue le retire. */
export function registerArtifactTab(spec: ArtifactTabSpec): () => void {
  if (!ID.test(spec.id))
    throw new Error(
      `identifiant d'onglet de plugin invalide : ${spec.id} (attendu : plugin-<identifiant>)`,
    );
  registry.set(spec.id, spec);
  return () => {
    if (registry.get(spec.id) === spec) registry.delete(spec.id);
  };
}

/** Les onglets de plugins enregistrés, dans l'ordre d'enregistrement. */
export const artifactTabs = (): readonly ArtifactTabSpec[] => [...registry.values()];

/** `true` si `id` est un onglet de plugin enregistré (reconnu dans l'adresse). */
export const hasArtifactTab = (id: string): boolean => registry.has(id);

/** Retire tous les onglets de plugins (tests). */
export const resetArtifactTabs = (): void => {
  registry.clear();
};
