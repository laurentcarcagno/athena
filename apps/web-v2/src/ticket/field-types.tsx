import type { ReactNode } from 'react';
import type { Field } from '@athena/web-core';

/**
 * L'emplacement `fieldType` des plugins dans la fiche. Un plugin enregistre côté serveur un type de champ qui **valide** une valeur
 * (`fieldTypes`, `GET /v1/field-types`) ; l'API ne décrit aucune façon de l'afficher ou de la modifier (B-14 de `besoins-api.md`).
 * Tant que ce contrat manque, un champ d'un type inconnu de l'interface (tout nom hors des huit types de l'API) se lit en texte, en
 * lecture seule, marqué « plugin » (`FieldRow`).
 *
 * L'emplacement est stable et vide : `registerFieldType(nom, lecture)` donne la lecture d'un type (un nœud React à partir de la valeur
 * et du champ) et rend la fonction qui la retire. Rien ne l'appelle aujourd'hui ; il fixe où se brancheront les plugins, sans
 * changer la fiche (même rôle que les emplacements des plugins du rail et des onglets).
 */
export type FieldTypeReader = (value: unknown, field: Field) => ReactNode;

const readers = new Map<string, FieldTypeReader>();

export function registerFieldType(name: string, read: FieldTypeReader): () => void {
  readers.set(name, read);
  return () => {
    if (readers.get(name) === read) readers.delete(name);
  };
}

export const fieldTypeReader = (name: string): FieldTypeReader | undefined => readers.get(name);

/**
 * La lecture par défaut d'une valeur dont le type est inconnu : un texte ou un nombre tel quel, oui ou non pour un booléen, les
 * éléments d'une liste séparés par une virgule, le JSON compact d'un objet. Une valeur vide donne une chaîne vide.
 */
export function plainReading(value: unknown, words: { yes: string; no: string }): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  if (Array.isArray(value)) return value.map((item) => plainReading(item, words)).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
