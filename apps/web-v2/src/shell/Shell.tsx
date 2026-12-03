import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AppShell, MarkingBanner, PartialNotice, Rail, Skeleton, ToastRegion } from '@athena/ui-v2';
import {
  loadFeatures,
  placeOf,
  primaryRole,
  setProtectionLevel,
  useFeatureState,
} from '@athena/web-core';
import { useT } from '../i18n';
import { useSession } from '../session/session';
import { useRailCollapsed } from './collapse';
import { useBoardList, useProjectData, useProjectList } from './data';
import { PinsContext, usePinStore } from './pins';
import { PIN_WRITE_ROLES } from './pins-model';
import { TicketDrawer } from './drawer/TicketDrawer';
import { TicketSequenceProvider } from './drawer/sequence';
import { searchWith, ticketOf } from './drawer/ticket-param';
import { DRAWER_TAB_PARAM, searchWithTab, tabOfSearch } from '../ticket/tabs';
import { goTargetsOf } from './keys/go';
import { bottomItems, projectSections, SectionPicker } from './mobile';
import { ConnectionBanner, useConnection } from './network';
import { ShortcutsProvider } from './keys/registry';
import { CreateProvider } from '../create/CreateContext';
import { ShellBar } from './bar/ShellBar';
import { ShellSearch } from './bar/ShellSearch';
import { useNotifications } from './bar/notifications';
import { usePaletteOpen } from './bar/palette';
import {
  buildRail,
  moduleResolver,
  railNeedsFeatures,
  railNeedsProject,
  type ProjectData,
  type RailInput,
  type RailLabels,
} from './rail-model';
import { canReadFeatures, hasAny, PROJECT_ROLES, rolesOf } from './roles';
import { isDeliveredScreen } from './routes';
import { ShellContext, type ShellState } from './shell-context';
import { notify, toastQueue } from './toasts';

/**
 * La coque, présentation seule : bandeau de marquage, rail, barre haute, zone de la page, emplacement du tiroir et région des toasts.
 * Elle ne lit ni l'API ni la session : `Shell` la nourrit, et la galerie de la coque (développement) la montre avec des données
 * d'essai. La barre haute (`ShellBar` : fil d'Ariane, palette, Créer, chronomètre, cloche, profil) arrive par `bar`.
 */
export interface ShellFrameProps {
  userName: string;
  roleLabel: string;
  /** Niveau de protection de l'instance (« Diffusion restreinte ») ; vide : pas de bandeau. */
  protection: string;
  rail: Omit<RailInput, 'labels'>;
  /** Chargement ou panne du rail, montré après les groupes. */
  status?: ReactNode;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  bar?: ReactNode;
  /** Ouvre la palette : « Chercher » de la barre basse des petits écrans. Sans lui, pas de barre basse (le bouton de menu reste en haut). */
  onSearch?: () => void;
  /** La palette est ouverte : « Chercher » le dit (`aria-expanded`). */
  searchOpen?: boolean;
  /** Le bandeau « hors ligne » (`ConnectionBanner`), sous la barre haute ; vide, il n'occupe aucune place. */
  banner?: ReactNode;
  drawer?: ReactNode;
  /** Nom du tiroir quand il est présent (« Détail de SAT1-REQ-0042 ») ; sans lui, « Détail ». */
  drawerLabel?: string;
  /** Fenêtres et régions sans place dans la grille (la palette de commandes), posées avec les toasts. */
  overlays?: ReactNode;
  children: ReactNode;
}

export function ShellFrame({
  userName,
  roleLabel,
  protection,
  rail,
  status,
  collapsed,
  onCollapsedChange,
  bar,
  onSearch,
  searchOpen = false,
  banner,
  drawer,
  drawerLabel,
  overlays,
  children,
}: ShellFrameProps) {
  const t = useT();
  const labels: RailLabels = t.shell.rail;
  const built = useMemo(() => buildRail({ ...rail, labels }), [rail, labels]);
  const brand = {
    name: t.app.name,
    tagline: t.shell.rail.tagline(userName, roleLabel),
    href: '/',
    label: t.shell.rail.brand(t.app.name, t.shell.rail.entries.work),
  };
  return (
    <AppShell
      marking={
        protection ? (
          <MarkingBanner detail={t.shell.markingDetail}>{protection}</MarkingBanner>
        ) : null
      }
      railCollapsed={collapsed}
      rail={({ overlay }) => (
        <Rail
          label={t.shell.rail.label}
          brand={brand}
          sections={built.sections}
          footerSections={built.footerSections}
          status={status}
          collapsed={overlay ? false : collapsed}
          {...(overlay
            ? {}
            : {
                onCollapsedChange,
                collapseLabel: t.shell.rail.collapse,
                expandLabel: t.shell.rail.expand,
              })}
        />
      )}
      bar={bar}
      banner={banner}
      {...(onSearch
        ? {
            bottomBar: {
              label: t.shell.mobile.nav,
              items: bottomItems(built.sections, t.shell.mobile, onSearch, searchOpen),
            },
            // La rangée n'existe que si le sélecteur a de quoi montrer : une rangée vide garderait sa bordure.
            ...(rail.project && projectSections(built.sections).length > 0
              ? {
                  sectionBar: (
                    <SectionPicker sections={built.sections} project={rail.project.project} />
                  ),
                }
              : {}),
          }
        : {})}
      drawer={drawer}
      drawerLabel={drawerLabel ?? t.shell.drawer}
      overlays={
        <>
          <ToastRegion queue={toastQueue} label={t.shell.toasts} closeLabel={t.shell.closeToast} />
          {overlays}
        </>
      }
      labels={{ skip: t.shell.skip, openMenu: t.shell.openMenu, menu: t.shell.menu }}
    >
      {children}
    </AppShell>
  );
}

const NO_ROLES: readonly string[] = [];

/**
 * La coque de l'application, sous une session ouverte : elle lit les rôles, les modules de l'organisation (`/v1/features`), les favoris
 * et, dans un projet, ses modules et ses trackers, compose le rail et rend l'écran de la route courante (`Outlet`).
 */
export function Shell() {
  const t = useT();
  const { state } = useSession();
  const session = state.status === 'ready' ? state.session : undefined;
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const roles = useMemo(() => rolesOf(session?.user?.roles ?? []), [session]);
  const protection = session?.protectionLevel ?? '';
  const features = useFeatureState();
  const readable = canReadFeatures(roles);
  const [collapsed, setCollapsed] = useRailCollapsed();

  // Le niveau de protection sert aussi au marquage des exports (CSV) ; il vient de la session et la suit.
  useEffect(() => {
    setProtectionLevel(protection);
    return () => setProtectionLevel(undefined);
  }, [protection]);

  // Les interrupteurs de l'organisation : un seul chargement, pour les rôles qui peuvent les lire (B-04).
  useEffect(() => {
    if (session && readable) void loadFeatures();
  }, [session, readable]);

  // Favoris et récents (L81) : lus pour le rail, écrits par l'étoile « Favori » et les visites des écrans.
  const pinStore = usePinStore(hasAny(roles, PROJECT_ROLES), hasAny(roles, PIN_WRITE_ROLES));
  const pins = useMemo(
    () => ({ favorites: pinStore.favorites, recents: pinStore.recents }),
    [pinStore.favorites, pinStore.recents],
  );
  const project = placeOf(pathname)?.project;
  const projectData = useProjectData(hasAny(roles, PROJECT_ROLES) ? project : undefined);
  const ready = projectData.state?.status === 'ready' ? projectData.state.value : null;

  // La cloche et le flux en direct : les rôles qui lisent les données des projets (un compte `finance` seul est refusé, B-04).
  const notifications = useNotifications(session !== undefined && hasAny(roles, PROJECT_ROLES));
  // Les autres projets, pour le sélecteur du fil d'Ariane : lus seulement si le sélecteur peut mener quelque part.
  const projects = useProjectList(
    hasAny(roles, PROJECT_ROLES) && project !== undefined && isDeliveredScreen('overview'),
  );
  // Les boards du projet, pour le sélecteur du fil d'Ariane : lus seulement sur les pages board du projet.
  const boards = useBoardList(
    project,
    hasAny(roles, PROJECT_ROLES) &&
      project !== undefined &&
      isDeliveredScreen('board') &&
      /^\/p\/[^/]+\/board(\/|$)/.test(pathname),
  );
  const [paletteOpen, setPaletteOpen] = usePaletteOpen();

  // Le réseau : un bandeau tant qu'il manque, un toast poli à son retour (le texte du bandeau change aussi : une seule annonce utile).
  const connection = useConnection();
  const wasOffline = useRef(false);
  useEffect(() => {
    if (connection.kind !== 'online') wasOffline.current = true;
    else if (wasOffline.current) {
      wasOffline.current = false;
      notify({ message: t.shell.network.back });
    }
  }, [connection.kind, t]);

  const orgModule = useMemo(() => moduleResolver(features, roles), [features, roles]);
  const unread = notifications.status === 'unavailable' ? 0 : notifications.unread;
  const railInput = useMemo(
    () => ({
      roles,
      pathname,
      orgModule,
      isDelivered: isDeliveredScreen,
      pins,
      project: ready as ProjectData | null,
      ...(unread > 0
        ? {
            counts: {
              inbox: {
                value: unread,
                label: t.shell.bar.bell.unreadCount(unread),
                tone: 'strong' as const,
              },
            },
          }
        : {}),
    }),
    [roles, pathname, orgModule, pins, ready, unread, t],
  );

  // Chargement et panne ne se montrent que si une entrée en dépend : sans écran livré, le rail n'attend rien.
  const needsFeatures = railNeedsFeatures(isDeliveredScreen);
  const needsProject = railNeedsProject(isDeliveredScreen);
  const failed = needsFeatures && features.status === 'error' && readable;
  const projectFailed = needsProject && projectData.state?.status === 'error';
  const waiting =
    (needsFeatures && features.status === 'loading' && readable) ||
    (needsProject && projectData.state?.status === 'loading');
  const status = (
    <>
      {waiting ? <Skeleton label={t.shell.rail.loading} lines={4} /> : null}
      {failed ? (
        <PartialNotice
          message={t.shell.rail.loadError}
          retry={{ label: t.shell.rail.retry, onPress: () => void loadFeatures() }}
        />
      ) : null}
      {projectFailed ? (
        <PartialNotice
          message={t.shell.rail.loadError}
          retry={{ label: t.shell.rail.retry, onPress: projectData.reload }}
        />
      ) : null}
    </>
  );

  // Le rail que la personne voit donne aussi les destinations de « G puis une lettre » (`keys/go.ts`).
  const goTargets = useMemo(
    () => goTargetsOf(buildRail({ ...railInput, labels: t.shell.rail })),
    [railInput, t],
  );

  // Le tiroir de détail vit dans l'adresse : `?ticket=`. Ouvrir ajoute une entrée d'historique (Retour le ferme), passer à un autre
  // ticket et fermer remplacent l'entrée courante.
  const ticket = ticketOf(search);
  const withTicket = (key: string | null, replace: boolean) =>
    navigate({ pathname, search: searchWith(search, key) }, { replace });
  const openTicket = (key: string) => withTicket(key, false);

  const context = useMemo<ShellState>(
    () => ({
      roles,
      features,
      readableFeatures: readable,
      project: projectData.state,
      reloadProject: projectData.reload,
      reloadFeatures: () => void loadFeatures(),
      navigate,
    }),
    [roles, features, readable, projectData.state, projectData.reload, navigate],
  );

  return (
    <ShellContext.Provider value={context}>
      <PinsContext.Provider value={pinStore}>
        <TicketSequenceProvider>
          <ShortcutsProvider goTargets={goTargets} onGo={(href) => navigate(href)}>
            <CreateProvider>
              <ShellFrame
                userName={session?.user?.name ?? ''}
                roleLabel={primaryRole(session?.user?.roles ?? []).label}
                protection={protection}
                rail={railInput}
                status={status}
                collapsed={collapsed}
                onCollapsedChange={setCollapsed}
                onSearch={() => setPaletteOpen(true)}
                searchOpen={paletteOpen}
                banner={<ConnectionBanner connection={connection} />}
                bar={
                  <ShellBar
                    pathname={pathname}
                    isDelivered={isDeliveredScreen}
                    username={session?.user?.username ?? ''}
                    userName={session?.user?.name ?? ''}
                    roleLabel={primaryRole(session?.user?.roles ?? []).label}
                    projects={projects}
                    boards={boards}
                    project={ready as ProjectData | null}
                    notifications={notifications}
                    onOpenPalette={() => setPaletteOpen(true)}
                  />
                }
                drawer={
                  ticket ? (
                    <TicketDrawer
                      ticket={ticket}
                      onShow={(key) => withTicket(key, true)}
                      onOpenPage={(href) => navigate(href)}
                      onClose={() => withTicket(null, true)}
                      tab={tabOfSearch(search, DRAWER_TAB_PARAM)}
                      onTab={(next) =>
                        navigate(
                          { pathname, search: searchWithTab(search, next, DRAWER_TAB_PARAM) },
                          { replace: true },
                        )
                      }
                    />
                  ) : null
                }
                drawerLabel={ticket ? t.shell.ticketDrawer.label(ticket) : t.shell.drawer}
                overlays={
                  <ShellSearch
                    isOpen={paletteOpen}
                    onOpenChange={setPaletteOpen}
                    roles={roles}
                    rawRoles={session?.user?.roles ?? NO_ROLES}
                    project={ready as ProjectData | null}
                    projectKey={project}
                    protection={protection}
                    navigate={navigate}
                    openTicket={openTicket}
                  />
                }
              >
                <Outlet />
              </ShellFrame>
            </CreateProvider>
          </ShortcutsProvider>
        </TicketSequenceProvider>
      </PinsContext.Provider>
    </ShellContext.Provider>
  );
}
