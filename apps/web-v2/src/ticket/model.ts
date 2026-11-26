import {
  isFieldVisible,
  type Artifact,
  type Field,
  type TrackerDefinition,
} from '@athena/web-core';
import { STATUS_TONES, type StatusTone } from '@athena/ui-v2';

/**
 * Ce que la fiche d'un ticket décide à partir de la définition de son tracker et du rôle de la personne : quelles transitions
 * proposer, quels champs montrer dans quelles sections, lesquels se modifient. Fonctions pures, sans rendu ni appel d'API : le
 * serveur reste le juge (il refuse une transition ou un champ interdit), la fiche ne fait qu'éviter d'offrir ce qui sera refusé
 * (règle 7 du plan).
 */

/** Le champ du titre : il s'écrit dans l'en-tête, pas dans les sections. */
export const TITLE_KEY = 'title';

/** Les rôles qui écrivent dans un ticket (`Core_updateArtifact`, `Core_transition`) ; `director` et `finance` lisent seulement. */
export const WRITE_ROLES: readonly string[] = [
  'athena-admin',
  'athena-pm',
  'athena-pmo',
  'athena-manager',
  'athena-qa',
  'athena-team-member',
];

export const canWriteTicket = (roles: readonly string[]): boolean =>
  roles.some((role) => WRITE_ROLES.includes(role));

const isAdmin = (roles: readonly string[]): boolean => roles.includes('athena-admin');

/** Teinte d'un statut : les douze noms de l'API, `gray` pour une teinte absente ou inconnue (palette du thème, jamais une couleur de l'API). */
export const toneOf = (color: unknown): StatusTone =>
  typeof color === 'string' && (STATUS_TONES as readonly string[]).includes(color)
    ? (color as StatusTone)
    : 'gray';

export interface TicketTransition {
  /** Nom envoyé à l'API (`POST …/transitions`, `name`). */
  name: string;
  /** Nom du statut d'arrivée. */
  toName: string;
  tone: StatusTone;
}

/**
 * Les transitions que la personne peut déclencher depuis l'état courant : celles qui partent de ce statut (ou de tous), dont les
 * conditions de rôle lui sont ouvertes. Une même transition n'est offerte qu'une fois. Un ticket dont le statut n'est pas dans la
 * définition n'en offre aucune.
 */
export function visibleTransitions(
  definition: TrackerDefinition | null,
  artifact: Pick<Artifact, 'status'>,
  roles: readonly string[],
): TicketTransition[] {
  if (!definition || !canWriteTicket(roles)) return [];
  const current = definition.statuses.find((s) => s.key === artifact.status);
  if (!current) return [];
  const seen = new Set<string>();
  const result: TicketTransition[] = [];
  for (const transition of definition.transitions) {
    if (transition.fromStatusId !== null && transition.fromStatusId !== current.id) continue;
    if (transition.toStatusId === current.id) continue;
    const allowed = (transition.conditions ?? []).every(
      (condition) =>
        condition.type !== 'role' || (condition.roles ?? []).some((role) => roles.includes(role)),
    );
    if (!allowed || seen.has(transition.name)) continue;
    const target = definition.statuses.find((s) => s.id === transition.toStatusId);
    if (!target) continue;
    seen.add(transition.name);
    result.push({ name: transition.name, toName: target.name, tone: toneOf(target.color) });
  }
  return result;
}

/** La personne lit ce champ : un champ à lecture restreinte n'est montré qu'aux rôles listés (et à l'administration). */
export function canReadField(field: Pick<Field, 'readRoles'>, roles: readonly string[]): boolean {
  if (!field.readRoles || field.readRoles.length === 0 || isAdmin(roles)) return true;
  return field.readRoles.some((role) => roles.includes(role));
}

/** La personne modifie ce champ : un rôle d'écriture du ticket, et les rôles du champ s'il en limite l'écriture. */
export function canWriteField(field: Pick<Field, 'writeRoles'>, roles: readonly string[]): boolean {
  if (!canWriteTicket(roles)) return false;
  if (!field.writeRoles || field.writeRoles.length === 0 || isAdmin(roles)) return true;
  return field.writeRoles.some((role) => roles.includes(role));
}

/** Les huit types de champ de l'API (`GET /v1/field-types`) ; tout autre nom est un type apporté par un plugin. */
export const BUILTIN_TYPES = [
  'text',
  'richtext',
  'number',
  'date',
  'select',
  'multiselect',
  'checkbox',
  'user',
] as const;
export const isPluginType = (type: string): boolean =>
  !(BUILTIN_TYPES as readonly string[]).includes(type);

/** Les types de champ que la fiche modifie en place : tous ceux de l'API. Les types des plugins se lisent seulement (`field-types.tsx`). */
export const EDITABLE_TYPES = BUILTIN_TYPES;
export type EditableType = (typeof EDITABLE_TYPES)[number];
export const isEditableType = (type: string): type is EditableType =>
  (EDITABLE_TYPES as readonly string[]).includes(type);

/**
 * Les rôles qui peuvent écrire ce champ quand la personne écrit le ticket mais pas lui : `null` sinon. Le champ se montre alors en
 * lecture seule avec la raison, au lieu d'être modifiable puis refusé (403) ; le serveur reste le juge.
 */
export function restrictionOf(
  field: Pick<Field, 'writeRoles'>,
  roles: readonly string[],
): readonly string[] | null {
  if (!canWriteTicket(roles) || canWriteField(field, roles)) return null;
  return field.writeRoles ?? null;
}

export interface Choice {
  id: string;
  /** Une valeur que le ticket garde et que la liste du champ ne propose plus : elle se retire, elle ne se rajoute pas. */
  stale: boolean;
}

/** Les valeurs choisies d'un champ à choix multiple (une valeur qui n'est pas une liste de textes se lit comme aucune). */
export const pickedOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** Les choix d'un champ à choix multiple : ceux de sa définition, puis les valeurs gardées qui n'y sont plus. */
export function choicesOf(field: Pick<Field, 'config'>, value: unknown): Choice[] {
  const listed = Array.isArray(field.config['options'])
    ? (field.config['options'] as unknown[]).filter((o): o is string => typeof o === 'string')
    : [];
  const stale = pickedOf(value).filter((v) => !listed.includes(v));
  return [
    ...listed.map((id) => ({ id, stale: false })),
    ...[...new Set(stale)].map((id) => ({ id, stale: true })),
  ];
}

/** La sélection après un (dé)cochage : dans l'ordre des choix, sans doublon ; `null` quand plus rien n'est coché (le champ est retiré). */
export function toggled(
  choices: readonly Choice[],
  picked: readonly string[],
  id: string,
  on: boolean,
): string[] | null {
  const next = new Set(picked);
  if (on) next.add(id);
  else next.delete(id);
  const ordered = choices.map((c) => c.id).filter((c) => next.has(c));
  return ordered.length === 0 ? null : ordered;
}

/** Les clés des champs que la fiche montre (corps et sections) : de quoi dire lesquels apparaissent ou disparaissent. */
export function shownKeys(layout: TicketLayout): string[] {
  return [...layout.content, ...layout.sections.flatMap((section) => section.fields)].map(
    (field) => field.key,
  );
}

/**
 * Les champs qui apparaissent ou disparaissent entre deux états de la fiche (une valeur modifiée en rend un autre visible ou non,
 * `visibleWhen`), par leur libellé : de quoi l'annoncer à qui ne voit pas la page changer.
 */
export function visibilityChanges(
  before: readonly string[],
  after: readonly string[],
  definition: Pick<TrackerDefinition, 'fields'> | null,
): { appeared: string[]; gone: string[] } {
  const labelOf = (key: string) => definition?.fields.find((f) => f.key === key)?.label ?? key;
  return {
    appeared: after.filter((key) => !before.includes(key)).map(labelOf),
    gone: before.filter((key) => !after.includes(key)).map(labelOf),
  };
}

export interface TicketSection {
  title: string;
  fields: Field[];
}

export interface TicketLayout {
  /** Les champs de contenu (texte riche) : le corps de la fiche, sous l'en-tête. */
  content: Field[];
  /** Les autres champs, par section, dans l'ordre de la disposition du tracker. */
  sections: TicketSection[];
}

const isTitle = (field: Field): boolean =>
  field.key === TITLE_KEY || field.semanticRole === 'title';

/**
 * Les champs à montrer selon la disposition du tracker (`layout.sections`, dans cet ordre, une clé inconnue est ignorée) ; sans
 * disposition, tous les champs de la définition dans une seule section. Le titre est écarté (il est dans l'en-tête), comme les champs
 * que les valeurs du ticket rendent invisibles (`visibleWhen`) ou que le rôle ne lit pas. Les champs de texte riche vont au corps de
 * la fiche, les autres aux sections ; une section vide disparaît.
 */
export function layoutOf(
  definition: TrackerDefinition | null,
  values: Record<string, unknown>,
  roles: readonly string[],
  untitled: string,
): TicketLayout {
  if (!definition) return { content: [], sections: [] };
  const byKey = new Map(definition.fields.map((field) => [field.key, field]));
  const shown = (field: Field | undefined): field is Field =>
    field !== undefined &&
    !isTitle(field) &&
    isFieldVisible(field, values) &&
    canReadField(field, roles);
  const groups =
    definition.layout && definition.layout.sections.length > 0
      ? definition.layout.sections.map((section) => ({
          title: section.title,
          fields: section.fields.map((entry) => byKey.get(entry.key)).filter(shown),
        }))
      : [{ title: untitled, fields: definition.fields.filter(shown) }];
  const content: Field[] = [];
  const sections: TicketSection[] = [];
  for (const group of groups) {
    const rest: Field[] = [];
    for (const field of group.fields) {
      if (field.type === 'richtext') content.push(field);
      else rest.push(field);
    }
    if (rest.length > 0) sections.push({ title: group.title, fields: rest });
  }
  return { content, sections };
}

/** Une valeur vide : absente, `null`, texte vide ou liste vide (`false` est une valeur). */
export const isEmptyValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

export type Parsed = { ok: true; value: unknown } | { ok: false; reason: 'number' | 'required' };

/**
 * La valeur d'un champ à partir de la saisie : texte brut (`text`, `richtext`), nombre (virgule ou point décimal), date (déjà
 * `AAAA-MM-JJ`), choix. Une saisie vide donne `null` (le champ est retiré), sauf si le champ est obligatoire.
 */
export function parseDraft(field: Pick<Field, 'type' | 'required'>, draft: string | null): Parsed {
  const text = draft === null ? '' : field.type === 'richtext' ? draft : draft.trim();
  if (text === '')
    return field.required ? { ok: false, reason: 'required' } : { ok: true, value: null };
  if (field.type === 'number') {
    const value = Number(text.replace(',', '.'));
    return Number.isFinite(value) ? { ok: true, value } : { ok: false, reason: 'number' };
  }
  return { ok: true, value: text };
}

/** La saisie de départ d'un champ : le texte de la valeur courante (nombre écrit tel quel). */
export const draftOf = (value: unknown): string =>
  value === undefined || value === null ? '' : String(value);

/** Les valeurs de l'API égales : même valeur ou même liste (l'ordre d'une liste compte). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (isEmptyValue(a) && isEmptyValue(b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => v === b[i]);
  return a === b;
}

/** Les valeurs du ticket avec les modifications en attente par-dessus ; `null` retire le champ. */
export function overlay(
  values: Record<string, unknown>,
  pending: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...values };
  for (const [key, value] of Object.entries(pending)) {
    if (value === null) delete merged[key];
    else merged[key] = value;
  }
  return merged;
}

/** Le titre du ticket, sans espaces autour ; chaîne vide s'il n'en a pas. */
export function titleOf(values: Record<string, unknown>): string {
  const title = values[TITLE_KEY];
  return typeof title === 'string' ? title.trim() : '';
}

/**
 * Ce que le serveur refuse, champ par champ. Ses détails s'écrivent `clé : problème` (validation, « obligatoire »), `champ inconnu :
 * clé` ou `Champ non accessible : clé` : chaque détail va au seul champ qu'il nomme. Un message qui ne nomme aucun champ envoyé n'est
 * pas rattaché à un champ au hasard : il revient dans `general`, que la fiche dit en haut.
 */
export function refusalsOf(
  error: { message: string; details: readonly string[] },
  keys: readonly string[],
): { byField: Record<string, string>; general: string | null } {
  const byField: Record<string, string> = {};
  const unmatched: string[] = [];
  for (const detail of error.details) {
    const key = keys.find((k) => detail.startsWith(`${k} :`) || detail.endsWith(`: ${k}`));
    if (key === undefined) {
      unmatched.push(detail);
      continue;
    }
    const text = detail.startsWith(`${key} :`) ? detail.slice(key.length + 2).trim() : detail;
    byField[key] = byField[key] ? `${byField[key]} ${text}` : text;
  }
  // Un seul champ envoyé : le refus est le sien, même quand le serveur ne l'a pas nommé.
  if (Object.keys(byField).length === 0 && keys.length === 1 && keys[0] !== undefined) {
    byField[keys[0]] = [error.message, ...unmatched].join(' ').trim();
    return { byField, general: null };
  }
  const general = [...(Object.keys(byField).length === 0 ? [error.message] : []), ...unmatched]
    .join(' ')
    .trim();
  return { byField, general: general === '' ? null : general };
}

/** Un validateur `required_fields` de la transition, connu du client : les champs absents qu'il exige (le serveur teste `undefined`), avant tout envoi. */
export function missingForTransition(
  definition: TrackerDefinition,
  transition: { name: string },
  values: Record<string, unknown>,
): Field[] {
  const raw = definition.transitions.find((t) => t.name === transition.name) as
    | { validators?: Array<{ type?: string; fields?: string[] }> }
    | undefined;
  const wanted = (raw?.validators ?? [])
    .filter((v) => v.type === 'required_fields')
    .flatMap((v) => v.fields ?? []);
  return wanted
    .map((key) => definition.fields.find((f) => f.key === key))
    .filter(
      (f): f is Field =>
        f !== undefined && values[f.key] === undefined && isFieldVisible(f, values),
    );
}

/**
 * La liste d'un champ à choix multiple quand quelqu'un d'autre a modifié le ticket entre-temps (409) : on n'applique que les cases
 * que la personne a touchées. `base` est la liste qu'elle a modifiée, `mine` le résultat de ses clics, `latest` la liste du serveur.
 * Une valeur qu'elle a ajoutée s'ajoute à celle du serveur, une valeur qu'elle a retirée s'en retire ; les autres cases sont celles du
 * serveur (une étiquette ajoutée par l'autre personne reste). Les valeurs du serveur gardent leur ordre, les ajouts viennent après.
 * `null` : plus aucune valeur (le champ est retiré).
 */
export function mergeLists(base: unknown, latest: unknown, mine: unknown): string[] | null {
  const before = pickedOf(base);
  const after = pickedOf(mine);
  const added = after.filter((v) => !before.includes(v));
  const removed = before.filter((v) => !after.includes(v));
  const merged = pickedOf(latest).filter((v) => !removed.includes(v));
  for (const v of added) if (!merged.includes(v)) merged.push(v);
  return merged.length === 0 ? null : merged;
}
