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
 * et `GET /v1/portfolios/:clé/milestone-trend/:projet` (l'analyse de tendance des jalons, MTA, L54).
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
 * (`/portefeuilles/:clé`), les autres sont des segments. Livrées : `sante` (L53), `roadmap`, `jalons` et `gates` (L54).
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
  if (second === 'revues') return 'revues';
  return (PORTFOLIO_SECTIONS as readonly string[]).includes(second)
    ? (second as PortfolioSection)
    : null;
}
