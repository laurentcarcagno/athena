import { STATUS_TONES, type StatusTone } from '@athena/ui-v2';
import { readFields, type TrackerField } from './tracker-fields-model';

/**
 * Le modèle des sections Statuts, Workflow, Disposition de la fiche, Général et Administrateurs de l'écran
 * Paramètres du tracker (`/p/:p/parametres/trackers/:tracker`, lot L64, phase J) : fonctions pures, sans rendu ni
 * appel d'API.
 *
 * Contrat de l'API figée (tag Core) :
 * - `GET /v1/projects/{project}/trackers/{tracker}` → définition complète : champs, statuts (avec teinte nommée),
 *   transitions (par identifiants de statut), disposition (`layout`, `null` = automatique), `typeKey`,
 *   `historyMode` ;
 * - `POST …/statuses` (`AddStatusBody` : `{ key, name, category, color? }`, clé `^[a-z][a-z0-9_]{0,39}$`) ;
 * - `PATCH …/statuses/{status}` (`PatchStatusBody` strict : `{ name?, category?, color? }`, `color: null` revient à
 *   la teinte de la catégorie ; la clé est immuable, il n'existe pas de suppression) ;
 * - `POST …/transitions` (`AddTransitionBody` : `{ name, from: string|null, to: string, … }`, `from: null` =
 *   depuis tout état ; pas de modification ni de suppression) ;
 * - `PATCH …/layout` (`{ layout }`, `null` = disposition automatique ; validée contre les champs connus) ;
 * - `PATCH …/type` (`{ typeKey }`, `null` détache le type) et `PATCH …/history-mode` (`{ mode: direct |
 *   merge_request }`) ;
 * - `GET …/admins`, `PUT/DELETE …/admins/{subject}` (réservés au responsable du projet et à l'administrateur) ;
 * - `GET /v1/tracker-types` (types livrés + ceux de l'organisation), `GET /v1/users` (comptes).
 *
 * Règle de la phase J : toute modification affiche un aperçu d'impact **avant** validation. L'API n'a d'opération
 * d'aperçu que pour les champs (`Core_fieldImpact`) : pour statuts, transitions, disposition, type, mode d'historique
 * et administrateurs délégués, l'aperçu est calculé ici depuis les lectures (B-19, comme D-57/D-58).
 */

// ————————————————————————————————————————————————————————————————————————————
// Statuts

/** Les trois catégories de statut de l'API (`AddStatusBody`). */
export const STATUS_CATEGORIES = ['todo', 'in_progress', 'done'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const isStatusCategory = (value: string): value is StatusCategory =>
  (STATUS_CATEGORIES as readonly string[]).includes(value);

/** Clé de statut (`addStatus` : minuscules, chiffres, tiret bas). */
export const STATUS_KEY = /^[a-z][a-z0-9_]{0,39}$/;

/** Les 12 teintes nommées de l'API (`apps/api/src/core/hues.ts`), dans l'ordre des jetons `color.hue.*`. */
export const HUES: readonly StatusTone[] = STATUS_TONES;

export const isHue = (value: unknown): value is StatusTone =>
  typeof value === 'string' && (HUES as readonly string[]).includes(value);

/** Teinte de la catégorie quand le statut n'en choisit pas (comme la v1 et la fiche v2). */
export function categoryToneOf(category: string): StatusTone {
  return category === 'done' ? 'green' : category === 'in_progress' ? 'yellow' : 'gray';
}

/** Un statut de la définition du tracker. */
export interface StatusView {
  id: string;
  key: string;
  name: string;
  category: StatusCategory;
  color: StatusTone | null;
  position: number;
}

/** La teinte réellement affichée : celle choisie, sinon celle de la catégorie. */
export const toneOfStatus = (status: Pick<StatusView, 'category' | 'color'>): StatusTone =>
  status.color ?? categoryToneOf(status.category);

/** Lit défensivement le tableau `statuses` de la définition du tracker. */
export function readStatuses(raw: unknown): StatusView[] {
  if (!Array.isArray(raw)) return [];
  const out: StatusView[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const key = typeof r['key'] === 'string' ? r['key'] : '';
    if (key === '') continue;
    const category = typeof r['category'] === 'string' && isStatusCategory(r['category'])
      ? r['category']
      : 'todo';
    out.push({
      id: typeof r['id'] === 'string' ? r['id'] : key,
      key,
      name: typeof r['name'] === 'string' && r['name'] !== '' ? r['name'] : key,
      category,
      color: isHue(r['color']) ? r['color'] : null,
      position:
        typeof r['position'] === 'number' && Number.isFinite(r['position'])
          ? Math.trunc(r['position'])
          : out.length,
    });
  }
  return out.sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
}

// ————————————————————————————————————————————————————————————————————————————
// Transitions (la définition rend des identifiants de statut : on les résout en clés)

/** Une transition du workflow, résolue en clés de statut (`fromKey: null` = depuis tout état). */
export interface TransitionView {
  id: string;
  name: string;
  fromKey: string | null;
  toKey: string;
  conditions: unknown[];
  validators: unknown[];
  postActions: unknown[];
}

const unknownArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Lit le tableau `transitions` de la définition en résolvant `fromStatusId`/`toStatusId` en clés. */
export function readTransitions(raw: unknown, statuses: readonly StatusView[]): TransitionView[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map(statuses.map((s) => [s.id, s.key]));
  const out: TransitionView[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const toKey =
      typeof r['toStatusId'] === 'string' ? (byId.get(r['toStatusId']) ?? null) : null;
    if (toKey === null) continue; // statut cible inconnu : la transition n'est pas affichable
    const fromKey =
      r['fromStatusId'] === null || r['fromStatusId'] === undefined
        ? null
        : typeof r['fromStatusId'] === 'string'
          ? (byId.get(r['fromStatusId']) ?? null)
          : null;
    out.push({
      id: typeof r['id'] === 'string' ? r['id'] : `${fromKey ?? '*'}->${toKey}:${out.length}`,
      name: typeof r['name'] === 'string' && r['name'] !== '' ? r['name'] : toKey,
      fromKey,
      toKey,
      conditions: unknownArray(r['conditions']),
      validators: unknownArray(r['validators']),
      postActions: unknownArray(r['postActions']),
    });
  }
  return out;
}

/** Les transitions qui arrivent à / partent d'un statut. */
export function transitionsOfStatus(
  transitions: readonly TransitionView[],
  statusKey: string,
): { incoming: number; outgoing: number } {
  let incoming = 0;
  let outgoing = 0;
  for (const t of transitions) {
    if (t.toKey === statusKey) incoming += 1;
    if (t.fromKey === statusKey || t.fromKey === null) outgoing += 1;
  }
  return { incoming, outgoing };
}

// ————————————————————————————————————————————————————————————————————————————
// Définition complète du tracker

/** La disposition de la fiche (`layout`), telle que l'API la rend. */
export type Span = 1 | 2 | 3;
export interface LayoutFieldView {
  key: string;
  span: Span;
}
export interface LayoutSectionView {
  title: string;
  fields: LayoutFieldView[];
}
export interface LayoutView {
  sections: LayoutSectionView[];
}

/** `GET /v1/projects/{project}/trackers/{tracker}`, lu défensivement en entier. */
export interface TrackerDefView {
  key: string;
  name: string;
  schemaVersion: number;
  typeKey: string | null;
  historyMode: HistoryMode;
  layout: LayoutView | null;
  fields: TrackerField[];
  statuses: StatusView[];
  transitions: TransitionView[];
}

/** Mode d'historique du tracker (`SetHistoryModeBody`). */
export const HISTORY_MODES = ['direct', 'merge_request'] as const;
export type HistoryMode = (typeof HISTORY_MODES)[number];

export const isHistoryMode = (value: unknown): value is HistoryMode =>
  typeof value === 'string' && (HISTORY_MODES as readonly string[]).includes(value);

const SPANS: readonly Span[] = [1, 2, 3];
const spanOf = (value: unknown): Span =>
  typeof value === 'number' && (SPANS as readonly number[]).includes(value) ? (value as Span) : 1;

/** Lit `layout` (défensif) ; `null` si absent ou illisible (disposition automatique). */
export function readLayout(raw: unknown): LayoutView | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r['sections'])) return null;
  const sections: LayoutSectionView[] = [];
  for (const section of r['sections']) {
    if (!section || typeof section !== 'object') continue;
    const s = section as Record<string, unknown>;
    if (!Array.isArray(s['fields'])) continue;
    const fields: LayoutFieldView[] = [];
    for (const field of s['fields']) {
      if (!field || typeof field !== 'object') continue;
      const f = field as Record<string, unknown>;
      const key = typeof f['key'] === 'string' ? f['key'] : '';
      if (key === '') continue;
      fields.push({ key, span: spanOf(f['span']) });
    }
    sections.push({ title: typeof s['title'] === 'string' ? s['title'] : '', fields });
  }
  return { sections };
}

/** Lit la définition complète du tracker (`GET …/trackers/:t`), tous champs défensivement. */
export function readTrackerDef(raw: unknown): TrackerDefView {
  const r = (raw ?? {}) as Record<string, unknown>;
  const statuses = readStatuses(r['statuses']);
  const key = typeof r['key'] === 'string' ? r['key'] : '';
  return {
    key,
    name: typeof r['name'] === 'string' && r['name'] !== '' ? r['name'] : key,
    schemaVersion:
      typeof r['schemaVersion'] === 'number' && Number.isFinite(r['schemaVersion'])
        ? Math.trunc(r['schemaVersion'])
        : 0,
    typeKey: typeof r['typeKey'] === 'string' ? r['typeKey'] : null,
    historyMode: isHistoryMode(r['historyMode']) ? r['historyMode'] : 'direct',
    layout: readLayout(r['layout']),
    fields: readFields(r['fields']),
    statuses,
    transitions: readTransitions(r['transitions'], statuses),
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Écritures : corps validés comme les schémas zod de l'API

/** Clé de type de tracker (`SetTypeBody`). */
export const TYPE_KEY_RE = /^[a-z][a-z0-9-]{1,39}$/;

export interface AddStatusForm {
  key: string;
  name: string;
  category: StatusCategory;
  /** `null` = teinte de la catégorie. */
  color: StatusTone | null;
}

export const EMPTY_ADD_STATUS: AddStatusForm = {
  key: '',
  name: '',
  category: 'todo',
  color: null,
};

/** Le corps de `POST …/statuses` (`AddStatusBody`) ; `null` si invalide. */
export function addStatusBodyOf(
  form: AddStatusForm,
  existingKeys: readonly string[],
): Record<string, unknown> | null {
  const key = form.key.trim();
  if (!STATUS_KEY.test(key) || existingKeys.includes(key)) return null;
  const name = form.name.trim();
  if (name.length < 1 || name.length > 100) return null;
  if (!isStatusCategory(form.category)) return null;
  if (form.color !== null && !isHue(form.color)) return null;
  return { key, name, category: form.category, color: form.color };
}

export interface PatchStatusForm {
  name: string;
  category: StatusCategory;
  /** `null` = revenir à la teinte de la catégorie. */
  color: StatusTone | null;
}

export const patchFormOf = (status: StatusView): PatchStatusForm => ({
  name: status.name,
  category: status.category,
  color: status.color,
});

/** Les changements d'une modification de statut (avant → après) ; `color` à `null` = teinte de la catégorie. */
export function diffStatusPatch(
  before: StatusView,
  form: PatchStatusForm,
): { name: { from: string; to: string } | null; category: { from: StatusCategory; to: StatusCategory } | null; color: { from: StatusTone | null; to: StatusTone | null } | null } {
  const changed = <T>(from: T, to: T): { from: T; to: T } | null =>
    JSON.stringify(from) === JSON.stringify(to) ? null : { from, to };
  return {
    name: changed(before.name, form.name.trim()),
    category: changed(before.category, form.category),
    color: changed(before.color, form.color),
  };
}

/**
 * Le corps de `PATCH …/statuses/{status}` (`PatchStatusBody`, strict) : seules les clés changées sont envoyées ;
 * `color` peut être `null` (retour à la teinte de la catégorie). `null` si le formulaire est invalide.
 */
export function patchStatusBodyOf(
  before: StatusView,
  form: PatchStatusForm,
): Record<string, unknown> | null {
  const name = form.name.trim();
  if (name.length < 1 || name.length > 100) return null;
  if (!isStatusCategory(form.category)) return null;
  if (form.color !== null && !isHue(form.color)) return null;
  const diff = diffStatusPatch(before, form);
  const body: Record<string, unknown> = {};
  if (diff.name !== null) body['name'] = name;
  if (diff.category !== null) body['category'] = form.category;
  if (diff.color !== null) body['color'] = form.color;
  return body;
}

export interface AddTransitionForm {
  name: string;
  /** Clé du statut de départ ; `null` = depuis tout état. */
  from: string | null;
  /** Clé du statut d'arrivée. */
  to: string;
}

/**
 * Le corps de `POST …/transitions` (`AddTransitionBody`) ; `null` si invalide. `from: null` = depuis tout état ;
 * une transition d'un statut vers lui-même est refusée côté client (l'API ne la filtrerait pas).
 */
export function addTransitionBodyOf(
  form: AddTransitionForm,
  statuses: readonly StatusView[],
): Record<string, unknown> | null {
  const name = form.name.trim();
  if (name.length < 1 || name.length > 100) return null;
  const keys = new Set(statuses.map((s) => s.key));
  if (form.from !== null && !keys.has(form.from)) return null;
  if (!keys.has(form.to)) return null;
  if (form.from !== null && form.from === form.to) return null;
  return { name, from: form.from, to: form.to };
}

/** Le corps de `PATCH …/type` (`SetTypeBody`) ; `null` détache le type. */
export function setTypeBodyOf(typeKey: string | null, knownTypes: readonly string[]): Record<string, unknown> | null {
  if (typeKey === null) return { typeKey: null };
  if (!TYPE_KEY_RE.test(typeKey) || !knownTypes.includes(typeKey)) return null;
  return { typeKey };
}

/** Le corps de `PATCH …/history-mode` (`SetHistoryModeBody`). */
export function setHistoryModeBodyOf(mode: string): Record<string, unknown> | null {
  return isHistoryMode(mode) ? { mode } : null;
}

// ————————————————————————————————————————————————————————————————————————————
// Types de tracker (`GET /v1/tracker-types`)

export interface TrackerTypeView {
  key: string;
  name: string;
  description: string;
  category: string;
  builtin: boolean;
  modified: boolean;
}

/** Lit `GET /v1/tracker-types` (défensif) : types livrés et types de l'organisation. */
export function readTrackerTypes(raw: unknown): TrackerTypeView[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerTypeView[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const key = typeof r['key'] === 'string' ? r['key'] : '';
    if (key === '') continue;
    out.push({
      key,
      name: typeof r['name'] === 'string' && r['name'] !== '' ? r['name'] : key,
      description: typeof r['description'] === 'string' ? r['description'] : '',
      category: typeof r['category'] === 'string' ? r['category'] : '',
      builtin: r['builtin'] === true,
      modified: r['modified'] === true,
    });
  }
  return out;
}

// ————————————————————————————————————————————————————————————————————————————
// Disposition de la fiche (logique pure, reprise de la v1 `apps/web/src/lib/layout.ts`)

export const SECTION_LIMIT = 20;
export const FIELD_LIMIT = 100;

/** Les types de champ affichés en pleine largeur (3 colonnes) par la disposition automatique. */
export const LONG_TYPES = new Set(['richtext', 'multiselect']);

export interface FieldLite {
  key: string;
  label: string;
  type: string;
  semanticRole?: string | null;
}

/**
 * Disposition automatique : le titre en pleine largeur, les attributs courts sur une colonne, puis les textes
 * longs en pleine largeur dans une seconde section. C'est ce que voit la fiche tant qu'elle n'est pas personnalisée.
 */
export function autoLayout(
  fields: readonly FieldLite[],
  titles: { general: string; details: string },
): LayoutView {
  const main: LayoutFieldView[] = [];
  const long: LayoutFieldView[] = [];
  for (const f of fields) {
    if (f.semanticRole === 'title') main.unshift({ key: f.key, span: 3 });
    else if (LONG_TYPES.has(f.type)) long.push({ key: f.key, span: 3 });
    else main.push({ key: f.key, span: 1 });
  }
  const sections: LayoutSectionView[] = [];
  if (main.length) sections.push({ title: long.length ? titles.general : '', fields: main });
  if (long.length) sections.push({ title: titles.details, fields: long });
  return { sections: sections.length ? sections : [{ title: '', fields: [] }] };
}

/** Retire les clés inconnues et les doublons (un champ supprimé du tracker disparaît de la disposition). */
export function sanitizeLayout(
  layout: LayoutView,
  fields: readonly FieldLite[],
): LayoutView {
  const known = new Set(fields.map((f) => f.key));
  const seen = new Set<string>();
  return {
    sections: layout.sections.map((s) => ({
      ...s,
      fields: s.fields.filter((f) => {
        if (!known.has(f.key) || seen.has(f.key)) return false;
        seen.add(f.key);
        return true;
      }),
    })),
  };
}

export const placedKeysOf = (layout: LayoutView): Set<string> =>
  new Set(layout.sections.flatMap((s) => s.fields.map((f) => f.key)));

/** Les champs absents de la disposition : la fiche les affiche à la suite (jamais masqués). */
export const unplacedOf = (
  layout: LayoutView,
  fields: readonly FieldLite[],
): FieldLite[] => {
  const placed = placedKeysOf(layout);
  return fields.filter((f) => !placed.has(f.key));
};

const clone = (l: LayoutView): LayoutView => ({
  sections: l.sections.map((s) => ({ ...s, fields: s.fields.map((f) => ({ ...f })) })),
});

const locate = (l: LayoutView, key: string): { s: number; i: number } | null => {
  for (let s = 0; s < l.sections.length; s++) {
    const i = l.sections[s]!.fields.findIndex((f) => f.key === key);
    if (i >= 0) return { s, i };
  }
  return null;
};

/** Avance ou recule un champ d'une position ; en bout de section il passe dans la section voisine. */
export function moveFieldInLayout(layout: LayoutView, key: string, delta: -1 | 1): LayoutView {
  const at = locate(layout, key);
  if (!at) return layout;
  const next = clone(layout);
  const [field] = next.sections[at.s]!.fields.splice(at.i, 1);
  const target = at.i + delta;
  if (target >= 0 && target <= next.sections[at.s]!.fields.length) {
    next.sections[at.s]!.fields.splice(target, 0, field!);
    return next;
  }
  const s = at.s + delta;
  if (s < 0 || s >= next.sections.length) {
    next.sections[at.s]!.fields.splice(at.i, 0, field!);
    return layout;
  }
  next.sections[s]!.fields.splice(
    delta === 1 ? 0 : next.sections[s]!.fields.length,
    0,
    field!,
  );
  return next;
}

/** Place un champ (déjà placé ou non) dans une section, avant `beforeKey` ou à la fin. */
export function placeFieldInLayout(
  layout: LayoutView,
  key: string,
  section: number,
  beforeKey?: string,
  span?: Span,
): LayoutView {
  if (section < 0 || section >= layout.sections.length || key === beforeKey) return layout;
  const next = clone(layout);
  const at = locate(next, key);
  const previous = at ? next.sections[at.s]!.fields.splice(at.i, 1)[0] : undefined;
  const field: LayoutFieldView = { key, span: span ?? previous?.span ?? 1 };
  const list = next.sections[section]!.fields;
  const index = beforeKey ? list.findIndex((f) => f.key === beforeKey) : -1;
  list.splice(index >= 0 ? index : list.length, 0, field);
  return next;
}

/** Retire un champ de la disposition (il reste affiché à la suite de la fiche). */
export function removeFieldFromLayout(layout: LayoutView, key: string): LayoutView {
  return {
    sections: layout.sections.map((s) => ({
      ...s,
      fields: s.fields.filter((f) => f.key !== key),
    })),
  };
}

export function setSpanOf(layout: LayoutView, key: string, span: Span): LayoutView {
  return {
    sections: layout.sections.map((s) => ({
      ...s,
      fields: s.fields.map((f) => (f.key === key ? { ...f, span } : f)),
    })),
  };
}

export function renameSectionOf(layout: LayoutView, index: number, title: string): LayoutView {
  return {
    sections: layout.sections.map((s, i) => (i === index ? { ...s, title } : s)),
  };
}

export function addSectionToLayout(layout: LayoutView, title = ''): LayoutView {
  return layout.sections.length >= SECTION_LIMIT
    ? layout
    : { sections: [...layout.sections, { title, fields: [] }] };
}

/** Supprime une section ; ses champs deviennent « non placés ». Il reste toujours au moins une section. */
export function removeSectionOf(layout: LayoutView, index: number): LayoutView {
  if (layout.sections.length <= 1)
    return { sections: [{ ...layout.sections[0]!, fields: [] }] };
  return { sections: layout.sections.filter((_, i) => i !== index) };
}

export function moveSectionOf(layout: LayoutView, index: number, delta: -1 | 1): LayoutView {
  const target = index + delta;
  if (target < 0 || target >= layout.sections.length) return layout;
  const sections = [...layout.sections];
  [sections[index], sections[target]] = [sections[target]!, sections[index]!];
  return { sections };
}

/**
 * Disposition envoyée au serveur : sans clé inconnue ni doublon, sans section vide sans titre (hors cas unique) ;
 * c'est aussi la validation que l'API applique (`layoutProblems`).
 */
export function forSaveLayout(layout: LayoutView, fields: readonly FieldLite[]): LayoutView {
  const clean = sanitizeLayout(layout, fields);
  const kept = clean.sections.filter((s) => s.fields.length > 0 || s.title.trim() !== '');
  return {
    sections: (kept.length ? kept : [{ title: '', fields: [] }]).map((s) => ({
      ...s,
      title: s.title.trim(),
    })),
  };
}

/** Erreurs de cohérence entre une disposition et les champs du tracker (liste vide si valide) — comme l'API. */
export function layoutProblemsOf(
  layout: LayoutView,
  fieldKeys: readonly string[],
): string[] {
  const known = new Set(fieldKeys);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const section of layout.sections) {
    if (section.fields.length > FIELD_LIMIT)
      out.push(`disposition : plus de ${FIELD_LIMIT} champs dans une section`);
    for (const f of section.fields) {
      if (!known.has(f.key)) out.push(`disposition : champ inconnu ${f.key}`);
      else if (seen.has(f.key)) out.push(`disposition : champ placé deux fois ${f.key}`);
      seen.add(f.key);
    }
  }
  if (layout.sections.length > SECTION_LIMIT)
    out.push(`disposition : plus de ${SECTION_LIMIT} sections`);
  return out;
}

/** Où se trouve un champ dans une disposition : « section|position|largeur » (par index, pour l'aperçu d'impact). */
export function placementOf(layout: LayoutView, key: string): string | null {
  for (let s = 0; s < layout.sections.length; s++) {
    const index = layout.sections[s]!.fields.findIndex((f) => f.key === key);
    if (index >= 0) return `${s}|${index}|${layout.sections[s]!.fields[index]!.span}`;
  }
  return null;
}

export interface LayoutDiffEntry {
  key: string;
  from: string | null;
  to: string | null;
}

/**
 * Les changements entre deux dispositions, pour l'aperçu d'impact avant validation : champs déplacés (la placement
 * « section|position|largeur » change) ou retirés (ils seront affichés à la suite de la fiche), sections
 * ajoutées/retirées/renommées.
 */
export function layoutDiffOf(
  before: LayoutView | null,
  after: LayoutView,
  fields: readonly FieldLite[],
): {
  moved: LayoutDiffEntry[];
  unplaced: string[];
  sectionsAdded: number;
  sectionsRemoved: number;
  sectionsRenamed: { from: string; to: string }[];
} {
  const base = before ?? { sections: [] };
  const placedBefore = placedKeysOf(base);
  const placedAfter = placedKeysOf(after);
  const moved: LayoutDiffEntry[] = [];
  for (const key of placedAfter) {
    const from = placementOf(base, key);
    const to = placementOf(after, key);
    if (from !== to) moved.push({ key, from, to });
  }
  for (const key of placedBefore) {
    if (!placedAfter.has(key)) moved.push({ key, from: placementOf(base, key), to: null });
  }
  const unplaced = fields.filter((f) => !placedAfter.has(f.key)).map((f) => f.key);
  const beforeTitles = base.sections.map((s) => s.title.trim());
  const afterTitles = after.sections.map((s) => s.title.trim());
  const common = Math.min(beforeTitles.length, afterTitles.length);
  const renamed: { from: string; to: string }[] = [];
  for (let i = 0; i < common; i++) {
    if (beforeTitles[i] !== afterTitles[i])
      renamed.push({ from: beforeTitles[i] ?? '', to: afterTitles[i] ?? '' });
  }
  return {
    moved,
    unplaced,
    sectionsAdded: Math.max(0, afterTitles.length - beforeTitles.length),
    sectionsRemoved: Math.max(0, beforeTitles.length - afterTitles.length),
    sectionsRenamed: renamed,
  };
}

/** Le libellé d'un champ, pour nommer un déplacement dans l'aperçu d'impact. */
export const labelOfField = (
  fields: readonly FieldLite[],
  key: string,
): string => fields.find((f) => f.key === key)?.label ?? key;

// ————————————————————————————————————————————————————————————————————————————
// Graphe du workflow (machine à états, disposition reprise de la v1 `WorkflowEditor`)

export const WF_NODE = { w: 148, h: 46, gapX: 150, gapY: 60, pad: 24 };

/** Nœud « tout état », pour les transitions sans statut de départ. */
export const ANY_NODE = '__any__';

export interface LaidNode {
  id: string;
  key: string | null;
  label: string;
  category: string;
  tone: StatusTone;
  x: number;
  y: number;
}

export interface LaidEdge {
  id: string;
  name: string;
  from: string;
  to: string;
  path: string;
  labelX: number;
  labelY: number;
  dashed: boolean;
}

export interface WorkflowLayout {
  width: number;
  height: number;
  nodes: LaidNode[];
  edges: LaidEdge[];
}

const COLUMNS: readonly string[] = ['todo', 'in_progress', 'done'];

/** Point où le segment centre → `toward` quitte le rectangle du nœud. */
function boundary(
  node: LaidNode,
  toward: { x: number; y: number },
): { x: number; y: number } {
  const cx = node.x + WF_NODE.w / 2;
  const cy = node.y + WF_NODE.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const scale = Math.min(
    WF_NODE.w / 2 / Math.abs(dx || 1e-9),
    WF_NODE.h / 2 / Math.abs(dy || 1e-9),
  );
  return { x: cx + dx * scale, y: cy + dy * scale };
}

/**
 * Disposition d'une machine à états : une colonne par catégorie (à faire, en cours, terminé), plus une colonne
 * « Tout état » pour les transitions sans statut de départ. Les transitions parallèles sont courbées.
 * Le nœud « tout état » a l'identifiant `ANY_NODE` et la clé `null`.
 */
export function layoutWorkflow(
  statuses: readonly StatusView[],
  transitions: readonly TransitionView[],
  withAny: boolean,
): WorkflowLayout {
  const needAny = withAny || transitions.some((t) => t.fromKey === null);
  const offset = needAny ? 1 : 0;
  const rows = new Map<string, number>();
  const nodes: LaidNode[] = [];
  for (const s of statuses) {
    const col = Math.max(COLUMNS.indexOf(s.category), 0) + offset;
    const row = rows.get(s.category) ?? 0;
    rows.set(s.category, row + 1);
    nodes.push({
      id: s.id,
      key: s.key,
      label: s.name,
      category: s.category,
      tone: toneOfStatus(s),
      x: WF_NODE.pad + col * (WF_NODE.w + WF_NODE.gapX),
      y: WF_NODE.pad + row * (WF_NODE.h + WF_NODE.gapY),
    });
  }
  const maxRows = Math.max(1, ...rows.values());
  const height = WF_NODE.pad * 2 + maxRows * WF_NODE.h + (maxRows - 1) * WF_NODE.gapY;
  if (needAny)
    nodes.unshift({
      id: ANY_NODE,
      key: null,
      label: '',
      category: 'any',
      tone: 'gray',
      x: WF_NODE.pad,
      y: (height - WF_NODE.h) / 2,
    });
  const width =
    WF_NODE.pad * 2 + (COLUMNS.length + offset) * WF_NODE.w + (COLUMNS.length + offset - 1) * WF_NODE.gapX;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const idOfKey = new Map(statuses.map((s) => [s.key, s.id]));
  const pairKey = (a: string, b: string) => [a, b].sort().join('|');
  const pairTotal = new Map<string, number>();
  for (const t of transitions) {
    const k = pairKey(t.fromKey === null ? ANY_NODE : (idOfKey.get(t.fromKey) ?? ANY_NODE), idOfKey.get(t.toKey) ?? t.toKey);
    pairTotal.set(k, (pairTotal.get(k) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const edges: LaidEdge[] = [];
  for (const t of transitions) {
    const a = byId.get(t.fromKey === null ? ANY_NODE : (idOfKey.get(t.fromKey) ?? ''));
    const b = byId.get(idOfKey.get(t.toKey) ?? '');
    if (!a || !b || a.id === b.id) continue;
    const k = pairKey(a.id, b.id);
    const index = seen.get(`${k}|${a.id}`) ?? 0;
    seen.set(`${k}|${a.id}`, index + 1);
    const ca = { x: a.x + WF_NODE.w / 2, y: a.y + WF_NODE.h / 2 };
    const cb = { x: b.x + WF_NODE.w / 2, y: b.y + WF_NODE.h / 2 };
    const len = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1;
    const nx = -(cb.y - ca.y) / len;
    const ny = (cb.x - ca.x) / len;
    const bend =
      (pairTotal.get(k) ?? 1) > 1 || Math.abs(ca.y - cb.y) < 1 ? 34 + index * 26 : index * 26;
    const mid = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 };
    const c = { x: mid.x + nx * bend, y: mid.y + ny * bend };
    const p0 = boundary(a, c);
    const p1 = boundary(b, c);
    edges.push({
      id: t.id,
      name: t.name,
      from: a.id,
      to: b.id,
      dashed: t.fromKey === null,
      path: `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${c.x.toFixed(1)} ${c.y.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
      labelX: 0.25 * p0.x + 0.5 * c.x + 0.25 * p1.x,
      labelY: 0.25 * p0.y + 0.5 * c.y + 0.25 * p1.y,
    });
  }
  return { width, height, nodes, edges };
}

// ————————————————————————————————————————————————————————————————————————————
// Administrateurs délégués : droit de désigner (réservé au responsable du projet et à l'administrateur)

/**
 * « Responsable du projet » au sens de l'API (`requireManager`) : administrateur, ou chef de projet désigné
 * `manager` du projet — ce que `useProjectManager` calcule.
 */
export const canManageTrackerAdmins = (projectManager: boolean): boolean => projectManager;
