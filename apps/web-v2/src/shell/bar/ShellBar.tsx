import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Breadcrumbs,
  elapsedAt,
  CreateButton,
  IconButton,
  NotificationBell,
  NotificationPanel,
  ProfileMenu,
  SearchTrigger,
  Timer,
  TopBar,
  type MenuEntry,
} from '@athena/ui-v2';
import { logout } from '@athena/web-core';
import { useCreate } from '../../create/CreateContext';
import { useT } from '../../i18n';
import { leaveTo } from '../../session/navigate';
import { useShortcut, useShortcutAria, useShortcutLabel, useShortcuts } from '../keys/registry';
import { LEGACY_HREF, type LegacyOffer } from '../legacy';
import type { ProjectData } from '../rail-model';
import type { ScreenId } from '../routes';
import { crumbsOf } from './crumbs';
import { useHiddenCrumbs } from './fit';
import { LegacyDialog } from './LegacyDialog';
import { rowsOf, type useNotifications } from './notifications';
import { StopTimerDialog } from './StopTimerDialog';
import { changeTimer, useStoredTimer } from './timer-store';

/**
 * La barre haute : le fil d'Ariane, le champ qui ouvre la palette, le chronomètre (s'il y en a un), Créer, la cloche et le menu du
 * profil. Présentation seule : `Shell` lui donne les données, la galerie de la coque lui en donne d'essai.
 *
 * La barre est toujours complète. « Créer » ouvre la création contextuelle (L30) avec la cible déduite de l'adresse ; le champ
 * ouvre la palette.
 */
export interface ShellBarProps {
  /** Adresse courante, sans préfixe de l'application ni requête. */
  pathname: string;
  isDelivered: (screen: ScreenId) => boolean;
  /** Nom de connexion de la personne : le chronomètre est gardé sous ce nom. */
  username: string;
  /** Nom affiché et rôle principal : l'avatar et le menu du profil. */
  userName: string;
  roleLabel: string;
  projects: readonly { key: string; name: string }[] | null;
  /** Les boards du projet de l'adresse (sélecteur du fil d'Ariane sur `/p/:p/board/:board`). */
  boards?: readonly { key: string; name: string }[] | null;
  /** Les trackers du projet de l'adresse. */
  project: ProjectData | null;
  notifications: ReturnType<typeof useNotifications>;
  onOpenPalette: () => void;
  /**
   * « Revenir à l'ancienne interface » (L22) : absent, l'entrée n'est pas dans le menu du profil. `direct` ouvre l'ancienne interface,
   * `confirm` demande d'abord de confirmer le retour de toute l'organisation (voir `legacy.ts`).
   */
  legacy?: LegacyOffer | null;
  /** Où ouvre l'ancienne interface : le chemin équivalent de la page courante (`legacyHref`) ; la racine à défaut. */
  legacyTo?: string;
}

export function ShellBar({
  pathname,
  isDelivered,
  username,
  userName,
  roleLabel,
  projects,
  boards,
  project,
  notifications,
  onOpenPalette,
  legacy = null,
  legacyTo = LEGACY_HREF,
}: ShellBarProps) {
  const t = useT();
  const bar = t.shell.bar;
  const crumbs = useMemo(
    () =>
      crumbsOf({
        pathname,
        isDelivered,
        labels: { ...bar, screens: t.shell.screens, entries: t.shell.rail.entries },
        projects,
        trackers: project?.trackers ?? null,
        boards: boards ?? null,
      }),
    [pathname, isDelivered, bar, t.shell.screens, t.shell.rail.entries, projects, boards, project],
  );

  // La racine s'efface avant qu'un segment soit raccourci (`fit.ts`) ; elle est remise à chaque changement de fil.
  const fit = useRef<HTMLDivElement>(null);
  const hasRoot = crumbs.length > 2 && crumbs[0]?.id === 'projects';
  const hiddenCount = useHiddenCrumbs(
    fit,
    crumbs.map((c) => `${c.id}:${c.label}`).join('/'),
    hasRoot,
  );
  const shown = crumbs.slice(hiddenCount);

  const timer = useStoredTimer(username);
  const [finishing, setFinishing] = useState(false);
  // Un autre onglet termine ou abandonne le chronomètre pendant que la fenêtre est ouverte : elle se ferme, et ne se rouvre pas toute
  // seule au prochain chronomètre.
  const hasTimer = timer !== null;
  useEffect(() => {
    if (!hasTimer) setFinishing(false);
  }, [hasTimer]);
  const [elapsedAtOpen, setElapsedAtOpen] = useState(0);
  const [leaving, setLeaving] = useState(false);

  const bell = notifications;

  // « Créer » (L30) : la touche N fait ce que fait le bouton, et le bouton écrit la touche courante (rien si les raccourcis
  // sont éteints) ; la fenêtre de création contextuelle s'ouvre avec la cible de la page.
  const { open: openCreate } = useCreate();
  const create = () => openCreate();
  useShortcut('create', create);
  const createKey = useShortcutLabel('create');
  const createAria = useShortcutAria('create');
  const { setHelpOpen } = useShortcuts();

  const profileItems: MenuEntry[] = [
    {
      type: 'section',
      id: 'who',
      label: bar.profile.signedIn(userName, roleLabel),
      items: [
        ...(isDelivered('profile')
          ? [{ id: 'profile', label: bar.profile.profile, icon: 'user' as const, href: '/profil' }]
          : []),
        { id: 'shortcuts', label: bar.profile.shortcuts, icon: 'keyboard' as const },
        ...(isDelivered('help')
          ? [{ id: 'help', label: bar.profile.help, icon: 'info' as const, href: '/help' }]
          : []),
        ...(legacy
          ? [{ id: 'legacy', label: bar.profile.legacy, icon: 'arrow-left' as const }]
          : []),
        { id: 'logout', label: bar.profile.logout, icon: 'log-out' as const },
      ],
    },
  ];

  return (
    <TopBar
      crumbs={
        <div ref={fit} className="ath-topbar__fit">
          <Breadcrumbs label={bar.crumbs} items={shown} />
        </div>
      }
    >
      <SearchTrigger
        label={bar.search.label}
        shortcut={bar.search.shortcut}
        keyShortcuts="Control+K Meta+K"
        onPress={onOpenPalette}
      />
      {timer ? (
        <>
          <Timer
            ticketKey={timer.ticket}
            state={timer.state}
            onChange={(next) => changeTimer(username, next)}
            messages={{
              running: bar.timer.running,
              paused: bar.timer.paused,
              spoken: ({ hours, minutes, seconds }) => bar.timer.spoken(hours, minutes, seconds),
            }}
          />
          <IconButton
            icon="stop"
            label={bar.timer.finish}
            onPress={() => {
              setElapsedAtOpen(elapsedAt(timer.state, Date.now()));
              setFinishing(true);
            }}
          />
          <StopTimerDialog
            user={username}
            timer={timer}
            elapsedMs={elapsedAtOpen}
            isOpen={finishing}
            onOpenChange={setFinishing}
          />
        </>
      ) : null}
      <CreateButton
        label={bar.create.label}
        {...(createKey ? { shortcut: createKey } : {})}
        {...(createAria ? { keyShortcuts: createAria } : {})}
        onPress={create}
      />
      {bell.status !== 'unavailable' ? (
        <NotificationBell
          label={bar.bell.label(bell.unread)}
          count={bell.unread}
          panelLabel={bar.bell.panel}
        >
          {/* Les lignes se calculent à chaque ouverture du panneau : « il y a 12 min » est celui d'à l'instant. */}
          <NotificationPanel
            title={bar.bell.panel}
            status={
              bell.status === 'loading' ? 'loading' : bell.status === 'error' ? 'error' : 'ready'
            }
            rows={rowsOf(bell.items, bar.bell, Date.now(), isDelivered)}
            messages={bar.bell}
            onRead={bell.markRead}
            onMarkAll={bell.markAllRead}
            onRetry={bell.reload}
            {...(isDelivered('inbox')
              ? { footer: { label: bar.bell.inbox, href: '/notifications' } }
              : {})}
          />
        </NotificationBell>
      ) : null}
      <ProfileMenu
        name={userName}
        label={bar.profile.label(userName)}
        items={profileItems}
        onAction={(id) => {
          if (id === 'logout') void logout().then(leaveTo);
          if (id === 'shortcuts') setHelpOpen(true);
          if (id === 'legacy') {
            if (legacy === 'confirm') setLeaving(true);
            else leaveTo(legacyTo);
          }
        }}
      />
      {legacy === 'confirm' ? (
        <LegacyDialog isOpen={leaving} onOpenChange={setLeaving} to={legacyTo} />
      ) : null}
      {/* Annonce, poliment, une notification reçue en direct : le nombre de la cloche seul ne serait lu qu'à son focus. */}
      <span role="status" className="ath-visually-hidden">
        {/* Un nouveau nœud à chaque arrivée : le même texte (même nombre) est réannoncé. */}
        {bell.announced ? (
          <span key={bell.announced.id}>{bar.bell.arrived(bell.announced.count)}</span>
        ) : null}
      </span>
    </TopBar>
  );
}
