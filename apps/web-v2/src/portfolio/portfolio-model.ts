import { HEALTH_PILL, type HealthState } from '../dashboard/widget-model';
import {
  bandOf,
  parseRiskMatrix,
  type RiskMatrix,
  type RiskTopEntry,
} from '../reports/risques-model';

/**
 * Le modèle des écrans Portefeuilles et Portefeuille (`/portefeuilles`, `/portefeuilles/:clé`, L53-L54, phase I,
 * maquettes « Portefeuille » et « Planning » de `design/`) : fonctions pures, sans rendu ni appel d'API. Lectures :
 * `GET /v1/portfolios/summary` (la liste, avec la santé de chaque portefeuille), `GET /v1/portfolios/:clé`
 * (l'en-tête), `GET /v1/portfolios/:clé/health` (le tableau de santé : forcée, note, phase, prochaine revue,
 * risque maximal), `GET /v1/portfolios/:clé/trend` (l'instantané précédent, pour la flèche de tendance),
 * `GET /v1/portfolios/:clé/alerts` (le centre d'alertes), `GET /v1/portfolios/:clé/risks` (les risques
 * consolidés, dont les majeurs), `GET /v1/portfolios/:clé/roadmap` (la roadmap consolidée : phases, revues,
 * versions, réel contre baseline, L54), `GET /v1/portfolios/:clé/gates` (le tableau de passage des gates, L54)
 * et `GET /v1/portfolios/:clé/milestone-trend/:projet` (l'analyse de tendance des jalons, MTA, L54), puis en L55
 * les instantanés (`GET …/snapshots`, `…/snapshots/:id`, `…/snapshots/compare?a=…&b=`, `PUT …/snapshot-retention`)
 * et les revues (`GET …/reviews`, `GET …/reviews/:id` — le dossier imprimable, `POST …/reviews`, `PATCH …/reviews/:id`),
 * puis en L56 le suivi des actions (`GET …/actions`) et les décisions (`GET …/decisions[?project=&kind=]`,
 * `POST …/decisions`, `POST …/decisions/:id/apply`), puis en L57 les dépendances entre projets
 * (`GET …/dependencies`, `POST /v1/dependencies`, `DELETE /v1/dependencies/:id`, `POST …/dependencies/propagate`),
 * les objectifs (`GET …/objectives`, `POST /v1/objectives`, `POST …/objectives/:key/projects`), le scoring versionné
 * (`GET …/ranking[?version=]`, `POST …/scoring-model`, `POST …/scores`), les scénarios en lecture
 * (`GET …/scenarios`, `GET …/scenarios/:id/evaluate`) et la valeur acquise (`GET …/earned-value`) — les quatre
 * dernières derrière le module `ppm.demand`.
 * Les paliers de criticité sont ceux de l'ADR-0006 § 2.4 (rapport Risques, L50).
 */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const HEALTH_STATES: readonly string[] = ['ok', 'attention', 'critical'];
const healthOf = (v: unknown): HealthState =>
  typeof v === 'string' && HEALTH_STATES.includes(v) ? (v as HealthState) : 'ok';

// — Vues communes —————————————————————————————————————————————————————————————

/** `PortfolioView` : l'en-tête d'un portefeuille. */
export interface PortfolioView {
  key: string;
  name: string;
  description: string;
  owner: string | null;
  projects: number;
}

export function readPortfolioView(raw: unknown): PortfolioView | null {
  if (!isRecord(raw)) return null;
  const key = str(raw['key']);
  const name = str(raw['name']);
  if (key === null || name === null) return null;
  return {
    key,
    name,
    description: str(raw['description']) ?? '',
    owner: str(raw['owner']),
    projects: num(raw['projects']) ?? 0,
  };
}

/** Les totaux d'un portefeuille (`PortfolioSummary['totals']` et `PortfolioHealth['totals']`). */
export interface PortfolioTotals {
  projects: number;
  byHealth: Record<HealthState, number>;
  progress: number;
  open: number;
  late: number;
  blocked: number;
}

const readTotals = (raw: unknown): PortfolioTotals => {
  const t = isRecord(raw) ? raw : {};
  const byHealth = isRecord(t['byHealth']) ? t['byHealth'] : {};
  return {
    projects: num(t['projects']) ?? 0,
    byHealth: {
      ok: num(byHealth['ok']) ?? 0,
      attention: num(byHealth['attention']) ?? 0,
      critical: num(byHealth['critical']) ?? 0,
    },
    progress: num(t['progress']) ?? 0,
    open: num(t['open']) ?? 0,
    late: num(t['late']) ?? 0,
    blocked: num(t['blocked']) ?? 0,
  };
};

// — Liste `/portefeuilles` (`GET /v1/portfolios/summary`) —————————————————————

/** La synthèse d'un portefeuille pour la liste : l'en-tête et les totaux (santé, avancement, retards). */
export interface PortfolioSummary {
  portfolio: PortfolioView;
  totals: PortfolioTotals & { gaps: number };
}

/** Lit la réponse de `GET /v1/portfolios/summary` (un tableau) ; `null` si la forme est illisible. */
export function parsePortfolioSummaries(raw: unknown): PortfolioSummary[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PortfolioSummary[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const portfolio = readPortfolioView(item['portfolio']);
    if (portfolio === null) continue;
    const totals = readTotals(item['totals']);
    out.push({
      portfolio,
      totals: {
        ...totals,
        gaps: num(isRecord(item['totals']) ? item['totals']['gaps'] : null) ?? 0,
      },
    });
  }
  return out;
}

/** Lit la réponse de `GET /v1/portfolios/:clé` (une synthèse seule) ; `null` si illisible. */
export function parsePortfolioSummary(raw: unknown): PortfolioSummary | null {
  const list = parsePortfolioSummaries([raw]);
  return list === null ? null : (list[0] ?? null);
}

// — Tableau de santé (`GET /v1/portfolios/:clé/health`) ————————————————————————

/** La catégorie d'état du cycle de vie d'un projet. */
export type LifecycleCategory = string;

/** Une ligne du tableau de santé d'un portefeuille (`HealthRow`). */
export interface HealthRow {
  key: string;
  name: string;
  lifecycle: { key: string; name: string; category: LifecycleCategory };
  /** Santé affichée : forcée par le pilotage si `overridden`, sinon calculée. */
  health: HealthState;
  computedHealth: HealthState;
  overridden: boolean;
  declaredHealth: HealthState | null;
  gap: boolean;
  reasons: string[];
  /** La note qui accompagne une santé forcée (vide sinon). */
  note: string;
  plannedStart: string | null;
  plannedEnd: string | null;
  sponsor: string | null;
  phase: string | null;
  nextReview: string | null;
  progress: number;
  open: number;
  late: number;
  blocked: number;
  dueSoon: number;
  /** Criticité du risque ouvert le plus grave du projet, nulle sans risque noté. */
  maxRisk: number | null;
}

export interface HealthTable {
  portfolio: PortfolioView;
  rows: HealthRow[];
  totals: PortfolioTotals & { gaps: number };
  /** Projets exclus par le filtre d'état (clos, annulés, archivés). */
  hiddenByState: number;
}

/** Lit la réponse de `GET /v1/portfolios/:clé/health` ; `null` si la forme est illisible. */
export function parseHealthTable(raw: unknown): HealthTable | null {
  if (!isRecord(raw) || !Array.isArray(raw['rows'])) return null;
  const portfolio = readPortfolioView(raw['portfolio']);
  if (portfolio === null) return null;
  const rows: HealthRow[] = [];
  for (const r of raw['rows']) {
    if (!isRecord(r)) continue;
    const key = str(r['key']);
    const name = str(r['name']);
    if (key === null || name === null) continue;
    const lifecycle = isRecord(r['lifecycle']) ? r['lifecycle'] : {};
    const plannedStart = str(r['plannedStart']);
    const plannedEnd = str(r['plannedEnd']);
    const nextReview = str(r['nextReview']);
    rows.push({
      key,
      name,
      lifecycle: {
        key: str(lifecycle['key']) ?? '',
        name: str(lifecycle['name']) ?? '',
        category: str(lifecycle['category']) ?? 'active',
      },
      health: healthOf(r['health']),
      computedHealth: healthOf(r['computedHealth']),
      overridden: r['overridden'] === true,
      declaredHealth: (() => {
        const d = str(r['declaredHealth']);
        return d !== null && HEALTH_STATES.includes(d) ? (d as HealthState) : null;
      })(),
      gap: r['gap'] === true,
      reasons: Array.isArray(r['reasons'])
        ? r['reasons'].filter((x): x is string => typeof x === 'string')
        : [],
      note: str(r['note']) ?? '',
      plannedStart: plannedStart !== null && DAY.test(plannedStart) ? plannedStart : null,
      plannedEnd: plannedEnd !== null && DAY.test(plannedEnd) ? plannedEnd : null,
      sponsor: str(r['sponsor']),
      phase: str(r['phase']),
      nextReview: nextReview !== null && DAY.test(nextReview) ? nextReview : null,
      progress: num(r['progress']) ?? 0,
      open: num(r['open']) ?? 0,
      late: num(r['late']) ?? 0,
      blocked: num(r['blocked']) ?? 0,
      dueSoon: num(r['dueSoon']) ?? 0,
      maxRisk: num(r['maxRisk']),
    });
  }
  const t = isRecord(raw['totals']) ? raw['totals'] : {};
  return {
    portfolio,
    rows,
    totals: { ...readTotals(raw['totals']), gaps: num(t['gaps']) ?? 0 },
    hiddenByState: num(raw['hiddenByState']) ?? 0,
  };
}

// — Tendance (`GET /v1/portfolios/:clé/trend`) —————————————————————————————————

/** L'instantané précédent : sa date, sa sorte et la santé de chaque projet à ce moment-là. */
export interface PreviousSnapshot {
  id: string;
  takenAt: string;
  kind: string;
  healthByKey: Map<string, HealthState>;
}

export interface PortfolioTrend {
  previous: PreviousSnapshot | null;
}

/** Lit la réponse de `GET /v1/portfolios/:clé/trend` ; `null` si la forme est illisible. */
export function parseTrend(raw: unknown): PortfolioTrend | null {
  if (!isRecord(raw)) return null;
  const p = raw['previous'];
  if (p === null || p === undefined) return { previous: null };
  if (!isRecord(p) || !Array.isArray(p['lines'])) return null;
  const id = str(p['id']);
  const takenAt = str(p['takenAt']);
  if (id === null || takenAt === null) return null;
  const healthByKey = new Map<string, HealthState>();
  for (const line of p['lines']) {
    if (!isRecord(line)) continue;
    const key = str(line['key']);
    if (key !== null) healthByKey.set(key, healthOf(line['health']));
  }
  return { previous: { id, takenAt, kind: str(p['kind']) ?? 'manual', healthByKey } };
}

/** Le rang d'une santé pour la flèche de tendance : critique est le pire. */
export const HEALTH_RANK: Record<HealthState, number> = { ok: 0, attention: 1, critical: 2 };

/** La pastille sémantique d'une santé (comme les cartes du tableau de bord, L37). */
export const HEALTH_TONE = HEALTH_PILL;

/** La tendance d'une ligne : comparaison avec l'instantané précédent, `null` sans instantané. */
export function trendOf(
  row: Pick<HealthRow, 'key' | 'health'>,
  previous: PreviousSnapshot | null,
): { direction: 'up' | 'down' | 'stable'; was: HealthState } | null {
  if (!previous) return null;
  const was = previous.healthByKey.get(row.key);
  if (was === undefined) return null;
  if (was === row.health) return { direction: 'stable', was };
  return { direction: HEALTH_RANK[row.health] > HEALTH_RANK[was] ? 'down' : 'up', was };
}

// — Alertes (`GET /v1/portfolios/:clé/alerts`) —————————————————————————————————

export type AlertKind =
  | 'review_late'
  | 'critical_persistent'
  | 'budget_exceeded'
  | 'budget_overrun'
  | 'overload';

/** Une alerte du centre d'alertes, calculée à la lecture (`Alert`). */
export interface PortfolioAlert {
  kind: AlertKind;
  project: string | null;
  team: string | null;
  /** Depuis quand la cause existe (AAAA-MM-JJ), quand elle est connue. */
  since: string | null;
  /** Mesure de la cause (jours de retard, montant, taux de saturation). */
  value: number;
}

const ALERT_KINDS: readonly string[] = [
  'review_late',
  'critical_persistent',
  'budget_exceeded',
  'budget_overrun',
  'overload',
];

/** Lit la réponse de `GET /v1/portfolios/:clé/alerts` ; `null` si la forme est illisible. */
export function parseAlerts(raw: unknown): PortfolioAlert[] | null {
  if (!isRecord(raw) || !Array.isArray(raw['alerts'])) return null;
  const out: PortfolioAlert[] = [];
  for (const a of raw['alerts']) {
    if (!isRecord(a)) continue;
    const kind = str(a['kind']);
    if (kind === null || !ALERT_KINDS.includes(kind)) continue;
    const since = str(a['since']);
    out.push({
      kind: kind as AlertKind,
      project: str(a['project']),
      team: str(a['team']),
      since: since !== null && DAY.test(since) ? since : null,
      value: num(a['value']) ?? 0,
    });
  }
  return out;
}

// — Risques majeurs (`GET /v1/portfolios/:clé/risks`) —————————————————————————

export type { RiskMatrix, RiskTopEntry };

/** Lit la matrice des risques consolidés du portefeuille (même forme que celle du projet, L50). */
export const parsePortfolioRisks = parseRiskMatrix;

/** Un risque est « majeur » à partir du palier « élevé » (criticité 10, ADR-0006 § 2.4). */
export const isMajor = (entry: RiskTopEntry): boolean => {
  const band = bandOf(entry.criticality);
  return band === 'high' || band === 'critical';
};

/** Les risques majeurs du portefeuille : le `top` de la matrice, filtré au palier élevé ou critique. */
export function majorRisksOf(matrix: RiskMatrix): RiskTopEntry[] {
  return matrix.top.filter(isMajor);
}

/** Le nombre de risques majeurs par projet, compté sur le `top` rendu par l'API (les dix plus critiques). */
export function majorsByProjectOf(matrix: RiskMatrix): Map<string, number> {
  const out = new Map<string, number>();
  for (const entry of majorRisksOf(matrix))
    out.set(entry.project, (out.get(entry.project) ?? 0) + 1);
  return out;
}

// — Roadmap consolidée (`GET /v1/portfolios/:clé/roadmap`, L54) —————————————————

/** Les décisions possibles d'une gate (mêmes valeurs que l'API, `PhaseDecision`). */
export const PHASE_DECISIONS = ['go', 'go_with_reserves', 'no_go'] as const;
export type PhaseDecision = (typeof PHASE_DECISIONS)[number];

const decisionOf = (v: unknown): PhaseDecision | null =>
  typeof v === 'string' && (PHASE_DECISIONS as readonly string[]).includes(v)
    ? (v as PhaseDecision)
    : null;

/** Une date AAAA-MM-JJ lisible, sinon `null`. */
const dayOf = (v: unknown): string | null => {
  const s = str(v);
  return s !== null && DAY.test(s) ? s : null;
};

/** Une phase du gabarit d'un projet, telle que la rend la roadmap consolidée. */
export interface RoadmapPhase {
  key: string;
  name: string;
  review: string;
  offTemplate: boolean;
  current: boolean;
  plannedStart: string | null;
  plannedEnd: string | null;
  reviewPlannedOn: string | null;
  reviewHeldOn: string | null;
  decision: PhaseDecision | null;
  /** Phase sans aucune date prévue. */
  undated: boolean;
  /** Revue tenue après sa date prévue. */
  heldLate: boolean;
}

/** Une version (release) d'un projet de la roadmap. */
export interface RoadmapRelease {
  name: string;
  startsOn: string | null;
  endsOn: string | null;
  state: 'planned' | 'released';
}

/** Un projet de la roadmap consolidée : dates, phases et revues, versions, et réel contre baseline. */
export interface RoadmapProject {
  key: string;
  name: string;
  lifecycle: { key: string; name: string; category: string };
  plannedStart: string | null;
  plannedEnd: string | null;
  /** Fin du planning détaillé (fin la plus tardive des tâches planifiées) : le réel. */
  calculatedEnd: string | null;
  /** Baseline (la plus récente, ou celle demandée) : sa fin la plus tardive et l'écart en jours ouvrés. */
  baseline: { name: string; end: string; gapDays: number | null } | null;
  phases: RoadmapPhase[];
  releases: RoadmapRelease[];
  /** Projet sans aucune date : couloir « non planifié » en fin de liste. */
  unscheduled: boolean;
}

/** La réponse de `GET /v1/portfolios/:clé/roadmap`. */
export interface PortfolioRoadmap {
  portfolio: { key: string; name: string };
  projects: RoadmapProject[];
  /** Noms de baseline proposés (union de ceux des projets visibles). */
  baselines: string[];
  /** Projets clos, annulés ou archivés exclus (sauf `includeClosed`). */
  hiddenByState: number;
}

/** Lit la réponse de `GET /v1/portfolios/:clé/roadmap[?includeClosed=1][&baseline=…]` ; `null` si illisible. */
export function parseRoadmap(raw: unknown): PortfolioRoadmap | null {
  if (!isRecord(raw) || !Array.isArray(raw['projects'])) return null;
  const projects: RoadmapProject[] = [];
  for (const p of raw['projects']) {
    if (!isRecord(p)) continue;
    const key = str(p['key']);
    const name = str(p['name']);
    if (key === null || name === null) continue;
    const lifecycle = isRecord(p['lifecycle']) ? p['lifecycle'] : {};
    const baselineRaw = isRecord(p['baseline']) ? p['baseline'] : null;
    const bEnd = baselineRaw === null ? null : dayOf(baselineRaw['end']);
    projects.push({
      key,
      name,
      lifecycle: {
        key: str(lifecycle['key']) ?? '',
        name: str(lifecycle['name']) ?? '',
        category: str(lifecycle['category']) ?? 'active',
      },
      plannedStart: dayOf(p['plannedStart']),
      plannedEnd: dayOf(p['plannedEnd']),
      calculatedEnd: dayOf(p['calculatedEnd']),
      baseline:
        baselineRaw !== null && str(baselineRaw['name']) !== null && bEnd !== null
          ? { name: str(baselineRaw['name'])!, end: bEnd, gapDays: num(baselineRaw['gapDays']) }
          : null,
      phases: Array.isArray(p['phases'])
        ? p['phases'].filter(isRecord).map((ph) => ({
            key: str(ph['key']) ?? '',
            name: str(ph['name']) ?? '',
            review: str(ph['review']) ?? '',
            offTemplate: ph['offTemplate'] === true,
            current: ph['current'] === true,
            plannedStart: dayOf(ph['plannedStart']),
            plannedEnd: dayOf(ph['plannedEnd']),
            reviewPlannedOn: dayOf(ph['reviewPlannedOn']),
            reviewHeldOn: dayOf(ph['reviewHeldOn']),
            decision: decisionOf(ph['decision']),
            undated: ph['undated'] === true,
            heldLate: ph['heldLate'] === true,
          }))
        : [],
      releases: Array.isArray(p['releases'])
        ? p['releases'].filter(isRecord).map((r) => ({
            name: str(r['name']) ?? '',
            startsOn: dayOf(r['startsOn']),
            endsOn: dayOf(r['endsOn']),
            state: r['state'] === 'released' ? 'released' : 'planned',
          }))
        : [],
      unscheduled: p['unscheduled'] === true,
    });
  }
  const portfolio = isRecord(raw['portfolio']) ? raw['portfolio'] : {};
  return {
    portfolio: { key: str(portfolio['key']) ?? '', name: str(portfolio['name']) ?? '' },
    projects,
    baselines: Array.isArray(raw['baselines'])
      ? raw['baselines'].filter((b): b is string => typeof b === 'string')
      : [],
    hiddenByState: num(raw['hiddenByState']) ?? 0,
  };
}

/** Un jalon consolidé de la roadmap : une revue de phase ou une version, prévue et réalisée. */
export interface RoadmapMilestone {
  project: string;
  kind: 'review' | 'release';
  label: string;
  planned: string | null;
  actual: string | null;
  late: boolean;
}

/** Tous les jalons des projets de la roadmap (revues des phases au gabarit, versions), triés par date prévue. */
export function roadmapMilestonesOf(projects: readonly RoadmapProject[]): RoadmapMilestone[] {
  const all: RoadmapMilestone[] = [];
  for (const p of projects) {
    for (const ph of p.phases)
      if (!ph.offTemplate && (ph.reviewPlannedOn !== null || ph.reviewHeldOn !== null))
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
        planned: r.endsOn,
        actual: r.state === 'released' ? r.endsOn : null,
        late: false,
      });
  }
  return all.sort((a, b) =>
    (a.planned ?? a.actual ?? '').localeCompare(b.planned ?? b.actual ?? ''),
  );
}

// — Paramètres d'adresse de la roadmap (L54) —————————————————————————————————

/** Les vues de la section Roadmap, dans l'adresse (`?vue=`) : la frise, le tableau des projets, la liste des jalons. */
export const ROADMAP_VIEWS = ['frise', 'projets', 'jalons'] as const;
export type RoadmapVue = (typeof ROADMAP_VIEWS)[number];
export const ROADMAP_DEFAULT_VUE: RoadmapVue = 'frise';

/** Lit un paramètre de l'adresse ; `null` s'il est absent ou vide. */
export function paramOf(search: string, name: string): string | null {
  const value = new URLSearchParams(search).get(name);
  return value !== null && value !== '' ? value : null;
}

/** L'adresse avec le paramètre `name` posé à `value` (les autres paramètres sont conservés) ; `null` le retire. */
export function withParam(search: string, name: string, value: string | null): string {
  const params = new URLSearchParams(search);
  if (value === null) params.delete(name);
  else params.set(name, value);
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** La vue de la roadmap lue dans l'adresse (`?vue=`) ; toute valeur illisible retombe sur la frise. */
export function roadmapVueOf(search: string): RoadmapVue {
  const value = paramOf(search, 'vue');
  return (ROADMAP_VIEWS as readonly string[]).includes(value ?? '')
    ? (value as RoadmapVue)
    : ROADMAP_DEFAULT_VUE;
}

/** La requête de lecture de la roadmap déduite de l'adresse : `?clos=1` → `includeClosed=1`, `?baseline=…` → `baseline=…`. */
export function roadmapQueryOf(search: string): string {
  const params = new URLSearchParams();
  if (paramOf(search, 'clos') === '1') params.set('includeClosed', '1');
  const baseline = paramOf(search, 'baseline');
  if (baseline !== null) params.set('baseline', baseline);
  const text = params.toString();
  return text ? `?${text}` : '';
}

// — Géométrie de la frise (SVG maison, D-43) —————————————————————————————————

const DAY_MS = 86_400_000;

/** Le numéro de jour (UTC) d'une date AAAA-MM-JJ. */
export const dayNumOf = (iso: string): number =>
  Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);

/** Le numéro de jour d'aujourd'hui (UTC). */
export const dayNumOfToday = (today: Date): number =>
  Math.floor(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) / DAY_MS);

/** L'échelle horizontale de la frise : domaine des jours (dates des projets, aujourd'hui, ± 14 j), pixels par jour. */
export interface FriseScale {
  min: number;
  max: number;
  width: number;
  labelW: number;
  pad: number;
  xOf: (iso: string) => number;
  xOfDay: (day: number) => number;
  todayX: number;
  /** Débuts de mois (numéros de jour) dans le domaine, pour les graduations. */
  months: number[];
}

/** L'échelle de la frise : `labelW` pixels réservés aux libellés de couloir, le reste pour la timeline. */
export function friseScaleOf(
  projects: readonly RoadmapProject[],
  today: Date,
  width = 960,
  labelW = 150,
  pad = 14,
): FriseScale {
  const days: number[] = [dayNumOfToday(today)];
  for (const p of projects) {
    for (const d of [p.plannedStart, p.plannedEnd, p.calculatedEnd, p.baseline?.end ?? null])
      if (d !== null) days.push(dayNumOf(d));
    for (const ph of p.phases)
      for (const d of [ph.plannedStart, ph.plannedEnd, ph.reviewPlannedOn, ph.reviewHeldOn])
        if (d !== null) days.push(dayNumOf(d));
    for (const r of p.releases)
      for (const d of [r.startsOn, r.endsOn]) if (d !== null) days.push(dayNumOf(d));
  }
  const todayN = dayNumOfToday(today);
  const min = Math.min(...days) - 14;
  const max = Math.max(...days) + 14;
  const span = Math.max(1, max - min);
  const plotW = Math.max(1, width - labelW - pad * 2);
  const xOfDay = (day: number) => labelW + pad + ((day - min) / span) * plotW;
  const months: number[] = [];
  for (let d = new Date(Date.UTC(1970, 0, 1) + min * DAY_MS); d.getTime() <= (max + 1) * DAY_MS; ) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const n = Math.floor(m.getTime() / DAY_MS);
    if (n >= min && n <= max) months.push(n);
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  }
  return {
    min,
    max,
    width,
    labelW,
    pad,
    xOf: (iso) => xOfDay(dayNumOf(iso)),
    xOfDay,
    todayX: xOfDay(todayN),
    months,
  };
}

// — Gates (`GET /v1/portfolios/:clé/gates`, L54) ——————————————————————————————

/** Une ligne du tableau de passage : la gate en cours d'un projet à gabarit, sa revue et l'état de ses critères. */
export interface GateRow {
  project: string;
  name: string;
  phase: string;
  phaseName: string;
  review: string;
  reviewPlannedOn: string | null;
  reviewHeldOn: string | null;
  decision: PhaseDecision | null;
  canAdvance: boolean;
  criteria: { total: number; met: number; manualPending: number; automaticRemaining: number };
}

/** La réponse de `GET /v1/portfolios/:clé/gates`. */
export interface PortfolioGates {
  rows: GateRow[];
}

/** Lit la réponse de `GET /v1/portfolios/:clé/gates` ; `null` si illisible. */
export function parseGates(raw: unknown): PortfolioGates | null {
  if (!isRecord(raw) || !Array.isArray(raw['rows'])) return null;
  const rows: GateRow[] = [];
  for (const r of raw['rows']) {
    if (!isRecord(r)) continue;
    const project = str(r['project']);
    if (project === null) continue;
    const c = isRecord(r['criteria']) ? r['criteria'] : {};
    rows.push({
      project,
      name: str(r['name']) ?? '',
      phase: str(r['phase']) ?? '',
      phaseName: str(r['phaseName']) ?? '',
      review: str(r['review']) ?? '',
      reviewPlannedOn: dayOf(r['reviewPlannedOn']),
      reviewHeldOn: dayOf(r['reviewHeldOn']),
      decision: decisionOf(r['decision']),
      canAdvance: r['canAdvance'] === true,
      criteria: {
        total: num(c['total']) ?? 0,
        met: num(c['met']) ?? 0,
        manualPending: num(c['manualPending']) ?? 0,
        automaticRemaining: num(c['automaticRemaining']) ?? 0,
      },
    });
  }
  return { rows };
}

// — MTA : tendance des jalons (`GET /v1/portfolios/:clé/milestone-trend/:projet`, L54) —

/** Un point de la courbe MTA : à la date du relevé `at`, la date prévue valait `planned`. */
export interface MilestonePoint {
  at: string;
  planned: string;
}

/** Une série MTA : une phase et un champ (`planned_end` « fin prévue », `review_planned_on` « revue prévue »). */
export interface MilestoneSeries {
  phase: string;
  field: 'planned_end' | 'review_planned_on';
  points: MilestonePoint[];
}

/** La réponse de `GET /v1/portfolios/:clé/milestone-trend/:projet`. */
export interface MilestoneTrend {
  series: MilestoneSeries[];
}

/** Lit la réponse de `GET /v1/portfolios/:clé/milestone-trend/:projet` ; `null` si illisible. */
export function parseMilestoneTrend(raw: unknown): MilestoneTrend | null {
  if (!isRecord(raw) || !Array.isArray(raw['series'])) return null;
  const series: MilestoneSeries[] = [];
  for (const s of raw['series']) {
    if (!isRecord(s)) continue;
    const phase = str(s['phase']);
    const field = s['field'];
    if (phase === null || (field !== 'planned_end' && field !== 'review_planned_on')) continue;
    const points: MilestonePoint[] = [];
    if (Array.isArray(s['points']))
      for (const p of s['points']) {
        if (!isRecord(p)) continue;
        const at = dayOf(p['at']);
        const planned = dayOf(p['planned']);
        if (at !== null && planned !== null) points.push({ at, planned });
      }
    points.sort((a, b) => a.at.localeCompare(b.at));
    series.push({ phase, field, points });
  }
  return { series };
}

/** Le glissement total d'une série MTA en jours : écart entre la dernière et la première date prévue relevées. */
export function slipDaysOf(series: MilestoneSeries): number | null {
  if (series.points.length === 0) return null;
  const first = series.points[0]!;
  const last = series.points[series.points.length - 1]!;
  return dayNumOf(last.planned) - dayNumOf(first.planned);
}

/** La géométrie du graphe MTA (SVG maison, D-43) : x = date du relevé, y = date prévue, une ligne par série. */
export interface MtaGeometry {
  width: number;
  height: number;
  pad: number;
  xOfDay: (day: number) => number;
  yOfDay: (day: number) => number;
  /** Débuts de mois (numéros de jour) sur l'axe des relevés. */
  xTicks: number[];
  /** Quatre graduations de l'axe des dates prévues (numéros de jour). */
  yTicks: number[];
  lines: {
    series: MilestoneSeries;
    points: { x: number; y: number; at: string; planned: string }[];
  }[];
}

/** La géométrie du graphe MTA ; `null` sans aucun point. Le domaine est élargi de ± 7 j quand il est plat. */
export function mtaGeometryOf(
  series: readonly MilestoneSeries[],
  width = 640,
  height = 260,
  pad = 44,
): MtaGeometry | null {
  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return null;
  const xs = all.map((p) => dayNumOf(p.at));
  const ys = all.map((p) => dayNumOf(p.planned));
  let xMin = Math.min(...xs);
  let xMax = Math.max(...xs);
  let yMin = Math.min(...ys);
  let yMax = Math.max(...ys);
  if (xMax - xMin < 14) {
    xMin -= 7;
    xMax += 7;
  }
  if (yMax - yMin < 14) {
    yMin -= 7;
    yMax += 7;
  }
  const plotW = Math.max(1, width - pad * 2);
  const plotH = Math.max(1, height - pad * 2);
  const xOfDay = (d: number) => pad + ((d - xMin) / Math.max(1, xMax - xMin)) * plotW;
  const yOfDay = (d: number) => pad + plotH - ((d - yMin) / Math.max(1, yMax - yMin)) * plotH;
  const xTicks: number[] = [];
  for (
    let d = new Date(Date.UTC(1970, 0, 1) + xMin * DAY_MS);
    d.getTime() <= (xMax + 1) * DAY_MS;

  ) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const n = Math.floor(m.getTime() / DAY_MS);
    if (n >= xMin && n <= xMax) xTicks.push(n);
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  }
  const yTicks = [0, 1, 2, 3].map((i) => yMin + Math.round(((yMax - yMin) * i) / 3));
  const lines = series
    .filter((s) => s.points.length > 0)
    .map((s) => ({
      series: s,
      points: s.points.map((p) => ({
        x: xOfDay(dayNumOf(p.at)),
        y: yOfDay(dayNumOf(p.planned)),
        at: p.at,
        planned: p.planned,
      })),
    }));
  return { width, height, pad, xOfDay, yOfDay, xTicks, yTicks, lines };
}

// — Filtres et sections ———————————————————————————————————————————————————————

/** Le filtre « santé » de l'adresse (`?sante=`) : `risque` pour les projets ni « ok » ; toute autre valeur retombe sur « tous ». */
export type HealthFilter = 'all' | 'atRisk';

/** Lit le filtre de l'adresse ; une valeur illisible vaut « tous ». */
export function filterOf(search: string): HealthFilter {
  return new URLSearchParams(search).get('sante') === 'risque' ? 'atRisk' : 'all';
}

/** Les lignes affichées sous le filtre courant. */
export function rowsOf(rows: readonly HealthRow[], filter: HealthFilter): HealthRow[] {
  return filter === 'atRisk' ? rows.filter((r) => r.health !== 'ok') : [...rows];
}

/**
 * Les sections de la page Portefeuille, liste fermée de `urls.md` (« Portefeuille ») : `sante` est la racine
 * (`/portefeuilles/:clé`), les autres sont des segments. Livrées : `sante` (L53), `roadmap`, `jalons` et `gates`
 * (L54), `instantanes` et `revues` (L55), `risques`, `actions`, `alertes` et `decisions` (L56), `dependances`,
 * `objectifs`, `scoring`, `scenarios` et `valeur-acquise` (L57), `demandes` (L58).
 */
export const PORTFOLIO_SECTIONS = [
  'sante',
  'roadmap',
  'jalons',
  'gates',
  'risques',
  'actions',
  'alertes',
  'decisions',
  'instantanes',
  'revues',
  'dependances',
  'objectifs',
  'scoring',
  'scenarios',
  'valeur-acquise',
  'demandes',
] as const;

export type PortfolioSection = (typeof PORTFOLIO_SECTIONS)[number];

/** La section d'une adresse de portefeuille : racine → `sante`, segment connu → lui-même, sinon `null` (page introuvable). */
export function sectionOf(pathname: string, key: string): PortfolioSection | null {
  const rest = pathname.replace(/^\/portefeuilles\//, '');
  const segments = rest.split('/').filter(Boolean).map(decodeURIComponent);
  if (segments[0] !== key) return null;
  const second = segments[1];
  if (second === undefined) return 'sante';
  if (second === 'revues') return segments.length <= 3 ? 'revues' : null;
  return (PORTFOLIO_SECTIONS as readonly string[]).includes(second)
    ? (second as PortfolioSection)
    : null;
}

/**
 * L'identifiant de la revue d'une adresse `/portefeuilles/:clé/revues/:id` (le dossier imprimable, L55) ;
 * `null` sur la liste des revues (`/portefeuilles/:clé/revues`) et hors de cette adresse.
 */
export function reviewIdOf(pathname: string, key: string): string | null {
  const rest = pathname.replace(/^\/portefeuilles\//, '');
  const segments = rest.split('/').filter(Boolean).map(decodeURIComponent);
  if (segments[0] !== key || segments[1] !== 'revues' || segments.length !== 3) return null;
  return segments[2] ?? null;
}

// — Instantanés (`GET /v1/portfolios/:clé/snapshots`, L55) ————————————————————

/** Les sortes d'instantané de l'API (`SnapshotKind`). */
export const SNAPSHOT_KINDS = ['weekly', 'monthly', 'review', 'manual'] as const;
export type SnapshotKind = (typeof SNAPSHOT_KINDS)[number];

const kindOf = (v: unknown): SnapshotKind =>
  typeof v === 'string' && (SNAPSHOT_KINDS as readonly string[]).includes(v)
    ? (v as SnapshotKind)
    : 'manual';

/** Un instantané de portefeuille (`SnapshotView`) : la liste en est rendue du plus récent au plus ancien. */
export interface SnapshotView {
  id: string;
  kind: SnapshotKind;
  /** Période ISO de l'instantané périodique (« 2026-W47 », « 2026-11 »), nulle sinon. */
  period: string | null;
  label: string;
  /** Instant de la prise (ISO 8601). */
  takenAt: string;
  takenBy: string;
  projects: number;
}

const readSnapshotView = (raw: Record<string, unknown>): SnapshotView | null => {
  const id = str(raw['id']);
  if (id === null) return null;
  return {
    id,
    kind: kindOf(raw['kind']),
    period: str(raw['period']),
    label: str(raw['label']) ?? '',
    takenAt: str(raw['takenAt']) ?? '',
    takenBy: str(raw['takenBy']) ?? '',
    projects: num(raw['projects']) ?? 0,
  };
};

/** Lit la réponse de `GET /v1/portfolios/:clé/snapshots` (un tableau) ; `null` si la forme est illisible. */
export function parseSnapshots(raw: unknown): SnapshotView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: SnapshotView[] = [];
  for (const s of raw) {
    if (!isRecord(s)) continue;
    const view = readSnapshotView(s);
    if (view !== null) out.push(view);
  }
  return out;
}

/** Une ligne figée d'un instantané (`SnapshotMetrics`) : le sous-ensemble de la ligne de santé. */
export interface SnapshotLine {
  key: string;
  name: string;
  lifecycle: string;
  health: HealthState;
  computedHealth: HealthState;
  overridden: boolean;
  declaredHealth: HealthState | null;
  gap: boolean;
  phase: string | null;
  plannedEnd: string | null;
  nextReview: string | null;
  progress: number;
  open: number;
  late: number;
  blocked: number;
  maxRisk: number | null;
}

/** Les totaux d'un instantané, recalculés par l'API sur les lignes visibles du lecteur. */
export interface SnapshotTotals {
  projects: number;
  byHealth: Record<HealthState, number>;
  late: number;
  blocked: number;
  open: number;
  progress: number;
}

/** Le détail d'un instantané (`SnapshotDetail`) : la vue plus ses lignes figées et ses totaux. */
export interface SnapshotDetail extends SnapshotView {
  lines: SnapshotLine[];
  totals: SnapshotTotals;
}

const healthOrNull = (v: unknown): HealthState | null => {
  const s = str(v);
  return s !== null && HEALTH_STATES.includes(s) ? (s as HealthState) : null;
};

const readSnapshotLine = (raw: Record<string, unknown>): SnapshotLine | null => {
  const key = str(raw['key']);
  if (key === null) return null;
  return {
    key,
    name: str(raw['name']) ?? '',
    lifecycle: str(raw['lifecycle']) ?? '',
    health: healthOf(raw['health']),
    computedHealth: healthOf(raw['computedHealth']),
    overridden: raw['overridden'] === true,
    declaredHealth: healthOrNull(raw['declaredHealth']),
    gap: raw['gap'] === true,
    phase: str(raw['phase']),
    plannedEnd: dayOf(raw['plannedEnd']),
    nextReview: dayOf(raw['nextReview']),
    progress: num(raw['progress']) ?? 0,
    open: num(raw['open']) ?? 0,
    late: num(raw['late']) ?? 0,
    blocked: num(raw['blocked']) ?? 0,
    maxRisk: num(raw['maxRisk']),
  };
};

const readSnapshotTotals = (raw: unknown): SnapshotTotals => {
  const t = isRecord(raw) ? raw : {};
  const byHealth = isRecord(t['byHealth']) ? t['byHealth'] : {};
  return {
    projects: num(t['projects']) ?? 0,
    byHealth: {
      ok: num(byHealth['ok']) ?? 0,
      attention: num(byHealth['attention']) ?? 0,
      critical: num(byHealth['critical']) ?? 0,
    },
    late: num(t['late']) ?? 0,
    blocked: num(t['blocked']) ?? 0,
    open: num(t['open']) ?? 0,
    progress: num(t['progress']) ?? 0,
  };
};

/** Lit la réponse de `GET /v1/portfolios/:clé/snapshots/:id` ; `null` si la forme est illisible. */
export function parseSnapshotDetail(raw: unknown): SnapshotDetail | null {
  if (!isRecord(raw)) return null;
  const view = readSnapshotView(raw);
  if (view === null || !Array.isArray(raw['lines'])) return null;
  const lines: SnapshotLine[] = [];
  for (const l of raw['lines']) {
    if (!isRecord(l)) continue;
    const line = readSnapshotLine(l);
    if (line !== null) lines.push(line);
  }
  return { ...view, lines, totals: readSnapshotTotals(raw['totals']) };
}

// — Comparaison de deux instantanés (`GET …/snapshots/compare?a=…&b=…`, L55) —————

/** Un écart par projet entre deux instantanés (`SnapshotChange`) : `from` est le plus ancien des deux. */
export interface SnapshotChange {
  key: string;
  name: string;
  change: 'added' | 'removed' | 'changed' | 'same';
  health: { from: HealthState | null; to: HealthState | null };
  phase: { from: string | null; to: string | null };
  plannedEnd: { from: string | null; to: string | null };
  late: { from: number | null; to: number | null };
  progress: { from: number | null; to: number | null };
}

export interface SnapshotComparison {
  from: SnapshotView;
  to: SnapshotView;
  changes: SnapshotChange[];
}

const pairOf = (raw: unknown): { from: HealthState | null; to: HealthState | null } => {
  const p = isRecord(raw) ? raw : {};
  return { from: healthOrNull(p['from']), to: healthOrNull(p['to']) };
};

const strPairOf = (raw: unknown): { from: string | null; to: string | null } => {
  const p = isRecord(raw) ? raw : {};
  return { from: str(p['from']), to: str(p['to']) };
};

const dayPairOf = (raw: unknown): { from: string | null; to: string | null } => {
  const p = isRecord(raw) ? raw : {};
  return { from: dayOf(p['from']), to: dayOf(p['to']) };
};

const numPairOf = (raw: unknown): { from: number | null; to: number | null } => {
  const p = isRecord(raw) ? raw : {};
  return { from: num(p['from']), to: num(p['to']) };
};

/** Lit la réponse de `GET /v1/portfolios/:clé/snapshots/compare?a=…&b=…` ; `null` si illisible. */
export function parseSnapshotCompare(raw: unknown): SnapshotComparison | null {
  if (!isRecord(raw)) return null;
  const from = isRecord(raw['from']) ? readSnapshotView(raw['from']) : null;
  const to = isRecord(raw['to']) ? readSnapshotView(raw['to']) : null;
  if (from === null || to === null || !Array.isArray(raw['changes'])) return null;
  const changes: SnapshotChange[] = [];
  for (const c of raw['changes']) {
    if (!isRecord(c)) continue;
    const key = str(c['key']);
    if (key === null) continue;
    const change = str(c['change']);
    changes.push({
      key,
      name: str(c['name']) ?? '',
      change:
        change !== null && ['added', 'removed', 'changed', 'same'].includes(change)
          ? (change as SnapshotChange['change'])
          : 'same',
      health: pairOf(c['health']),
      phase: strPairOf(c['phase']),
      plannedEnd: dayPairOf(c['plannedEnd']),
      late: numPairOf(c['late']),
      progress: numPairOf(c['progress']),
    });
  }
  return { from, to, changes };
}

/** Les écarts à rendre : tout sauf les projets inchangés (`same`). */
export function visibleChangesOf(changes: readonly SnapshotChange[]): SnapshotChange[] {
  return changes.filter((c) => c.change !== 'same');
}

// — Paramètres d'adresse des instantanés (L55) ————————————————————————————————

/** L'instantané ouvert dans l'adresse (`?id=`) : lu par `GET …/snapshots/:id`. */
export const snapshotIdOf = (search: string): string | null => paramOf(search, 'id');

/**
 * La requête de comparaison déduite de l'adresse : `?a=…&b=…` posés et distincts → `?a=…&b=…` pour
 * `GET …/snapshots/compare` ; sinon `null` (pas de lecture).
 */
export function compareQueryOf(search: string): string | null {
  const a = paramOf(search, 'a');
  const b = paramOf(search, 'b');
  if (a === null || b === null || a === b) return null;
  const params = new URLSearchParams();
  params.set('a', a);
  params.set('b', b);
  return `?${params.toString()}`;
}

// — Corps des écritures d'instantanés (L55) ——————————————————————————————————

/** `POST /v1/portfolios/:clé/snapshots` : un instantané manuel, avec un libellé facultatif (200 caractères). */
export interface SnapshotTakeBody {
  kind: 'manual';
  label?: string;
}

export function snapshotTakeBodyOf(label: string): SnapshotTakeBody {
  const trimmed = label.trim();
  return trimmed !== '' ? { kind: 'manual', label: trimmed.slice(0, 200) } : { kind: 'manual' };
}

/** `PUT /v1/portfolios/:clé/snapshot-retention` : durées de rétention du portefeuille (null : réglage de l'organisation). */
export interface RetentionBody {
  weeks: number | null;
  reviewMonths: number | null;
}

/** Valide le corps de rétention (mêmes bornes que l'API : semaines 1-520, mois de revue 1-600) ; `null` si invalide. */
export function retentionBodyOf(
  weeks: number | null,
  reviewMonths: number | null,
): RetentionBody | null {
  if (weeks !== null && (!Number.isInteger(weeks) || weeks < 1 || weeks > 520)) return null;
  if (
    reviewMonths !== null &&
    (!Number.isInteger(reviewMonths) || reviewMonths < 1 || reviewMonths > 600)
  )
    return null;
  return { weeks, reviewMonths };
}

/** `GET /v1/ppm-settings` : les durées de rétention de l'organisation, pour préremplir le réglage du portefeuille. */
export interface PpmRetention {
  weeks: number | null;
  reviewMonths: number | null;
}

export function readPpmRetention(raw: unknown): PpmRetention | null {
  if (!isRecord(raw)) return null;
  const weeks = raw['snapshotWeeklyRetentionWeeks'];
  if (typeof weeks !== 'number' || !Number.isFinite(weeks)) return null;
  const months = raw['snapshotReviewRetentionMonths'];
  return {
    weeks,
    reviewMonths: typeof months === 'number' && Number.isFinite(months) ? months : null,
  };
}

// — Revues (`GET /v1/portfolios/:clé/reviews`, L55) ————————————————————————————

/** Les états d'une revue (`draft` « brouillon », `held` « tenue »). */
export const REVIEW_STATES = ['draft', 'held'] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

/** Une revue de portefeuille (`ReviewView`) : elle fige l'instantané `snapshotId` à sa création. */
export interface ReviewView {
  id: string;
  /** Date de tenue (AAAA-MM-JJ). */
  heldOn: string;
  state: ReviewState;
  summary: string;
  snapshotId: string;
  createdBy: string;
  /** Instant de création (ISO 8601). */
  createdAt: string;
}

const readReviewView = (raw: Record<string, unknown>): ReviewView | null => {
  const id = str(raw['id']);
  if (id === null) return null;
  const state = str(raw['state']);
  return {
    id,
    heldOn: dayOf(raw['heldOn']) ?? '',
    state:
      state !== null && (REVIEW_STATES as readonly string[]).includes(state)
        ? (state as ReviewState)
        : 'draft',
    summary: str(raw['summary']) ?? '',
    snapshotId: str(raw['snapshotId']) ?? '',
    createdBy: str(raw['createdBy']) ?? '',
    createdAt: str(raw['createdAt']) ?? '',
  };
};

/** Lit la réponse de `GET /v1/portfolios/:clé/reviews` (un tableau, de la plus récente à la plus ancienne). */
export function parseReviews(raw: unknown): ReviewView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ReviewView[] = [];
  for (const r of raw) {
    if (!isRecord(r)) continue;
    const view = readReviewView(r);
    if (view !== null) out.push(view);
  }
  return out;
}

/** Le dossier d'une revue (`ReviewDossier`) : la revue, le portefeuille et l'instantané figé (jamais les données du jour). */
export interface ReviewDossier {
  review: ReviewView;
  portfolio: { key: string; name: string };
  snapshot: SnapshotDetail;
}

/** Lit la réponse de `GET /v1/portfolios/:clé/reviews/:id` ; `null` si la forme est illisible. */
export function parseReviewDossier(raw: unknown): ReviewDossier | null {
  if (!isRecord(raw)) return null;
  const review = isRecord(raw['review']) ? readReviewView(raw['review']) : null;
  const portfolio = isRecord(raw['portfolio']) ? raw['portfolio'] : null;
  const snapshot = parseSnapshotDetail(raw['snapshot']);
  if (review === null || portfolio === null || snapshot === null) return null;
  const key = str(portfolio['key']);
  const name = str(portfolio['name']);
  if (key === null || name === null) return null;
  return { review, portfolio: { key, name }, snapshot };
}

// — Corps des écritures de revues (L55) ————————————————————————————————————————

/** `POST /v1/portfolios/:clé/reviews` : date de tenue requise (AAAA-MM-JJ valide), compte rendu facultatif (4000 caractères). */
export interface ReviewCreateBody {
  heldOn: string;
  summary?: string;
}

/** Valide le corps de création d'une revue ; `null` si la date est illisible (même règle que l'API : `AAAA-MM-JJ` réelle). */
export function reviewCreateBodyOf(heldOn: string, summary: string): ReviewCreateBody | null {
  if (!DAY.test(heldOn)) return null;
  const parsed = new Date(`${heldOn}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(heldOn)) return null;
  const trimmed = summary.trim();
  return trimmed !== '' ? { heldOn, summary: trimmed.slice(0, 4000) } : { heldOn };
}

/** `PATCH /v1/portfolios/:clé/reviews/:id` : compte rendu et/ou tenue (une revue tenue n'est plus modifiable, 409). */
export interface ReviewPatchBody {
  summary?: string;
  state?: ReviewState;
}

/** Le corps « marquer comme tenue ». */
export const reviewHoldBodyOf = (): ReviewPatchBody => ({ state: 'held' });

/** Le corps « modifier le compte rendu ». */
export function reviewSummaryBodyOf(summary: string): ReviewPatchBody {
  return { summary: summary.trim().slice(0, 4000) };
}

// — Suivi des actions (`GET /v1/portfolios/:clé/actions`, L56) ———————————————————

/** Le suivi des actions (tickets de type « action ») d'un projet : ouvertes, en retard, closes. */
export interface ActionSummary {
  project: string;
  open: number;
  late: number;
  closed: number;
}

/** Une action ouverte dont l'échéance est dépassée. */
export interface ActionEntry {
  key: string;
  project: string;
  /** Échéance (AAAA-MM-JJ). */
  due: string;
  assignee: string | null;
}

/** `ActionTracking` : le suivi des actions du portefeuille, par projet et la liste des retards. */
export interface ActionTracking {
  projects: ActionSummary[];
  overdue: ActionEntry[];
}

/** Lit la réponse de `GET /v1/portfolios/:clé/actions` ; `null` si la forme est illisible. */
export function parseActions(raw: unknown): ActionTracking | null {
  if (!isRecord(raw) || !Array.isArray(raw['projects']) || !Array.isArray(raw['overdue']))
    return null;
  const projects: ActionSummary[] = [];
  for (const p of raw['projects']) {
    if (!isRecord(p)) continue;
    const project = str(p['project']);
    if (project === null) continue;
    projects.push({
      project,
      open: num(p['open']) ?? 0,
      late: num(p['late']) ?? 0,
      closed: num(p['closed']) ?? 0,
    });
  }
  const overdue: ActionEntry[] = [];
  for (const o of raw['overdue']) {
    if (!isRecord(o)) continue;
    const key = str(o['key']);
    const project = str(o['project']);
    if (key === null || project === null) continue;
    overdue.push({ key, project, due: dayOf(o['due']) ?? '', assignee: str(o['assignee']) });
  }
  return { projects, overdue };
}

/** Les totaux du suivi des actions sur tous les projets du portefeuille. */
export function actionTotalsOf(tracking: ActionTracking): {
  open: number;
  late: number;
  closed: number;
} {
  return tracking.projects.reduce(
    (acc, p) => ({
      open: acc.open + p.open,
      late: acc.late + p.late,
      closed: acc.closed + p.closed,
    }),
    { open: 0, late: 0, closed: 0 },
  );
}

// — Décisions de portefeuille (`GET/POST …/decisions`, `POST …/decisions/:id/apply`, L56) —

/** Les sortes de décision de l'API (`DECISION_KINDS`). */
export const DECISION_KINDS = ['continue', 'suspend', 'stop', 'close', 'change'] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

const decisionKindOf = (v: unknown): DecisionKind | null =>
  typeof v === 'string' && (DECISION_KINDS as readonly string[]).includes(v)
    ? (v as DecisionKind)
    : null;

/** Une décision de portefeuille (`DecisionView`) : enregistrée par le PMO/admin, appliquée seulement si c'est un changement chiffré. */
export interface PortfolioDecision {
  id: string;
  project: string;
  kind: DecisionKind;
  rationale: string;
  conditions: string;
  owner: string | null;
  /** Échéance (AAAA-MM-JJ). */
  dueOn: string | null;
  reviewId: string | null;
  costDelta: number | null;
  scheduleDeltaDays: number | null;
  budgetCategory: string | null;
  /** Instant d'application de l'avenant (ISO 8601), nul tant que la décision n'est pas appliquée. */
  appliedAt: string | null;
  decidedBy: string;
  /** Instant de la décision (ISO 8601). */
  decidedAt: string;
  /** Transition du cycle de vie proposée (jamais appliquée par la décision elle-même). */
  proposedState: string | null;
}

/** Lit la réponse de `GET /v1/portfolios/:clé/decisions` (un tableau, de la plus récente à la plus ancienne). */
export function parseDecisions(raw: unknown): PortfolioDecision[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PortfolioDecision[] = [];
  for (const d of raw) {
    if (!isRecord(d)) continue;
    const id = str(d['id']);
    const project = str(d['project']);
    const kind = decisionKindOf(d['kind']);
    if (id === null || project === null || kind === null) continue;
    out.push({
      id,
      project,
      kind,
      rationale: str(d['rationale']) ?? '',
      conditions: str(d['conditions']) ?? '',
      owner: str(d['owner']),
      dueOn: dayOf(d['dueOn']),
      reviewId: str(d['reviewId']),
      costDelta: num(d['costDelta']),
      scheduleDeltaDays: num(d['scheduleDeltaDays']),
      budgetCategory: str(d['budgetCategory']),
      appliedAt: str(d['appliedAt']),
      decidedBy: str(d['decidedBy']) ?? '',
      decidedAt: str(d['decidedAt']) ?? '',
      proposedState: str(d['proposedState']),
    });
  }
  return out;
}

/** Vrai quand la décision est un changement chiffré en coût applicable (avenant de budget, `budgetCategory` posée). */
export const isApplicableDecision = (
  d: Pick<PortfolioDecision, 'kind' | 'costDelta' | 'budgetCategory'>,
): boolean => d.kind === 'change' && d.costDelta !== null && d.budgetCategory !== null;

/**
 * La requête de `GET /v1/portfolios/:clé/decisions` déduite de l'adresse : `?projet=…` → `project=…`,
 * `?sorte=…` → `kind=…` (une sorte illisible est ignorée). Chaîne vide sans filtre.
 */
export function decisionsQueryOf(search: string): string {
  const params = new URLSearchParams();
  const projet = paramOf(search, 'projet');
  const sorte = paramOf(search, 'sorte');
  if (projet !== null) params.set('project', projet);
  if (sorte !== null && (DECISION_KINDS as readonly string[]).includes(sorte))
    params.set('kind', sorte);
  const query = params.toString();
  return query !== '' ? `?${query}` : '';
}

/** `POST /v1/portfolios/:clé/decisions` : le corps de création d'une décision. */
export interface DecisionCreateBody {
  project: string;
  kind: DecisionKind;
  rationale: string;
  conditions?: string;
  owner?: string;
  dueOn?: string;
  costDelta?: number;
  scheduleDeltaDays?: number;
  budgetCategory?: string;
}

/** Le formulaire de création d'une décision, tel que saisi (champs texte). */
export interface DecisionFormInput {
  project: string;
  kind: string;
  rationale: string;
  conditions: string;
  owner: string;
  dueOn: string;
  costDelta: string;
  scheduleDeltaDays: string;
  budgetCategory: string;
}

const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
const CATEGORY = /^[a-z][a-z0-9_-]{1,29}$/;

/**
 * Valide le corps de création d'une décision (mêmes règles que l'API, `DecisionInput`) ; `null` si un champ
 * est invalide. Les champs chiffrés ne sont posés que pour un « changement chiffré » (`change`), comme la v1 ;
 * `costDelta` exige `budgetCategory` (avenant de budget).
 */
export function decisionCreateBodyOf(input: DecisionFormInput): DecisionCreateBody | null {
  const project = input.project.trim();
  if (!PROJECT_KEY.test(project)) return null;
  const kind = decisionKindOf(input.kind);
  if (kind === null) return null;
  const rationale = input.rationale.trim();
  if (rationale === '' || rationale.length > 2000) return null;
  const conditions = input.conditions.trim().slice(0, 2000);
  const owner = input.owner.trim();
  const dueOn = input.dueOn.trim();
  if (dueOn !== '') {
    if (!DAY.test(dueOn)) return null;
    const parsed = new Date(`${dueOn}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(dueOn)) return null;
  }
  const body: DecisionCreateBody = {
    project,
    kind,
    rationale: rationale.slice(0, 2000),
    ...(conditions !== '' ? { conditions } : {}),
    ...(owner !== '' ? { owner: owner.slice(0, 200) } : {}),
    ...(dueOn !== '' ? { dueOn } : {}),
  };
  if (kind === 'change') {
    const cost = input.costDelta.trim().replace(',', '.');
    const days = input.scheduleDeltaDays.trim().replace(',', '.');
    const category = input.budgetCategory.trim();
    if (cost !== '') {
      const value = Number(cost);
      if (!Number.isFinite(value) || Math.abs(value) > 1e9) return null;
      if (category === '' || !CATEGORY.test(category)) return null;
      body.costDelta = value;
      body.budgetCategory = category;
    }
    if (days !== '') {
      const value = Number(days);
      if (!Number.isInteger(value) || Math.abs(value) > 3650) return null;
      body.scheduleDeltaDays = value;
    }
  }
  return body;
}

// — Dépendances entre projets (`GET …/dependencies`, `POST …/dependencies/propagate`, L57) ————

/** Un lien de dépendance entre deux tickets de projets différents (`DependencyLink`). */
export interface DependencyLinkView {
  id: string;
  from: { key: string; project: string };
  to: { key: string; project: string };
  lagDays: number;
  /** Marge en jours ouvrés ; nulle sans dates. Négative : la contrainte est violée. */
  slackDays: number | null;
  critical: boolean;
}

/** Une cellule de la matrice prédécesseur × successeur : nombre de liens, dont critiques. */
export interface DependencyMatrixCell {
  from: string;
  to: string;
  count: number;
  critical: number;
}

/** Le graphe des dépendances des projets d'un portefeuille (`DependencyGraph`). */
export interface DependencyGraphView {
  projects: string[];
  links: DependencyLinkView[];
  matrix: DependencyMatrixCell[];
}

const readTicketRef = (raw: unknown): { key: string; project: string } | null => {
  if (!isRecord(raw)) return null;
  const key = str(raw['key']);
  const project = str(raw['project']);
  return key !== null && project !== null ? { key, project } : null;
};

/** Lit la réponse de `GET /v1/portfolios/:clé/dependencies` ; `null` si la forme est illisible. */
export function parseDependencyGraph(raw: unknown): DependencyGraphView | null {
  if (!isRecord(raw) || !Array.isArray(raw['links'])) return null;
  const projects = Array.isArray(raw['projects'])
    ? raw['projects'].filter((p): p is string => typeof p === 'string' && p !== '')
    : [];
  const links: DependencyLinkView[] = [];
  for (const l of raw['links']) {
    if (!isRecord(l)) continue;
    const id = str(l['id']);
    const from = readTicketRef(l['from']);
    const to = readTicketRef(l['to']);
    if (id === null || from === null || to === null) continue;
    const slack = num(l['slackDays']);
    links.push({
      id,
      from,
      to,
      lagDays: num(l['lagDays']) ?? 0,
      slackDays: slack,
      critical: l['critical'] === true,
    });
  }
  const matrix: DependencyMatrixCell[] = [];
  for (const m of Array.isArray(raw['matrix']) ? raw['matrix'] : []) {
    if (!isRecord(m)) continue;
    const from = str(m['from']);
    const to = str(m['to']);
    if (from === null || to === null) continue;
    matrix.push({ from, to, count: num(m['count']) ?? 0, critical: num(m['critical']) ?? 0 });
  }
  return { projects, links, matrix };
}

/** La cellule de la matrice pour un couple prédécesseur × successeur ; `null` sans lien. */
export function dependencyCellOf(
  graph: DependencyGraphView,
  from: string,
  to: string,
): DependencyMatrixCell | null {
  return graph.matrix.find((m) => m.from === from && m.to === to) ?? null;
}

/** Un impact de la propagation d'un retard (`Impact`) : un ticket touché, de combien, ses nouvelles dates. */
export interface PropagationImpact {
  key: string;
  project: string;
  shiftDays: number;
  newStart: string | null;
  newEnd: string | null;
}

/** Le résultat de `POST /v1/dependencies/propagate` : calcul en lecture seule, rien n'est écrit. */
export interface PropagationView {
  origin: string;
  shiftDays: number;
  impacts: PropagationImpact[];
}

/** Lit la réponse de `POST /v1/dependencies/propagate` ; `null` si la forme est illisible. */
export function parsePropagation(raw: unknown): PropagationView | null {
  if (!isRecord(raw) || !Array.isArray(raw['impacts'])) return null;
  const origin = str(raw['origin']);
  if (origin === null) return null;
  const impacts: PropagationImpact[] = [];
  for (const i of raw['impacts']) {
    if (!isRecord(i)) continue;
    const key = str(i['key']);
    const project = str(i['project']);
    if (key === null || project === null) continue;
    impacts.push({
      key,
      project,
      shiftDays: num(i['shiftDays']) ?? 0,
      newStart: dayOf(i['newStart']),
      newEnd: dayOf(i['newEnd']),
    });
  }
  return { origin, shiftDays: num(raw['shiftDays']) ?? 0, impacts };
}

/** Le formulaire de création d'une dépendance, tel que saisi (champs texte). */
export interface DependencyFormInput {
  from: string;
  to: string;
  lagDays: string;
}

export interface DependencyCreateBody {
  from: string;
  to: string;
  lagDays: number;
}

/**
 * Valide le corps de `POST /v1/dependencies` (mêmes règles que l'API, `DependencyInput`) : deux tickets
 * distincts, décalage entier entre -365 et 365 jours (0 par défaut). `null` si invalide.
 */
export function dependencyCreateBodyOf(input: DependencyFormInput): DependencyCreateBody | null {
  const from = input.from.trim();
  const to = input.to.trim();
  if (from === '' || from.length > 60 || to === '' || to.length > 60 || from === to) return null;
  const lag = input.lagDays.trim().replace(',', '.');
  if (lag === '') return { from, to, lagDays: 0 };
  const value = Number(lag);
  if (!Number.isInteger(value) || Math.abs(value) > 365) return null;
  return { from, to, lagDays: value };
}

/** Le formulaire de propagation d'un retard, tel que saisi (ticket, glissement en jours ouvrés). */
export interface PropagateFormInput {
  ticket: string;
  shiftDays: string;
}

export interface PropagateBody {
  ticket: string;
  shiftDays: number;
}

/** Valide le corps de `POST /v1/dependencies/propagate` (mêmes règles que l'API, `PropagateInput`) ; `null` si invalide. */
export function propagateBodyOf(input: PropagateFormInput): PropagateBody | null {
  const ticket = input.ticket.trim();
  if (ticket === '' || ticket.length > 60) return null;
  const shift = input.shiftDays.trim().replace(',', '.');
  if (shift === '') return null;
  const value = Number(shift);
  if (!Number.isInteger(value) || Math.abs(value) > 365) return null;
  return { ticket, shiftDays: value };
}

// — Objectifs stratégiques (`GET …/objectives`, `POST /v1/objectives`, L57) —————————————

/** Un objectif stratégique de l'organisation. */
export interface ObjectiveView {
  key: string;
  name: string;
}

/** Le rattachement pondéré d'un projet à un objectif. */
export interface ObjectiveLinkView {
  objective: string;
  project: string;
  weight: number;
}

/** Le flux objectifs → projets d'un portefeuille (`ObjectiveFlow`). */
export interface ObjectiveFlowView {
  objectives: ObjectiveView[];
  /** Projets du portefeuille rattachés à au moins un objectif. */
  projects: string[];
  links: ObjectiveLinkView[];
  /** Projets du portefeuille sans objectif. */
  unlinked: string[];
}

/** Lit la réponse de `GET /v1/portfolios/:clé/objectives` ; `null` si la forme est illisible. */
export function parseObjectiveFlow(raw: unknown): ObjectiveFlowView | null {
  if (!isRecord(raw) || !Array.isArray(raw['links'])) return null;
  const objectives: ObjectiveView[] = [];
  for (const o of Array.isArray(raw['objectives']) ? raw['objectives'] : []) {
    if (!isRecord(o)) continue;
    const key = str(o['key']);
    if (key === null) continue;
    objectives.push({ key, name: str(o['name']) ?? key });
  }
  const projects = Array.isArray(raw['projects'])
    ? raw['projects'].filter((p): p is string => typeof p === 'string' && p !== '')
    : [];
  const unlinked = Array.isArray(raw['unlinked'])
    ? raw['unlinked'].filter((p): p is string => typeof p === 'string' && p !== '')
    : [];
  const links: ObjectiveLinkView[] = [];
  for (const l of raw['links']) {
    if (!isRecord(l)) continue;
    const objective = str(l['objective']);
    const project = str(l['project']);
    if (objective === null || project === null) continue;
    links.push({ objective, project, weight: num(l['weight']) ?? 1 });
  }
  return { objectives, projects, links, unlinked };
}

const OBJECTIVE_KEY = /^[a-z][a-z0-9_-]{1,29}$/;

/** Le formulaire de création d'un objectif, tel que saisi. */
export interface ObjectiveFormInput {
  key: string;
  name: string;
}

export interface ObjectiveCreateBody {
  key: string;
  name: string;
}

/** Valide le corps de `POST /v1/objectives` (mêmes règles que l'API, `ObjectiveInput`) ; `null` si invalide. */
export function objectiveCreateBodyOf(input: ObjectiveFormInput): ObjectiveCreateBody | null {
  const key = input.key.trim();
  const name = input.name.trim();
  if (!OBJECTIVE_KEY.test(key) || name === '' || name.length > 200) return null;
  return { key, name };
}

/** Le formulaire de rattachement d'un projet à un objectif, tel que saisi. */
export interface ObjectiveLinkFormInput {
  project: string;
  weight: string;
}

export interface ObjectiveLinkBody {
  project: string;
  weight: number;
}

/** Valide le corps de `POST /v1/objectives/:key/projects` (mêmes règles que l'API, `ObjectiveLinkInput`) ; `null` si invalide. */
export function objectiveLinkBodyOf(input: ObjectiveLinkFormInput): ObjectiveLinkBody | null {
  const project = input.project.trim();
  if (!PROJECT_KEY.test(project)) return null;
  const weight = input.weight.trim().replace(',', '.');
  if (weight === '') return null;
  const value = Number(weight);
  if (!Number.isFinite(value) || value <= 0 || value > 1000) return null;
  return { project, weight: value };
}

// — Scoring versionné et classement (`GET …/ranking[?version=]`, L57) —————————————————————

/** La direction d'un critère de scoring : `higher` (plus c'est haut, mieux c'est), `lower` (l'inverse). */
export const SCORING_DIRECTIONS = ['higher', 'lower'] as const;
export type ScoringDirection = (typeof SCORING_DIRECTIONS)[number];

/** Un critère du modèle de scoring (`ScoringCriterion`). */
export interface ScoringCriterionView {
  key: string;
  label: string;
  weight: number;
  scaleMin: number;
  scaleMax: number;
  direction: ScoringDirection;
}

/** Une version du modèle de scoring (`ScoringModel`) : changer les critères ou les poids en publie une nouvelle. */
export interface ScoringModelView {
  id: string;
  version: number;
  criteria: ScoringCriterionView[];
  createdAt: string;
}

/** La contribution d'un critère noté à la somme pondérée (points de score). */
export interface ScoreContribution {
  criterion: string;
  points: number;
}

/** Une demande classée (`RankedRequest`) : score de 0 à 100, complétude, état de la décision. */
export interface RankedRequestView {
  key: string;
  project: string;
  title: string;
  score: number | null;
  completeness: number;
  incomplete: boolean;
  contributions: ScoreContribution[];
  converted: 'converted' | 'refused' | null;
  decisionDays: number | null;
}

/** Le classement des demandes d'un portefeuille pour une version du modèle. */
export interface RankingView {
  model: ScoringModelView | null;
  requests: RankedRequestView[];
}

const directionOf = (v: unknown): ScoringDirection => (v === 'lower' ? 'lower' : 'higher');

/** Lit la réponse de `GET /v1/portfolios/:clé/ranking[?version=]` ; `null` si la forme est illisible. */
export function parseRanking(raw: unknown): RankingView | null {
  if (!isRecord(raw) || !Array.isArray(raw['requests'])) return null;
  let model: ScoringModelView | null = null;
  if (isRecord(raw['model'])) {
    const id = str(raw['model']['id']);
    const criteria: ScoringCriterionView[] = [];
    for (const c of Array.isArray(raw['model']['criteria']) ? raw['model']['criteria'] : []) {
      if (!isRecord(c)) continue;
      const key = str(c['key']);
      if (key === null) continue;
      criteria.push({
        key,
        label: str(c['label']) ?? key,
        weight: num(c['weight']) ?? 0,
        scaleMin: num(c['scaleMin']) ?? 0,
        scaleMax: num(c['scaleMax']) ?? 0,
        direction: directionOf(c['direction']),
      });
    }
    model = {
      id: id ?? '',
      version: num(raw['model']['version']) ?? 1,
      criteria,
      createdAt: str(raw['model']['createdAt']) ?? '',
    };
  }
  const requests: RankedRequestView[] = [];
  for (const r of raw['requests']) {
    if (!isRecord(r)) continue;
    const key = str(r['key']);
    const project = str(r['project']);
    if (key === null || project === null) continue;
    const contributions: ScoreContribution[] = [];
    for (const c of Array.isArray(r['contributions']) ? r['contributions'] : []) {
      if (!isRecord(c)) continue;
      const criterion = str(c['criterion']);
      if (criterion === null) continue;
      contributions.push({ criterion, points: num(c['points']) ?? 0 });
    }
    requests.push({
      key,
      project,
      title: str(r['title']) ?? key,
      score: num(r['score']),
      completeness: num(r['completeness']) ?? 0,
      incomplete: r['incomplete'] === true,
      contributions,
      converted:
        r['converted'] === 'converted' || r['converted'] === 'refused' ? r['converted'] : null,
      decisionDays: num(r['decisionDays']),
    });
  }
  return { model, requests };
}

/** La version du modèle lue dans l'adresse (`?version=`) ; `null` si absente ou illisible (la dernière est lue). */
export function versionOf(search: string): number | null {
  const value = paramOf(search, 'version');
  if (value === null) return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/** La requête de lecture du classement déduite de l'adresse : `?version=N` → `?version=N`. Chaîne vide sinon. */
export function rankingQueryOf(search: string): string {
  const version = versionOf(search);
  return version !== null ? `?version=${version}` : '';
}

/** Les versions navigables d'un modèle : de 1 à la version courante (les versions sont séquentielles). */
export function modelVersionsOf(model: ScoringModelView): number[] {
  return Array.from({ length: Math.max(1, Math.floor(model.version)) }, (_, i) => i + 1);
}

const CRITERION_KEY = /^[a-z][a-z0-9_-]{1,29}$/;

const finiteOf = (v: string): number | null => {
  const n = Number(v.trim().replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) ? n : null;
};

export interface ScoringModelBody {
  criteria: Array<{
    key: string;
    label: string;
    weight: number;
    scaleMin: number;
    scaleMax: number;
    direction: ScoringDirection;
  }>;
}

/**
 * Valide le corps de `POST /v1/portfolios/:clé/scoring-model` (publication d'une nouvelle version), saisi en
 * texte : une ligne par critère `clé;libellé;poids;min;max;direction` (`higher` par défaut). Mêmes règles que
 * l'API (`ModelInput`/`CriterionInput`) : clés uniques, 1 à 12 critères, poids strictement positif borné à 1000,
 * `max` supérieur à `min`. `null` si une ligne est invalide.
 */
export function modelBodyOf(input: { text: string }): ScoringModelBody | null {
  const lines = input.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 1 || lines.length > 12) return null;
  const criteria: ScoringModelBody['criteria'] = [];
  const keys = new Set<string>();
  for (const line of lines) {
    const [key = '', label = '', weight = '', min = '', max = '', direction = 'higher'] = line
      .split(';')
      .map((x) => x.trim());
    if (!CRITERION_KEY.test(key) || keys.has(key)) return null;
    keys.add(key);
    const w = finiteOf(weight);
    const mn = finiteOf(min);
    const mx = finiteOf(max);
    if (label === '' || label.length > 100) return null;
    if (w === null || w <= 0 || w > 1000 || mn === null || mx === null || mx <= mn) return null;
    if (direction !== 'higher' && direction !== 'lower') return null;
    criteria.push({ key, label, weight: w, scaleMin: mn, scaleMax: mx, direction });
  }
  return { criteria };
}

/** Le formulaire de notation d'une demande, tel que saisi. */
export interface ScoreFormInput {
  ticket: string;
  criterion: string;
  value: string;
}

export interface ScoreBody {
  ticket: string;
  criterion: string;
  value: number;
}

/**
 * Valide le corps de `POST /v1/portfolios/:clé/scores` (mêmes règles que l'API, `ScoreInput`) : le critère
 * existe dans le modèle et la valeur reste dans son échelle. `null` si invalide.
 */
export function scoreBodyOf(
  input: ScoreFormInput,
  criteria: readonly ScoringCriterionView[],
): ScoreBody | null {
  const ticket = input.ticket.trim();
  if (ticket === '' || ticket.length > 60) return null;
  const criterion = criteria.find((c) => c.key === input.criterion.trim());
  if (criterion === undefined) return null;
  const value = finiteOf(input.value);
  if (value === null || value < criterion.scaleMin || value > criterion.scaleMax) return null;
  return { ticket, criterion: criterion.key, value };
}

// — Demandes : conversion en projet et refus (`POST /v1/requests/:ticket/convert|refuse`, L58) ————

const TEMPLATE_KEY = /^[a-z0-9][a-z0-9-]{1,39}$/;

/** Le formulaire de conversion d'une demande en projet, tel que saisi. */
export interface ConvertFormInput {
  project: string;
  name: string;
  template: string;
}

/** Le corps de `POST /v1/requests/:ticket/convert`. */
export interface ConvertBody {
  project: string;
  name: string;
  template?: string;
}

/**
 * Valide le corps de `POST /v1/requests/:ticket/convert` (mêmes règles que l'API, `ConvertInput`) : clé de
 * projet en capitales (`ABC`…10 caractères), nom de 1 à 100 caractères, gabarit facultatif en minuscules
 * (`spatial-project`). La clé est mise en capitales avant validation, comme la v1. `null` si invalide.
 */
export function convertBodyOf(input: ConvertFormInput): ConvertBody | null {
  const project = input.project.trim().toUpperCase();
  const name = input.name.trim();
  const template = input.template.trim();
  if (!PROJECT_KEY.test(project)) return null;
  if (name === '' || name.length > 100) return null;
  if (template !== '' && !TEMPLATE_KEY.test(template)) return null;
  return { project, name, ...(template !== '' ? { template } : {}) };
}

/** Le formulaire de refus d'une demande, tel que saisi (le motif est obligatoire côté API). */
export interface RefuseFormInput {
  reason: string;
}

/** Le corps de `POST /v1/requests/:ticket/refuse`. */
export interface RefuseBody {
  reason: string;
}

/** Valide le corps de `POST /v1/requests/:ticket/refuse` (mêmes règles que l'API, `RefuseInput`) : motif de 1 à 2000 caractères. `null` si invalide. */
export function refuseBodyOf(input: RefuseFormInput): RefuseBody | null {
  const reason = input.reason.trim();
  if (reason === '' || reason.length > 2000) return null;
  return { reason };
}

/** La décision rendue par `POST /v1/requests/:ticket/convert|refuse` (`RequestDecision`). */
export interface RequestDecisionView {
  ticket: string;
  outcome: 'converted' | 'refused';
  project: string | null;
  template: string | null;
  reason: string;
}

/** Lit la réponse de `POST /v1/requests/:ticket/convert|refuse` ; `null` si la forme est illisible. */
export function parseRequestDecision(raw: unknown): RequestDecisionView | null {
  if (!isRecord(raw)) return null;
  const ticket = str(raw['ticket']);
  if (ticket === null) return null;
  const outcome =
    raw['outcome'] === 'converted' || raw['outcome'] === 'refused' ? raw['outcome'] : null;
  if (outcome === null) return null;
  return {
    ticket,
    outcome,
    project: str(raw['project']),
    template: str(raw['template']),
    reason: str(raw['reason']) ?? '',
  };
}

// — Scénarios « et si » en lecture (`GET …/scenarios`, `GET …/scenarios/:id/evaluate`, L57) ————

/** Un changement d'un scénario (`ScenarioChange`) : glissement d'un ticket, allocation, ou delta de budget. */
export type ScenarioChangeView =
  | { kind: 'shift_ticket'; ticket: string; shiftDays: number }
  | { kind: 'allocate'; team: string; project: string; from: string; to: string; fte: number }
  | { kind: 'budget_delta'; project: string; amount: number };

/** Un scénario de la liste : ses changements ne sont pas lus, seul leur nombre l'est (`changeCount`). */
export interface ScenarioListView {
  id: string;
  name: string;
  author: string;
  createdAt: string;
  changeCount: number;
}

/** Un scénario relu avec ses changements (`ScenarioView`). */
export interface ScenarioView extends ScenarioListView {
  changes: ScenarioChangeView[];
}

const changeOf = (raw: unknown): ScenarioChangeView | null => {
  if (!isRecord(raw)) return null;
  if (raw['kind'] === 'shift_ticket') {
    const ticket = str(raw['ticket']);
    const shiftDays = num(raw['shiftDays']);
    if (ticket === null || shiftDays === null) return null;
    return { kind: 'shift_ticket', ticket, shiftDays };
  }
  if (raw['kind'] === 'allocate') {
    const team = str(raw['team']);
    const project = str(raw['project']);
    const from = dayOf(raw['from']);
    const to = dayOf(raw['to']);
    const fte = num(raw['fte']);
    if (team === null || project === null || from === null || to === null || fte === null)
      return null;
    return { kind: 'allocate', team, project, from, to, fte };
  }
  if (raw['kind'] === 'budget_delta') {
    const project = str(raw['project']);
    const amount = num(raw['amount']);
    if (project === null || amount === null) return null;
    return { kind: 'budget_delta', project, amount };
  }
  return null;
};

const readScenarioBase = (raw: Record<string, unknown>): ScenarioListView | null => {
  const id = str(raw['id']);
  if (id === null) return null;
  return {
    id,
    name: str(raw['name']) ?? '',
    author: str(raw['author']) ?? '',
    createdAt: str(raw['createdAt']) ?? '',
    changeCount:
      num(raw['changeCount']) ?? (Array.isArray(raw['changes']) ? raw['changes'].length : 0),
  };
};

/** Lit la réponse de `GET /v1/portfolios/:clé/scenarios` (la liste) ; `null` si ce n'est pas un tableau. */
export function parseScenarioList(raw: unknown): ScenarioListView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ScenarioListView[] = [];
  for (const s of raw) {
    if (!isRecord(s)) continue;
    const view = readScenarioBase(s);
    if (view !== null) out.push(view);
  }
  return out;
}

/** Le résultat de l'évaluation d'un scénario (`ScenarioResult`) : calculé en mémoire, rien n'est écrit. */
export interface ScenarioResultView {
  shifts: Array<{ ticket: string; shiftDays: number; impacts: PropagationImpact[] }>;
  capacity: Array<{
    team: string;
    project: string;
    periods: Array<{
      period: string;
      capacityMinutes: number;
      before: number;
      after: number;
      beforeLevel: number;
      afterLevel: number;
    }>;
  }>;
  budget: Array<{
    project: string;
    budget: number;
    eacBefore: number;
    varianceBefore: number;
    varianceAfter: number;
    amount: number;
  }>;
}

/** L'évaluation d'un scénario (`GET …/scenarios/:id/evaluate`) : le scénario relu et son résultat calculé. */
export interface ScenarioEvaluationView {
  scenario: ScenarioView;
  result: ScenarioResultView;
}

/** Lit la réponse de `GET /v1/portfolios/:clé/scenarios/:id/evaluate` ; `null` si la forme est illisible. */
export function parseScenarioEvaluation(raw: unknown): ScenarioEvaluationView | null {
  if (!isRecord(raw) || !isRecord(raw['scenario']) || !isRecord(raw['result'])) return null;
  const base = readScenarioBase(raw['scenario']);
  if (base === null) return null;
  const changes: ScenarioChangeView[] = [];
  for (const c of Array.isArray(raw['scenario']['changes']) ? raw['scenario']['changes'] : []) {
    const change = changeOf(c);
    if (change !== null) changes.push(change);
  }
  const r = raw['result'];
  const shifts: ScenarioResultView['shifts'] = [];
  for (const s of Array.isArray(r['shifts']) ? r['shifts'] : []) {
    if (!isRecord(s)) continue;
    const ticket = str(s['ticket']);
    if (ticket === null) continue;
    const impacts: PropagationImpact[] = [];
    for (const i of Array.isArray(s['impacts']) ? s['impacts'] : []) {
      if (!isRecord(i)) continue;
      const key = str(i['key']);
      const project = str(i['project']);
      if (key === null || project === null) continue;
      impacts.push({
        key,
        project,
        shiftDays: num(i['shiftDays']) ?? 0,
        newStart: dayOf(i['newStart']),
        newEnd: dayOf(i['newEnd']),
      });
    }
    shifts.push({ ticket, shiftDays: num(s['shiftDays']) ?? 0, impacts });
  }
  const capacity: ScenarioResultView['capacity'] = [];
  for (const c of Array.isArray(r['capacity']) ? r['capacity'] : []) {
    if (!isRecord(c)) continue;
    const team = str(c['team']);
    const project = str(c['project']);
    if (team === null || project === null) continue;
    const periods: ScenarioResultView['capacity'][number]['periods'] = [];
    for (const p of Array.isArray(c['periods']) ? c['periods'] : []) {
      if (!isRecord(p)) continue;
      periods.push({
        period: str(p['period']) ?? '',
        capacityMinutes: num(p['capacityMinutes']) ?? 0,
        before: num(p['before']) ?? 0,
        after: num(p['after']) ?? 0,
        beforeLevel: num(p['beforeLevel']) ?? 0,
        afterLevel: num(p['afterLevel']) ?? 0,
      });
    }
    capacity.push({ team, project, periods });
  }
  const budget: ScenarioResultView['budget'] = [];
  for (const b of Array.isArray(r['budget']) ? r['budget'] : []) {
    if (!isRecord(b)) continue;
    const project = str(b['project']);
    if (project === null) continue;
    budget.push({
      project,
      budget: num(b['budget']) ?? 0,
      eacBefore: num(b['eacBefore']) ?? 0,
      varianceBefore: num(b['varianceBefore']) ?? 0,
      varianceAfter: num(b['varianceAfter']) ?? 0,
      amount: num(b['amount']) ?? 0,
    });
  }
  return { scenario: { ...base, changes }, result: { shifts, capacity, budget } };
}

/** L'identifiant du scénario à évaluer, lu dans l'adresse (`?id=`) ; `null` sans évaluation ouverte. */
export const scenarioIdOf = (search: string): string | null => paramOf(search, 'id');

// — Valeur acquise (`GET …/earned-value`, L57) ————————————————————————————————————————————

/** Les quadrants de lecture de la valeur acquise (`EvQuadrant`). */
export const EV_QUADRANTS = [
  'on_track',
  'late_under_budget',
  'early_over_budget',
  'late_over_budget',
  'unknown',
] as const;
export type EvQuadrant = (typeof EV_QUADRANTS)[number];

const quadrantOf = (v: unknown): EvQuadrant =>
  typeof v === 'string' && (EV_QUADRANTS as readonly string[]).includes(v)
    ? (v as EvQuadrant)
    : 'unknown';

/** Une ligne de valeur acquise par projet (`EarnedValueRow`) : BAC, PV, EV, AC, CPI, SPI et le quadrant. */
export interface EarnedValueRowView {
  project: string;
  name: string;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  cpi: number | null;
  spi: number | null;
  quadrant: EvQuadrant;
}

/** Lit la réponse de `GET /v1/portfolios/:clé/earned-value` (`{ rows: […] }`) ; `null` si la forme est illisible. */
export function parseEarnedValue(raw: unknown): EarnedValueRowView[] | null {
  if (!isRecord(raw) || !Array.isArray(raw['rows'])) return null;
  const out: EarnedValueRowView[] = [];
  for (const r of raw['rows']) {
    if (!isRecord(r)) continue;
    const project = str(r['project']);
    if (project === null) continue;
    out.push({
      project,
      name: str(r['name']) ?? project,
      bac: num(r['bac']) ?? 0,
      pv: num(r['pv']) ?? 0,
      ev: num(r['ev']) ?? 0,
      ac: num(r['ac']) ?? 0,
      cpi: num(r['cpi']),
      spi: num(r['spi']),
      quadrant: quadrantOf(r['quadrant']),
    });
  }
  return out;
}

/** La géométrie du nuage CPI × SPI (SVG maison, D-43) : domaine [0, 2] sur les deux axes, références à 1. */
export function evChartGeometry(rows: readonly EarnedValueRowView[]): {
  width: number;
  height: number;
  pad: number;
  xOf: (cpi: number) => number;
  yOf: (spi: number) => number;
  points: Array<{ project: string; x: number; y: number; quadrant: EvQuadrant }>;
} {
  const width = 360;
  const height = 260;
  const pad = 34;
  const clamp2 = (v: number) => Math.min(2, Math.max(0, v));
  const xOf = (cpi: number) => pad + (clamp2(cpi) / 2) * (width - 2 * pad);
  const yOf = (spi: number) => height - pad - (clamp2(spi) / 2) * (height - 2 * pad);
  const points = rows
    .filter((r) => r.cpi !== null && r.spi !== null)
    .map((r) => ({ project: r.project, x: xOf(r.cpi!), y: yOf(r.spi!), quadrant: r.quadrant }));
  return { width, height, pad, xOf, yOf, points };
}

// — Journal d'usage (`GET /v1/portfolios/usage[?days=…]`, `/portefeuilles?onglet=journal-usage`, L58) ————

/** Les rôles du journal d'usage agrégé (KPI 6) : le rôle PPM le plus élevé, jamais la liste des rôles. */
export const USAGE_ROLES = ['admin', 'pmo', 'director', 'pm', 'manager', 'other'] as const;
export type UsageRole = (typeof USAGE_ROLES)[number];

/** Les routes de portefeuille journalisées (`USAGE_ROUTES` de l'API). */
export const USAGE_ROUTES = ['list', 'summary', 'detail', 'health', 'health_csv'] as const;
export type UsageRoute = (typeof USAGE_ROUTES)[number];

const usageRoleOf = (v: unknown): UsageRole =>
  typeof v === 'string' && (USAGE_ROLES as readonly string[]).includes(v)
    ? (v as UsageRole)
    : 'other';

const usageRouteOf = (v: unknown): UsageRoute =>
  typeof v === 'string' && (USAGE_ROUTES as readonly string[]).includes(v)
    ? (v as UsageRoute)
    : 'list';

/** Une ligne du journal d'usage : un compteur d'accès pour un jour, un rôle et une route. */
export interface UsageRowView {
  day: string;
  role: UsageRole;
  route: UsageRoute;
  hits: number;
}

/** Lit la réponse de `GET /v1/portfolios/usage[?days=…]` (`{ rows: […] }`) ; `null` si la forme est illisible. */
export function parseUsageReport(raw: unknown): UsageRowView[] | null {
  if (!isRecord(raw) || !Array.isArray(raw['rows'])) return null;
  const out: UsageRowView[] = [];
  for (const r of raw['rows']) {
    if (!isRecord(r)) continue;
    const day = str(r['day']);
    const hits = num(r['hits']);
    if (day === null || hits === null) continue;
    out.push({ day, role: usageRoleOf(r['role']), route: usageRouteOf(r['route']), hits });
  }
  return out;
}

/** Les fenêtres de jours proposées dans l'adresse (`?jours=`) ; 30 jours par défaut (comme l'API). */
export const USAGE_DAYS = [7, 30, 90, 365] as const;
export const USAGE_DEFAULT_DAYS = 30;

/** La fenêtre lue dans l'adresse (`?jours=`) : 7, 30, 90 ou 365 ; toute valeur illisible vaut 30. */
export function joursOf(search: string): number {
  const value = paramOf(search, 'jours');
  const n = value === null ? NaN : Number(value);
  return (USAGE_DAYS as readonly number[]).includes(n) ? n : USAGE_DEFAULT_DAYS;
}

/** La requête de lecture du journal déduite de l'adresse : toujours explicite (`?days=N`). */
export function usageQueryOf(search: string): string {
  return `?days=${joursOf(search)}`;
}

/** La synthèse du journal (M-Synthèse) : total d'accès, totaux par route et par jour (jours triés). */
export function usageTotalsOf(rows: readonly UsageRowView[]): {
  total: number;
  byRoute: Record<UsageRoute, number>;
  byDay: { day: string; hits: number }[];
} {
  const byRoute = Object.fromEntries(USAGE_ROUTES.map((r) => [r, 0])) as Record<UsageRoute, number>;
  const days = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    total += r.hits;
    byRoute[r.route] += r.hits;
    days.set(r.day, (days.get(r.day) ?? 0) + r.hits);
  }
  return {
    total,
    byRoute,
    byDay: [...days.entries()]
      .map(([day, hits]) => ({ day, hits }))
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)),
  };
}

/** La géométrie du graphique SVG maison (D-43) du journal : une barre par jour avec des accès, jours triés. */
export function usageChartGeometry(rows: readonly UsageRowView[]): {
  width: number;
  height: number;
  pad: number;
  bars: { day: string; hits: number; x: number; y: number; h: number; w: number }[];
} {
  const { byDay } = usageTotalsOf(rows);
  const width = 560;
  const height = 170;
  const pad = 24;
  const gap = 3;
  const max = Math.max(1, ...byDay.map((d) => d.hits));
  const n = byDay.length;
  const w = n === 0 ? 0 : Math.max(1, (width - 2 * pad - (n - 1) * gap) / n);
  const hOf = (hits: number) => (hits / max) * (height - 2 * pad - 12);
  const bars = byDay.map((d, i) => {
    const h = hOf(d.hits);
    return { day: d.day, hits: d.hits, x: pad + i * (w + gap), y: height - pad - h, h, w };
  });
  return { width, height, pad, bars };
}
