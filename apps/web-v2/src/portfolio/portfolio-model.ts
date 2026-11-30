import { HEALTH_PILL, type HealthState } from '../dashboard/widget-model';
import {
  bandOf,
  parseRiskMatrix,
  type RiskMatrix,
  type RiskTopEntry,
} from '../reports/risques-model';

/**
 * Le modèle des écrans Portefeuilles et Portefeuille (`/portefeuilles`, `/portefeuilles/:clé`, L53, phase I,
 * maquette « Portefeuille » de `design/`) : fonctions pures, sans rendu ni appel d'API. Lectures :
 * `GET /v1/portfolios/summary` (la liste, avec la santé de chaque portefeuille), `GET /v1/portfolios/:clé`
 * (l'en-tête), `GET /v1/portfolios/:clé/health` (le tableau de santé : forcée, note, phase, prochaine revue,
 * risque maximal), `GET /v1/portfolios/:clé/trend` (l'instantané précédent, pour la flèche de tendance),
 * `GET /v1/portfolios/:clé/alerts` (le centre d'alertes) et `GET /v1/portfolios/:clé/risks` (les risques
 * consolidés, dont les majeurs). Les paliers de criticité sont ceux de l'ADR-0006 § 2.4 (rapport Risques, L50).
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
 * (`/portefeuilles/:clé`), les autres sont des segments. Seule `sante` est livrée en L53.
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
