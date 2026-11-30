import { searchWithParam } from '../tracker/tracker-model';

/**
 * Le modèle du rapport Activité (`/p/:p/rapports/activite`, L50, motif M-Analyse) : fonctions pures, sans rendu
 * ni appel d'API. Lecture : `GET /v1/projects/:p/activity[?tracker=…&actor=…&kind=…&before=…&limit=…]` (flux
 * chronologique du projet, paginé par curseur, comme l'onglet Activité de la v1 T-0101). Les filtres vivent dans
 * l'adresse (`?t=`, `?a=`, `?k=`), comme la v1.
 */

// — Types du flux (`GET /v1/projects/:p/activity`) ——————————————————————————————

export type ActivityKind = 'created' | 'updated' | 'transition' | 'comment';

export const ACTIVITY_KINDS: readonly ActivityKind[] = [
  'created',
  'updated',
  'transition',
  'comment',
];

/** Un événement du flux d'activité. */
export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  at: string;
  key: string;
  tracker: string;
  /** Sujet du compte de l'auteur (filtre `actor`). */
  actor: string;
  actorName: string;
  /** Champs modifiés (kind `updated`). */
  fields: string[];
  /** Transition (kind `transition`) : statut d'origine et d'arrivée. */
  from: string | null;
  to: string | null;
}

/** Une personne ayant agi dans le projet (option du filtre « personne », rendue par l'API). */
export interface ActivityPerson {
  subject: string;
  name: string;
}

export interface ActivityFeed {
  items: ActivityItem[];
  /** Curseur opaque à renvoyer dans `before` pour la page suivante ; `null` : dernière page. */
  next: string | null;
  people: ActivityPerson[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lit la réponse de `ProjectOverview_activity` ; `null` si la forme est illisible. */
export function parseActivityFeed(raw: unknown): ActivityFeed | null {
  if (!isRecord(raw) || !Array.isArray(raw['items'])) return null;
  const items: ActivityItem[] = [];
  for (const row of raw['items']) {
    if (
      !isRecord(row) ||
      typeof row['id'] !== 'string' ||
      typeof row['at'] !== 'string' ||
      typeof row['key'] !== 'string'
    )
      continue;
    const kind = ACTIVITY_KINDS.includes(row['kind'] as ActivityKind)
      ? (row['kind'] as ActivityKind)
      : 'updated';
    items.push({
      id: row['id'],
      kind,
      at: row['at'],
      key: row['key'],
      tracker: typeof row['tracker'] === 'string' ? row['tracker'] : '',
      actor: typeof row['actor'] === 'string' ? row['actor'] : '',
      actorName:
        typeof row['actorName'] === 'string' && row['actorName'] !== ''
          ? row['actorName']
          : typeof row['actor'] === 'string'
            ? row['actor']
            : '',
      fields: Array.isArray(row['fields'])
        ? row['fields'].filter((f): f is string => typeof f === 'string')
        : [],
      from: typeof row['from'] === 'string' ? row['from'] : null,
      to: typeof row['to'] === 'string' ? row['to'] : null,
    });
  }
  const people: ActivityPerson[] = [];
  if (Array.isArray(raw['people']))
    for (const p of raw['people'])
      if (isRecord(p) && typeof p['subject'] === 'string')
        people.push({
          subject: p['subject'],
          name: typeof p['name'] === 'string' ? p['name'] : p['subject'],
        });
  return { items, next: typeof raw['next'] === 'string' ? raw['next'] : null, people };
}

// — Filtres dans l'adresse (`?t=`, `?a=`, `?k=`) ————————————————————————————————

export interface ActivityFilters {
  tracker: string;
  actor: string;
  kind: string;
}

/** La clé de tracker acceptée par l'API (`^[A-Z][A-Z0-9]{1,9}$`). */
export const TRACKER_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;

/** Les filtres lus dans l'adresse ; toute valeur illisible retombe sur « aucun filtre ». */
export function filtersOf(search: string): ActivityFilters {
  const q = new URLSearchParams(search);
  const tracker = q.get('t') ?? '';
  const actor = q.get('a') ?? '';
  const kind = q.get('k') ?? '';
  return {
    tracker: TRACKER_KEY_RE.test(tracker) ? tracker : '',
    actor,
    kind: (ACTIVITY_KINDS as readonly string[]).includes(kind) ? kind : '',
  };
}

/** L'adresse avec un filtre posé (`null` le retire) ; les autres paramètres sont conservés. */
export function withFilter(search: string, name: 't' | 'a' | 'k', value: string | null): string {
  return searchWithParam(search, name, value === '' ? null : value);
}

/** La clé de stabilité des filtres (les effets ne dépendent que d'elle). */
export function filtersKeyOf(f: ActivityFilters): string {
  return `${f.tracker}|${f.actor}|${f.kind}`;
}

// — Chemin de la lecture ————————————————————————————————————————————————————————

/**
 * Le chemin de `GET /v1/projects/:p/activity` avec les filtres et le curseur de pagination ; `before` nul : la
 * première page (30 événements par défaut, comme la v1).
 */
export function activityPathOf(
  project: string,
  filters: ActivityFilters,
  before: string | null,
): string {
  const enc = encodeURIComponent;
  const q = new URLSearchParams();
  if (filters.tracker) q.set('tracker', filters.tracker);
  if (filters.actor) q.set('actor', filters.actor);
  if (filters.kind) q.set('kind', filters.kind);
  if (before) q.set('before', before);
  const suffix = q.toString();
  return `/v1/projects/${enc(project)}/activity${suffix ? `?${suffix}` : ''}`;
}
