import type { CommandGroup, CommandItem, IconName } from '@athena/ui-v2';
import { fill, type ProjectModule } from '../routes';
import type { ProjectData } from '../rail-model';
import { hasAny, type Role } from '../roles';

/**
 * Ce que la palette de commandes montre, calculé : des fonctions pures de la saisie, des réponses du serveur, des rôles et du projet
 * de l'adresse. `ShellSearch` va chercher les données ; la palette (`@athena/ui-v2`) ne fait que les montrer.
 *
 * Les droits sont ceux de partout (règle 7 du plan) : les tickets viennent de `GET /v1/search`, que le serveur filtre par projet,
 * tracker et champ lisible (un titre en lecture restreinte n'arrive pas : la ligne porte la clé) ; une action d'écriture n'est offerte
 * qu'aux rôles qui peuvent écrire et une vue qu'au projet qui a son module.
 */

/** Ce que le serveur renvoie d'un ticket trouvé (`Hit` de `@athena/web-core`, sans ce que la palette n'affiche pas). */
export interface TicketHit {
  key: string;
  project?: string;
  tracker: string;
  title?: string;
  statusName: string;
}

/** Les rôles qui écrivent dans un projet (`Core_transition` de l'inventaire) : le directeur lit seulement (B-05), `finance` n'ouvre aucun projet. */
export const WRITE_ROLES: readonly Role[] = ['admin', 'pm', 'pmo', 'manager', 'qa', 'team-member'];

/** Les mots de la saisie, sans le `>` du mode commandes, sans guillemet ni barre (ils casseraient la requête). */
export const wordsOfText = (raw: string): string[] =>
  raw
    .replace(/^\s*>/, '')
    .replace(/["\\]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .slice(0, 6);

/** Une saisie trop courte ne lance aucune recherche : elle ramènerait tout. */
export const MIN_QUERY_LENGTH = 2;

/**
 * La requête ATQL de la recherche de tickets : chaque mot est dans la clé ou dans le titre. Un mot qui finit par un numéro court
 * (`REQ-42`) cherche aussi la clé complète, dont le numéro a quatre chiffres (`REQ-0042`) : on ne tape pas les zéros.
 *
 * `titles: false` ne cherche que dans la clé. Le serveur refuse toute la requête (422, « Champ non accessible : title ») dès qu'un titre
 * est en lecture restreinte pour le rôle, dans un projet quelconque : la liste des champs interdits réunit ceux de tous les projets
 * (`search.service.ts`). `title ~` ne couvre d'ailleurs que les trackers dont le champ s'appelle `title` : la recherche par texte est
 * faite pour le titre courant, la clé reste le chemin sûr. Voir `palette-data.ts` pour la relance.
 */
export function ticketQuery(raw: string, titles = true): string | null {
  const words = wordsOfText(raw);
  if (words.join(' ').length < MIN_QUERY_LENGTH) return null;
  const clauses = words.map((word) => {
    const alternatives = titles ? [`key ~ "${word}"`, `title ~ "${word}"`] : [`key ~ "${word}"`];
    const numbered = /^(.*-)(\d{1,3})$/.exec(word);
    if (numbered) alternatives.push(`key ~ "${numbered[1]}${numbered[2]!.padStart(4, '0')}"`);
    return `(${alternatives.join(' OR ')})`;
  });
  return clauses.join(' AND ');
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Un ticket sans projet n'a pas d'adresse (`/p//a/…`) ni d'appel possible (`/v1/projects//…`) : il n'a pas de ligne. */
const hasProject = (hit: TicketHit): boolean =>
  typeof hit.project === 'string' && hit.project !== '';

/**
 * Une clé tapée en entier est la première ligne : `Ctrl K`, la clé, `Entrée`. Puis le projet de l'adresse, puis l'ordre du serveur.
 * C'est ici, et nulle part ailleurs, qu'un ticket sans projet est écarté : tout ce que la palette montre ou fait passe par ce tri.
 */
export function rankHits<T extends TicketHit>(
  hits: readonly T[],
  raw: string,
  currentProject: string | undefined,
): T[] {
  const typed = wordsOfText(raw).join(' ');
  const rank = (hit: T): number =>
    same(hit.key, typed)
      ? 0
      : currentProject !== undefined && hit.project === currentProject
        ? 1
        : 2;
  return hits
    .filter(hasProject)
    .map((hit, index) => ({ hit, index }))
    .sort((a, b) => rank(a.hit) - rank(b.hit) || a.index - b.index)
    .map(({ hit }) => hit);
}

/** Les textes de la palette de la coque (`shell.bar.palette`). */
export interface PaletteTexts {
  groups: { tickets: string; projects: string; trackers: string; views: string; actions: string };
  views: Record<ViewId, string>;
  viewMeta: (project: string) => string;
  trackerMeta: (project: string) => string;
  create: (project: string) => string;
  createAnywhere: string;
  transition: (key: string, status: string) => string;
}

export type ViewId = 'overview' | 'backlog' | 'planning' | 'matrix' | 'documents';

/** Une vue du projet : où elle mène, quel module la porte. `matrix` est la matrice de traçabilité, un rapport du module du même nom. */
const VIEWS: readonly { id: ViewId; path: string; module: ProjectModule; icon: IconName }[] = [
  { id: 'overview', path: '/p/:p', module: 'overview', icon: 'layout-grid' },
  { id: 'backlog', path: '/p/:p/backlog', module: 'trackers', icon: 'list' },
  { id: 'planning', path: '/p/:p/planning', module: 'planning', icon: 'calendar' },
  { id: 'matrix', path: '/p/:p/rapports/tracabilite', module: 'traceability', icon: 'link' },
  { id: 'documents', path: '/p/:p/documents', module: 'documents', icon: 'file' },
];

/** Adresse d'un ticket : la fiche, `/p/:p/a/:clé`. */
export const ticketPath = (project: string, key: string): string =>
  fill('/p/:p/a/:clé', { p: project, clé: key });

export interface TransitionChoice {
  /** Le nom de la transition, tel que l'API l'attend. */
  name: string;
  /** L'état d'arrivée, dit à la personne. */
  toStatus: string;
}

export interface PaletteInput {
  texts: PaletteTexts;
  roles: ReadonlySet<Role>;
  /** Le projet de l'adresse, avec ses modules et ses trackers ; `null` hors d'un projet ou pendant le chargement. */
  project: ProjectData | null;
  /** Tous les projets visibles (`GET /v1/projects`). */
  projects: readonly { key: string; name: string }[];
  /** Les tickets trouvés, déjà classés par `rankHits` (qui écarte ceux sans projet). */
  tickets: readonly TicketHit[];
  /** Les transitions que la personne peut faire sur le premier ticket. */
  transitions: readonly TransitionChoice[];
  /**
   * La création est branchée (L30) : « Créer un ticket dans … » est offerte. Tant qu'elle ne l'est pas, la ligne n'existe pas : une
   * action qui répond « ça arrive » n'a pas sa place dans une liste de résultats.
   */
  canCreate: boolean;
}

/** Identifiant d'une ligne : le texte après le premier `:` redonne l'objet (`ticket:SAT1-REQ-0042`). */
export const itemId = (kind: string, ...parts: string[]): string => `${kind}:${parts.join(':')}`;

function ticketItem(hit: TicketHit, project: ProjectData | null): CommandItem {
  const named =
    project && project.project === hit.project
      ? project.trackers.find((t) => t.key === hit.tracker)
      : undefined;
  const type = named?.name ?? hit.tracker;
  return {
    id: itemId('ticket', hit.project ?? '', hit.key),
    // Un titre en lecture restreinte n'arrive pas du serveur (il renvoie la clé) : la ligne dit alors le tracker, pas la clé deux fois.
    label: hit.title && hit.title !== hit.key ? hit.title : type,
    ticketKey: hit.key,
    type: { letter: hit.tracker.slice(0, 1).toUpperCase(), label: type },
    meta: hit.statusName,
    keywords: [hit.project ?? '', hit.tracker].filter((part) => part !== ''),
  };
}

/** Les groupes de la palette, dans l'ordre de la planche : tickets, actions, puis vues ; les projets et trackers ferment la liste. */
export function buildGroups(input: PaletteInput): CommandGroup[] {
  const { texts, roles, project, projects, tickets, transitions, canCreate } = input;
  const groups: CommandGroup[] = [];
  const writes = hasAny(roles, WRITE_ROLES);

  if (tickets.length > 0)
    groups.push({
      id: 'tickets',
      heading: texts.groups.tickets,
      items: tickets.map((hit) => ticketItem(hit, project)),
    });

  const actions: CommandItem[] = [];
  if (writes) {
    if (canCreate)
      actions.push({
        id: itemId('create', project?.project ?? ''),
        label: project ? texts.create(project.project) : texts.createAnywhere,
        kind: 'run',
        icon: 'plus',
      });
    const first = tickets[0];
    if (first)
      for (const choice of transitions)
        actions.push({
          id: itemId('transition', first.project ?? '', first.key, choice.name),
          label: texts.transition(first.key, choice.toStatus),
          kind: 'run',
          icon: 'arrow-right',
          keywords: [first.key, choice.name],
        });
  }
  if (actions.length > 0)
    groups.push({ id: 'actions', heading: texts.groups.actions, items: actions });

  if (project) {
    const views = VIEWS.filter((view) => project.modules.has(view.module)).map<CommandItem>(
      (view) => ({
        id: itemId('view', project.project, view.id),
        label: texts.views[view.id] ?? view.id,
        icon: view.icon,
        meta: texts.viewMeta(project.project),
      }),
    );
    if (views.length > 0) groups.push({ id: 'views', heading: texts.groups.views, items: views });
    if (project.modules.has('trackers') && project.trackers.length > 0)
      groups.push({
        id: 'trackers',
        heading: texts.groups.trackers,
        items: project.trackers.map<CommandItem>((tracker) => ({
          id: itemId('tracker', project.project, tracker.key),
          label: tracker.name,
          ticketKey: tracker.key,
          icon: 'list',
          meta: texts.trackerMeta(project.project),
        })),
      });
  }

  if (projects.length > 0)
    groups.push({
      id: 'projects',
      heading: texts.groups.projects,
      items: projects.map<CommandItem>((p) => ({
        id: itemId('project', p.key),
        label: p.name,
        ticketKey: p.key,
        icon: 'folder',
      })),
    });
  return groups;
}

/** Où mène une ligne qui ouvre quelque chose ; `null` pour une action. L'identifiant dit l'objet (`itemId`). */
export function pathOf(id: string): string | null {
  const [kind, ...rest] = id.split(':');
  if (kind === 'ticket' && rest[0] && rest[1]) return ticketPath(rest[0], rest.slice(1).join(':'));
  if (kind === 'project' && rest[0]) return fill('/p/:p', { p: rest[0] });
  if (kind === 'tracker' && rest[0] && rest[1])
    return fill('/p/:p/t/:tracker/:vue', { p: rest[0], tracker: rest[1], vue: 'tableau' });
  if (kind === 'view' && rest[0] && rest[1]) {
    const view = VIEWS.find((v) => v.id === rest[1]);
    return view ? fill(view.path, { p: rest[0] }) : null;
  }
  return null;
}
