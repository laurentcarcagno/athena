import type { Hit } from '@athena/web-core';
import { splitOrderOf, toggleFacetClause, type Facets } from '../search/search-model';
import { projectOf, type DashboardScope, type Widget } from './dashboard-model';

/**
 * Le modèle du contenu des cartes (L36) : fonctions pures, sans rendu ni appel. Les genres rendus ici sont la première
 * série — liste (`search`, avec la date d'échéance quand le ticket en a une), graphique (`chart` : anneau, barres ou
 * indicateur chiffré, T-0156), activité (`activity`) et mentions (`mentions`) ; les autres genres gardent le placeholder
 * « bientôt » jusqu'à L37.
 *
 * Sources (API figée) : `GET /v1/search?q=…&project=…` (liste), `GET /v1/search/facets?q=…&field=…&project=…`
 * (anneau, barres, indicateur), `GET /v1/projects/:p/activity?limit=…` (activité), `GET /v1/me/notifications?event=mention`.
 */

/** Lignes affichées dans une carte liste. */
export const CARD_LIST_LIMIT = 8;
/** Événements affichés dans une carte activité. */
export const CARD_FEED_LIMIT = 8;
/** Mentions affichées dans une carte. */
export const CARD_MENTION_LIMIT = 8;

/** Le périmètre de projets d'une carte, tel que la recherche l'accepte (`project=A,B`). */
export function projectsParamOf(w: Widget, scope: DashboardScope): string {
  if (w.projects && w.projects.length > 0) return w.projects.join(',');
  const p = projectOf(w, scope);
  return p;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Liste (`search`) et échéances

/** Une ligne de carte liste : un ticket, avec sa date d'échéance quand elle est lisible. */
export interface WidgetRow {
  key: string;
  project: string;
  title: string;
  statusKey: string;
  statusName: string;
  statusColor?: string | null;
  /** Date d'échéance lue dans les valeurs du ticket (`AAAA-MM-JJ`), la plus tardive quand il y en a plusieurs. */
  due?: string;
  updatedAt: string;
}

const DATE_VALUE = /^\d{4}-\d{2}-\d{2}$/;

/** La date d'échéance d'un ticket : la plus tardive des valeurs de date de ses champs (rôle sémantique `dueDate`). */
export function dueDateOf(hit: Hit): string | null {
  let due: string | null = null;
  for (const value of Object.values(hit.values ?? {})) {
    if (typeof value === 'string' && DATE_VALUE.test(value) && (due === null || value > due))
      due = value;
  }
  return due;
}

/** Les lignes d'une carte liste, dans l'ordre de la recherche. */
export function rowsOfHits(hits: readonly Hit[]): WidgetRow[] {
  return hits.map((h) => ({
    key: h.key,
    project: h.project ?? '',
    title: h.title ?? h.key,
    statusKey: h.status,
    statusName: h.statusName || h.status,
    statusColor: h.statusColor ?? null,
    ...(dueDateOf(h) ? { due: dueDateOf(h)! } : {}),
    updatedAt: h.updatedAt,
  }));
}

/**
 * Le libellé de la colonne date d'une ligne : l'échéance en jours relatifs (« J-2 », « J+3 », « aujourd'hui »), sinon le
 * temps écoulé depuis la modification (« il y a 2 h »). `now` est passé pour les tests.
 */
export function dayLabelOf(row: WidgetRow, now: number, labels: DayLabels): string {
  if (row.due) {
    const dueMs = Date.parse(`${row.due}T00:00:00Z`);
    const todayMs = new Date(now).setUTCHours(0, 0, 0, 0);
    if (Number.isFinite(dueMs)) {
      const days = Math.round((dueMs - todayMs) / 86_400_000);
      if (days === 0) return labels.today;
      if (days < 0) return labels.late(-days);
      return labels.in(days);
    }
  }
  return labels.ago(row.updatedAt, now);
}

export interface DayLabels {
  today: string;
  late: (n: number) => string;
  in: (n: number) => string;
  ago: (iso: string, now: number) => string;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Graphique (`chart`) : anneau, barres, indicateur chiffré (T-0156)

export type ChartForm = 'donut' | 'bars' | 'count';

/** La forme d'une carte graphique : `form` du widget, « indicateur chiffré » par défaut. */
export const formOf = (w: Widget): ChartForm =>
  w.form === 'donut' || w.form === 'bars' ? w.form : 'count';

/** Le champ de répartition d'une carte graphique : `field` du widget, `status` par défaut. */
export const fieldOf = (w: Widget): string => w.field ?? 'status';

/** Une part de l'anneau ou d'une barre : une valeur du champ, son libellé et son nombre. */
export interface ChartPart {
  key: string;
  label: string;
  count: number;
  /** Part de 0 à 100 (du total). */
  share: number;
  /** Rang de la couleur de données (1 à 8, bouclé). */
  slot: number;
}

/** Les parts d'un graphique depuis les facettes : les 7 valeurs les plus fréquentes, puis « autres ». */
export function partsOf(facets: Facets): ChartPart[] {
  const parts: ChartPart[] = facets.buckets.map((b, i) => ({
    key: b.value,
    label: b.label || b.value,
    count: b.count,
    share: facets.total > 0 ? (b.count / facets.total) * 100 : 0,
    slot: (i % 8) + 1,
  }));
  if (facets.others > 0)
    parts.push({
      key: '',
      label: '',
      count: facets.others,
      share: facets.total > 0 ? (facets.others / facets.total) * 100 : 0,
      slot: (parts.length % 8) + 1,
    });
  return parts;
}

/**
 * L'adresse de la recherche source d'une carte graphique, restreinte à une valeur du champ quand `bucket` est donné :
 * la clause `champ = "valeur"` est ajoutée à la clause WHERE de la requête de la carte (comme les facettes de la
 * recherche, L34) ; le tri éventuel de la requête est gardé.
 */
export function chartHrefOf(
  w: Widget,
  scope: DashboardScope,
  username: string,
  bucket?: string,
): string {
  const p = projectOf(w, scope);
  const enc = encodeURIComponent;
  const { where, order } = splitOrderOf(w.query ?? '');
  const withClause =
    bucket !== undefined && bucket !== ''
      ? toggleFacetClause(where, fieldOf(w), bucket, username)
      : where;
  const orderBy = order ? `ORDER BY ${order.field} ${order.dir}` : '';
  const query = [withClause.trim(), orderBy].filter(Boolean).join(' ');
  return p ? `/p/${enc(p)}/recherche?atql=${enc(query)}` : `/recherche?atql=${enc(query)}`;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Activité (`activity`)

export type ActivityKind = 'created' | 'updated' | 'transition' | 'comment';

/** Un événement du fil d'activité d'un projet (`GET /v1/projects/:p/activity`). */
export interface ActivityEntry {
  id: string;
  kind: ActivityKind;
  at: string;
  key: string;
  tracker: string;
  actorName: string;
  /** Champs modifiés (kind `updated`). */
  fields: string[];
  /** Transition (kind `transition`) : statut d'origine et d'arrivée, quand le serveur les rend. */
  from: string | null;
  to: string | null;
}

export interface ActivityFeed {
  items: ActivityEntry[];
  next: string | null;
}

const ACTIVITY_KINDS: readonly string[] = ['created', 'updated', 'transition', 'comment'];

/** Lit le fil d'activité ; `null` si la réponse n'a pas la forme attendue. */
export function readActivity(raw: unknown): ActivityFeed | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o['items'])) return null;
  const items: ActivityEntry[] = [];
  for (const row of o['items']) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    if (typeof r['id'] !== 'string' || typeof r['at'] !== 'string' || typeof r['key'] !== 'string')
      continue;
    const kind =
      typeof r['kind'] === 'string' && ACTIVITY_KINDS.includes(r['kind'])
        ? (r['kind'] as ActivityKind)
        : 'updated';
    items.push({
      id: r['id'],
      kind,
      at: r['at'],
      key: r['key'],
      tracker: typeof r['tracker'] === 'string' ? r['tracker'] : '',
      actorName:
        typeof r['actorName'] === 'string' && r['actorName'] !== ''
          ? r['actorName']
          : typeof r['actor'] === 'string'
            ? r['actor']
            : '',
      fields: Array.isArray(r['fields'])
        ? r['fields'].filter((f): f is string => typeof f === 'string')
        : [],
      from: typeof r['from'] === 'string' ? r['from'] : null,
      to: typeof r['to'] === 'string' ? r['to'] : null,
    });
  }
  return { items, next: typeof o['next'] === 'string' ? o['next'] : null };
}

export interface ActivityLabels {
  created: (actor: string, key: string) => string;
  updated: (actor: string, key: string, fields: number) => string;
  transition: (actor: string, key: string, from: string | null, to: string | null) => string;
  comment: (actor: string, key: string) => string;
}

/** La phrase d'un événement d'activité, dans la langue de l'interface. */
export function activityTextOf(entry: ActivityEntry, labels: ActivityLabels): string {
  switch (entry.kind) {
    case 'created':
      return labels.created(entry.actorName, entry.key);
    case 'transition':
      return labels.transition(entry.actorName, entry.key, entry.from, entry.to);
    case 'comment':
      return labels.comment(entry.actorName, entry.key);
    default:
      return labels.updated(entry.actorName, entry.key, entry.fields.length);
  }
}
