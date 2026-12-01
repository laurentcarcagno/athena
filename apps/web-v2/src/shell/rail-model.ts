import type { RailEntry, RailLinkEntry, RailSectionSpec } from '@athena/ui-v2';
import type { IconName } from '@athena/ui-v2';
import type { FeatureState } from '@athena/web-core';
import {
  fill,
  ROUTES,
  type OrgModule,
  type ProjectModule,
  type RouteSpec,
  type ScreenId,
} from './routes';
import { canReadFeatures, hasAny, PROJECT_ROLES, type Role } from './roles';

/**
 * Le contenu du rail, calculé : une fonction pure de ce que l'on sait de la personne (rôles), de l'organisation (modules), du projet
 * courant (modules, trackers), de ses favoris et récents, et de ce qui est livré. Le rail (`@athena/ui-v2`) ne fait que montrer le
 * résultat.
 *
 * Règle 7 du plan, « aucune entrée visible ne mène à un refus » : une entrée n'est montrée que si son rôle, son module et son écran
 * livré y sont tous. Un écran pas encore livré n'a **pas d'entrée visible**, même si sa route existe (squelette). Tant que les modules
 * ne sont pas connus, les entrées qui en dépendent ne sont pas montrées (chargement) : c'est `moduleResolver` qui le dit.
 */

// ---------------------------------------------------------------------------------------------------------------------------------
// Rail global

export type GlobalEntryId =
  | 'work'
  | 'inbox'
  | 'search'
  | 'projects'
  | 'portfolios'
  | 'load'
  | 'capacity'
  | 'finances'
  | 'admin';

interface GlobalEntry {
  id: GlobalEntryId;
  path: string;
  screen: ScreenId;
  icon: IconName;
}

/** Les entrées du rail global, dans l'ordre. Rôles et module : ceux de la route (`routes.ts`), qui reprend `urls.md`. */
export const GLOBAL_ENTRIES: readonly GlobalEntry[] = [
  { id: 'work', path: '/', screen: 'work', icon: 'user' },
  { id: 'inbox', path: '/notifications', screen: 'inbox', icon: 'inbox' },
  { id: 'search', path: '/recherche', screen: 'search', icon: 'search' },
  { id: 'projects', path: '/projets', screen: 'projects', icon: 'folder' },
  { id: 'portfolios', path: '/portefeuilles', screen: 'portfolios', icon: 'briefcase' },
  { id: 'load', path: '/charge', screen: 'load', icon: 'gauge' },
  { id: 'capacity', path: '/capacite', screen: 'capacity', icon: 'users' },
  { id: 'finances', path: '/finances', screen: 'finances', icon: 'wallet' },
  { id: 'admin', path: '/admin', screen: 'admin', icon: 'shield' },
];

const routeOf = (path: string): RouteSpec => {
  const route = ROUTES.find((r) => r.path === path);
  if (!route) throw new Error(`Route absente du contrat : ${path}`);
  return route;
};

// ---------------------------------------------------------------------------------------------------------------------------------
// Modules d'organisation

/**
 * Qui sait dire si un module d'organisation est actif. Les interrupteurs lus : la réponse du serveur (`false` explicite = inactif,
 * clé absente = actif). Pas encore lus, ou en panne : aucun module n'est supposé actif, sauf pour un compte qui ne peut pas les lire
 * (`finance` seul, B-04), dont les entrées de module sont montrées et que le serveur refuse au besoin (« Adresse refusée »).
 */
export function moduleResolver(
  state: FeatureState,
  roles: ReadonlySet<Role>,
): (module: OrgModule) => boolean {
  if (state.status === 'ready') return (module) => state.features[module] !== false;
  if (!canReadFeatures(roles)) return () => true;
  return () => false;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Favoris et récents

export type PinKind = 'project' | 'tracker' | 'view' | 'item';
/** Un favori ou un récent, tel que `GET /v1/me/pins` le rend. */
export interface Pin {
  id: string;
  kind: PinKind;
  project: string;
  ref: string;
  label: string;
  favorite: boolean;
}

const PIN_ICON: Record<PinKind, IconName> = {
  project: 'folder',
  tracker: 'list',
  view: 'filter',
  item: 'file',
};

/**
 * Où mène un favori, et quel écran l'ouvre. `ref` d'un projet est sa clé, celle d'un tracker sa clé, celle d'un ticket sa clé ; celle d'une vue
 * est `TRACKER:identifiantDeVue` (l'API le stocke ainsi). Une vue s'ouvre dans le tableau de son tracker, son identifiant dans le
 * paramètre de requête `filtre` du contrat (`urls.md`) : la v1 l'écrivait `?v=` (`regles-metier-extraites.md`). Sans `:`, la
 * valeur est prise pour un tracker.
 */
export function pinTarget(pin: Pin): { href: string; screen: ScreenId } {
  const base = `/p/${encodeURIComponent(pin.project)}`;
  switch (pin.kind) {
    case 'project':
      return { href: base, screen: 'overview' };
    case 'tracker':
      return { href: `${base}/t/${encodeURIComponent(pin.ref)}/tableau`, screen: 'trackerViews' };
    case 'view': {
      const [tracker = '', ...rest] = pin.ref.split(':');
      const view = rest.join(':');
      return {
        href: `${base}/t/${encodeURIComponent(tracker)}/tableau${view ? `?filtre=${encodeURIComponent(view)}` : ''}`,
        screen: 'trackerViews',
      };
    }
    case 'item':
      return { href: `${base}/a/${encodeURIComponent(pin.ref)}`, screen: 'ticket' };
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Rapports d'un projet

interface Report {
  id: string;
  roles: readonly Role[];
  module?: ProjectModule | OrgModule;
}

/** Les rapports du contrat (`urls.md`, section « Rapports ») : l'entrée « Rapports » n'existe que si l'un d'eux est accessible. */
export const REPORTS: readonly Report[] = [
  { id: 'avancement', roles: PROJECT_ROLES },
  { id: 'tracabilite', roles: PROJECT_ROLES, module: 'traceability' },
  { id: 'conformite', roles: PROJECT_ROLES, module: 'conformity' },
  { id: 'risques', roles: ['admin', 'pm', 'pmo', 'director', 'qa'] },
  { id: 'livraison', roles: PROJECT_ROLES, module: 'code' },
  { id: 'activite', roles: PROJECT_ROLES, module: 'activity' },
  { id: 'charge', roles: PROJECT_ROLES },
  { id: 'finances', roles: ['admin', 'pm', 'pmo', 'director', 'finance'], module: 'ppm.finance' },
];

export const isOrgModule = (module: string): module is OrgModule => module.startsWith('ppm.');

// ---------------------------------------------------------------------------------------------------------------------------------
// Rail du projet

export type ProjectEntryId =
  | 'overview'
  | 'backlog'
  | 'board'
  | 'planning'
  | 'trackers'
  | 'documents'
  | 'reports'
  | 'settings';

interface ProjectEntry {
  id: ProjectEntryId;
  path: string;
  screen: ScreenId;
  icon: IconName;
  module?: ProjectModule;
}

/** Les entrées du rail du projet, dans l'ordre fixe : un module inactif retire la sienne sans décaler les autres. */
export const PROJECT_ENTRIES: readonly ProjectEntry[] = [
  { id: 'overview', path: '/p/:p', screen: 'overview', icon: 'layout-grid', module: 'overview' },
  { id: 'backlog', path: '/p/:p/backlog', screen: 'backlog', icon: 'list', module: 'trackers' },
  { id: 'board', path: '/p/:p/board', screen: 'board', icon: 'board', module: 'trackers' },
  {
    id: 'planning',
    path: '/p/:p/planning',
    screen: 'planning',
    icon: 'calendar',
    module: 'planning',
  },
  {
    id: 'trackers',
    path: '/p/:p/trackers',
    screen: 'trackers',
    icon: 'list-ordered',
    module: 'trackers',
  },
  {
    id: 'documents',
    path: '/p/:p/documents',
    screen: 'documents',
    icon: 'file',
    module: 'documents',
  },
  { id: 'reports', path: '/p/:p/rapports/avancement', screen: 'reports', icon: 'chart' },
  // L62 : la première section livrée est Membres (comme « Rapports » pointe sur le rapport Avancement).
  { id: 'settings', path: '/p/:p/parametres/membres', screen: 'projectSettings', icon: 'sliders' },
];

/** Catégories de tracker (`tracker_type.category`) dans l'ordre du rail ; une autre valeur, ou aucune, va dans le groupe « Autres ». */
export const TRACKER_CATEGORIES = [
  'engineering',
  'development',
  'verification',
  'management',
] as const;
export type TrackerCategory = (typeof TRACKER_CATEGORIES)[number];

/** Un tracker du projet, tel que `GET /v1/projects/:p/trackers` le rend (ce que le rail en lit). */
export interface TrackerRow {
  key: string;
  name: string;
  category: string | null;
}

export interface ProjectData {
  project: string;
  modules: ReadonlySet<ProjectModule>;
  trackers: readonly TrackerRow[];
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Libellés

/** Les textes du rail (`shell.rail` du dictionnaire). */
export interface RailLabels {
  entries: Record<GlobalEntryId | ProjectEntryId, string>;
  favorites: string;
  recents: string;
  projectTitle: (project: string) => string;
  trackers: string;
  otherTrackers: string;
  categories: Record<TrackerCategory, string>;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Calcul

/** Vrai si `pathname` est `base` ou une adresse sous `base` (frontière de segment : `/p/A/board` n'est pas sous `/p/A/b`). */
export const isUnder = (pathname: string, base: string): boolean =>
  pathname === base || pathname.startsWith(`${base}/`);

export interface RailInput {
  roles: ReadonlySet<Role>;
  /** Adresse courante, sans préfixe de l'application. */
  pathname: string;
  /** Modules d'organisation actifs (voir `moduleResolver`). */
  orgModule: (module: OrgModule) => boolean;
  /** Écrans livrés (`isDeliveredScreen`) ; la galerie de la coque les montre tous. */
  isDelivered: (screen: ScreenId) => boolean;
  labels: RailLabels;
  pins: { favorites: readonly Pin[]; recents: readonly Pin[] };
  /** Données du projet de l'adresse, quand on est dans un projet et qu'elles sont lues. */
  project: ProjectData | null;
  /** Compteurs affichés à droite d'une entrée (non lus de la boîte de réception) : branchés avec la cloche, L18. */
  counts?: Partial<
    Record<GlobalEntryId, { value: number; label: string; tone: 'strong' | 'quiet' }>
  >;
}

function link(
  id: string,
  label: string,
  href: string,
  icon: IconName,
  current: boolean,
  extra: Partial<RailLinkEntry> = {},
): RailLinkEntry {
  return { kind: 'link', id, label, href, icon, current, ...extra };
}

/** Les groupes du rail global : entrées ouvertes à la personne, puis favoris et récents, puis Administration en pied. */
export function globalRail(input: RailInput): {
  sections: RailSectionSpec[];
  footerSections: RailSectionSpec[];
} {
  const { roles, pathname, labels } = input;
  const visible = (entry: GlobalEntry): boolean => {
    const route = routeOf(entry.path);
    return (
      hasAny(roles, route.roles) &&
      (!route.module || input.orgModule(route.module)) &&
      input.isDelivered(entry.screen)
    );
  };
  const asLink = (entry: GlobalEntry): RailLinkEntry => {
    const count = input.counts?.[entry.id];
    // Mon travail n'est la page courante que sur `/` : les autres entrées le sont pour toute adresse qui leur est rattachée.
    const current = entry.path === '/' ? pathname === '/' : isUnder(pathname, entry.path);
    return link(entry.id, labels.entries[entry.id], entry.path, entry.icon, current, {
      ...(count ? { count: count.value, countLabel: count.label, countTone: count.tone } : {}),
    });
  };
  const main = GLOBAL_ENTRIES.filter((e) => e.id !== 'admin' && visible(e)).map(asLink);
  const foot = GLOBAL_ENTRIES.filter((e) => e.id === 'admin' && visible(e)).map(asLink);

  const sections: RailSectionSpec[] = [];
  if (main.length > 0) sections.push({ id: 'global', entries: main });
  for (const [id, label, pins] of [
    ['favorites', labels.favorites, input.pins.favorites],
    ['recents', labels.recents, input.pins.recents],
  ] as const) {
    const entries: RailEntry[] = [];
    for (const pin of pins) {
      const { href, screen } = pinTarget(pin);
      if (!input.isDelivered(screen)) continue;
      // Un favori n'est jamais « la page courante » : l'entrée du rail du projet ou du tracker l'est déjà, et une seule page porte `aria-current`.
      // Un projet et un ticket sont connus par leur clé, écrite en police à chasse fixe devant leur nom (planche MonTravail).
      const identifier =
        pin.kind === 'project' ? pin.project : pin.kind === 'item' ? pin.ref : undefined;
      entries.push(
        link(`${id}-${pin.id}`, pin.label, href, PIN_ICON[pin.kind], false, {
          ...(identifier ? { identifier } : {}),
        }),
      );
    }
    if (entries.length > 0) sections.push({ id, label, entries });
  }
  return {
    sections,
    footerSections: foot.length > 0 ? [{ id: 'footer', entries: foot }] : [],
  };
}

/** Le premier rapport que la personne peut ouvrir dans ce projet, ou `undefined` : alors l'entrée Rapports n'existe pas. */
export function firstReport(
  roles: ReadonlySet<Role>,
  modules: ReadonlySet<ProjectModule>,
  orgModule: (module: OrgModule) => boolean,
): string | undefined {
  return REPORTS.find(
    (report) =>
      hasAny(roles, report.roles) &&
      (!report.module ||
        (isOrgModule(report.module) ? orgModule(report.module) : modules.has(report.module))),
  )?.id;
}

/** Les groupes du rail du projet courant : ses entrées, puis ses trackers regroupés par catégorie. */
export function projectRail(input: RailInput): RailSectionSpec[] {
  const { project, roles, pathname, labels } = input;
  if (!project || !hasAny(roles, PROJECT_ROLES)) return [];
  const base = `/p/${encodeURIComponent(project.project)}`;
  const report = firstReport(roles, project.modules, input.orgModule);
  const entries: RailEntry[] = [];
  for (const entry of PROJECT_ENTRIES) {
    if (entry.module && !project.modules.has(entry.module)) continue;
    if (entry.id === 'reports' && !report) continue;
    if (!input.isDelivered(entry.screen)) continue;
    const href =
      entry.id === 'reports'
        ? `${base}/rapports/${report}`
        : fill(entry.path, { p: project.project });
    const current =
      entry.id === 'overview'
        ? pathname === base || pathname === `${base}/fiche`
        : entry.id === 'reports'
          ? isUnder(pathname, `${base}/rapports`)
          : entry.id === 'settings'
            ? isUnder(pathname, `${base}/parametres`)
            : entry.id === 'trackers'
              ? pathname === `${base}/trackers`
              : isUnder(pathname, fill(entry.path, { p: project.project }));
    entries.push(link(entry.id, labels.entries[entry.id], href, entry.icon, current));
  }
  const sections: RailSectionSpec[] = [];
  if (entries.length > 0)
    sections.push({
      id: 'project',
      label: labels.projectTitle(project.project),
      identifier: project.project,
      entries,
    });

  // Les trackers : ceux d'un projet dont le module `trackers` est actif, sous leurs groupes, dans l'ordre des catégories.
  if (project.modules.has('trackers') && input.isDelivered('trackerViews')) {
    const groups = new Map<string, TrackerRow[]>();
    for (const tracker of project.trackers) {
      const key = (TRACKER_CATEGORIES as readonly string[]).includes(tracker.category ?? '')
        ? (tracker.category as string)
        : 'other';
      groups.set(key, [...(groups.get(key) ?? []), tracker]);
    }
    const trackerEntries: RailEntry[] = [];
    for (const key of [...TRACKER_CATEGORIES, 'other'] as const) {
      const rows = groups.get(key);
      if (!rows) continue;
      trackerEntries.push({
        kind: 'heading',
        id: `group-${key}`,
        label: key === 'other' ? labels.otherTrackers : labels.categories[key],
      });
      for (const row of rows) {
        const href = `${base}/t/${encodeURIComponent(row.key)}/tableau`;
        trackerEntries.push(
          link(
            `tracker-${row.key}`,
            row.name,
            href,
            'list',
            isUnder(pathname, `${base}/t/${encodeURIComponent(row.key)}`),
            { nested: true },
          ),
        );
      }
    }
    if (trackerEntries.length > 0)
      sections.push({ id: 'trackers', label: labels.trackers, entries: trackerEntries });
  }
  return sections;
}

/**
 * Le rail a-t-il besoin des interrupteurs de l'organisation, ou des modules du projet, pour montrer une entrée ? Tant qu'aucun écran
 * qui en dépend n'est livré, non : la coque ne montre alors ni « Chargement du menu » ni panne de lecture pour un rail qui ne peut rien
 * contenir de plus.
 */
export const railNeedsFeatures = (isDelivered: (screen: ScreenId) => boolean): boolean =>
  GLOBAL_ENTRIES.some((e) => routeOf(e.path).module && isDelivered(e.screen)) ||
  isDelivered('reports');

export const railNeedsProject = (isDelivered: (screen: ScreenId) => boolean): boolean =>
  PROJECT_ENTRIES.some((e) => isDelivered(e.screen)) || isDelivered('trackerViews');

/** Le rail complet : groupes globaux, groupes du projet courant, puis le pied. Le projet vient après les favoris, comme dans la planche Main. */
export function buildRail(input: RailInput): {
  sections: RailSectionSpec[];
  footerSections: RailSectionSpec[];
} {
  const global = globalRail(input);
  return {
    sections: [...global.sections, ...projectRail(input)],
    footerSections: global.footerSections,
  };
}
