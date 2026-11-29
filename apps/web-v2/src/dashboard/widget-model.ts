import type { Hit } from '@athena/web-core';
import { splitOrderOf, toggleFacetClause, type Facets } from '../search/search-model';
import { projectOf, type DashboardScope, type Widget } from './dashboard-model';

/**
 * Le modèle du contenu des cartes : fonctions pures, sans rendu ni appel. Tous les genres du catalogue sont lus — la
 * première série (L36 : liste `search` avec la date d'échéance quand le ticket en a une, graphique `chart` : anneau,
 * barres ou indicateur chiffré (T-0156), activité `activity`, mentions `mentions`) et les cartes de pilotage (L37 :
 * approbations, favoris et récents, KPI du projet, finances, charge, feuille de route, risques, portefeuilles, plateforme).
 * Le placeholder « bientôt » a été retiré en L37.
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

// ---------------------------------------------------------------------------------------------------------------------------------
// Cartes de pilotage (L37) : approbations, favoris, KPI du projet, trackers, flux, vélocité, versions, CI, finances,
// capacité, phases, portefeuille, risques, plateforme. Lecteurs purs des réponses de l'API (figée) ; `null` = forme
// illisible (état d'erreur de la carte).

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

// — approbations (`GET /v1/me/approvals`) ————————————————————————————————————

/** Un ticket qui attend ma décision : projet, clé, étape du circuit. */
export interface ApprovalItem {
  project: string;
  key: string;
  tracker: string;
  step: string;
}

export function readApprovals(raw: unknown): { items: ApprovalItem[] } | null {
  if (!isRecord(raw) || !Array.isArray(raw['items'])) return null;
  const items: ApprovalItem[] = [];
  for (const row of raw['items']) {
    if (!isRecord(row)) continue;
    const project = str(row['project']);
    const key = str(row['key']);
    if (!project || !key) continue;
    items.push({
      project,
      key,
      tracker: str(row['tracker']) ?? '',
      step: str(row['step']) ?? '',
    });
  }
  return { items };
}

// — KPI du projet (`GET /v1/projects/:p/kpis`) : infos générales, avancement, indicateurs, santé, sprint —

export type HealthState = 'ok' | 'attention' | 'critical';

/** Les KPI d'un projet, tels que `GET /v1/projects/:p/kpis` les rend. */
export interface Kpis {
  project: { key: string; name: string; createdAt: string; members: number; managers: string[] };
  progress: { total: number; done: number; inProgress: number; todo: number; percent: number };
  late: number;
  blocked: number;
  dueSoon: number;
  open: number;
  workload: Array<{ assignee: string; count: number }>;
  velocity: { average: number; forecast: number; sprints: number };
  sprint: {
    id: string;
    name: string;
    endsOn: string | null;
    items: number;
    doneItems: number;
    totalPoints: number;
    donePoints: number;
    percent: number;
    daysLeft: number | null;
  } | null;
  health: { state: HealthState; reasons: string[] };
}

const HEALTH_STATES: readonly string[] = ['ok', 'attention', 'critical'];

export function readKpis(raw: unknown): Kpis | null {
  if (!isRecord(raw)) return null;
  const p = raw['project'];
  const progress = raw['progress'];
  const health = raw['health'];
  if (!isRecord(p) || !isRecord(progress) || !isRecord(health)) return null;
  const members = num(p['members']);
  const total = num(progress['total']);
  if (members === null || total === null) return null;
  const sprint = isRecord(raw['sprint']) ? raw['sprint'] : null;
  return {
    project: {
      key: str(p['key']) ?? '',
      name: str(p['name']) ?? '',
      createdAt: str(p['createdAt']) ?? '',
      members,
      managers: strList(p['managers']),
    },
    progress: {
      total,
      done: num(progress['done']) ?? 0,
      inProgress: num(progress['inProgress']) ?? 0,
      todo: num(progress['todo']) ?? 0,
      percent: num(progress['percent']) ?? 0,
    },
    late: num(raw['late']) ?? 0,
    blocked: num(raw['blocked']) ?? 0,
    dueSoon: num(raw['dueSoon']) ?? 0,
    open: num(raw['open']) ?? 0,
    workload: Array.isArray(raw['workload'])
      ? raw['workload']
          .filter(isRecord)
          .map((w) => ({ assignee: str(w['assignee']) ?? '', count: num(w['count']) ?? 0 }))
          .filter((w) => w.assignee !== '')
      : [],
    velocity: {
      average: num(isRecord(raw['velocity']) ? raw['velocity']['average'] : null) ?? 0,
      forecast: num(isRecord(raw['velocity']) ? raw['velocity']['forecast'] : null) ?? 0,
      sprints: num(isRecord(raw['velocity']) ? raw['velocity']['sprints'] : null) ?? 0,
    },
    sprint: sprint
      ? {
          id: str(sprint['id']) ?? '',
          name: str(sprint['name']) ?? '',
          endsOn: str(sprint['endsOn']),
          items: num(sprint['items']) ?? 0,
          doneItems: num(sprint['doneItems']) ?? 0,
          totalPoints: num(sprint['totalPoints']) ?? 0,
          donePoints: num(sprint['donePoints']) ?? 0,
          percent: num(sprint['percent']) ?? 0,
          daysLeft: num(sprint['daysLeft']),
        }
      : null,
    health: {
      state:
        typeof health['state'] === 'string' && HEALTH_STATES.includes(health['state'])
          ? (health['state'] as HealthState)
          : 'ok',
      reasons: strList(health['reasons']),
    },
  };
}

/** L'état sémantique rendu par la pastille de santé. */
export const HEALTH_PILL: Record<HealthState, 'validated' | 'at-risk' | 'blocking'> = {
  ok: 'validated',
  attention: 'at-risk',
  critical: 'blocking',
};

// — trackers (`GET /v1/projects/:p/overview`) —————————————————————————————————

export interface TrackerOverview {
  key: string;
  name: string;
  artifacts: number;
  statuses: Array<{ category: string; count: number }>;
}

export function readOverview(raw: unknown): { trackers: TrackerOverview[] } | null {
  if (!isRecord(raw) || !Array.isArray(raw['trackers'])) return null;
  const trackers: TrackerOverview[] = [];
  for (const row of raw['trackers']) {
    if (!isRecord(row)) continue;
    const key = str(row['key']);
    if (!key) continue;
    trackers.push({
      key,
      name: str(row['name']) ?? key,
      artifacts: num(row['artifacts']) ?? 0,
      statuses: Array.isArray(row['statuses'])
        ? row['statuses']
            .filter(isRecord)
            .map((s) => ({ category: str(s['category']) ?? '', count: num(s['count']) ?? 0 }))
        : [],
    });
  }
  return { trackers };
}

/** Une part de la barre empilée d'un tracker : une catégorie de statut. */
export interface TrackerPart {
  key: string;
  value: number;
  tone: 'neutral' | 'in-progress' | 'validated';
}

/** Les parts (à faire, en cours, terminés) d'un tracker, dans cet ordre. */
export function partsOfTracker(tr: TrackerOverview): TrackerPart[] {
  const count = (c: string) =>
    tr.statuses.filter((s) => s.category === c).reduce((n, s) => n + s.count, 0);
  return [
    { key: 'todo', value: count('todo'), tone: 'neutral' },
    { key: 'in_progress', value: count('in_progress'), tone: 'in-progress' },
    { key: 'done', value: count('done'), tone: 'validated' },
  ];
}

// — flux cumulé, vélocité, versions, répartition (`/v1/projects/:p/…`) —————————

export interface FlowDay {
  date: string;
  todo: number;
  in_progress: number;
  done: number;
}

export function readFlow(raw: unknown): FlowDay[] | null {
  if (!Array.isArray(raw)) return null;
  const days: FlowDay[] = [];
  for (const row of raw) {
    if (!isRecord(row) || !str(row['date'])) continue;
    days.push({
      date: row['date'] as string,
      todo: num(row['todo']) ?? 0,
      in_progress: num(row['in_progress']) ?? 0,
      done: num(row['done']) ?? 0,
    });
  }
  return days;
}

/** Les points du polygone de la couche `k` (0 = à faire, 1 = + en cours, 2 = + terminés) du flux cumulé. */
export function flowLayerOf(days: readonly FlowDay[], k: number): string {
  const max = Math.max(1, ...days.map((d) => d.todo + d.in_progress + d.done));
  const x = (i: number) => (days.length === 1 ? 50 : 4 + (i * 92) / (days.length - 1));
  const y = (v: number) => 90 - (v / max) * 80;
  return days
    .map(
      (d, i) =>
        `${x(i)},${y([d.todo, d.in_progress, d.done].slice(0, k + 1).reduce((a, b) => a + b, 0))}`,
    )
    .join(' ');
}

/** L'aire empilée de la couche `k` : aller jusqu'au sommet, retour par la couche du dessous. */
export function flowAreaOf(days: readonly FlowDay[], k: number): string {
  return `${flowLayerOf(days, k)} ${flowLayerOf(days, k - 1 < 0 ? 0 : k - 1)
    .split(' ')
    .reverse()
    .join(' ')}`;
}

/** La répartition par catégorie (`GET /v1/projects/:p/dashboard`). */
export interface DashBoard {
  byCategory: { todo: number; in_progress: number; done: number };
}

export function readDash(raw: unknown): DashBoard | null {
  if (!isRecord(raw) || !isRecord(raw['byCategory'])) return null;
  const c = raw['byCategory'];
  return {
    byCategory: {
      todo: num(c['todo']) ?? 0,
      in_progress: num(c['in_progress']) ?? 0,
      done: num(c['done']) ?? 0,
    },
  };
}

/** Une tuile d'indicateur : clé, valeur, variation depuis le premier jour du flux (null quand inconnue). */
export interface IndicatorTile {
  key: 'open' | 'inProgress' | 'done';
  value: number;
  delta: number | null;
}

/** Les trois tuiles « ouverts / en cours / terminés » avec leur variation sur 7 jours. */
export function indicatorTilesOf(dash: DashBoard, flow: FlowDay[] | null): IndicatorTile[] {
  const first = flow && flow.length > 0 ? flow[0]! : null;
  const open = dash.byCategory.todo + dash.byCategory.in_progress;
  const delta = (now: number, then: number | undefined) => (then === undefined ? null : now - then);
  return [
    {
      key: 'open',
      value: open,
      delta: delta(open, first ? first.todo + first.in_progress : undefined),
    },
    {
      key: 'inProgress',
      value: dash.byCategory.in_progress,
      delta: delta(dash.byCategory.in_progress, first?.in_progress),
    },
    {
      key: 'done',
      value: dash.byCategory.done,
      delta: delta(dash.byCategory.done, first?.done),
    },
  ];
}

export interface Velocity {
  sprints: Array<{ sprint: string; committed: number; completed: number }>;
  average: number;
  forecast: number;
}

export function readVelocity(raw: unknown): Velocity | null {
  if (!isRecord(raw) || !Array.isArray(raw['sprints'])) return null;
  const sprints = raw['sprints'].filter(isRecord).map((s) => ({
    sprint: str(s['sprint']) ?? '',
    committed: num(s['committed']) ?? 0,
    completed: num(s['completed']) ?? 0,
  }));
  return {
    sprints,
    average: num(raw['average']) ?? 0,
    forecast: num(raw['forecast']) ?? 0,
  };
}

/** Les six derniers sprints avec du engagé ou du réalisé. */
export function velocityBarsOf(v: Velocity): Velocity['sprints'] {
  return v.sprints.filter((s) => s.committed > 0 || s.completed > 0).slice(-6);
}

export interface ReleaseView {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  state: string;
  items: number;
  doneItems: number;
  totalPoints: number;
  donePoints: number;
  progress: number;
}

export function readReleases(raw: unknown): ReleaseView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ReleaseView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const name = str(row['name']);
    const endsOn = str(row['endsOn']);
    if (!name || !endsOn) continue;
    out.push({
      id: str(row['id']) ?? name,
      name,
      startsOn: str(row['startsOn']) ?? endsOn,
      endsOn,
      state: str(row['state']) ?? '',
      items: num(row['items']) ?? 0,
      doneItems: num(row['doneItems']) ?? 0,
      totalPoints: num(row['totalPoints']) ?? 0,
      donePoints: num(row['donePoints']) ?? 0,
      progress: num(row['progress']) ?? 0,
    });
  }
  return out;
}

/** La prochaine version (non publiée, la plus proche) : jours restants, part du temps écoulée, en retard ou non. */
export function nextReleaseOf(
  releases: readonly ReleaseView[],
  nowMs: number,
): { release: ReleaseView; daysLeft: number; elapsed: number; late: boolean } | null {
  const next = releases
    .filter((r) => r.state !== 'released')
    .sort((a, b) => a.endsOn.localeCompare(b.endsOn))[0];
  if (!next) return null;
  const day = (iso: string) =>
    Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  const now = new Date(nowMs);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const left = Math.max(0, Math.round((day(next.endsOn) - today) / 86_400_000));
  const span = Math.max(1, day(next.endsOn) - day(next.startsOn));
  const elapsed = Math.min(1, Math.max(0, (today - day(next.startsOn)) / span));
  return { release: next, daysLeft: left, elapsed, late: next.progress + 0.1 < elapsed };
}

// — pipelines et qualité (`/v1/projects/:p/pipelines`, `/v1/projects/:p/quality`) —

export interface PipelineRun {
  id: number;
  state: string;
  ref: string;
  url: string;
}

export interface Pipelines {
  configured: boolean;
  successRate: number | null;
  running: boolean;
  repos: Array<{
    repo: string;
    successRate: number | null;
    running: boolean;
    last: string | null;
    runs: PipelineRun[];
  }>;
}

export function readPipelines(raw: unknown): Pipelines | null {
  if (!isRecord(raw) || !Array.isArray(raw['repos'])) return null;
  return {
    configured: raw['configured'] === true,
    successRate: num(raw['successRate']),
    running: raw['running'] === true,
    repos: raw['repos'].filter(isRecord).map((r) => ({
      repo: str(r['repo']) ?? '',
      successRate: num(r['successRate']),
      running: r['running'] === true,
      last: str(r['last']),
      runs: Array.isArray(r['runs'])
        ? r['runs']
            .filter(isRecord)
            .map((x) => ({
              id: num(x['id']) ?? 0,
              state: str(x['state']) ?? '',
              ref: str(x['ref']) ?? '',
              url: str(x['url']) ?? '',
            }))
            .filter((x) => x.url !== '')
        : [],
    })),
  };
}

/** La teinte d'un état de pipeline. */
export const RUN_TONE: Record<string, 'green' | 'red' | 'blue' | 'yellow' | 'gray'> = {
  success: 'green',
  failed: 'red',
  running: 'blue',
  pending: 'yellow',
  canceled: 'gray',
  skipped: 'gray',
};

export interface Quality {
  connected: boolean;
  provider: string | null;
  measures: {
    gate: string;
    coverage: number | null;
    bugs: number;
    vulnerabilities: number;
    smells: number;
    debtMinutes: number | null;
    analyzedAt: string | null;
  } | null;
}

export function readQuality(raw: unknown): Quality | null {
  if (!isRecord(raw)) return null;
  const m = raw['measures'];
  return {
    connected: raw['connected'] === true,
    provider: str(raw['provider']),
    measures: isRecord(m)
      ? {
          gate: str(m['gate']) ?? '',
          coverage: num(m['coverage']),
          bugs: num(m['bugs']) ?? 0,
          vulnerabilities: num(m['vulnerabilities']) ?? 0,
          smells: num(m['smells']) ?? 0,
          debtMinutes: num(m['debtMinutes']),
          analyzedAt: str(m['analyzedAt']),
        }
      : null,
  };
}

// — finances (`GET /v1/finance/projects/:p`) ——————————————————————————————————

export interface FinanceTotals {
  budget: number;
  committed: number;
  actual: number;
  forecast: number;
  eac: number;
  variance: number;
}

export interface Finance {
  project: string;
  lines: Array<{ category: string } & FinanceTotals>;
  totals: FinanceTotals;
  alerts: Array<{ kind: string; category: string | null; excess: number }>;
  curve: Array<{ period: string; actualCumulative: number; forecastCumulative: number }>;
}

const totalsOf = (o: Record<string, unknown>): FinanceTotals => ({
  budget: num(o['budget']) ?? 0,
  committed: num(o['committed']) ?? 0,
  actual: num(o['actual']) ?? 0,
  forecast: num(o['forecast']) ?? 0,
  eac: num(o['eac']) ?? 0,
  variance: num(o['variance']) ?? 0,
});

export function readFinance(raw: unknown): Finance | null {
  if (!isRecord(raw) || !isRecord(raw['totals'])) return null;
  return {
    project: str(raw['project']) ?? '',
    lines: Array.isArray(raw['lines'])
      ? raw['lines']
          .filter(isRecord)
          .map((l) => ({ category: str(l['category']) ?? '', ...totalsOf(l) }))
      : [],
    totals: totalsOf(raw['totals']),
    alerts: Array.isArray(raw['alerts'])
      ? raw['alerts'].filter(isRecord).map((a) => ({
          kind: str(a['kind']) ?? '',
          category: str(a['category']),
          excess: num(a['excess']) ?? 0,
        }))
      : [],
    curve: Array.isArray(raw['curve'])
      ? raw['curve'].filter(isRecord).map((c) => ({
          period: str(c['period']) ?? '',
          actualCumulative: num(c['actualCumulative']) ?? 0,
          forecastCumulative: num(c['forecastCumulative']) ?? 0,
        }))
      : [],
  };
}

/** Le total d'un portefeuille : la somme des totaux de chaque projet. */
export function sumTotalsOf(rows: readonly Finance[]): FinanceTotals {
  const add = (k: keyof FinanceTotals) => rows.reduce((n, r) => n + r.totals[k], 0);
  return {
    budget: add('budget'),
    committed: add('committed'),
    actual: add('actual'),
    forecast: add('forecast'),
    eac: add('eac'),
    variance: add('variance'),
  };
}

/** Montant en euros, formaté dans la langue de l'interface. */
export function euroOf(n: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(n);
}

// — capacité (`GET /v1/capacity?from=…&to=…&granularity=week`) —————————————————

export type CapacityLevel = 'free' | 'normal' | 'tight' | 'overload';

export interface CapacityView {
  periods: Array<{ key: string; from: string; to: string }>;
  teams: Array<{
    team: string;
    name: string;
    cells: Array<{
      period: string;
      capacityMinutes: number;
      freeMinutes: number;
      level: CapacityLevel;
    }>;
  }>;
  bottlenecks: Array<{
    team: string;
    name: string;
    period: string;
    saturationPercent: number;
    projects: Array<{ project: string; minutes: number }>;
  }>;
}

const CAPACITY_LEVELS: readonly string[] = ['free', 'normal', 'tight', 'overload'];

export function readCapacity(raw: unknown): CapacityView | null {
  if (!isRecord(raw) || !Array.isArray(raw['teams'])) return null;
  return {
    periods: Array.isArray(raw['periods'])
      ? raw['periods'].filter(isRecord).map((p) => ({
          key: str(p['key']) ?? '',
          from: str(p['from']) ?? '',
          to: str(p['to']) ?? '',
        }))
      : [],
    teams: raw['teams'].filter(isRecord).map((t) => ({
      team: str(t['team']) ?? '',
      name: str(t['name']) ?? '',
      cells: Array.isArray(t['cells'])
        ? t['cells'].filter(isRecord).map((c) => ({
            period: str(c['period']) ?? '',
            capacityMinutes: num(c['capacityMinutes']) ?? 0,
            freeMinutes: num(c['freeMinutes']) ?? 0,
            level: CAPACITY_LEVELS.includes(String(c['level']))
              ? (c['level'] as CapacityLevel)
              : 'normal',
          }))
        : [],
    })),
    bottlenecks: Array.isArray(raw['bottlenecks'])
      ? raw['bottlenecks'].filter(isRecord).map((b) => ({
          team: str(b['team']) ?? '',
          name: str(b['name']) ?? '',
          period: str(b['period']) ?? '',
          saturationPercent: num(b['saturationPercent']) ?? 0,
          projects: Array.isArray(b['projects'])
            ? b['projects']
                .filter(isRecord)
                .map((p) => ({ project: str(p['project']) ?? '', minutes: num(p['minutes']) ?? 0 }))
            : [],
        }))
      : [],
  };
}

/** Le pic de charge d'une équipe sur la fenêtre : pourcentage de capacité consommé au pire. */
export function peakOf(team: CapacityView['teams'][number]): number {
  return Math.max(
    0,
    ...team.cells.map((c) =>
      c.capacityMinutes > 0
        ? Math.round(((c.capacityMinutes - c.freeMinutes) / c.capacityMinutes) * 100)
        : 0,
    ),
  );
}

// — phase et prochaine revue (`GET /v1/projects/:p/template`) —————————————————

export interface PhaseStatus {
  templateKey: string | null;
  phaseCheck: {
    key: string;
    name: string;
    review: string;
    next: string | null;
    canAdvance: boolean;
    criteria: Array<{ label: string; stage: 'exit' | 'entry'; manual: boolean; met: boolean }>;
  } | null;
  phases: Array<{
    key: string;
    name: string;
    review: string;
    offTemplate: boolean;
    record: { reviewPlannedOn: string | null; reviewHeldOn: string | null };
  }>;
}

export function readPhaseStatus(raw: unknown): PhaseStatus | null {
  if (!isRecord(raw)) return null;
  const check = raw['phaseCheck'];
  return {
    templateKey: str(raw['templateKey']),
    phaseCheck: isRecord(check)
      ? {
          key: str(check['key']) ?? '',
          name: str(check['name']) ?? '',
          review: str(check['review']) ?? '',
          next: str(check['next']),
          canAdvance: check['canAdvance'] === true,
          criteria: Array.isArray(check['criteria'])
            ? check['criteria'].filter(isRecord).map((c) => ({
                label: str(c['label']) ?? '',
                stage: c['stage'] === 'entry' ? 'entry' : 'exit',
                manual: c['manual'] === true,
                met: c['met'] === true,
              }))
            : [],
        }
      : null,
    phases: Array.isArray(raw['phases'])
      ? raw['phases'].filter(isRecord).map((ph) => ({
          key: str(ph['key']) ?? '',
          name: str(ph['name']) ?? '',
          review: str(ph['review']) ?? '',
          offTemplate: ph['offTemplate'] === true,
          record: isRecord(ph['record'])
            ? {
                reviewPlannedOn: str(ph['record']['reviewPlannedOn']),
                reviewHeldOn: str(ph['record']['reviewHeldOn']),
              }
            : { reviewPlannedOn: null, reviewHeldOn: null },
        }))
      : [],
  };
}

// — santé d'un portefeuille (`GET /v1/portfolios/:q/health`) ——————————————————

export interface PortfolioHealthRow {
  key: string;
  name: string;
  health: HealthState;
  overridden: boolean;
  progress: number;
  open: number;
  late: number;
  blocked: number;
  dueSoon: number;
  maxRisk: number | null;
}

export interface PortfolioHealth {
  portfolio: { key: string; name: string; projects: number };
  rows: PortfolioHealthRow[];
  totals: {
    projects: number;
    byHealth: Record<HealthState, number>;
    gaps: number;
    late: number;
    blocked: number;
    open: number;
    progress: number;
  };
  hiddenByState: number;
}

export function readPortfolioHealth(raw: unknown): PortfolioHealth | null {
  if (!isRecord(raw) || !Array.isArray(raw['rows']) || !isRecord(raw['totals'])) return null;
  const t = raw['totals'];
  const byHealth = isRecord(t['byHealth']) ? t['byHealth'] : {};
  const healthOf = (v: unknown): HealthState =>
    typeof v === 'string' && HEALTH_STATES.includes(v) ? (v as HealthState) : 'ok';
  return {
    portfolio: isRecord(raw['portfolio'])
      ? {
          key: str(raw['portfolio']['key']) ?? '',
          name: str(raw['portfolio']['name']) ?? '',
          projects: num(raw['portfolio']['projects']) ?? 0,
        }
      : { key: '', name: '', projects: 0 },
    rows: raw['rows'].filter(isRecord).map((r) => ({
      key: str(r['key']) ?? '',
      name: str(r['name']) ?? '',
      health: healthOf(r['health']),
      overridden: r['overridden'] === true,
      progress: num(r['progress']) ?? 0,
      open: num(r['open']) ?? 0,
      late: num(r['late']) ?? 0,
      blocked: num(r['blocked']) ?? 0,
      dueSoon: num(r['dueSoon']) ?? 0,
      maxRisk: num(r['maxRisk']),
    })),
    totals: {
      projects: num(t['projects']) ?? 0,
      byHealth: {
        ok: num(byHealth['ok']) ?? 0,
        attention: num(byHealth['attention']) ?? 0,
        critical: num(byHealth['critical']) ?? 0,
      },
      gaps: num(t['gaps']) ?? 0,
      late: num(t['late']) ?? 0,
      blocked: num(t['blocked']) ?? 0,
      open: num(t['open']) ?? 0,
      progress: num(t['progress']) ?? 0,
    },
    hiddenByState: num(raw['hiddenByState']) ?? 0,
  };
}

// — portes, décisions, demandes, roadmap d'un portefeuille ————————————————————

export interface GateRow {
  project: string;
  name: string;
  phaseName: string;
  review: string;
  reviewPlannedOn: string | null;
  reviewHeldOn: string | null;
  canAdvance: boolean;
  criteria: { total: number; met: number };
}

export function readGates(raw: unknown): { rows: GateRow[] } | null {
  if (!isRecord(raw) || !Array.isArray(raw['rows'])) return null;
  return {
    rows: raw['rows'].filter(isRecord).map((g) => ({
      project: str(g['project']) ?? '',
      name: str(g['name']) ?? '',
      phaseName: str(g['phaseName']) ?? '',
      review: str(g['review']) ?? '',
      reviewPlannedOn: str(g['reviewPlannedOn']),
      reviewHeldOn: str(g['reviewHeldOn']),
      canAdvance: g['canAdvance'] === true,
      criteria: isRecord(g['criteria'])
        ? { total: num(g['criteria']['total']) ?? 0, met: num(g['criteria']['met']) ?? 0 }
        : { total: 0, met: 0 },
    })),
  };
}

export interface DecisionRow {
  id: string;
  project: string;
  kind: string;
  appliedAt: string | null;
  decidedAt: string;
  costDelta: number | null;
  scheduleDeltaDays: number | null;
  proposedState: string | null;
}

export function readDecisions(raw: unknown): DecisionRow[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter(isRecord).map((d) => ({
    id: str(d['id']) ?? '',
    project: str(d['project']) ?? '',
    kind: str(d['kind']) ?? '',
    appliedAt: str(d['appliedAt']),
    decidedAt: str(d['decidedAt']) ?? '',
    costDelta: num(d['costDelta']),
    scheduleDeltaDays: num(d['scheduleDeltaDays']),
    proposedState: str(d['proposedState']),
  }));
}

export interface Ranked {
  key: string;
  project: string;
  title: string;
  score: number | null;
  incomplete: boolean;
  converted: 'converted' | 'refused' | null;
}

export function readRanking(raw: unknown): { requests: Ranked[] } | null {
  if (!isRecord(raw) || !Array.isArray(raw['requests'])) return null;
  return {
    requests: raw['requests'].filter(isRecord).map((r) => ({
      key: str(r['key']) ?? '',
      project: str(r['project']) ?? '',
      title: str(r['title']) ?? '',
      score: num(r['score']),
      incomplete: r['incomplete'] === true,
      converted:
        r['converted'] === 'converted' || r['converted'] === 'refused' ? r['converted'] : null,
    })),
  };
}

/** Un jalon de la roadmap d'un portefeuille : revue de phase ou version, prévu et réalisé. */
export interface Milestone {
  project: string;
  kind: 'review' | 'release';
  label: string;
  planned: string | null;
  actual: string | null;
  late: boolean;
}

export interface RoadmapProject {
  key: string;
  phases: Array<{
    name: string;
    review: string;
    offTemplate: boolean;
    reviewPlannedOn: string | null;
    reviewHeldOn: string | null;
    heldLate: boolean;
  }>;
  releases: Array<{ name: string; endsOn: string; state: string }>;
}

export function readPortfolioRoadmap(raw: unknown): { projects: RoadmapProject[] } | null {
  if (!isRecord(raw) || !Array.isArray(raw['projects'])) return null;
  return {
    projects: raw['projects'].filter(isRecord).map((p) => ({
      key: str(p['key']) ?? '',
      phases: Array.isArray(p['phases'])
        ? p['phases'].filter(isRecord).map((ph) => ({
            name: str(ph['name']) ?? '',
            review: str(ph['review']) ?? '',
            offTemplate: ph['offTemplate'] === true,
            reviewPlannedOn: str(ph['reviewPlannedOn']),
            reviewHeldOn: str(ph['reviewHeldOn']),
            heldLate: ph['heldLate'] === true,
          }))
        : [],
      releases: Array.isArray(p['releases'])
        ? p['releases'].filter(isRecord).map((r) => ({
            name: str(r['name']) ?? '',
            endsOn: str(r['endsOn']) ?? '',
            state: str(r['state']) ?? '',
          }))
        : [],
    })),
  };
}

/** Tous les jalons des projets d'un portefeuille, triés par date prévue. */
export function milestonesOf(projects: readonly RoadmapProject[]): Milestone[] {
  const all: Milestone[] = [];
  for (const p of projects) {
    for (const ph of p.phases)
      if (!ph.offTemplate && (ph.reviewPlannedOn || ph.reviewHeldOn))
        all.push({
          project: p.key,
          kind: 'review',
          label: ph.review ? ph.review.toUpperCase() : ph.name,
          planned: ph.reviewPlannedOn,
          actual: ph.reviewHeldOn,
          late: ph.heldLate,
        });
    for (const r of p.releases)
      all.push({
        project: p.key,
        kind: 'release',
        label: r.name,
        planned: r.endsOn || null,
        actual: r.state === 'released' ? r.endsOn : null,
        late: false,
      });
  }
  return all.sort((a, b) =>
    (a.planned ?? a.actual ?? '').localeCompare(b.planned ?? b.actual ?? ''),
  );
}

/** Les jalons d'un projet : ses versions et les revues de ses phases. */
export function projectMilestonesOf(
  releases: readonly ReleaseView[],
  phase: PhaseStatus,
  project: string,
): Milestone[] {
  return [
    ...releases.map((r) => ({
      project,
      kind: 'release' as const,
      label: r.name,
      planned: r.endsOn,
      actual: r.state === 'released' ? r.endsOn : null,
      late: false,
    })),
    ...phase.phases
      .filter((ph) => !ph.offTemplate && (ph.record.reviewPlannedOn || ph.record.reviewHeldOn))
      .map((ph) => ({
        project,
        kind: 'review' as const,
        label: ph.review ? ph.review.toUpperCase() : ph.name,
        planned: ph.record.reviewPlannedOn,
        actual: ph.record.reviewHeldOn,
        late: false,
      })),
  ].sort((a, b) => (a.planned ?? a.actual ?? '').localeCompare(b.planned ?? b.actual ?? ''));
}

/** Les jalons prévus dans les `days` prochains jours, les retards signalés, au plus 8. */
export function upcomingMilestonesOf(
  milestones: readonly Milestone[],
  nowMs: number,
  days = 90,
): Milestone[] {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const limit = new Date(nowMs + days * 86_400_000).toISOString().slice(0, 10);
  return milestones
    .filter((m) => !m.actual && m.planned && m.planned <= limit)
    .map((m) => ({ ...m, late: m.planned! < today }))
    .sort((a, b) => a.planned!.localeCompare(b.planned!))
    .slice(0, 8);
}

// — matrice des risques (`/v1/projects/:p/risk-matrix`, `/v1/portfolios/:q/risks`) —

export interface RiskMatrix {
  cells: Array<{ probability: number; impact: number; count: number }>;
  top: Array<{
    key: string;
    project: string;
    probability: number;
    impact: number;
    criticality: number;
  }>;
  total: number;
}

export function readRiskMatrix(raw: unknown): RiskMatrix | null {
  if (!isRecord(raw) || !Array.isArray(raw['cells'])) return null;
  return {
    cells: raw['cells'].filter(isRecord).map((c) => ({
      probability: num(c['probability']) ?? 0,
      impact: num(c['impact']) ?? 0,
      count: num(c['count']) ?? 0,
    })),
    top: Array.isArray(raw['top'])
      ? raw['top'].filter(isRecord).map((r) => ({
          key: str(r['key']) ?? '',
          project: str(r['project']) ?? '',
          probability: num(r['probability']) ?? 0,
          impact: num(r['impact']) ?? 0,
          criticality: num(r['criticality']) ?? 0,
        }))
      : [],
    total: num(raw['total']) ?? 0,
  };
}

export type RiskBand = 'low' | 'moderate' | 'high' | 'critical';

/** La bande d'une cellule probabilité × impact. */
export const riskBandOf = (score: number): RiskBand =>
  score >= 20 ? 'critical' : score >= 10 ? 'high' : score >= 5 ? 'moderate' : 'low';

/** Le compte d'une cellule de la matrice (0 par défaut). */
export function riskCellOf(m: RiskMatrix, probability: number, impact: number): number {
  return m.cells.find((c) => c.probability === probability && c.impact === impact)?.count ?? 0;
}

// — état de la plateforme (`GET /v1/admin/platform-status`) ————————————————————

export interface PlatformStatus {
  history: { pending: number; oldestMinutes: number | null; reconcileErrors: number };
  webhooks: { failed: number; late: number };
  plugins: { installed: number; disabled: number };
  tokens: { expiring: number };
}

export function readPlatformStatus(raw: unknown): PlatformStatus | null {
  if (!isRecord(raw) || !isRecord(raw['history']) || !isRecord(raw['webhooks'])) return null;
  const h = raw['history'];
  const w = raw['webhooks'];
  const p = isRecord(raw['plugins']) ? raw['plugins'] : {};
  const tk = isRecord(raw['tokens']) ? raw['tokens'] : {};
  return {
    history: {
      pending: num(h['pending']) ?? 0,
      oldestMinutes: num(h['oldestMinutes']),
      reconcileErrors: num(h['reconcileErrors']) ?? 0,
    },
    webhooks: { failed: num(w['failed']) ?? 0, late: num(w['late']) ?? 0 },
    plugins: { installed: num(p['installed']) ?? 0, disabled: num(p['disabled']) ?? 0 },
    tokens: { expiring: num(tk['expiring']) ?? 0 },
  };
}

// — divers ————————————————————————————————————————————————————————————————————

/** `AAAA-MM-JJ` du jour, en UTC. */
export function todayStr(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** `AAAA-MM-JJ` dans `days` jours, en UTC. */
export function plusDaysStr(nowMs: number, days: number): string {
  return new Date(nowMs + days * 86_400_000).toISOString().slice(0, 10);
}
