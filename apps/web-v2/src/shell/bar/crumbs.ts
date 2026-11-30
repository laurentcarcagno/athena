import type { BreadcrumbItem, BreadcrumbSibling } from '@athena/ui-v2';
import { segmentsOf } from '@athena/web-core';
import type { Dictionary } from '../../i18n';
import type { TrackerRow } from '../rail-model';
import { fill, TRACKER_VIEWS, type ScreenId } from '../routes';

/**
 * Le fil d'Ariane, calculé : une fonction pure de l'adresse, de ce qui est livré et de ce que la coque sait du projet. Même règle que
 * le rail (L17) : un segment n'est un lien, et un sélecteur n'offre un voisin, que si l'écran visé est livré. Une adresse dont l'écran
 * n'existe pas encore (squelette) s'écrit en texte : aucun lien de la barre ne mène à un écran vide. La racine « Projets » n'est écrite
 * que si elle est un lien.
 *
 * Le dernier segment est la page courante. Une page globale n'en a qu'un. Une page de projet commence par la liste des projets (racine
 * de l'organisation), puis la clé du projet (sélecteur des autres projets), puis sa section. L'API ne dit pas à quel portefeuille un
 * projet appartient : la racine est la liste des projets, pas un portefeuille (PROGRESS, L18).
 */

export type CrumbLabels = Dictionary['shell']['bar'] & {
  screens: Dictionary['shell']['screens'];
  /** Les noms courts du rail : sous la clé du projet, « Vue d’ensemble » suffit (pas « du projet »). */
  entries: Dictionary['shell']['rail']['entries'];
};

export interface CrumbInput {
  /** Adresse courante, sans préfixe de l'application ni requête. */
  pathname: string;
  isDelivered: (screen: ScreenId) => boolean;
  labels: CrumbLabels;
  /** Les projets visibles (`GET /v1/projects`), pour le sélecteur. `null` : pas lus ou pas demandés. */
  projects: readonly { key: string; name: string }[] | null;
  /** Les trackers du projet de l'adresse, pour le sélecteur. */
  trackers: readonly TrackerRow[] | null;
  /** Les boards du projet de l'adresse (`GET /v1/projects/:p/boards`), pour le sélecteur de `/p/:p/board/:board`. */
  boards?: readonly { key: string; name: string }[] | null;
}

const isView = (value: string): value is (typeof TRACKER_VIEWS)[number] =>
  (TRACKER_VIEWS as readonly string[]).includes(value);

const reportLabel = (labels: CrumbLabels, id: string): string | undefined =>
  Object.hasOwn(labels.reports, id) ? labels.reports[id as keyof typeof labels.reports] : undefined;

interface Segment {
  id: string;
  label: string;
  href?: string;
  mono?: boolean;
  /** L'écran que le lien et les voisins visent : tant qu'il n'est pas livré, le segment s'écrit en texte. */
  screen?: ScreenId;
  siblings?: readonly BreadcrumbSibling[];
  siblingsLabel?: string;
}

/** Pose le lien d'un segment s'il est livré ; les voisins d'un sélecteur de même. */
function finish(
  segments: readonly Segment[],
  isDelivered: CrumbInput['isDelivered'],
): BreadcrumbItem[] {
  return segments.map((segment, index) => {
    const { screen, href, siblings, siblingsLabel, ...rest } = segment;
    const last = index === segments.length - 1;
    const linked = !last && href !== undefined && (screen === undefined || isDelivered(screen));
    const item: BreadcrumbItem =
      siblings &&
      siblings.length > 1 &&
      siblingsLabel &&
      (screen === undefined || isDelivered(screen))
        ? { ...rest, ...(linked ? { href } : {}), siblings, siblingsLabel }
        : { ...rest, ...(linked ? { href } : {}) };
    return item;
  });
}

/** Les segments d'une adresse, de la racine à la page courante. Vide : l'adresse n'a pas de fil (la barre n'en écrit pas). */
export function crumbsOf(input: CrumbInput): BreadcrumbItem[] {
  const { pathname, labels, isDelivered } = input;
  const s = labels.screens;
  const e = labels.entries;
  const parts = segmentsOf(pathname);
  const [root, a, b, c] = parts;
  const one = (id: string, label: string): BreadcrumbItem[] => [{ id, label }];

  if (parts.length === 0) return one('work', s.work);
  if (root !== 'p' && root !== 'portefeuilles' && root !== 'admin') {
    const global: Record<string, ScreenId> = {
      projets: 'projects',
      recherche: 'search',
      notifications: 'inbox',
      profil: 'profile',
      help: 'help',
      charge: 'load',
      capacite: 'capacity',
      finances: 'finances',
    };
    const screen = root !== undefined && Object.hasOwn(global, root) ? global[root] : undefined;
    return parts.length === 1 && screen ? one(screen, s[screen]) : one('notFound', s.notFound);
  }
  if (root === 'admin') return one('admin', s.admin);

  if (root === 'portefeuilles') {
    const list: Segment = {
      id: 'portfolios',
      label: s.portfolios,
      href: '/portefeuilles',
      screen: 'portfolios',
    };
    if (!a) return one('portfolios', s.portfolios);
    const portfolio: Segment = {
      id: `portfolio:${a}`,
      label: a,
      mono: true,
      href: fill('/portefeuilles/:clé', { clé: a }),
      screen: 'portfolio',
    };
    // Le portefeuille n'est la page courante que seul : une section ou une revue prend la dernière place.
    const extra: Segment[] = [];
    // Les sections sont la liste fermée de `urls.md` (« Portefeuille ») : une adresse qui n'en est pas une est une page introuvable.
    const sectionLabel = (section: string): string =>
      Object.hasOwn(labels.portfolioSections, section)
        ? labels.portfolioSections[section as keyof typeof labels.portfolioSections]
        : s.notFound;
    if (b === 'revues' && c)
      extra.push(
        {
          id: 'reviews',
          label: labels.portfolioSections.revues,
          href: fill('/portefeuilles/:clé/revues', { clé: a }),
          screen: 'portfolio',
        },
        { id: `review:${c}`, label: c, mono: true },
      );
    else if (b) extra.push({ id: `section:${b}`, label: sectionLabel(b) });
    return finish([list, portfolio, ...extra], isDelivered);
  }

  // Une page de projet : `/p/:p/…`.
  if (!a) return one('notFound', s.notFound);
  const base = fill('/p/:p', { p: a });
  const projects = input.projects ?? [];
  const projectSiblings: BreadcrumbSibling[] = projects.map((p) => ({
    id: p.key,
    label: labels.projectOption(p.key, p.name),
    href: fill('/p/:p', { p: p.key }),
  }));
  const trackerList = input.trackers ?? [];
  const head: Segment[] = [
    // La racine n'est écrite que si elle mène quelque part : « Projets » en simple texte prendrait de la place sans rien apprendre.
    ...(isDelivered('projects')
      ? [{ id: 'projects', label: s.projects, href: '/projets', screen: 'projects' as const }]
      : []),
    {
      id: a,
      label: a,
      mono: true,
      href: base,
      screen: 'overview',
      siblings: projectSiblings,
      siblingsLabel: labels.projectSiblings,
    },
  ];
  const tail = (...segments: Segment[]) => finish([...head, ...segments], isDelivered);
  const section = (id: string, label: string, path: string, screen: ScreenId): Segment => ({
    id,
    label,
    href: `${base}${path}`,
    screen,
  });

  if (!b) return tail({ id: 'overview', label: e.overview });
  switch (b) {
    case 'fiche':
      return tail({ id: 'sheet', label: s.sheet });
    case 'backlog':
      return tail({ id: 'backlog', label: s.backlog });
    case 'sprints':
      return tail(section('backlog', s.backlog, '/backlog', 'backlog'), {
        id: 'sprint',
        label: labels.sprint,
      });
    case 'board': {
      if (c === undefined) return tail({ id: 'board', label: s.board });
      // `/p/:p/board/:board` : le segment « Board » mène à l'index et offre les autres boards du projet (sélecteur) ;
      // la page courante est le board, nommé quand la liste est connue, sa clé sinon.
      const boards = input.boards ?? [];
      const found = boards.find((b) => b.key === c);
      const boardSegment: Segment = {
        id: 'board',
        label: s.board,
        href: `${base}/board`,
        screen: 'board',
        ...(boards.length > 1
          ? {
              siblings: boards.map((b) => ({
                id: b.key,
                label: b.name,
                href: `${base}/board/${encodeURIComponent(b.key)}`,
              })),
              siblingsLabel: labels.boardSiblings,
            }
          : {}),
      };
      return tail(boardSegment, {
        id: `board:${c}`,
        label: found?.name ?? c,
        mono: found === undefined,
      });
    }
    case 'planning':
      return tail({ id: 'planning', label: s.planning });
    case 'trackers':
      return tail({ id: 'trackers', label: s.trackers });
    case 'recherche':
      return tail({ id: 'projectSearch', label: e.search });
    case 'documents':
      return c === undefined
        ? tail({ id: 'documents', label: s.documents })
        : tail(section('documents', s.documents, '/documents', 'documents'), {
            id: 'doc',
            label: c,
            mono: true,
          });
    case 'rapports': {
      const label = reportLabel(labels, c ?? '') ?? s.reports;
      // l'écran Rapports est livré (L47) : le segment « Rapports » mène au premier rapport accessible
      return tail(section('reports', s.reports, '/rapports/avancement', 'reports'), {
        id: `report:${c ?? ''}`,
        label,
      });
    }
    case 'parametres':
      return tail({ id: 'settings', label: e.settings });
    case 't': {
      const tracker = c;
      const view = parts[4];
      if (!tracker) return tail({ id: 'notFound', label: s.notFound });
      const name = trackerList.find((row) => row.key === tracker)?.name ?? tracker;
      const viewId = view && isView(view) ? view : 'tableau';
      const trackerSegment: Segment = {
        id: tracker,
        label: name,
        href: fill('/p/:p/t/:tracker/:vue', { p: a, tracker, vue: viewId }),
        screen: 'trackerViews',
        siblings: trackerList.map((row) => ({
          id: row.key,
          label: row.name,
          href: fill('/p/:p/t/:tracker/:vue', { p: a, tracker: row.key, vue: viewId }),
        })),
        siblingsLabel: labels.trackerSiblings,
      };
      // Trois niveaux sous la clé du projet au plus (planche Main) : le segment intermédiaire « Trackers » n'y est pas ; il reste dans le rail.
      return tail(trackerSegment, { id: `view:${viewId}`, label: labels.views[viewId] });
    }
    case 'a':
      return tail({ id: `ticket:${c ?? ''}`, label: c ?? '', mono: true });
    default:
      return tail({ id: 'notFound', label: s.notFound });
  }
}
