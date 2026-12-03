import type { ReactElement, ReactNode } from 'react';
import { Navigate, Route, useLocation, useParams } from 'react-router-dom';
import { ButtonLink, ErrorState, ForbiddenState, Skeleton } from '@athena/ui-v2';
import { coreMessages } from '@athena/web-core';
import { useT } from '../i18n';
import { TicketPage } from '../ticket/TicketPage';
import { TrackersIndex } from '../tracker/TrackersIndex';
import { TrackerScreen } from '../tracker/TrackerScreen';
import { BoardScreen } from '../board/BoardScreen';
import { DocumentsScreen } from '../documents/DocumentsScreen';
import { SearchScreen } from '../search/SearchScreen';
import { InboxScreen } from '../inbox/InboxScreen';
import { AdminScreen } from '../admin/AdminScreen';
import { BacklogScreen } from '../backlog/BacklogScreen';
import { SprintPage } from '../backlog/SprintPage';
import { PlanningScreen } from '../planning/PlanningScreen';
import { ReportsScreen } from '../reports/ReportsScreen';
import { ProjectOverviewScreen } from '../overview/OverviewScreen';
import { SheetScreen } from '../sheet/SheetScreen';
import { PortfoliosScreen } from '../portfolio/PortfoliosScreen';
import { PortfolioScreen } from '../portfolio/PortfolioScreen';
import { LoadScreen } from '../capacity/LoadScreen';
import { CapacityScreen } from '../capacity/CapacityScreen';
import { FinancesScreen } from '../finance/FinancesScreen';
import { ProjectSettingsScreen } from '../settings/SettingsScreen';
import { TrackerSettingsScreen } from '../settings/TrackerSettingsScreen';
import { WorkScreen } from '../dashboard/DashboardBoard';
import { ProfileScreen } from '../profile/ProfileScreen';
import { ProjectsScreen } from '../projects/ProjectsScreen';
import { NotFound, ScreenSkeleton } from './ScreenSkeleton';
import { isOrgModule, moduleResolver, REPORTS } from './rail-model';
import { hasAny, type Role } from './roles';
import {
  fill,
  REDIRECTS,
  ROUTES,
  TRACKER_VIEWS,
  type OrgModule,
  type ProjectModule,
  type RouteSpec,
  type ScreenId,
} from './routes';
import { useShell } from './shell-context';

/**
 * Les routes du contrat, sous la coque : chacune garde l'accès (rôle, module d'organisation, module du projet) puis rend son écran,
 * ou son squelette tant que l'écran n'est pas livré. Une adresse refusée ne redirige pas en silence : l'écran dit ce qui manque et
 * qui peut agir (`urls.md`, « Adresse refusée »).
 */

/** Fusionne les requêtes : celle de la cible l'emporte, celle de l'ancienne adresse s'ajoute (`urls.md`, « Redirections »). */
export function mergeSearch(target: string, original: string): string {
  const merged = new URLSearchParams(target);
  for (const [key, value] of new URLSearchParams(original))
    if (!merged.has(key)) merged.append(key, value);
  const text = merged.toString();
  return text ? `?${text}` : '';
}

function Redirect({ to }: { to: string }) {
  const params = useParams();
  const { search } = useLocation();
  const [path = '/', query = ''] = to.split('?');
  const known = Object.fromEntries(
    Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return <Navigate to={`${fill(path, known)}${mergeSearch(query, search)}`} replace />;
}

/** `:vue` inconnue : le tableau, requête conservée (D-04). */
function TrackerViewGate({ children }: { children: ReactNode }) {
  const { p = '', tracker = '', vue = '' } = useParams();
  const { search } = useLocation();
  if ((TRACKER_VIEWS as readonly string[]).includes(vue)) return <>{children}</>;
  return <Navigate to={`${fill('/p/:p/t/:tracker/tableau', { p, tracker })}${search}`} replace />;
}

/** Le nom d'un rôle dans la langue de l'interface (`Chef de projet`). */
const roleName = (role: Role): string => coreMessages().roleNames[`athena-${role}` as const];

/**
 * L'écran « interdit » : il dit ce qui manque et **qui peut agir** (plan, règle 6). Un rôle refusé se règle auprès d'un
 * administrateur ; un module d'organisation inactif aussi (Administration, Modules) ; un module de projet inactif, auprès d'un chef
 * de projet ou d'un administrateur.
 */
function Refused({
  screen,
  title,
  message,
  who,
}: {
  screen: ScreenId;
  title: string;
  message: string;
  who: readonly Role[];
}) {
  const t = useT();
  const names = who.map(roleName) as [string, ...string[]];
  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{t.shell.screens[screen]}</h1>
      <ForbiddenState
        title={title}
        message={message}
        whoLabel={t.shell.refused.who}
        whoCanAct={names}
        request={{ label: t.shell.refused.back, href: '/', variant: 'primary' }}
        headingLevel={2}
      />
    </div>
  );
}

function Checking() {
  const t = useT();
  return (
    <div className="ath-page">
      <Skeleton label={t.shell.skeleton.loading} lines={3} />
    </div>
  );
}

function ProjectNotFound() {
  const t = useT();
  const { p = '' } = useParams();
  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{t.shell.projectNotFound.title}</h1>
      <p className="ath-page__lead">{t.shell.projectNotFound.body(p)}</p>
      <div className="ath-page__actions">
        <ButtonLink href="/" variant="primary">
          {t.shell.notFound.back}
        </ButtonLink>
      </div>
    </div>
  );
}

/**
 * Garde d'une route : projet connu, rôle, puis module d'organisation, puis module du projet, puis le rapport pour `/p/:p/rapports/:r`
 * (rôle et module du rapport, `REPORTS`). Les lectures en cours montrent un squelette. Les sections de Paramètres, de Portefeuille
 * et d'Administration (`:s`) ne sont pas encore filtrées par rôle ni par module de section : leurs lots les livrent avec leur écran.
 */
function RouteGate({ route, children }: { route: RouteSpec; children: ReactNode }) {
  const t = useT();
  const shell = useShell();
  const { r } = useParams();
  const moduleName = (key: OrgModule | ProjectModule) => t.shell.refused.modules[key];
  const title = <h1 className="ath-page__title">{t.shell.screens[route.screen]}</h1>;
  const failure = (retry: () => void) => (
    <div className="ath-page">
      {title}
      <ErrorState
        title={t.shell.rail.loadError}
        retry={{ label: t.shell.rail.retry, onPress: retry }}
        headingLevel={2}
      />
    </div>
  );

  const project = shell.project;
  if (route.path.startsWith('/p/:p') && project?.status === 'notFound') return <ProjectNotFound />;

  /** Le refus d'un rôle : les rôles qui ouvrent la route, et l'administrateur qui peut en donner un. */
  const roleRefusal = (open: readonly Role[]) => (
    <Refused
      screen={route.screen}
      title={t.shell.refused.title}
      message={
        open.length === 1 && open[0] === 'admin'
          ? t.shell.refused.bodyAdmin
          : t.shell.refused.body(open.map(roleName).join(', '))
      }
      who={['admin']}
    />
  );
  if (!hasAny(shell.roles, route.roles)) return roleRefusal(route.roles);

  /** Un module d'organisation : lecture en cours, panne ou inactif. `null` : il est actif. */
  const orgBlock = (module: OrgModule): ReactNode => {
    const state = shell.features;
    if (state.status === 'loading' && shell.readableFeatures) return <Checking />;
    if (state.status === 'error' && shell.readableFeatures) return failure(shell.reloadFeatures);
    if (!moduleResolver(state, shell.roles)(module))
      return (
        <Refused
          screen={route.screen}
          title={t.shell.refused.moduleTitle(moduleName(module))}
          message={t.shell.refused.moduleBody}
          who={['admin']}
        />
      );
    return null;
  };
  /** Un module du projet de l'adresse. */
  const projectBlock = (module: ProjectModule): ReactNode => {
    if (!project || project.status === 'loading') return <Checking />;
    if (project.status === 'error') return failure(shell.reloadProject);
    if (project.status === 'ready' && !project.value.modules.has(module))
      return (
        <Refused
          screen={route.screen}
          title={t.shell.refused.moduleTitle(moduleName(module))}
          message={t.shell.refused.projectModuleBody}
          who={['pm', 'admin']}
        />
      );
    return null;
  };

  if (route.module) {
    const blocked = orgBlock(route.module);
    if (blocked) return <>{blocked}</>;
  }
  if (route.projectModule) {
    const blocked = projectBlock(route.projectModule);
    if (blocked) return <>{blocked}</>;
  }

  if (route.screen === 'reports') {
    const report = REPORTS.find((candidate) => candidate.id === r);
    if (!report) return <NotFound />;
    if (!hasAny(shell.roles, report.roles)) return roleRefusal(report.roles);
    if (report.module) {
      const blocked = isOrgModule(report.module)
        ? orgBlock(report.module)
        : projectBlock(report.module);
      if (blocked) return <>{blocked}</>;
    }
  }
  return <>{children}</>;
}

/**
 * L'adresse du contrat écrite pour React Router : un nom de paramètre n'a que des caractères de mot ASCII (`\w`), `:clé` se lisait
 * « :cl » suivi d'un « é » littéral et la fiche d'un ticket n'était jamais trouvée. Le contrat (`urls.md`, `routes.ts`) garde `:clé`.
 */
export const routerPath = (path: string): string => path.replace(/:clé/g, ':cle');

/** Les routes du contrat, à poser dans le `<Route element={<Shell />}>` de l'application (`Routes` lit ses enfants directs). */
export function screenRoutes(): ReactElement[] {
  const routes = ROUTES.map((route) => {
    // Les écrans livrés remplacent le squelette ici (et sont dans `DELIVERED_SCREENS`).
    const skeleton =
      route.screen === 'ticket' ? (
        <TicketPage />
      ) : route.screen === 'trackerViews' ? (
        <TrackerScreen />
      ) : route.screen === 'trackers' ? (
        <TrackersIndex />
      ) : route.screen === 'board' ? (
        <BoardScreen />
      ) : route.screen === 'documents' ? (
        <DocumentsScreen />
      ) : route.screen === 'search' || route.screen === 'projectSearch' ? (
        <SearchScreen />
      ) : route.screen === 'work' ? (
        <WorkScreen />
      ) : route.screen === 'overview' ? (
        <ProjectOverviewScreen />
      ) : route.screen === 'sheet' ? (
        <SheetScreen />
      ) : route.screen === 'inbox' ? (
        <InboxScreen />
      ) : route.screen === 'profile' ? (
        <ProfileScreen />
      ) : route.screen === 'projects' ? (
        <ProjectsScreen />
      ) : route.screen === 'admin' ? (
        <AdminScreen />
      ) : route.screen === 'backlog' ? (
        <BacklogScreen />
      ) : route.screen === 'sprint' ? (
        <SprintPage />
      ) : route.screen === 'planning' ? (
        <PlanningScreen />
      ) : route.screen === 'reports' ? (
        <ReportsScreen />
      ) : route.screen === 'portfolios' ? (
        <PortfoliosScreen />
      ) : route.screen === 'portfolio' ? (
        <PortfolioScreen />
      ) : route.screen === 'load' ? (
        <LoadScreen />
      ) : route.screen === 'capacity' ? (
        <CapacityScreen />
      ) : route.screen === 'finances' ? (
        <FinancesScreen />
      ) : route.screen === 'projectSettings' ? (
        <ProjectSettingsScreen />
      ) : route.screen === 'trackerSettings' ? (
        <TrackerSettingsScreen />
      ) : (
        <ScreenSkeleton screen={route.screen} />
      );
    const element =
      route.screen === 'trackerViews' ? <TrackerViewGate>{skeleton}</TrackerViewGate> : skeleton;
    return (
      <Route
        key={route.path}
        path={routerPath(route.path)}
        element={<RouteGate route={route}>{element}</RouteGate>}
      />
    );
  });
  const redirects = REDIRECTS.map((r) => (
    <Route key={`redirect:${r.from}`} path={r.from} element={<Redirect to={r.to} />} />
  ));
  return [
    ...routes,
    ...redirects,
    <Route key="not-found-project" path="/p/:p/*" element={<NotFound />} />,
    <Route key="not-found" path="*" element={<NotFound />} />,
  ];
}
