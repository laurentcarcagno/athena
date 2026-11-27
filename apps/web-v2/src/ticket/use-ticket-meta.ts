import { useEffect, useState } from 'react';
import { api } from '@athena/web-core';

/**
 * Ce que l'en-tête de la fiche dit en plus du ticket : qui l'a créé, qui l'a modifié en dernier et quand — lu dans l'historique
 * (`useTicketHistory`, onglet Historique depuis L28), révision par révision. Tout est facultatif : une lecture refusée ou en
 * panne laisse l'en-tête sans cette ligne, jamais en erreur (la fiche est lisible sans elle).
 */
export interface TicketMeta {
  createdBy: string | null;
  modifiedBy: string | null;
  modifiedAt: string | null;
}

export const NO_META: TicketMeta = { createdBy: null, modifiedBy: null, modifiedAt: null };

/** L'historique rend les révisions de la plus récente à la première (`Core_history`). */
export function metaOf(revisions: readonly { actor: string; at: string }[]): TicketMeta {
  const newest = revisions[0];
  const oldest = revisions[revisions.length - 1];
  if (!newest || !oldest) return NO_META;
  return { createdBy: oldest.actor, modifiedBy: newest.actor, modifiedAt: newest.at };
}

let types: Promise<Map<string, string>> | null = null;

/** Les noms des types de tracker (`GET /v1/tracker-types`), lus une fois pour la session. */
function readTypes(): Promise<Map<string, string>> {
  types ??= api<Array<{ key: string; name: string }>>('GET', '/v1/tracker-types')
    .then((list) => new Map((Array.isArray(list) ? list : []).map((t) => [t.key, t.name])))
    .catch(() => {
      types = null; // une panne ne reste pas : la lecture suivante réessaie
      return new Map<string, string>();
    });
  return types;
}

/** Le nom du type du tracker, ou `null` (type inconnu, lecture refusée). */
export function useTrackerTypeName(typeKey: string | null | undefined): string | null {
  const [names, setNames] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    let live = true;
    if (typeKey) void readTypes().then((map) => live && setNames(map));
    return () => {
      live = false;
    };
  }, [typeKey]);
  return (typeKey && names?.get(typeKey)) || null;
}

/** Remet à zéro la lecture des types (tests). */
export const resetTrackerTypes = (): void => {
  types = null;
};
