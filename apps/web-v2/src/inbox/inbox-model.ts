/**
 * Le modèle de la Boîte de réception (L39) : fonctions pures, sans rendu ni appel d'API.
 *
 * L'état de l'écran est dans l'adresse (`urls.md`, paramètres réservés) : `?onglet=abonnements` pour l'onglet Abonnements,
 * `?type=<événement>` filtre par type, `?etat=nonlues` ne montre que les non lues, `?tri=date|-date` trie (défaut : les plus
 * récentes d'abord), `?projet=<clé>` choisit le projet de l'onglet Abonnements. La liste lit `GET /v1/me/notifications`
 * (200 au plus, `event` et `unread` en paramètres) : l'archivage n'existe pas dans l'API (B-06), il n'y a donc pas d'action
 * « Archiver ».
 */

/** Les types d'événement de notification (`NOTIFY_EVENTS` de l'API, migration 044). */
export const INBOX_EVENTS = [
  'transition',
  'mention',
  'suspect',
  'comment',
  'approval',
  'weather',
  'decision',
] as const;
export type InboxEvent = (typeof INBOX_EVENTS)[number];

/** Une notification, telle que `GET /v1/me/notifications` la rend (`NotificationView`). */
export interface InboxItem {
  id: string;
  event: string;
  project: string;
  key: string;
  actor: string;
  actorName: string;
  payload: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

export interface InboxList {
  unread: number;
  items: InboxItem[];
}

/** Un abonnement (`SubscriptionView`) : `scope` item/tracker/view, `ref` clé ou identifiant, `label` lisible. */
export interface InboxSubscription {
  id: string;
  scope: 'item' | 'tracker' | 'view';
  ref: string;
  label: string;
}

/** Onglets de l'écran : `notifications` (défaut, adresse nue) et `abonnements`. */
export type InboxTab = 'notifications' | 'abonnements';

/** Tri de la liste : seule la date est triable (`date` croissant, `-date` décroissant, défaut). */
export interface InboxSort {
  field: 'date';
  dir: 'asc' | 'desc';
}

export const DEFAULT_SORT: InboxSort = { field: 'date', dir: 'desc' };

/** L'onglet courant : `?onglet=abonnements`, sinon `notifications`. */
export function tabOf(search: string): InboxTab {
  const value = new URLSearchParams(search).get('onglet');
  return value === 'abonnements' ? 'abonnements' : 'notifications';
}

/** Le type filtré (`?type=`), ou `null` : un événement inconnu vaut aucun filtre. */
export function typeOf(search: string): InboxEvent | null {
  const value = new URLSearchParams(search).get('type') ?? '';
  return (INBOX_EVENTS as readonly string[]).includes(value) ? (value as InboxEvent) : null;
}

/** `?etat=nonlues` : seules les non lues ; toute autre valeur vaut « toutes ». */
export function unreadOnlyOf(search: string): boolean {
  return new URLSearchParams(search).get('etat') === 'nonlues';
}

/** Le tri courant (`?tri=`), défaut : les plus récentes d'abord. */
export function sortOf(search: string): InboxSort {
  const value = new URLSearchParams(search).get('tri') ?? '';
  if (value === 'date') return { field: 'date', dir: 'asc' };
  return DEFAULT_SORT;
}

/** Le projet choisi dans l'onglet Abonnements (`?projet=`), ou `null`. */
export function projectOf(search: string): string | null {
  const value = new URLSearchParams(search).get('projet') ?? '';
  return value === '' ? null : value;
}

/** La requête avec ce paramètre posé (ou retiré s'il vaut `null`) ; les autres paramètres et leur ordre sont gardés. */
export function searchWithParam(search: string, name: string, value: string | null): string {
  const params = new URLSearchParams(search);
  if (value === null || value === '') params.delete(name);
  else params.set(name, value);
  const text = params.toString();
  return text ? `?${text}` : '';
}

export const searchWithTab = (search: string, tab: InboxTab): string =>
  searchWithParam(search, 'onglet', tab === 'notifications' ? null : tab);
export const searchWithType = (search: string, type: InboxEvent | null): string =>
  searchWithParam(search, 'type', type);
export const searchWithUnread = (search: string, unread: boolean): string =>
  searchWithParam(search, 'etat', unread ? 'nonlues' : null);
export const searchWithSort = (search: string, sort: InboxSort | null): string =>
  searchWithParam(
    search,
    'tri',
    sort === null ? null : sort.field === 'date' ? (sort.dir === 'asc' ? 'date' : '-date') : null,
  );
export const searchWithProject = (search: string, project: string | null): string =>
  searchWithParam(search, 'projet', project);

/** L'appel de lecture : `limit=200` au plus, filtre par `event` et `unread` quand ils sont posés. */
export function listQuery(type: InboxEvent | null, unreadOnly: boolean): string {
  const params = new URLSearchParams();
  params.set('limit', '200');
  if (type !== null) params.set('event', type);
  if (unreadOnly) params.set('unread', '1');
  return `/v1/me/notifications?${params.toString()}`;
}

/** Trie les notifications selon `sort` (défaut : les plus récentes d'abord). Copie triée, l'entrée n'est pas modifiée. */
export function sortItems(items: readonly InboxItem[], sort: InboxSort): InboxItem[] {
  const sorted = [...items];
  sorted.sort((a, b) => {
    const da = Date.parse(a.createdAt);
    const db = Date.parse(b.createdAt);
    const cmp = (Number.isFinite(da) ? da : 0) - (Number.isFinite(db) ? db : 0);
    return sort.dir === 'asc' ? cmp : -cmp;
  });
  return sorted;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

/** Lit la réponse de `GET /v1/me/notifications` ; `null` si elle n'a pas la forme attendue. */
export function readInboxList(raw: unknown): InboxList | null {
  if (!isRecord(raw) || !Array.isArray(raw['items'])) return null;
  const unread = raw['unread'];
  const items: InboxItem[] = [];
  for (const row of raw['items'] as unknown[]) {
    if (!isRecord(row)) continue;
    const { id, event, project, key, actor, actorName, payload, read, createdAt } = row;
    if (typeof id !== 'string' || typeof createdAt !== 'string') continue;
    items.push({
      id,
      event: typeof event === 'string' ? event : '',
      project: typeof project === 'string' ? project : '',
      key: typeof key === 'string' ? key : '',
      actor: typeof actor === 'string' ? actor : '',
      actorName: typeof actorName === 'string' ? actorName : '',
      payload: isRecord(payload) ? payload : {},
      read: read === true,
      createdAt,
    });
  }
  return {
    unread:
      typeof unread === 'number' && Number.isFinite(unread)
        ? Math.max(0, Math.floor(unread))
        : items.filter((i) => !i.read).length,
    items,
  };
}

/** Lit la réponse de `GET /v1/projects/:p/subscriptions` ; une ligne sans identifiant est écartée. */
export function readSubscriptions(raw: unknown): InboxSubscription[] {
  if (!Array.isArray(raw)) return [];
  const out: InboxSubscription[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const { id, scope, ref, label } = row;
    if (typeof id !== 'string' || typeof ref !== 'string' || typeof label !== 'string') continue;
    if (scope !== 'item' && scope !== 'tracker' && scope !== 'view') continue;
    out.push({ id, scope, ref, label });
  }
  return out;
}

/** Lit `GET /v1/projects` : clé et nom ; une ligne sans clé est écartée. */
export function readProjects(raw: unknown): { key: string; name: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is { key: string; name: string } =>
        isRecord(row) && typeof row['key'] === 'string' && typeof row['name'] === 'string',
    )
    .map((row) => ({ key: row['key'], name: row['name'] }));
}
