import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@athena/ui-v2';
import { primaryRole } from '@athena/web-core';
import { useT } from '../i18n';
import type { Pin, ProjectData } from '../shell/rail-model';
import { ROLES, rolesOf, type Role } from '../shell/roles';
import { ShellFrame } from '../shell/Shell';
import { ShellBar } from '../shell/bar/ShellBar';
import { ShellPalette } from '../shell/bar/ShellPalette';
import type { NotificationItem } from '../shell/bar/notifications';
import { buildGroups, type TicketHit } from '../shell/bar/palette-model';
import { usePaletteOpen } from '../shell/bar/palette';
import { ConnectionBanner } from '../shell/network';
import { clearTimer, startTracking } from '../shell/bar/timer-store';
import { TicketDrawerView } from '../shell/drawer/TicketDrawer';
import type { TicketState } from '../shell/drawer/ticket-data';
import type { FixedKeyId, ShortcutId } from '../shell/keys/model';
import { CheatSheet } from '../shell/keys/CheatSheet';
import { saveSettings, useShortcutSettings } from '../shell/keys/settings';
import { notify } from '../shell/toasts';

/**
 * La coque avec des données d'essai, en développement seulement (`/v2/_coque`) : tout y est « livré », pour voir le rail complet
 * (global, favoris, récents, projet, trackers) comme dans les planches Main et MonTravail. Réglages dans l'adresse :
 * `?role=pm` (admin, pm, pmo, director, manager, qa, finance, team-member), `?ecran=/p/SAT1/board` (page courante du rail),
 * `?marquage=Diffusion restreinte`, `?replie=1`, `?tiroir=1`, `?chrono=1` (un chronomètre en cours sur SAT1-TSK-0108), `?reseau=hors-ligne` ou `?reseau=perdu` (le bandeau du réseau), `?cloche=0` (aucune non lue), `?favoris=0` (sans favoris ni récents : les trackers tiennent à l'écran). Le thème, le mode, la densité et la langue sont ceux de la personne
 * (ou ceux que `review-gallery.mjs` pose avant le chargement).
 */

const PINS: { favorites: Pin[]; recents: Pin[] } = {
  favorites: [
    {
      id: 'f1',
      kind: 'project',
      project: 'SAT1',
      ref: 'SAT1',
      label: 'Logiciel de vol',
      favorite: true,
    },
    {
      id: 'f2',
      kind: 'project',
      project: 'CRY1',
      ref: 'CRY1',
      label: 'Boîtier SDLS',
      favorite: true,
    },
  ],
  recents: [
    {
      id: 'r1',
      kind: 'item',
      project: 'SAT1',
      ref: 'SAT1-REQ-0042',
      label: 'SAT1-REQ-0042',
      favorite: false,
    },
    {
      id: 'r2',
      kind: 'view',
      project: 'SAT1',
      ref: 'SRS:v1',
      label: 'Matrice SRS × tests',
      favorite: false,
    },
  ],
};

const PROJECTS = [
  { key: 'SAT1', name: 'Logiciel de vol' },
  { key: 'CRY1', name: 'Boîtier SDLS' },
  { key: 'ARI', name: 'Ariane' },
];

const PROJECT: ProjectData = {
  project: 'SAT1',
  modules: new Set([
    'overview',
    'trackers',
    'planning',
    'traceability',
    'documents',
    'activity',
    'members',
  ]),
  trackers: [
    { key: 'SRS', name: 'Exigences logicielles', category: 'engineering' },
    { key: 'ICD', name: 'Interfaces (ICD)', category: 'engineering' },
    { key: 'TSK', name: 'Tâches', category: 'development' },
    { key: 'SPR', name: 'Anomalies (SPR)', category: 'development' },
    { key: 'TC', name: 'Cas de test', category: 'verification' },
    { key: 'RSK', name: 'Risques', category: 'management' },
    { key: 'RID', name: 'RID de revue', category: 'management' },
  ],
};

/** Les tickets d'essai de la palette : ceux de la planche (« watchdog »). */
const SAMPLE_TICKETS: TicketHit[] = [
  {
    key: 'SAT1-REQ-0042',
    project: 'SAT1',
    tracker: 'SRS',
    title: 'Délai de reprise après reset watchdog',
    statusName: 'En revue',
  },
  {
    key: 'SAT1-TC-0119',
    project: 'SAT1',
    tracker: 'TC',
    title: 'Reset watchdog à froid',
    statusName: 'Échec',
  },
  {
    key: 'SAT1-SPR-0049',
    project: 'SAT1',
    tracker: 'SPR',
    title: 'Watchdog non réarmé en mode survie',
    statusName: 'Ouvert',
  },
];

const GALLERY_USER = 'galerie';
const MINUTE = 60_000;
const NOW = Date.now();

/** Les notifications d'essai : trois non lues, deux lues, dans l'ordre d'arrivée (la plus récente en haut). */
const SAMPLE_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n1',
    event: 'comment',
    project: 'SAT1',
    key: 'SAT1-REQ-0042',
    actorName: 'Alice Martin',
    read: false,
    createdAt: '',
  },
  {
    id: 'n2',
    event: 'suspect',
    project: 'SAT1',
    key: 'SAT1-SYS-0012',
    actorName: '',
    read: false,
    createdAt: '',
  },
  {
    id: 'n3',
    event: 'mention',
    project: 'SAT1',
    key: 'SAT1-TSK-0108',
    actorName: 'Bruno Tessier',
    read: false,
    createdAt: '',
  },
  {
    id: 'n4',
    event: 'transition',
    project: 'SAT1',
    key: 'SAT1-SPR-0057',
    actorName: 'Chloé Roux',
    read: true,
    createdAt: '',
  },
  {
    id: 'n5',
    event: 'approval',
    project: 'SAT1',
    key: 'SAT1-RID-0031',
    actorName: 'Chloé Roux',
    read: true,
    createdAt: '',
  },
];
const AGES = [12 * MINUTE, 40 * MINUTE, 2 * 60 * MINUTE, 26 * 60 * MINUTE, 3 * 24 * 60 * MINUTE];

/** Le tiroir de détail avec un ticket d'essai : la clé, son titre, son statut (les lectures de l'API ne se font pas ici). */
const SAMPLE_TICKET = 'SAT1-REQ-0042';
const SAMPLE_NEXT = 'SAT1-REQ-0043';
const SAMPLE_STATE: TicketState = {
  status: 'ready',
  artifact: {
    id: 'a1',
    key: SAMPLE_TICKET,
    trackerKey: 'SRS',
    status: 'review',
    version: 4,
    values: { title: 'Délai de reprise après reset watchdog' },
  },
  tracker: {
    key: 'SRS',
    name: 'Exigences logicielles',
    fields: [],
    statuses: [{ id: 's1', key: 'review', name: 'En revue', category: 'doing' }],
    transitions: [],
  },
};

/** L'aide-mémoire avec ce qu'un écran à tiroir ouvert sait faire, et quelques destinations de « G puis une lettre ». */
const SAMPLE_AVAILABLE: ReadonlySet<ShortcutId | FixedKeyId> = new Set([
  'create',
  'help',
  'go',
  'next',
  'previous',
  'open',
  'close',
]);
const SAMPLE_GO = [
  { letter: 'm', label: 'Mon travail', href: '/' },
  { letter: 'p', label: 'Projets', href: '/projets' },
  { letter: 'v', label: 'Vue d’ensemble', href: '/p/SAT1' },
];

export default function ShellGallery() {
  const t = useT();
  const [params] = useSearchParams();
  const role = ROLES.find((r) => r === params.get('role')) ?? ('pm' as Role);
  const screen = params.get('ecran') ?? '/';
  const [collapsed, setCollapsed] = useState(params.get('replie') === '1');
  const [drawer, setDrawer] = useState(params.get('tiroir') === '1');
  const [help, setHelp] = useState(params.get('aide') === '1');
  const shortcuts = useShortcutSettings();
  const roles = useMemo(() => rolesOf([`athena-${role}`, 'athena-team-member']), [role]);
  // Les notifications d'essai : marquer lu change l'état de la page, comme avec l'API.
  const [items, setItems] = useState<NotificationItem[]>(() =>
    params.get('cloche') === '0'
      ? SAMPLE_NOTIFICATIONS.map((n) => ({ ...n, read: true }))
      : SAMPLE_NOTIFICATIONS,
  );
  const dated = useMemo(
    () =>
      items.map((item, index) => ({
        ...item,
        createdAt: new Date(Date.now() - (AGES[index] ?? 0)).toISOString(),
      })),
    [items],
  );
  const notifications = {
    status: 'ready' as const,
    unread: items.filter((n) => !n.read).length,
    items: dated,
    announced: null,
    reload: () => undefined,
    markRead: (id: string) =>
      setItems((list) => list.map((n) => (n.id === id ? { ...n, read: true } : n))),
    markAllRead: () => setItems((list) => list.map((n) => ({ ...n, read: true }))),
  };
  const input = useMemo(
    () => ({
      roles,
      pathname: screen,
      orgModule: () => true,
      isDelivered: () => true,
      pins: params.get('favoris') === '0' ? { favorites: [], recents: [] } : PINS,
      project: screen.startsWith('/p/') ? PROJECT : null,
      counts: {
        ...(notifications.unread > 0
          ? {
              inbox: {
                value: notifications.unread,
                label: t.shell.bar.bell.unreadCount(notifications.unread),
                tone: 'strong' as const,
              },
            }
          : {}),
        work: { value: 12, label: '12 tickets', tone: 'quiet' as const },
      },
    }),
    [roles, screen, params, notifications.unread, t],
  );
  const chrono = params.get('chrono') === '1';
  useEffect(() => {
    clearTimer(GALLERY_USER);
    if (chrono)
      startTracking(
        GALLERY_USER,
        { project: 'SAT1', ticket: 'SAT1-TSK-0108' },
        Date.now() - (84 * MINUTE + 10_000),
      );
    return () => clearTimer(GALLERY_USER);
  }, [chrono]);
  const [paletteOpen, setPaletteOpen] = usePaletteOpen();
  const [paletteQuery, setPaletteQuery] = useState('');
  const paletteGroups = useMemo(
    () =>
      buildGroups({
        texts: t.shell.bar.palette,
        roles: rolesOf([`athena-${role}`]),
        project: screen.startsWith('/p/') ? PROJECT : null,
        projects: PROJECTS,
        tickets: SAMPLE_TICKETS,
        transitions: [{ name: 'Valider', toStatus: 'Validée' }],
        canCreate: false,
      }),
    [t, role, screen],
  );
  const roleLabel = primaryRole([`athena-${role}`]).label;
  return (
    <ShellFrame
      userName="Laurent"
      roleLabel={roleLabel}
      bar={
        <ShellBar
          pathname={screen}
          isDelivered={() => true}
          username={GALLERY_USER}
          userName="Laurent Carcagno"
          roleLabel={roleLabel}
          projects={PROJECTS}
          project={screen.startsWith('/p/') ? PROJECT : null}
          notifications={notifications}
          onOpenPalette={() => setPaletteOpen(true)}
        />
      }
      overlays={
        <>
          <ShellPalette
            isOpen={paletteOpen}
            onOpenChange={setPaletteOpen}
            query={paletteQuery}
            onQueryChange={setPaletteQuery}
            groups={paletteGroups}
            protection={params.get('marquage') ?? ''}
          />
          <CheatSheet
            isOpen={help}
            onOpenChange={setHelp}
            settings={shortcuts}
            onChange={saveSettings}
            available={SAMPLE_AVAILABLE}
            goTargets={SAMPLE_GO}
          />
        </>
      }
      protection={params.get('marquage') ?? ''}
      rail={input}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      onSearch={() => setPaletteOpen(true)}
      searchOpen={paletteOpen}
      banner={
        params.get('reseau') ? (
          <ConnectionBanner
            connection={
              params.get('reseau') === 'perdu'
                ? { kind: 'lost', since: null }
                : { kind: 'offline', since: new Date(NOW - 14 * MINUTE) }
            }
          />
        ) : null
      }
      drawer={
        drawer ? (
          <TicketDrawerView
            ticket={SAMPLE_TICKET}
            state={SAMPLE_STATE}
            reload={() => undefined}
            previous={null}
            next={SAMPLE_NEXT}
            onShow={() => undefined}
            onOpenPage={() => undefined}
            onClose={() => setDrawer(false)}
          />
        ) : null
      }
      drawerLabel={drawer ? t.shell.ticketDrawer.label(SAMPLE_TICKET) : t.shell.drawer}
    >
      <div className="ath-page">
        <h1 className="ath-page__title">{screen}</h1>
        <div className="ath-page__actions">
          <Button onPress={() => setDrawer(true)}>{t.shell.drawer}</Button>
          <Button onPress={() => setHelp(true)}>{t.shell.keys.title}</Button>
          <Button onPress={() => notify({ message: t.shell.skeleton.loading })}>
            {t.shell.toasts}
          </Button>
        </div>
      </div>
    </ShellFrame>
  );
}
