import type { ReactElement, ReactNode } from 'react';
import { Navigate, Route, useLocation, useParams } from 'react-router-dom';
import { ErrorState, ForbiddenState, Skeleton } from '@athena/ui-v2';
import { coreMessages } from '@athena/web-core';
import { useT } from '../i18n';
import { NotFound, ScreenSkeleton } from './ScreenSkeleton';
import { moduleResolver } from './rail-model';
import { hasAny } from './roles';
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

function Refused({ screen, title, message }: { screen: ScreenId; title: string; message: string }) {
  const t = useT();
  const admin = coreMessages().roleNames['athena-admin'];
  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{t.shell.screens[screen]}</h1>
      <ForbiddenState
        title={title}
        message={message}
        whoLabel={t.shell.refused.who}
        whoCanAct={[admin]}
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

/** Garde d'une route : rôle, puis module d'organisation, puis module du projet. Les lectures en cours montrent un squelette. */
function RouteGate({ route, children }: { route: RouteSpec; children: ReactNode }) {
  const t = useT();
  const shell = useShell();
  const moduleName = (key: OrgModule | ProjectModule) => t.shell.refused.modules[key];

  if (!hasAny(shell.roles, route.roles))
    return (
      <Refused screen={route.screen} title={t.shell.refused.title} message={t.shell.refused.body} />
    );

  if (route.module) {
    const state = shell.features;
    if (state.status === 'loading' && shell.readableFeatures) return <Checking />;
    if (state.status === 'error' && shell.readableFeatures)
      return (
        <div className="ath-page">
          <h1 className="ath-page__title">{t.shell.screens[route.screen]}</h1>
          <ErrorState
            title={t.shell.rail.loadError}
            retry={{ label: t.shell.rail.retry, onPress: shell.reloadFeatures }}
            headingLevel={2}
          />
        </div>
      );
    if (!moduleResolver(state, shell.roles)(route.module))
      return (
        <Refused
          screen={route.screen}
          title={t.shell.refused.moduleTitle(moduleName(route.module))}
          message={t.shell.refused.moduleBody}
        />
      );
  }

  if (route.projectModule) {
    const project = shell.project;
    if (!project || project.status === 'loading') return <Checking />;
    if (project.status === 'error')
      return (
        <div className="ath-page">
          <h1 className="ath-page__title">{t.shell.screens[route.screen]}</h1>
          <ErrorState
            title={t.shell.rail.loadError}
            retry={{ label: t.shell.rail.retry, onPress: shell.reloadProject }}
            headingLevel={2}
          />
        </div>
      );
    if (!project.value.modules.has(route.projectModule))
      return (
        <Refused
          screen={route.screen}
          title={t.shell.refused.moduleTitle(moduleName(route.projectModule))}
          message={t.shell.refused.projectModuleBody}
        />
      );
  }
  return <>{children}</>;
}

/** Les routes du contrat, à poser dans le `<Route element={<Shell />}>` de l'application (`Routes` lit ses enfants directs). */
export function screenRoutes(): ReactElement[] {
  const routes = ROUTES.map((route) => {
    const skeleton = <ScreenSkeleton screen={route.screen} />;
    const element =
      route.screen === 'trackerViews' ? <TrackerViewGate>{skeleton}</TrackerViewGate> : skeleton;
    return (
      <Route
        key={route.path}
        path={route.path}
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
