import type { Template, TemplateInput, TemplateTab, TemplateWidget } from './admin-model';

/**
 * Modèle pur de l'éditeur de gabarit (L82, phase L) : `GET /v1/dashboard-templates/:clé` (`DashboardTemplate_one`), catalogue
 * des cartes posables (`GET …/catalog?type=&roles=`, `DashboardTemplate_catalog` : les genres permis à **tous** les rôles choisis)
 * et `PUT /v1/dashboard-templates/:clé` (`DashboardTemplate_update`, corps `TemplateInput`, gabarit d'organisation seulement).
 * Contraintes de l'API reprises ici : nom 1..100, description ≤ 500, 1 à 8 rôles, 1 à 9 onglets nommés (1..60, sans doublon),
 * cartes d'un genre permis à chaque rôle. Une carte gardée conserve sa place ; une carte ajoutée n'en a pas : l'API la place.
 */

export const MAX_TEMPLATE_TABS = 9;
export const MAX_TAB_WIDGETS = 24;
export const TEMPLATE_NAME_MAX = 100;
export const TEMPLATE_DESCRIPTION_MAX = 500;
export const TAB_NAME_MAX = 60;

/** Une carte du catalogue (`kinds`). */
export interface CatalogKind {
  kind: string;
  size: string;
}

export function readTemplateCatalog(raw: unknown): CatalogKind[] | null {
  const kinds = (raw as { kinds?: unknown } | null)?.kinds;
  if (!Array.isArray(kinds)) return null;
  return kinds.flatMap((k) =>
    k && typeof k === 'object' && typeof (k as CatalogKind).kind === 'string'
      ? [{ kind: (k as CatalogKind).kind, size: String((k as CatalogKind).size ?? 'M') }]
      : [],
  );
}

/** Une carte de l'éditeur : la carte de l'API et une clé locale (React, focus). */
export interface DraftWidget {
  local: string;
  widget: TemplateWidget;
}

export interface DraftTab {
  local: string;
  name: string;
  widgets: DraftWidget[];
}

export interface TemplateDraft {
  name: string;
  description: string;
  roles: string[];
  tabs: DraftTab[];
}

export function draftOf(template: Template): TemplateDraft {
  return {
    name: template.name,
    description: template.description,
    roles: [...template.roles],
    tabs: template.tabs.map((tab, i) => ({
      local: `t${i}`,
      name: tab.name,
      widgets: tab.widgets.map((widget, j) => ({ local: `t${i}w${j}`, widget })),
    })),
  };
}

export type TemplateProblem =
  | { kind: 'name' }
  | { kind: 'description' }
  | { kind: 'roles' }
  | { kind: 'tabName'; tab: string }
  | { kind: 'tabDuplicate'; tab: string }
  | { kind: 'tabFull'; tab: string }
  | { kind: 'cardForbidden'; tab: string; card: string; cardKind: string };

/** Les problèmes du brouillon ; `allowed` : les genres du catalogue pour les rôles choisis (`null` : catalogue pas encore lu). */
export function templateProblems(
  draft: TemplateDraft,
  allowed: ReadonlySet<string> | null,
): TemplateProblem[] {
  const out: TemplateProblem[] = [];
  const name = draft.name.trim();
  if (name === '' || name.length > TEMPLATE_NAME_MAX) out.push({ kind: 'name' });
  if (draft.description.trim().length > TEMPLATE_DESCRIPTION_MAX) out.push({ kind: 'description' });
  if (draft.roles.length === 0) out.push({ kind: 'roles' });
  const seen = new Set<string>();
  for (const tab of draft.tabs) {
    const n = tab.name.trim();
    if (n === '' || n.length > TAB_NAME_MAX) out.push({ kind: 'tabName', tab: tab.local });
    else if (seen.has(n.toLowerCase())) out.push({ kind: 'tabDuplicate', tab: tab.local });
    seen.add(n.toLowerCase());
    if (tab.widgets.length > MAX_TAB_WIDGETS) out.push({ kind: 'tabFull', tab: tab.local });
    if (allowed)
      for (const w of tab.widgets)
        if (!allowed.has(w.widget.kind))
          out.push({
            kind: 'cardForbidden',
            tab: tab.local,
            card: w.local,
            cardKind: w.widget.kind,
          });
  }
  return out;
}

/** Le corps du `PUT` : type, natures et rôles dans le projet inchangés (l'éditeur ne les règle pas). */
export function templateBodyOf(template: Template, draft: TemplateDraft): TemplateInput {
  return {
    type: template.type,
    name: draft.name.trim(),
    description: draft.description.trim(),
    roles: draft.roles,
    natures: template.natures,
    projectRoles: template.projectRoles,
    tabs: draft.tabs.map(
      (tab): TemplateTab => ({ name: tab.name.trim(), widgets: tab.widgets.map((w) => w.widget) }),
    ),
  };
}

/** Ce que l'enregistrement change, pour l'aperçu : une ligne par changement, dans l'ordre du formulaire. */
export type TemplateChange =
  | { kind: 'name'; before: string; after: string }
  | { kind: 'description' }
  | { kind: 'rolesAdded'; roles: string[] }
  | { kind: 'rolesRemoved'; roles: string[] }
  | { kind: 'tabAdded'; name: string; cards: number }
  | { kind: 'tabRemoved'; name: string }
  | { kind: 'tabRenamed'; before: string; after: string }
  | { kind: 'cardsAdded'; tab: string; count: number }
  | { kind: 'cardsRemoved'; tab: string; count: number };

export function templateChanges(template: Template, draft: TemplateDraft): TemplateChange[] {
  const out: TemplateChange[] = [];
  if (draft.name.trim() !== template.name)
    out.push({ kind: 'name', before: template.name, after: draft.name.trim() });
  if (draft.description.trim() !== template.description) out.push({ kind: 'description' });
  const added = draft.roles.filter((r) => !template.roles.includes(r));
  const removed = template.roles.filter((r) => !draft.roles.includes(r));
  if (added.length > 0) out.push({ kind: 'rolesAdded', roles: added });
  if (removed.length > 0) out.push({ kind: 'rolesRemoved', roles: removed });
  const kept = new Set<number>();
  for (const tab of draft.tabs) {
    const origin = /^t(\d+)$/.exec(tab.local);
    const index = origin ? Number(origin[1]) : -1;
    const before = index >= 0 ? template.tabs[index] : undefined;
    const name = tab.name.trim();
    if (!before) {
      out.push({ kind: 'tabAdded', name, cards: tab.widgets.length });
      continue;
    }
    kept.add(index);
    if (name !== before.name) out.push({ kind: 'tabRenamed', before: before.name, after: name });
    const prefix = `t${index}w`;
    const keptCards = tab.widgets.filter((w) => w.local.startsWith(prefix)).length;
    const addedCards = tab.widgets.length - keptCards;
    const removedCards = before.widgets.length - keptCards;
    if (addedCards > 0) out.push({ kind: 'cardsAdded', tab: name, count: addedCards });
    if (removedCards > 0) out.push({ kind: 'cardsRemoved', tab: name, count: removedCards });
  }
  template.tabs.forEach((tab, i) => {
    if (!kept.has(i)) out.push({ kind: 'tabRemoved', name: tab.name });
  });
  return out;
}

/** Une carte du catalogue ajoutée : son genre et la taille par défaut du catalogue, sans place (l'API la place). */
export function widgetOfKind(entry: CatalogKind): TemplateWidget {
  const size = ['S', 'M', 'L', 'XL'].includes(entry.size)
    ? (entry.size as TemplateWidget['size'])
    : undefined;
  return { kind: entry.kind, ...(size ? { size } : {}) };
}
