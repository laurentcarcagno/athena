import { PROJECT_ROLES, ROLES, type Role } from './roles';

/**
 * Routes de la v2 : le contrat d'URL de `docs/ui-v2/urls.md` (tableaux « Routes » et « Redirections »), recopié ici et contrôlé par
 * `routes.test.ts`. Toute adresse a sa route, livrée ou en squelette : une route que son écran n'a pas encore remplie affiche
 * `ScreenSkeleton` et n'a **aucune entrée visible** dans le rail (règle 7 du plan).
 */

/** Identifiant d'écran, un par écran du glossaire de `screens.ts` qui a une adresse ; son texte est dans le dictionnaire (`shell.screens`). */
export const SCREEN_IDS = [
  'work',
  'projects',
  'search',
  'inbox',
  'profile',
  'help',
  'admin',
  'load',
  'capacity',
  'finances',
  'portfolios',
  'portfolio',
  'overview',
  'sheet',
  'backlog',
  'sprint',
  'board',
  'planning',
  'trackers',
  'trackerViews',
  'projectSearch',
  'documents',
  'reports',
  'projectSettings',
  'trackerSettings',
  'ticket',
  'notFound',
] as const;
export type ScreenId = (typeof SCREEN_IDS)[number];

/** Le nom de chaque écran dans le glossaire de `screens.ts` et dans `urls.md` (colonne « Écran »). */
export const SCREEN_NAMES: Record<ScreenId, string> = {
  work: 'Mon travail',
  projects: 'Projets',
  search: 'Recherche',
  inbox: 'Boîte de réception',
  profile: 'Profil',
  help: 'Aide',
  admin: 'Administration',
  load: 'Charge',
  capacity: 'Capacité',
  finances: 'Finances',
  portfolios: 'Portefeuilles',
  portfolio: 'Portefeuille',
  overview: 'Vue d’ensemble du projet',
  sheet: 'Fiche projet imprimable',
  backlog: 'Backlog',
  sprint: 'Page du sprint',
  board: 'Board',
  planning: 'Planning',
  trackers: 'Trackers',
  trackerViews: 'Vues du tracker',
  projectSearch: 'Recherche du projet',
  documents: 'Documents',
  reports: 'Rapports',
  projectSettings: 'Paramètres du projet',
  trackerSettings: 'Paramètres du tracker',
  ticket: 'Fiche ticket',
  notFound: 'Page introuvable',
};

/** Modules d'organisation (`Feature_list`) qui conditionnent une route ; `ppm.capacity` est toujours actif (D-07) et n'y figure pas. */
export type OrgModule = 'ppm.portfolios' | 'ppm.roadmap' | 'ppm.finance' | 'ppm.demand';
/** Modules d'un projet (`ProjectOverview_modules`). */
export type ProjectModule =
  | 'overview'
  | 'trackers'
  | 'planning'
  | 'traceability'
  | 'conformity'
  | 'documents'
  | 'code'
  | 'activity'
  | 'members';

export interface RouteSpec {
  /** Adresse React Router, sans préfixe (`/p/:p/backlog`). Les paramètres du contrat : `:p`, `:clé`, `:tracker`, `:vue`, `:r`, `:s`, `:board`, `:doc`, `:id`.
   * Un écran qui lit le paramètre `:clé` le lit sous le nom `cle` (`useParams().cle`) : React Router n'accepte que des caractères ASCII dans
   * un nom de paramètre, `screens.tsx` écrit `:cle` pour le routeur (`routerPath`). */
  path: string;
  screen: ScreenId;
  /** Les rôles qui ouvrent la route ; les autres voient « Adresse refusée » avec qui peut agir. */
  roles: readonly Role[];
  /** Module d'organisation : inactif, la route affiche « Adresse refusée » et aucune entrée du rail n'y mène. */
  module?: OrgModule;
  /** Module du projet de l'adresse (`:p`). */
  projectModule?: ProjectModule;
}

const ALL = ROLES;
const PORTFOLIO_ROLES: readonly Role[] = ['admin', 'pm', 'pmo', 'director', 'finance'];
const LOAD_ROLES: readonly Role[] = ['admin', 'pm', 'pmo', 'director', 'manager'];

export const ROUTES: readonly RouteSpec[] = [
  { path: '/', screen: 'work', roles: ALL },
  { path: '/projets', screen: 'projects', roles: PROJECT_ROLES },
  { path: '/recherche', screen: 'search', roles: PROJECT_ROLES },
  { path: '/notifications', screen: 'inbox', roles: PROJECT_ROLES },
  { path: '/profil', screen: 'profile', roles: ALL },
  { path: '/help', screen: 'help', roles: ALL },
  { path: '/admin', screen: 'admin', roles: ['admin'] },
  { path: '/admin/:s', screen: 'admin', roles: ['admin'] },
  { path: '/charge', screen: 'load', roles: LOAD_ROLES, module: 'ppm.portfolios' },
  { path: '/capacite', screen: 'capacity', roles: PROJECT_ROLES },
  { path: '/finances', screen: 'finances', roles: PORTFOLIO_ROLES, module: 'ppm.finance' },
  {
    path: '/portefeuilles',
    screen: 'portfolios',
    roles: PORTFOLIO_ROLES,
    module: 'ppm.portfolios',
  },
  {
    path: '/portefeuilles/:clé',
    screen: 'portfolio',
    roles: PORTFOLIO_ROLES,
    module: 'ppm.portfolios',
  },
  {
    path: '/portefeuilles/:clé/roadmap',
    screen: 'portfolio',
    roles: PORTFOLIO_ROLES,
    module: 'ppm.portfolios',
  },
  {
    path: '/portefeuilles/:clé/instantanes',
    screen: 'portfolio',
    roles: PORTFOLIO_ROLES,
    module: 'ppm.portfolios',
  },
  {
    path: '/portefeuilles/:clé/revues',
    screen: 'portfolio',
    roles: PORTFOLIO_ROLES,
    module: 'ppm.portfolios',
  },
  {
    path: '/portefeuilles/:clé/revues/:id',
    screen: 'portfolio',
    roles: PORTFOLIO_ROLES,
    module: 'ppm.portfolios',
  },
  {
    path: '/portefeuilles/:clé/:s',
    screen: 'portfolio',
    roles: PORTFOLIO_ROLES,
    module: 'ppm.portfolios',
  },
  { path: '/p/:p', screen: 'overview', roles: PROJECT_ROLES, projectModule: 'overview' },
  { path: '/p/:p/fiche', screen: 'sheet', roles: PROJECT_ROLES, projectModule: 'overview' },
  { path: '/p/:p/backlog', screen: 'backlog', roles: PROJECT_ROLES, projectModule: 'trackers' },
  { path: '/p/:p/sprints/:id', screen: 'sprint', roles: PROJECT_ROLES, projectModule: 'trackers' },
  { path: '/p/:p/board', screen: 'board', roles: PROJECT_ROLES, projectModule: 'trackers' },
  { path: '/p/:p/board/:board', screen: 'board', roles: PROJECT_ROLES, projectModule: 'trackers' },
  { path: '/p/:p/planning', screen: 'planning', roles: PROJECT_ROLES, projectModule: 'planning' },
  { path: '/p/:p/trackers', screen: 'trackers', roles: PROJECT_ROLES, projectModule: 'trackers' },
  {
    path: '/p/:p/t/:tracker/:vue',
    screen: 'trackerViews',
    roles: PROJECT_ROLES,
    projectModule: 'trackers',
  },
  { path: '/p/:p/recherche', screen: 'projectSearch', roles: PROJECT_ROLES },
  {
    path: '/p/:p/documents',
    screen: 'documents',
    roles: PROJECT_ROLES,
    projectModule: 'documents',
  },
  {
    path: '/p/:p/documents/:doc',
    screen: 'documents',
    roles: PROJECT_ROLES,
    projectModule: 'documents',
  },
  { path: '/p/:p/rapports/:r', screen: 'reports', roles: PROJECT_ROLES },
  { path: '/p/:p/parametres/:s', screen: 'projectSettings', roles: PROJECT_ROLES },
  { path: '/p/:p/parametres/:s/:tracker', screen: 'trackerSettings', roles: PROJECT_ROLES },
  { path: '/p/:p/a/:clé', screen: 'ticket', roles: PROJECT_ROLES },
];

/** Anciennes adresses, conservées : `to` est la destination finale, jamais une autre redirection. */
export const REDIRECTS: readonly { from: string; to: string }[] = [
  { from: '/me', to: '/' },
  { from: '/org', to: '/admin' },
  { from: '/p/:p/dashboard', to: '/p/:p' },
  { from: '/p/:p/t/:tracker', to: '/p/:p/t/:tracker/tableau' },
  { from: '/p/:p/tracabilite', to: '/p/:p/rapports/tracabilite' },
  { from: '/p/:p/conformite', to: '/p/:p/rapports/conformite' },
  { from: '/p/:p/code', to: '/p/:p/rapports/livraison' },
  { from: '/p/:p/activite', to: '/p/:p/rapports/activite' },
  { from: '/p/:p/membres', to: '/p/:p/parametres/membres' },
  { from: '/p/:p/admin', to: '/p/:p/parametres/automatisations' },
  { from: '/p/:p/trackers/:tracker/config', to: '/p/:p/parametres/trackers/:tracker' },
  { from: '/p/:p/roadmap', to: '/p/:p/planning?vue=versions' },
  { from: '/p/:p/manage', to: '/p/:p/parametres/general' },
  { from: '/p/:p/planification', to: '/p/:p/parametres/general' },
  { from: '/p/:p/parametres', to: '/p/:p/parametres/general' },
  { from: '/p/:p/rapports', to: '/p/:p/rapports/avancement' },
  { from: '/p/:p/trackers/new', to: '/p/:p/parametres/trackers?creer=1' },
  { from: '/widgets-test', to: '/' },
];

/**
 * Valeurs de `:vue` que la v2 connaît : les sept sortes de vue de l'API (`VIEWS`), dont la v1 acceptait `matrice` (sonde de L17 sur la
 * v1 réelle, D-04). Toute autre valeur mène à `tableau`, requête conservée. Quelles vues un tracker propose dépend de son type : une vue
 * que son type n'a pas retombe sur `tableau`, ce que décide l'écran des vues du tracker (L29).
 */
export const TRACKER_VIEWS = [
  'tableau',
  'board',
  'arbre',
  'matrice',
  'document',
  'timeline',
  'calendrier',
] as const;

/**
 * Les écrans livrés : seuls ceux-là ont une entrée visible dans le rail et dans les favoris. Un lot qui livre un écran remplace
 * son squelette par l'écran et ajoute ici l'identifiant ; `ScreenSkeleton` n'est alors plus rendu pour lui. Vide à la fin de L17 :
 * la coque est livrée, aucun écran de contenu ne l'est encore. L23 livre la fiche ticket (page et tiroir) : `ticket`. L35 livre
 * le moteur de tableaux de bord sur ses deux portées de maquettes : `work` (Mon travail) et `overview` (Vue d'ensemble).
 * L40 livre l'écran Administration avec sa première section, Gabarits de tableau de bord : `admin`. L42 livre le Backlog et la
 * page du sprint : `backlog`, `sprint`. L43 livre l'écran Planning, vue Versions : `planning`. L47 livre l'écran Rapports,
 * rapport Avancement : `reports`. L52 livre la fiche projet imprimable : `sheet` (atteinte par l'action de l'en-tête de la
 * vue d'ensemble, sans entrée de rail). L53 livre les écrans Portefeuilles et Portefeuille, section Santé : `portfolios`,
 * `portfolio`. L59 livre les écrans Charge et Capacité (section Équipes comprise) : `load`, `capacity`.
 * L60 livre l'écran Finances (onglets Catégories, Taux et Projet) : `finances`. L62 livre l'écran Paramètres du
 * projet (sections Membres et Accès) : `projectSettings`. L70 livre l'écran Profil (onglets Préférences,
 * Notifications, Jetons d'accès et Mes données) : `profile`.
 */
export const DELIVERED_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>([
  'ticket',
  'trackers',
  'trackerViews',
  'board',
  'documents',
  'search',
  'projectSearch',
  'work',
  'overview',
  'sheet',
  'inbox',
  'admin',
  'backlog',
  'sprint',
  'planning',
  'reports',
  'portfolios',
  'portfolio',
  'load',
  'capacity',
  'finances',
  'projectSettings',
  'trackerSettings',
  'profile',
  'projects',
]);

/** Vrai si l'écran de cette route est livré. Le rail et les favoris n'en montrent que ceux-là. */
export const isDeliveredScreen = (screen: ScreenId): boolean => DELIVERED_SCREENS.has(screen);

/** Remplace les paramètres (`:p`) d'une adresse du contrat ; un paramètre absent de `params` reste tel quel. */
export function fill(path: string, params: Readonly<Record<string, string>>): string {
  return path.replace(/:([\p{L}]+)/gu, (match, name: string) =>
    params[name] !== undefined ? encodeURIComponent(params[name]) : match,
  );
}
