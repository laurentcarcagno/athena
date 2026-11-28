import { searchWithParam } from '../tracker/tracker-model';

/**
 * Le modèle du moteur de tableaux de bord (L35) : une grille de 12 colonnes à lignes de `dashboard.row`, des onglets
 * par portée (8 nommés au plus, plus l'onglet principal), et l'organisation des cartes (position, largeur). Le contrat
 * est celui de l'API (figée) : `GET/PUT/DELETE /v1/me/dashboard`, `/v1/me/dashboard/tabs`, `/v1/me/dashboard/catalog`,
 * avec la portée en paramètre de requête (`project`, `page=avancement`, `portfolio`). Fonctions pures, sans rendu ni appel.
 *
 * Les quatre portées du moteur (`urls.md`, paramètre `tab`) : Mon travail (`/`), la Vue d'ensemble (`/p/:p`),
 * l'Avancement (`/p/:p/rapports/avancement`) et le Portefeuille (`/portefeuilles/:clé`).
 */

// ---------------------------------------------------------------------------------------------------------------------------------
// Contrat de l'API (dashboard.service.ts, figé)

/** Les genres de cartes du catalogue (WIDGET_KINDS de l'API). */
export const WIDGET_KINDS = [
  'search',
  'mentions',
  'approvals',
  'favorites',
  'recents',
  'trackers',
  'indicators',
  'flow',
  'velocity',
  'release',
  'tracker-status',
  'activity',
  'chart',
  'general-info',
  'global-progress',
  'key-indicators',
  'health',
  'sprint-progress',
  'pipelines',
  'quality',
  'badges',
  'portfolio-health',
  'portfolio-tiles',
  'portfolio-finance',
  'project-finance',
  'capacity',
  'roadmap',
  'phase-gate',
  'portfolio-gates',
  'portfolio-requests',
  'risk-matrix',
  'platform-ops',
] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];
export const isWidgetKind = (value: unknown): value is WidgetKind =>
  typeof value === 'string' && (WIDGET_KINDS as readonly string[]).includes(value);

/** Tailles nommées de l'API (ADR-0005) : largeur en colonnes de la grille de 12. */
export const SIZE_COLUMNS = { S: 4, M: 6, L: 8, XL: 12 } as const;
export type WidgetSize = keyof typeof SIZE_COLUMNS;
export const WIDGET_SIZES: readonly WidgetSize[] = ['S', 'M', 'L', 'XL'];

/** Une carte telle que l'API la rend (WidgetSchema) : position 2D facultative, taille nommée facultative. */
export interface Widget {
  id: string;
  kind: WidgetKind;
  title?: string;
  query?: string;
  projects?: string[];
  size?: WidgetSize;
  field?: string;
  form?: 'donut' | 'bars' | 'count';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  project?: string;
  portfolio?: string;
  period?: '7d' | '30d' | 'sprint';
}

/** Une carte posée sur la grille : `x`, `y`, `w`, `h` sont lus. */
export type Placed = Widget & { x: number; y: number; w: number; h: number };

/** La disposition d'un onglet (`GET /v1/me/dashboard`). */
export interface Layout {
  widgets: Widget[];
  isDefault: boolean;
}

/** Un onglet du classeur (`GET /v1/me/dashboard/tabs`) : l'onglet principal a l'identifiant vide et un titre nul. */
export interface TabInfo {
  id: string;
  title: string | null;
}

/** Une ligne du catalogue du rôle (`GET /v1/me/dashboard/catalog`). */
export interface CatalogEntry {
  kind: WidgetKind;
  /** La carte vise un projet : la clé du projet courant est posée à l'ajout. */
  project: boolean;
  size: WidgetSize;
  h?: number;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Grille (miroir de `dashboard.service.ts` et de `lib/grid.ts` de la v1)

export const GRID_COLUMNS = 12;
export const MAX_ROWS = 8;
export const MAX_WIDGETS = 24;
/** Onglets nommés au plus par portée, en plus de l'onglet principal (MAX_TABS de l'API). */
export const MAX_TABS = 8;
export const DEFAULT_ROWS = 3;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** La boîte lue d'une carte : position et taille explicites, sinon la taille nommée et 3 lignes, en (0, 0). */
export const boxOf = (w: Widget): Box => ({
  x: w.x ?? 0,
  y: w.y ?? 0,
  w: w.w ?? SIZE_COLUMNS[w.size ?? 'S'],
  h: w.h ?? DEFAULT_ROWS,
});

/** Taille nommée la plus proche d'une largeur en colonnes. */
export const sizeOfWidth = (w: number): WidgetSize =>
  w <= 4 ? 'S' : w <= 6 ? 'M' : w <= 8 ? 'L' : 'XL';

/**
 * Pose les cartes sans position à la première place libre, dans l'ordre (comme l'API) ; les positions présentes sont
 * gardées. Toutes les cartes rendues sont posées (`Placed`).
 */
export function withBoxes<T extends Widget>(widgets: readonly T[]): Array<T & Box> {
  const taken: Box[] = widgets.filter((w) => w.x !== undefined && w.y !== undefined).map(boxOf);
  return widgets.map((widget) => {
    let box = boxOf(widget);
    if (widget.x === undefined || widget.y === undefined) {
      search: for (let y = 0; ; y++)
        for (let x = 0; x + box.w <= GRID_COLUMNS; x++) {
          const candidate = { ...box, x, y };
          if (!taken.some((t) => overlaps(t, candidate))) {
            box = candidate;
            taken.push(candidate);
            break search;
          }
        }
    }
    return { ...widget, ...box, size: sizeOfWidth(box.w) };
  });
}

/** Ordre de lecture : ligne puis colonne (c'est aussi l'ordre sur téléphone, où la grille tient sur une colonne). */
export const flowOrder = <T extends Box>(widgets: readonly T[]): T[] =>
  [...widgets].sort((a, b) => a.y - b.y || a.x - b.x);

/** Fait de la place : toute carte qui touche une carte déjà fixée descend sous elle ; `anchor` est fixée la première. */
export function resolve<T extends Box & { id: string }>(
  widgets: readonly T[],
  anchor?: string,
): T[] {
  const fixed: T[] = [];
  const first = widgets.find((w) => w.id === anchor);
  const queue = flowOrder(widgets.filter((w) => w !== first));
  if (first) fixed.push(first);
  for (const widget of queue) {
    let next = widget;
    for (let guard = 0; guard < 500; guard++) {
      const hit = fixed.find((f) => overlaps(f, next));
      if (!hit) break;
      next = { ...next, y: hit.y + hit.h };
    }
    fixed.push(next);
  }
  return widgets.map((w) => fixed.find((f) => f.id === w.id)!);
}

const clampBox = (b: Box): Box => {
  const w = Math.max(1, Math.min(GRID_COLUMNS, b.w));
  return {
    w,
    h: Math.max(1, Math.min(MAX_ROWS, b.h)),
    x: Math.max(0, Math.min(GRID_COLUMNS - w, b.x)),
    y: Math.max(0, b.y),
  };
};

/** Place la carte `id` en (x, y) et repousse les autres si besoin. */
export function placeAt<T extends Box & { id: string; size?: WidgetSize }>(
  widgets: readonly T[],
  id: string,
  x: number,
  y: number,
): T[] {
  const moved = widgets.map((w) => {
    if (w.id !== id) return w;
    const box = clampBox({ ...w, x, y });
    return { ...w, ...box, size: sizeOfWidth(box.w) };
  });
  return resolve(moved, id);
}

/** Change la largeur (en colonnes) de la carte `id`, en gardant sa hauteur. */
export function resizeTo<T extends Box & { id: string; size?: WidgetSize }>(
  widgets: readonly T[],
  id: string,
  w: number,
): T[] {
  const next = widgets.map((c) => {
    if (c.id !== id) return c;
    const box = clampBox({ ...c, w });
    return { ...c, ...box, size: sizeOfWidth(box.w) };
  });
  return resolve(next, id);
}

/** Ajoute une carte à la première place libre de la grille (les cartes données sont déjà posées). */
export function placeNew(widgets: readonly Placed[], widget: Widget): Placed[] {
  const box = { w: widget.w ?? SIZE_COLUMNS[widget.size ?? 'S'], h: widget.h ?? DEFAULT_ROWS };
  return withBoxes([...widgets, { ...widget, ...box }]) as Placed[];
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Portée et onglet dans l'adresse

/** La portée du tableau de bord : une seule est posée. */
export interface DashboardScope {
  /** Vue d'ensemble ou Avancement d'un projet. */
  project?: string;
  /** `avancement` : la portée est `${project}:avancement` côté API. */
  page?: 'avancement';
  /** Tableau de bord d'un portefeuille (`/portefeuilles/:clé`). */
  portfolio?: string;
}

/** La portée telle que l'API la reçoit (champ `scope` des tables) : utile aux tests et à la relecture. */
export const scopeKeyOf = (scope: DashboardScope): string =>
  scope.portfolio
    ? `portfolio:${scope.portfolio}`
    : scope.project
      ? scope.page === 'avancement'
        ? `${scope.project}:avancement`
        : scope.project
      : '';

/** Les paramètres de requête de la portée (`project=…&page=avancement`, `portfolio=…`) ; vide pour Mon travail. */
export const scopeQueryOf = (scope: DashboardScope): string => {
  const params = new URLSearchParams();
  if (scope.portfolio) params.set('portfolio', scope.portfolio);
  else if (scope.project) {
    params.set('project', scope.project);
    if (scope.page === 'avancement') params.set('page', 'avancement');
  }
  return params.toString();
};

/** Paramètre de l'onglet courant (`urls.md`) : identifiant de l'onglet nommé ; absent, l'onglet principal. */
export const TAB_PARAM = 'tab';

/** L'onglet de l'adresse (`?tab=<id>`) ; `null` sans paramètre (l'onglet principal). */
export const tabOf = (search: string): string | null => new URLSearchParams(search).get(TAB_PARAM);

/** La requête avec cet onglet ; `null` revient à l'onglet principal. */
export const searchWithTab = (search: string, tab: string | null): string =>
  searchWithParam(search, TAB_PARAM, tab);

// ---------------------------------------------------------------------------------------------------------------------------------
// Lecture des réponses (défensive : une forme illisible vaut « vide »)

/** Lit `GET /v1/me/dashboard` ; `null` si la réponse n'a pas la forme attendue. */
export function readLayout(raw: unknown): Layout | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o['widgets'])) return null;
  const widgets = o['widgets'].filter(
    (w): w is Widget =>
      !!w &&
      typeof w === 'object' &&
      typeof (w as Widget).id === 'string' &&
      isWidgetKind((w as Widget).kind),
  );
  return { widgets, isDefault: o['isDefault'] === true };
}

/** Lit `GET /v1/me/dashboard/tabs` ; la liste vide vaut « onglet principal seul ». */
export function readTabs(raw: unknown): TabInfo[] {
  const list = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)['tabs'] : null;
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (t): t is TabInfo =>
        !!t &&
        typeof t === 'object' &&
        typeof (t as TabInfo).id === 'string' &&
        ((t as TabInfo).title === null || typeof (t as TabInfo).title === 'string'),
    )
    .map((t) => ({ id: t.id, title: t.title ?? null }));
}

/** Lit `GET /v1/me/dashboard/catalog` ; `null` si la réponse n'a pas la forme attendue. */
export function readCatalog(raw: unknown): CatalogEntry[] {
  const list = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)['kinds'] : null;
  if (!Array.isArray(list)) return [];
  const out: CatalogEntry[] = [];
  for (const k of list) {
    if (!k || typeof k !== 'object') continue;
    const r = k as Record<string, unknown>;
    if (!isWidgetKind(r['kind']) || typeof r['project'] !== 'boolean') continue;
    const size = r['size'];
    out.push({
      kind: r['kind'],
      project: r['project'],
      size:
        typeof size === 'string' && (WIDGET_SIZES as readonly string[]).includes(size)
          ? (size as WidgetSize)
          : 'M',
      ...(Number.isFinite(r['h']) ? { h: Math.max(1, Math.min(MAX_ROWS, Number(r['h']))) } : {}),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Titre et lien source d'une carte

/** Libellés des genres de cartes (dictionnaire) et des cartes par défaut (titres par identifiant). */
export interface WidgetLabels {
  kinds: Record<string, string>;
  defaults: Record<string, string>;
}

/** Le titre d'une carte : son titre libre, sinon le titre de la carte par défaut, sinon le libellé du genre. */
export const widgetTitleOf = (w: Widget, labels: WidgetLabels): string =>
  w.title ?? labels.defaults[w.id] ?? labels.kinds[w.kind] ?? w.kind;

/** Genres qui portent sur un projet (la clé du projet va dans `projects`). */
export const PROJECT_KINDS: ReadonlySet<string> = new Set([
  'chart',
  'trackers',
  'indicators',
  'flow',
  'velocity',
  'release',
  'tracker-status',
  'activity',
  'general-info',
  'global-progress',
  'key-indicators',
  'health',
  'sprint-progress',
  'pipelines',
  'quality',
  'badges',
  'project-finance',
  'phase-gate',
  'capacity',
  'roadmap',
  'risk-matrix',
]);

/** Le projet visé par une carte : son réglage, sinon celui de la portée. */
export const projectOf = (w: Widget, scope: DashboardScope): string =>
  w.projects?.[0] ?? w.project ?? (PROJECT_KINDS.has(w.kind) ? (scope.project ?? '') : '');

/** Le portefeuille visé par une carte : son réglage, sinon celui de la portée. */
export const portfolioOf = (w: Widget, scope: DashboardScope): string =>
  w.portfolio ?? scope.portfolio ?? '';

const enc = encodeURIComponent;

/** L'adresse de la recherche source d'une carte de recherche ou de graphique : la requête dans `?atql=`. */
export const searchHrefOf = (w: Widget, scope: DashboardScope): string => {
  const p = projectOf(w, scope);
  const atql = w.query ?? '';
  return p ? `/p/${enc(p)}/recherche?atql=${enc(atql)}` : `/recherche?atql=${enc(atql)}`;
};

/**
 * Le lien « source » de chaque carte (prompt § 3.3 et § 11 : obligatoire) : la recherche qui produit le contenu d'une
 * carte de recherche ou de graphique ; sinon l'écran qui montre la carte en entier. `kind` dit quel libellé rendre
 * (« Tout voir » pour une recherche, « Ouvrir » sinon).
 */
export function sourceOf(
  w: Widget,
  scope: DashboardScope,
): { href: string; kind: 'seeAll' | 'open' } {
  const p = projectOf(w, scope);
  const q = portfolioOf(w, scope);
  const project = (path: string) => (p ? `/p/${enc(p)}${path}` : '/recherche');
  switch (w.kind) {
    case 'search':
    case 'chart':
      return { href: searchHrefOf(w, scope), kind: 'seeAll' };
    case 'mentions':
    case 'approvals':
      return { href: '/notifications', kind: 'open' };
    case 'favorites':
    case 'recents':
      return { href: '/projets', kind: 'open' };
    case 'trackers':
    case 'tracker-status':
      return { href: project('/trackers'), kind: 'open' };
    case 'activity':
      return { href: project('/rapports/activite'), kind: 'open' };
    case 'release':
      return { href: project('/planning?vue=versions'), kind: 'open' };
    case 'velocity':
      return { href: project('/backlog'), kind: 'open' };
    case 'risk-matrix':
      return {
        href: q ? `/portefeuilles/${enc(q)}/risques` : project('/rapports/risques'),
        kind: 'open',
      };
    case 'capacity':
      return { href: '/capacite', kind: 'open' };
    case 'platform-ops':
      return { href: '/admin/etat-de-la-plateforme', kind: 'open' };
    case 'project-finance':
      return { href: project('/rapports/finances'), kind: 'open' };
    case 'roadmap':
      return {
        href: q ? `/portefeuilles/${enc(q)}/roadmap` : project('/planning?vue=versions'),
        kind: 'open',
      };
    case 'portfolio-health':
    case 'portfolio-tiles':
    case 'portfolio-finance':
    case 'portfolio-gates':
    case 'portfolio-requests':
      return { href: q ? `/portefeuilles/${enc(q)}` : '/portefeuilles', kind: 'open' };
    default:
      // Cartes de pilotage d'un projet : la vue d'ensemble du projet les montre en entier.
      return { href: p ? `/p/${enc(p)}` : '/recherche', kind: 'open' };
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Composition d'une carte depuis le catalogue ou une recherche enregistrée

/** Identifiant d'une carte ajoutée : dérivé du genre, unique (les 40 premiers caractères du schéma de l'API). */
export function newWidgetId(base: string): string {
  const slug = base.replace(/[^a-z0-9-]/g, '').slice(0, 28) || 'carte';
  return `${slug}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** La carte posée depuis une ligne du catalogue, à la portée courante (projet de la portée quand le genre le vise). */
export function catalogWidgetOf(entry: CatalogEntry, scope: DashboardScope, id: string): Widget {
  const p = scope.project ?? '';
  return {
    id,
    kind: entry.kind,
    size: entry.size,
    ...(entry.h !== undefined ? { h: entry.h } : {}),
    ...(entry.project && p ? { projects: [p], project: p } : {}),
  };
}

/** La carte posée depuis une recherche enregistrée : une carte de recherche nommée, bornée à ses projets. */
export function savedSearchWidgetOf(
  saved: { id: string; name: string; query: string; projects: string[] },
  scope: DashboardScope,
  id: string,
): Widget {
  const projects = scope.project ? [scope.project] : saved.projects;
  return {
    id,
    kind: 'search',
    title: saved.name,
    query: saved.query,
    ...(projects.length > 0 ? { projects } : {}),
  };
}
