/**
 * Modèle pur de la vue d'ensemble du projet (`/p/:p`, lot L41, maquette Main) : lecteurs des réponses de l'API figée
 * (`GET /v1/projects/:p/meta`, `…/status-notes`, `…/kpis`, `…/overview`, `…/activity`, `…/roadmap`, `…/search`) et aides de
 * présentation. Aucun accès réseau ici : les hooks (`use-overview.ts`) appellent l'API, ce fichier lit et calcule.
 */

import { nextReleaseOf, type Kpis, type ReleaseView } from '../dashboard/widget-model';

// — méta du projet (`GET /v1/projects/:p/meta`, migration 067) ————————————————————————————————

/** Méta du projet : dates de référence, sponsor et description (`ProjectMeta_get`). */
export interface ProjectMeta {
  plannedStart: string | null;
  plannedEnd: string | null;
  sponsorSubject: string | null;
  sponsorName: string | null;
  description: string;
  capacityGranularity: 'week' | 'month' | null;
  updatedAt: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Lit la méta du projet ; `null` si la réponse n'a pas la forme attendue. */
export function readMeta(raw: unknown): ProjectMeta | null {
  if (!isRecord(raw)) return null;
  return {
    plannedStart: str(raw['plannedStart']),
    plannedEnd: str(raw['plannedEnd']),
    sponsorSubject: str(raw['sponsorSubject']),
    sponsorName: str(raw['sponsorName']),
    description: typeof raw['description'] === 'string' ? raw['description'] : '',
    capacityGranularity:
      raw['capacityGranularity'] === 'week' || raw['capacityGranularity'] === 'month'
        ? raw['capacityGranularity']
        : null,
    updatedAt: str(raw['updatedAt']),
  };
}

/** La plage de dates prévues, écrite en clair : « du 12 janv. 2026 au 3 mars 2026 » (les deux bornes facultatives). */
export function datesOf(
  meta: Pick<ProjectMeta, 'plannedStart' | 'plannedEnd'>,
  day: (iso: string) => string,
): string | null {
  const from = meta.plannedStart ? day(meta.plannedStart) : null;
  const to = meta.plannedEnd ? day(meta.plannedEnd) : null;
  if (from && to) return `du ${from} au ${to}`;
  if (from) return `à partir du ${from}`;
  if (to) return `jusqu’au ${to}`;
  return null;
}

// — notes de statut (`GET/POST /v1/projects/:p/status-notes`, lot 18 de l'API) ————————————————————

export const NOTE_LEVELS = ['ok', 'attention', 'critical'] as const;
export type NoteLevel = (typeof NOTE_LEVELS)[number];

/** Une note de statut (météo du projet) : la dernière fait foi. */
export interface StatusNote {
  id: string;
  writtenAt: string;
  author: string;
  authorName: string | null;
  schedule: NoteLevel;
  scope: NoteLevel;
  risk: NoteLevel;
  resources: NoteLevel | null;
  cost: NoteLevel | null;
  comment: string;
}

const LEVELS: readonly string[] = NOTE_LEVELS;

const levelOf = (v: unknown): NoteLevel | null =>
  typeof v === 'string' && LEVELS.includes(v) ? (v as NoteLevel) : null;

/** Lit la liste des notes de statut (de la plus récente à la plus ancienne) ; `null` si la forme est illisible. */
export function readStatusNotes(raw: unknown): StatusNote[] | null {
  if (!Array.isArray(raw)) return null;
  const notes: StatusNote[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = str(row['id']);
    const writtenAt = str(row['writtenAt']);
    if (!id || !writtenAt) continue;
    const schedule = levelOf(row['schedule']);
    const scope = levelOf(row['scope']);
    const risk = levelOf(row['risk']);
    if (!schedule || !scope || !risk) continue;
    notes.push({
      id,
      writtenAt,
      author: str(row['author']) ?? '',
      authorName: str(row['authorName']),
      schedule,
      scope,
      risk,
      resources: levelOf(row['resources']),
      cost: levelOf(row['cost']),
      comment: typeof row['comment'] === 'string' ? row['comment'] : '',
    });
  }
  return notes;
}

/** Le pire niveau d'une note, sur les axes renseignés (critique > attention > ok). */
export function worstLevelOf(
  note: Omit<StatusNote, 'id' | 'writtenAt' | 'author' | 'authorName' | 'comment'>,
): NoteLevel {
  return [note.schedule, note.scope, note.risk, note.resources, note.cost].reduce<NoteLevel>(
    (worst, level) =>
      level && NOTE_LEVELS.indexOf(level) > NOTE_LEVELS.indexOf(worst) ? level : worst,
    'ok',
  );
}

/** L'état sémantique rendu par la pastille d'un niveau de note (comme la santé du projet). */
export const NOTE_PILL: Record<NoteLevel, 'validated' | 'at-risk' | 'blocking'> = {
  ok: 'validated',
  attention: 'at-risk',
  critical: 'blocking',
};

/** Corps de la note à envoyer (`POST …/status-notes`) : les trois axes obligatoires, les deux facultatifs à `null` quand vides. */
export interface StatusNoteInput {
  schedule: NoteLevel;
  scope: NoteLevel;
  risk: NoteLevel;
  resources: NoteLevel | null;
  cost: NoteLevel | null;
  comment: string;
}

// — KPI de la rangée de cartes (maquette Main) ————————————————————————————————————————————————————

/** Une carte de chiffre clé de la vue d'ensemble : libellé, valeur, précision, teinte et lien source. */
export interface OverviewKpi {
  key: 'progress' | 'late' | 'blocked' | 'next';
  label: string;
  value: string;
  hint: string;
  tone: 'validated' | 'at-risk' | 'blocking' | null;
  href: string;
  /** Valeur de jauge en pourcent (0–100) quand la carte en porte une. */
  gauge: number | null;
}

export interface OverviewKpiLabels {
  progress: string;
  progressHint: (done: number, total: number) => string;
  late: string;
  lateHint: (dueSoon: number) => string;
  blocked: string;
  blockedHint: (open: number) => string;
  next: string;
  nextHint: (itemsLeft: number) => string;
  noNext: string;
  daysLeft: (n: number) => string;
  atqlLate: string;
  atqlBlocked: string;
}

const searchHref = (project: string, atql: string) =>
  `/p/${encodeURIComponent(project)}/recherche?atql=${encodeURIComponent(atql)}`;

const projectSearchHref = (project: string) => `/p/${encodeURIComponent(project)}/recherche`;

/**
 * Les quatre cartes de chiffre clé de la maquette Main, construites depuis les KPI du projet (`GET …/kpis`) et les
 * versions (`GET …/roadmap`) : avancement, en retard, bloqués, prochaine version. Chaque carte mène à sa recherche source.
 */
export function kpiCardsOf(
  kpis: Kpis,
  releases: readonly ReleaseView[],
  project: string,
  nowMs: number,
  labels: OverviewKpiLabels,
): OverviewKpi[] {
  const p = kpis.progress;
  const next = nextReleaseOf(releases, nowMs);
  return [
    {
      key: 'progress',
      label: labels.progress,
      value: `${p.percent} %`,
      hint: labels.progressHint(p.done, p.total),
      tone: 'validated',
      href: projectSearchHref(project),
      gauge: p.percent,
    },
    {
      key: 'late',
      label: labels.late,
      value: `${kpis.late}`,
      hint: labels.lateHint(kpis.dueSoon),
      tone: kpis.late > 0 ? 'at-risk' : null,
      href: searchHref(project, labels.atqlLate),
      gauge: null,
    },
    {
      key: 'blocked',
      label: labels.blocked,
      value: `${kpis.blocked}`,
      hint: labels.blockedHint(kpis.open),
      tone: kpis.blocked > 0 ? 'blocking' : null,
      href: searchHref(project, labels.atqlBlocked),
      gauge: null,
    },
    next
      ? {
          key: 'next',
          label: labels.next,
          value: `${next.release.name} · ${labels.daysLeft(next.daysLeft)}`,
          hint: labels.nextHint(Math.max(0, next.release.items - next.release.doneItems)),
          tone: next.late ? 'at-risk' : null,
          href: `/p/${encodeURIComponent(project)}/planning?vue=versions`,
          gauge: null,
        }
      : {
          key: 'next',
          label: labels.next,
          value: '—',
          hint: labels.noNext,
          tone: null,
          href: `/p/${encodeURIComponent(project)}/planning?vue=versions`,
          gauge: null,
        },
  ];
}

// — « à traiter par moi » et jalons ————————————————————————————————————————————————————————————————

/** La requête ATQL des tickets ouverts assignés à la personne connectée, triés par échéance. */
export const MY_OPEN_QUERY = 'assignee = currentUser() AND category != done ORDER BY dueDate';

/** Lien de la recherche source des tickets « à traiter par moi ». */
export const myOpenHref = (project: string): string => searchHref(project, MY_OPEN_QUERY);

/** Un jalon à venir : une version non publiée, avec sa date de fin prévue. */
export interface Milestone {
  id: string;
  name: string;
  endsOn: string;
  state: string;
  itemsLeft: number;
}

/** Les jalons à venir (versions non publiées, de la plus proche à la plus lointaine), au plus `limit`. */
export function milestonesOf(releases: readonly ReleaseView[], limit = 4): Milestone[] {
  return releases
    .filter((r) => r.state !== 'released')
    .sort((a, b) => a.endsOn.localeCompare(b.endsOn))
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      name: r.name,
      endsOn: r.endsOn,
      state: r.state,
      itemsLeft: Math.max(0, r.items - r.doneItems),
    }));
}
