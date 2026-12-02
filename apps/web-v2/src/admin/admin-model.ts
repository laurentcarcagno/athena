import { searchWithParam } from '../tracker/tracker-model';
import { isWidgetKind, type DashboardScope, type Widget } from '../dashboard/dashboard-model';

/**
 * Le modèle de l'Administration (`/admin/:s`) et de sa section livrée en L40, Gabarits de tableau de bord
 * (`/admin/gabarits-de-tableau-de-bord`) : fonctions pures, sans rendu ni appel d'API.
 *
 * L'état de la section est dans l'adresse (`urls.md`) : `?onglet=defauts` pour le volet « Par défaut »,
 * `?type=<home|project|progress|portfolio>` filtre par type de tableau de bord, `?q=` recherche texte,
 * `?masque=1` ne montre que les gabarits masqués, `?apercu=<clé>` ouvre l'aperçu (M-Bento) d'un gabarit,
 * `?projet=<clé>` / `?portefeuille=<clé>` choisissent la cible de l'aperçu, `?tab=<nom>` l'onglet aperçu.
 *
 * Le contrat est celui de l'API figée (migration 094, lot 27, ADR-0010) : `GET/POST /v1/dashboard-templates`,
 * `DELETE …/:key`, `POST …/:key/duplicate`, `PUT …/:key/hidden`, `PUT/DELETE …/defaults/:type/:role`,
 * `POST …/:key/preview`.
 */

// ---------------------------------------------------------------------------------------------------------------------------------
// Sections de l'Administration (`urls.md`, section « Administration »)

export type AdminGroupId = 'organisation' | 'gabarits' | 'configuration';

export interface AdminSection {
  /** Segment d'adresse (`/admin/:s`). */
  segment: string;
  group: AdminGroupId;
  /** Livrée (L40 : gabarits de tableau de bord ; L67 : les six sections d'organisation ; L68 : modules, calendrier, apparence, cycle de vie, réglages PPM ; L69 : plugins, webhooks, état de la plateforme, RGPD) : seules les sections livrées ont un contenu. */
  delivered: boolean;
}

/** Les 16 sections du contrat, groupées pour la navigation verticale (le regroupement est un choix de L40, D-21). */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { segment: 'modules', group: 'organisation', delivered: true },
  { segment: 'calendrier', group: 'organisation', delivered: true },
  { segment: 'apparence', group: 'organisation', delivered: true },
  { segment: 'etat-de-la-plateforme', group: 'organisation', delivered: true },
  { segment: 'plugins', group: 'organisation', delivered: true },
  { segment: 'webhooks', group: 'organisation', delivered: true },
  { segment: 'rgpd', group: 'organisation', delivered: true },
  { segment: 'types-de-tracker', group: 'gabarits', delivered: true },
  { segment: 'gabarits-de-tracker', group: 'gabarits', delivered: true },
  { segment: 'gabarits-de-projet', group: 'gabarits', delivered: true },
  { segment: 'gabarits-de-tableau-de-bord', group: 'gabarits', delivered: true },
  { segment: 'champs-partages', group: 'configuration', delivered: true },
  { segment: 'types-de-lien', group: 'configuration', delivered: true },
  { segment: 'regles-de-couverture', group: 'configuration', delivered: true },
  { segment: 'cycle-de-vie', group: 'configuration', delivered: true },
  { segment: 'reglages-ppm', group: 'configuration', delivered: true },
];

export const TEMPLATES_SECTION = 'gabarits-de-tableau-de-bord';

/** La section de `:s` ; une section inconnue vaut la section des gabarits de tableau de bord (L40, section d'accueil). */
export function sectionOf(segment: string): AdminSection {
  return (
    ADMIN_SECTIONS.find((s) => s.segment === segment) ??
    ADMIN_SECTIONS.find((s) => s.segment === TEMPLATES_SECTION)!
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Contrat de l'API (dashboard-template.ts, figé)

/** Les quatre types de tableau de bord visés par un gabarit (TEMPLATE_TYPES). */
export const TEMPLATE_TYPES = ['home', 'project', 'progress', 'portfolio'] as const;
export type TemplateType = (typeof TEMPLATE_TYPES)[number];
export const isTemplateType = (value: unknown): value is TemplateType =>
  typeof value === 'string' && (TEMPLATE_TYPES as readonly string[]).includes(value);

/** Rôles auxquels un gabarit se destine (ASSIGNABLE_ROLES), du plus large au plus étroit (P6). */
export const ASSIGNABLE_ROLES = [
  'athena-admin',
  'athena-pmo',
  'athena-director',
  'athena-pm',
  'athena-manager',
  'athena-finance',
  'athena-qa',
  'athena-team-member',
] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

/** Natures de projet ciblables (NATURES) : liste vide = tous. */
export const NATURES = [
  'space-software',
  'space-project',
  'defense-software',
  'armament',
  'generic',
] as const;
export type Nature = (typeof NATURES)[number];

/** Rôles dans le projet ciblables (PROJECT_ROLES) : liste vide = tous. */
export const PROJECT_ROLES = ['manager', 'member', 'reader'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

/** Une carte d'un gabarit (TemplateWidgetSchema) : jamais de clé de projet ni de portefeuille, répétition facultative. */
export interface TemplateWidget {
  id?: string;
  kind: string;
  title?: string;
  query?: string;
  size?: 'S' | 'M' | 'L' | 'XL';
  field?: string;
  form?: 'donut' | 'bars' | 'count';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  period?: '7d' | '30d' | 'sprint';
  repeat?: 'project' | 'portfolio';
}

/** Un onglet d'un gabarit (1 à 9 onglets, 24 cartes au plus par onglet). */
export interface TemplateTab {
  name: string;
  widgets: TemplateWidget[];
}

/** Un gabarit tel que `GET /v1/dashboard-templates` le rend (DashboardTemplate) : livré (code) ou d'organisation. */
export interface Template {
  key: string;
  type: TemplateType;
  name: string;
  description: string;
  roles: string[];
  natures: string[];
  projectRoles: string[];
  tabs: TemplateTab[];
  builtin: boolean;
  hidden: boolean;
  derivedFrom: string | null;
}

/** Un gabarit par défaut (dashboard_template_default) : type × rôle → gabarit. */
export interface TemplateDefault {
  type: TemplateType;
  role: string;
  templateKey: string;
}

/** L'aperçu résolu (`POST …/:key/preview`) : onglets et cartes posées, sans rien enregistrer. */
export interface TemplatePreview {
  scope: string;
  truncated: number;
  tabs: Array<{ name: string; widgets: Widget[] }>;
}

/** Le corps d'une écriture de création (`POST /v1/dashboard-templates`, TemplateInput). */
export interface TemplateInput {
  type: TemplateType;
  name: string;
  description: string;
  roles: string[];
  natures: string[];
  projectRoles: string[];
  tabs: TemplateTab[];
}

// ---------------------------------------------------------------------------------------------------------------------------------
// État dans l'adresse

/** Les onglets de la section : `gabarits` (défaut, adresse nue) et `defauts`. */
export type TemplatesTab = 'gabarits' | 'defauts';

export const tabOf = (search: string): TemplatesTab =>
  new URLSearchParams(search).get('onglet') === 'defauts' ? 'defauts' : 'gabarits';

export const searchWithTab = (search: string, tab: TemplatesTab): string =>
  searchWithParam(search, 'onglet', tab === 'defauts' ? 'defauts' : null);

/** Le type filtré (`?type=`), ou `null`. */
export const typeOf = (search: string): TemplateType | null => {
  const value = new URLSearchParams(search).get('type') ?? '';
  return isTemplateType(value) ? value : null;
};
export const searchWithType = (search: string, type: TemplateType | null): string =>
  searchWithParam(search, 'type', type);

/** La recherche texte (`?q=`), ou chaîne vide. */
export const queryOf = (search: string): string => new URLSearchParams(search).get('q') ?? '';
export const searchWithQuery = (search: string, q: string): string =>
  searchWithParam(search, 'q', q.trim() === '' ? null : q.trim());

/** `?masque=1` : seulement les gabarits masqués. */
export const hiddenOnlyOf = (search: string): boolean =>
  new URLSearchParams(search).get('masque') === '1';
export const searchWithHiddenOnly = (search: string, on: boolean): string =>
  searchWithParam(search, 'masque', on ? '1' : null);

/** La clé du gabarit aperçu (`?apercu=`), ou `null`. */
export const previewKeyOf = (search: string): string | null => {
  const value = new URLSearchParams(search).get('apercu') ?? '';
  return value === '' ? null : value;
};
export const searchWithPreview = (search: string, key: string | null): string =>
  searchWithParam(search, 'apercu', key);

/** La cible de l'aperçu : projet (`?projet=`) et portefeuille (`?portefeuille=`). */
export const projectOf = (search: string): string | null => {
  const value = new URLSearchParams(search).get('projet') ?? '';
  return value === '' ? null : value;
};
export const searchWithProject = (search: string, project: string | null): string =>
  searchWithParam(search, 'projet', project);
export const portfolioOf = (search: string): string | null => {
  const value = new URLSearchParams(search).get('portefeuille') ?? '';
  return value === '' ? null : value;
};
export const searchWithPortfolio = (search: string, portfolio: string | null): string =>
  searchWithParam(search, 'portefeuille', portfolio);

/** L'onglet aperçu (`?tab=<nom>`) ; sans lui, le premier onglet résolu. */
export const previewTabOf = (search: string): string | null => {
  const value = new URLSearchParams(search).get('tab') ?? '';
  return value === '' ? null : value;
};
export const searchWithPreviewTab = (search: string, name: string | null): string =>
  searchWithParam(search, 'tab', name);

// ---------------------------------------------------------------------------------------------------------------------------------
// Filtres et aides pures

const normalize = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Les gabarits qui passent les filtres de l'adresse (`type`, `q`, `masque`). */
export function filterTemplates(
  templates: readonly Template[],
  filters: { type: TemplateType | null; q: string; hiddenOnly: boolean },
): Template[] {
  const needle = normalize(filters.q.trim());
  return templates.filter((t) => {
    if (filters.type !== null && t.type !== filters.type) return false;
    if (filters.hiddenOnly && !t.hidden) return false;
    if (needle !== '') {
      const haystack = normalize(`${t.name} ${t.key} ${t.description}`);
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

/** Le nombre de cartes d'un gabarit (tous onglets). */
export const widgetsCountOf = (t: Template): number =>
  t.tabs.reduce((n, tab) => n + tab.widgets.length, 0);

/** Le gabarit par défaut d'un type et d'un rôle, ou `null`. */
export const defaultOf = (
  defaults: readonly TemplateDefault[],
  type: TemplateType,
  role: string,
): TemplateDefault | null => defaults.find((d) => d.type === type && d.role === role) ?? null;

/**
 * Les gabarits posables comme défaut d'un type et d'un rôle : ceux du type, non masqués, qui ciblent le rôle
 * (P5/P10 : `setDefault` les refuse sinon).
 */
export function candidatesForDefault(
  templates: readonly Template[],
  type: TemplateType,
  role: string,
): Template[] {
  return templates.filter((t) => t.type === type && !t.hidden && t.roles.includes(role));
}

/** La cible de l'aperçu d'un gabarit, d'après son type et l'adresse : `project`/`portfolio` selon le type. */
export function previewTargetOf(
  t: Template,
  search: string,
): { project?: string; portfolio?: string } {
  if (t.type === 'project' || t.type === 'progress') {
    const p = projectOf(search);
    return p === null ? {} : { project: p };
  }
  if (t.type === 'portfolio') {
    const q = portfolioOf(search);
    return q === null ? {} : { portfolio: q };
  }
  return {};
}

/** La portée du moteur rendue par l'aperçu, d'après le type du gabarit et la cible choisie. */
export function previewScopeOf(
  t: Template,
  target: { project?: string; portfolio?: string },
): DashboardScope {
  if (t.type === 'portfolio') return { portfolio: target.portfolio ?? '' };
  if (t.type === 'progress') return { project: target.project ?? '', page: 'avancement' };
  if (t.type === 'project') return { project: target.project ?? '' };
  return {};
}

/** Le corps de création d'un gabarit vide d'organisation : un seul onglet nommé, aucune carte (à copier d'un livré). */
export function buildCreateInput(input: {
  type: TemplateType;
  name: string;
  description: string;
  roles: readonly string[];
  natures: readonly string[];
  projectRoles: readonly string[];
}): TemplateInput {
  const projectScoped = input.type === 'project' || input.type === 'progress';
  return {
    type: input.type,
    name: input.name.trim(),
    description: input.description.trim(),
    roles: [...input.roles],
    // Les natures et rôles dans le projet ne concernent que les gabarits de projet et d'avancement (checkTemplate).
    natures: projectScoped ? [...input.natures] : [],
    projectRoles: projectScoped ? [...input.projectRoles] : [],
    tabs: [{ name: 'Principal', widgets: [] }],
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lecture des réponses (défensive : une forme illisible vaut « vide »)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];

const readTab = (raw: unknown): TemplateTab | null => {
  if (!isRecord(raw)) return null;
  const widgets: TemplateWidget[] = [];
  if (Array.isArray(raw['widgets']))
    for (const w of raw['widgets']) {
      if (!isRecord(w) || !isWidgetKind(w['kind'])) continue;
      const tw: TemplateWidget = { kind: w['kind'] };
      if (typeof w['id'] === 'string') tw.id = w['id'];
      if (typeof w['title'] === 'string') tw.title = w['title'];
      if (typeof w['query'] === 'string') tw.query = w['query'];
      if (w['size'] === 'S' || w['size'] === 'M' || w['size'] === 'L' || w['size'] === 'XL')
        tw.size = w['size'];
      if (typeof w['field'] === 'string') tw.field = w['field'];
      if (w['form'] === 'donut' || w['form'] === 'bars' || w['form'] === 'count')
        tw.form = w['form'];
      for (const k of ['x', 'y', 'w', 'h'] as const)
        if (typeof w[k] === 'number' && Number.isFinite(w[k] as number)) tw[k] = w[k] as number;
      if (w['period'] === '7d' || w['period'] === '30d' || w['period'] === 'sprint')
        tw.period = w['period'];
      if (w['repeat'] === 'project' || w['repeat'] === 'portfolio') tw.repeat = w['repeat'];
      widgets.push(tw);
    }
  return { name: asString(raw['name']), widgets };
};

const readTemplate = (raw: unknown): Template | null => {
  if (!isRecord(raw)) return null;
  const type = raw['type'];
  if (!isTemplateType(type)) return null;
  const key = asString(raw['key']);
  if (key === '') return null;
  const tabs: TemplateTab[] = [];
  if (Array.isArray(raw['tabs']))
    for (const tab of raw['tabs']) {
      const t = readTab(tab);
      if (t) tabs.push(t);
    }
  return {
    key,
    type,
    name: asString(raw['name']),
    description: asString(raw['description']),
    roles: asStringArray(raw['roles']),
    natures: asStringArray(raw['natures']),
    projectRoles: asStringArray(raw['projectRoles']),
    tabs,
    builtin: raw['builtin'] === true,
    hidden: raw['hidden'] === true,
    derivedFrom: typeof raw['derivedFrom'] === 'string' ? raw['derivedFrom'] : null,
  };
};

/** Lit `GET /v1/dashboard-templates` : `{ templates, defaults }`. */
export function readTemplateList(raw: unknown): {
  templates: Template[];
  defaults: TemplateDefault[];
} {
  const out = { templates: [] as Template[], defaults: [] as TemplateDefault[] };
  if (!isRecord(raw)) return out;
  if (Array.isArray(raw['templates']))
    for (const row of raw['templates']) {
      const t = readTemplate(row);
      if (t) out.templates.push(t);
    }
  if (Array.isArray(raw['defaults']))
    for (const row of raw['defaults']) {
      if (!isRecord(row)) continue;
      if (!isTemplateType(row['type'])) continue;
      const role = asString(row['role']);
      const templateKey = asString(row['templateKey']);
      if (role === '' || templateKey === '') continue;
      out.defaults.push({ type: row['type'], role, templateKey });
    }
  return out;
}

/** Lit `GET /v1/dashboard-templates/:key` (et la réponse de `PUT …/hidden`). */
export function readTemplateOne(raw: unknown): Template | null {
  return readTemplate(raw);
}

/** Lit `PUT /v1/dashboard-templates/defaults/:type/:role` : `{ defaults }`. */
export function readDefaults(raw: unknown): TemplateDefault[] {
  return readTemplateList(raw).defaults;
}

/** Lit `POST …/:key/preview` : onglets résolus, portée et nombre de cartes écartées. */
export function readPreview(raw: unknown): TemplatePreview | null {
  if (!isRecord(raw)) return null;
  const tabs: TemplatePreview['tabs'] = [];
  if (Array.isArray(raw['tabs']))
    for (const tab of raw['tabs']) {
      if (!isRecord(tab)) continue;
      const widgets: Widget[] = [];
      if (Array.isArray(tab['widgets']))
        for (const w of tab['widgets']) {
          if (!isRecord(w) || !isWidgetKind(w['kind'])) continue;
          const widget: Widget = { id: asString(w['id']) || 'w', kind: w['kind'] };
          if (typeof w['title'] === 'string') widget.title = w['title'];
          if (typeof w['query'] === 'string') widget.query = w['query'];
          if (Array.isArray(w['projects']))
            widget.projects = w['projects'].filter((x): x is string => typeof x === 'string');
          if (w['size'] === 'S' || w['size'] === 'M' || w['size'] === 'L' || w['size'] === 'XL')
            widget.size = w['size'];
          if (typeof w['field'] === 'string') widget.field = w['field'];
          if (w['form'] === 'donut' || w['form'] === 'bars' || w['form'] === 'count')
            widget.form = w['form'];
          for (const k of ['x', 'y', 'w', 'h'] as const)
            if (typeof w[k] === 'number' && Number.isFinite(w[k] as number))
              widget[k] = w[k] as number;
          if (typeof w['project'] === 'string') widget.project = w['project'];
          if (typeof w['portfolio'] === 'string') widget.portfolio = w['portfolio'];
          if (w['period'] === '7d' || w['period'] === '30d' || w['period'] === 'sprint')
            widget.period = w['period'];
          widgets.push(widget);
        }
      tabs.push({ name: asString(tab['name']), widgets });
    }
  const truncated = typeof raw['truncated'] === 'number' ? Math.max(0, raw['truncated']) : 0;
  return { scope: asString(raw['scope']), truncated, tabs };
}
