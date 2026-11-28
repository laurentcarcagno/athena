import {
  isFieldVisible,
  projectOfTarget,
  trackerOfTarget,
  type CreateTarget,
  type Field,
  type TrackerDefinition,
} from '@athena/web-core';

/**
 * Le modèle de la création contextuelle (L30, ADR-0003) : la cible déduite de l'adresse (`targetOf` de `web-core`), les
 * champs à montrer d'abord et la charge envoyée au serveur. Fonctions pures, sans rendu ni appel d'API.
 */

/** Une option de sélecteur : un projet ou un tracker. */
export interface Option {
  key: string;
  name: string;
}

/** Lit `GET /v1/projects` ou `GET /v1/projects/:p/trackers` ; une réponse illisible vaut « aucune option ». */
export function readOptions(raw: unknown): Option[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is { key: string; name: string } =>
        !!row &&
        typeof row === 'object' &&
        typeof (row as { key?: unknown }).key === 'string' &&
        typeof (row as { name?: unknown }).name === 'string',
    )
    .map((row) => ({ key: row.key, name: row.name }));
}

/**
 * Les champs montrés d'abord (T-0146) : les obligatoires et la description (rôle sémantique `description`, ou clé
 * `description`) ; les autres attendent sous « Plus de champs ».
 */
export function essentialOf(fields: readonly Field[]): Field[] {
  return fields.filter(
    (f) => f.required || f.semanticRole === 'description' || f.key === 'description',
  );
}

/** La valeur envoyée pour un champ, d'après sa saisie : vide vaut « non renseigné » (le champ part de la charge). */
export function coerceCreate(field: Field, raw: unknown): unknown {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'string') {
    if (raw.trim() === '') return undefined;
    if (field.type === 'number') return Number(raw);
    return raw;
  }
  if (field.type === 'checkbox') return raw === true;
  if (field.type === 'multiselect') return Array.isArray(raw) ? raw.map(String) : undefined;
  return raw;
}

/**
 * La charge du `POST …/trackers/:t/artifacts` : chaque champ visible (la condition `visibleWhen` est réévaluée avec les
 * valeurs saisies, comme à la v1) et renseigné part ; un champ masqué ou vide n'est pas envoyé.
 */
export function payloadOf(
  def: TrackerDefinition,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of def.fields) {
    if (!isFieldVisible(field, values)) continue;
    const value = coerceCreate(field, values[field.key]);
    if (value !== undefined) payload[field.key] = value;
  }
  return payload;
}

/** Clé stable de la cible déduite de l'adresse : un effet ne rejoue pas quand l'objet cible est recréé à chaque rendu. */
export const targetKeyOf = (target: CreateTarget): string =>
  `${target.scope}:${projectOfTarget(target) ?? ''}:${trackerOfTarget(target) ?? ''}`;

/** Le projet et le tracker choisis dans le dialogue, d'après la cible et des sélections faites. */
export const projectOfChoice = (target: CreateTarget, chosen: string): string =>
  chosen || projectOfTarget(target) || '';
export const trackerOfChoice = (target: CreateTarget, chosen: string): string =>
  chosen || trackerOfTarget(target) || '';
