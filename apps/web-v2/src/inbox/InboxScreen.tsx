import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AddFilterChip,
  Button,
  Counter,
  EmptyState,
  ErrorState,
  FilterChip,
  IconButton,
  Kbd,
  KeyChip,
  Popover,
  Select,
  Skeleton,
  TabPanel,
  Table,
  Tabs,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny, PROJECT_ROLES } from '../shell/roles';
import { isDeliveredScreen } from '../shell/routes';
import { searchWith, ticketOf } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { notify } from '../shell/toasts';
import { relativeTime } from '../ticket/format';
import {
  INBOX_EVENTS,
  projectOf,
  searchWithProject,
  searchWithSort,
  searchWithTab,
  searchWithType,
  searchWithUnread,
  sortItems,
  sortOf,
  tabOf,
  typeOf,
  unreadOnlyOf,
  type InboxEvent,
  type InboxItem,
  type InboxSubscription,
} from './inbox-model';
import { useInbox, useProjects, useSubscriptions } from './use-inbox';
import './inbox.css';

/**
 * L'écran Boîte de réception (`/notifications`, motif M-Liste) : la liste dense des notifications de la personne, filtrée
 * par type (`?type=`) et par non lues (`?etat=nonlues`), triée par date au clavier (en-tête de colonne, `?tri=date|-date`),
 * avec « Tout marquer comme lu » et le marquage lu/non lu par ligne (`POST /v1/me/notifications/read`). L'onglet Abonnements
 * (`?onglet=abonnements`) liste les abonnements du projet choisi (`?projet=`) et permet d'en ajouter ou retirer
 * (`POST /v1/projects/:p/subscriptions`, `DELETE /v1/subscriptions/:id`).
 *
 * L'archivage n'existe pas dans l'API (B-06) : pas d'action « Archiver » ; la liste porte sur les 200 plus récentes
 * (`limit=200`). Une ligne ouvre le tiroir (`?ticket=`, `J`/`K` suivent la liste) quand elle porte un ticket. La liste se
 * recharge en direct (flux SSE : `notification`, `resync`) et `unread` met à jour le compteur.
 */
export function InboxScreen() {
  const t = useT();
  const navigate = useNavigate();
  const { search } = useLocation();
  const shell = useShell();
  const enabled = hasAny(shell.roles, PROJECT_ROLES);
  const tab = tabOf(search);
  const go = (next: string) => navigate({ search: next });

  const items = [
    { id: 'notifications', label: t.inbox.tabs.notifications },
    { id: 'abonnements', label: t.inbox.tabs.subscriptions },
  ];

  return (
    <div className="ath-page ath-inbox">
      <header className="ath-inbox__head">
        <h1 className="ath-page__title">{t.shell.screens.inbox}</h1>
      </header>
      <Tabs
        label={t.inbox.tabs.label}
        items={items}
        selectedKey={tab}
        onSelectionChange={(id) =>
          go(searchWithTab(search, id === 'abonnements' ? 'abonnements' : 'notifications'))
        }
      >
        <TabPanel id="notifications">
          {tab === 'notifications' ? (
            <NotificationsPanel search={search} go={go} navigate={navigate} enabled={enabled} />
          ) : null}
        </TabPanel>
        <TabPanel id="abonnements">
          {tab === 'abonnements' ? (
            <SubscriptionsPanel search={search} go={go} enabled={enabled} />
          ) : null}
        </TabPanel>
      </Tabs>
    </div>
  );
}

/** La phrase d'une notification, reprise de la cloche (mêmes libellés). */
function phraseOf(t: ReturnType<typeof useT>, item: InboxItem): string {
  const events = t.shell.bar.bell.events;
  const fn = Object.hasOwn(events, item.event)
    ? events[item.event as keyof typeof events]
    : events.other;
  const subject = item.key || item.project;
  const actor = item.actorName || t.shell.bar.bell.someone;
  return fn(actor, subject);
}

/** L'onglet Notifications : filtres dans l'adresse, liste dense triable, actions de lecture. */
function NotificationsPanel({
  search,
  go,
  navigate,
  enabled,
}: {
  search: string;
  go: (next: string) => void;
  navigate: ReturnType<typeof useNavigate>;
  enabled: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const type = typeOf(search);
  const unreadOnly = unreadOnlyOf(search);
  const sort = sortOf(search);
  const { state, reload, setRead, markAllRead } = useInbox(type, unreadOnly, enabled);

  const items = useMemo(
    () => (state.status === 'ready' ? sortItems(state.items, sort) : []),
    [state, sort],
  );
  const openKey = ticketOf(search);
  useTicketSequence(
    state.status === 'ready' ? items.filter((i) => i.key !== '').map((i) => i.key) : null,
  );

  // Annonce polie (role="status") quand la liste change en direct ; la première lecture n'annonce rien.
  const [liveNote, setLiveNote] = useState('');
  const signature =
    state.status === 'ready' ? items.map((i) => `${i.id}:${i.read}:${i.event}`).join('|') : null;
  const prevSignature = useRef<string | null>(null);
  useEffect(() => {
    if (signature === null) return;
    if (prevSignature.current !== null && prevSignature.current !== signature)
      setLiveNote(t.inbox.liveUpdated);
    prevSignature.current = signature;
  }, [signature, t.inbox.liveUpdated]);

  const eventLabel = (event: string): string =>
    t.inbox.eventNames[event] ?? t.inbox.eventNames['other']!;

  // — puces de filtre —
  const chips: { label: string; remove: () => void }[] = [];
  if (type !== null)
    chips.push({
      label: t.inbox.filters.chipType(eventLabel(type)),
      remove: () => go(searchWithType(search, null)),
    });
  if (unreadOnly)
    chips.push({
      label: t.inbox.filters.chipUnread,
      remove: () => go(searchWithUnread(search, false)),
    });
  const hasFilters = type !== null || unreadOnly;
  const reset = () => go(searchWithUnread(searchWithType(search, null), false));

  const columns = useMemo<TableColumn<InboxItem>[]>(
    () => [
      {
        id: 'event',
        header: t.inbox.table.event,
        accessor: (i) => eventLabel(i.event),
        width: 'sm',
        sortable: false,
      },
      {
        id: 'detail',
        header: t.inbox.table.detail,
        accessor: (i) => phraseOf(t, i),
        width: 'grow',
        sortable: false,
        fullText: (i) => phraseOf(t, i),
      },
      {
        id: 'project',
        header: t.inbox.table.project,
        accessor: (i) => i.project,
        width: 'sm',
        sortable: false,
        cell: (i) => (i.project ? <KeyChip variant="boxed">{i.project}</KeyChip> : null),
      },
      {
        id: 'date',
        header: t.inbox.table.date,
        accessor: (i) => i.createdAt,
        width: 'md',
        cell: (i) => (
          <span title={i.createdAt}>
            {relativeTime(i.createdAt, locale, Date.now(), t.shell.bar.bell.justNow)}
          </span>
        ),
      },
      {
        id: 'read',
        header: t.inbox.table.read,
        accessor: (i) => (i.read ? 'lue' : 'non lue'),
        width: 'sm',
        sortable: false,
        cell: (item) => (
          <span
            className="ath-inbox__read"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
            }}
          >
            {!item.read ? (
              <>
                <span className="ath-inbox__dot" aria-hidden="true" />
                <span className="ath-visually-hidden">{t.inbox.table.unreadDot}</span>
              </>
            ) : null}
            <IconButton
              icon={item.read ? 'bell' : 'check'}
              label={item.read ? t.inbox.row.markUnread : t.inbox.row.markRead}
              tooltip={false}
              onPress={() => {
                setRead(item.id, !item.read);
                notify({
                  message: item.read ? t.inbox.toasts.markedUnread : t.inbox.toasts.markedRead,
                });
              }}
            />
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` et `locale` sont stables pour la langue courante
    [t, locale, setRead],
  );

  const messages: TableMessages = t.inbox.table.messages;
  const tableSort = useMemo(
    () => ({ id: 'date', direction: sort.dir === 'asc' ? ('asc' as const) : ('desc' as const) }),
    [sort],
  );

  const onRowOpen = (item: InboxItem) => {
    if (item.key) go(searchWith(search, item.key));
    else if (item.project && isDeliveredScreen('overview'))
      navigate(`/p/${encodeURIComponent(item.project)}`);
  };

  return (
    <div className="ath-inbox__panel">
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>

      <div className="ath-inbox__toolbar">
        <div className="ath-inbox__chips">
          {chips.map((chip) => (
            <FilterChip
              key={chip.label}
              label={chip.label}
              onRemove={chip.remove}
              removeLabel={t.inbox.filters.remove(chip.label)}
            />
          ))}
          <Popover
            label={t.inbox.filters.addLabel}
            trigger={
              <AddFilterChip aria-label={t.inbox.filters.addLabel}>
                {t.inbox.filters.add}
              </AddFilterChip>
            }
          >
            <div className="ath-inbox__menu">
              <p className="ath-inbox__menu-section">{t.inbox.filters.typeSection}</p>
              {INBOX_EVENTS.map((event: InboxEvent) => (
                <Button
                  key={event}
                  variant="ghost"
                  size="sm"
                  className="ath-inbox__menu-item"
                  onPress={() => go(searchWithType(search, type === event ? null : event))}
                >
                  {eventLabel(event)}
                </Button>
              ))}
              <p className="ath-inbox__menu-section">{t.inbox.filters.readSection}</p>
              <Button
                variant="ghost"
                size="sm"
                className="ath-inbox__menu-item"
                onPress={() => go(searchWithUnread(search, !unreadOnly))}
              >
                {t.inbox.filters.unread}
              </Button>
            </div>
          </Popover>
        </div>
        <div className="ath-inbox__tools">
          {state.status === 'ready' && state.unread > 0 ? (
            <>
              <Counter
                tone="strong"
                value={state.unread}
                label={t.inbox.unreadCount(state.unread)}
              />
              <Button
                variant="secondary"
                size="sm"
                onPress={() => {
                  markAllRead();
                  notify({ message: t.inbox.toasts.allRead });
                }}
              >
                {t.inbox.filters.allRead}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {state.status === 'loading' ? (
        <Skeleton label={t.inbox.loading} lines={8} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={t.inbox.loadError.title}
          retry={{ label: t.inbox.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      ) : state.status === 'unavailable' ? (
        <ErrorState title={t.inbox.unavailable} headingLevel={2} />
      ) : (
        <Table
          label={t.inbox.table.label}
          columns={columns}
          rows={items}
          getRowId={(i) => i.id}
          getRowLabel={(i) => phraseOf(t, i)}
          messages={messages}
          activeRowId={openKey}
          onRowOpen={onRowOpen}
          sort={tableSort}
          onSortChange={() =>
            // Une seule colonne triable : l'en-tête bascule croissant (`?tri=date`) puis retour au défaut (récentes d'abord).
            go(searchWithSort(search, sort.dir === 'desc' ? { field: 'date', dir: 'asc' } : null))
          }
          empty={
            <EmptyState
              title={hasFilters ? t.inbox.table.emptyFiltered : t.inbox.table.empty}
              message={hasFilters ? t.inbox.table.emptyFiltered : t.inbox.table.empty}
              action={
                hasFilters
                  ? { label: t.inbox.table.reset, onPress: reset }
                  : {
                      label: t.inbox.tabs.subscriptions,
                      onPress: () => go(searchWithTab(search, 'abonnements')),
                    }
              }
              headingLevel={2}
            />
          }
          footer={
            <div className="ath-inbox__footer">
              <span>{t.inbox.table.summary(items.length, state.unread)}</span>
              <span className="ath-inbox__keys">
                <Kbd>J</Kbd> <Kbd>K</Kbd> · <Kbd>{t.inbox.table.keyEnter}</Kbd>
              </span>
            </div>
          }
        />
      )}
    </div>
  );
}

/** L'onglet Abonnements : le projet (`?projet=`), ses abonnements, l'ajout et le retrait. */
function SubscriptionsPanel({
  search,
  go,
  enabled,
}: {
  search: string;
  go: (next: string) => void;
  enabled: boolean;
}) {
  const t = useT();
  const { state: projectsState } = useProjects(enabled);
  const projects = projectsState.status === 'ready' ? projectsState.value : [];
  const selected = projectOf(search) ?? projects[0]?.key ?? null;
  const { state, reload, subscribe, unsubscribe } = useSubscriptions(selected);

  const [scope, setScope] = useState<'item' | 'tracker' | 'view'>('tracker');
  const [ref, setRef] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const refId = useId();

  const scopeOptions = useMemo(
    () => [
      { id: 'item', label: t.inbox.subs.scope.item },
      { id: 'tracker', label: t.inbox.subs.scope.tracker },
      { id: 'view', label: t.inbox.subs.scope.view },
    ],
    [t.inbox.subs.scope],
  );

  const projectOptions = useMemo(
    () => projects.map((p) => ({ id: p.key, label: `${p.name} (${p.key})` })),
    [projects],
  );

  const submit = async () => {
    const trimmed = ref.trim();
    if (trimmed === '') {
      setFailure(t.inbox.subs.needRef);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await subscribe(scope, trimmed);
      setRef('');
      notify({ message: t.inbox.subs.added(trimmed) });
    } catch (error) {
      setFailure(t.inbox.subs.failed(error instanceof Error ? error.message : String(error)));
    } finally {
      setPending(false);
    }
  };

  const subs: readonly InboxSubscription[] = state.status === 'ready' ? state.value : [];

  return (
    <div className="ath-inbox__panel">
      <div className="ath-inbox__toolbar">
        <Select
          label={t.inbox.subs.projectLabel}
          options={projectOptions}
          value={selected ?? ''}
          onChange={(id) => go(searchWithProject(search, id === '' ? null : id))}
        />
      </div>

      {projectsState.status === 'loading' || state.status === 'loading' ? (
        <Skeleton label={t.inbox.loading} lines={4} />
      ) : projectsState.status === 'error' || state.status === 'error' ? (
        <ErrorState
          title={t.inbox.subs.loadError.title}
          retry={{ label: t.inbox.subs.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      ) : projects.length === 0 ? (
        <EmptyState
          title={t.inbox.subs.noProject}
          message={t.inbox.subs.noProject}
          action={{
            label: t.inbox.tabs.notifications,
            onPress: () => go(searchWithTab(search, 'notifications')),
          }}
          headingLevel={2}
        />
      ) : (
        <>
          <ul className="ath-inbox__subs" aria-label={t.inbox.subs.listLabel}>
            {subs.map((sub) => (
              <li key={sub.id} className="ath-inbox__sub">
                <span className="ath-inbox__sub-scope">{t.inbox.subs.scope[sub.scope]}</span>
                {sub.scope === 'view' ? (
                  <span className="ath-inbox__sub-label">{sub.label}</span>
                ) : (
                  <KeyChip variant="boxed">{sub.label}</KeyChip>
                )}
                <IconButton
                  icon="close"
                  label={t.inbox.subs.removeLabel(sub.label)}
                  tooltip={false}
                  onPress={() => {
                    void unsubscribe(sub.id).then(
                      () => notify({ message: t.inbox.subs.removed(sub.label) }),
                      (error: unknown) =>
                        setFailure(
                          t.inbox.subs.failed(
                            error instanceof Error ? error.message : String(error),
                          ),
                        ),
                    );
                  }}
                />
              </li>
            ))}
            {subs.length === 0 ? (
              <li className="ath-inbox__subs-empty">
                <EmptyState
                  title={t.inbox.subs.empty}
                  message={t.inbox.subs.empty}
                  action={{
                    label: t.inbox.subs.emptyAction,
                    onPress: () => document.getElementById(refId)?.focus(),
                  }}
                  headingLevel={3}
                  compact
                />
              </li>
            ) : null}
          </ul>

          <div className="ath-inbox__sub-form">
            <Select
              label={t.inbox.subs.scopeLabel}
              options={scopeOptions}
              value={scope}
              onChange={(id) => setScope(id as 'item' | 'tracker' | 'view')}
            />
            <TextField
              id={refId}
              label={t.inbox.subs.refLabel}
              value={ref}
              placeholder={t.inbox.subs.refPlaceholder[scope]}
              onChange={setRef}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void submit();
                }
              }}
            />
            <Button variant="primary" size="sm" isDisabled={pending} onPress={() => void submit()}>
              {pending ? t.inbox.subs.adding : t.inbox.subs.add}
            </Button>
          </div>
          {failure !== null ? (
            <p role="alert" className="ath-inbox__failure">
              {failure}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
