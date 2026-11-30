import type { Hit, SearchResult } from '@athena/web-core';

/**
 * Le modèle du rapport Risques (`/p/:p/rapports/risques`, L50, motif M-Analyse) : fonctions pures, sans rendu
 * ni appel d'API. Lectures : `GET …/risk-matrix` (matrice 5 × 5 des risques ouverts notés, avec les dix plus
 * critiques, rôles `admin/pm/pmo/director/qa` comme le rapport) et `GET …/search?q=type = risk ORDER BY criticality
 * DESC` (le registre, comme la v1). Les paliers de criticité sont ceux de l'ADR-0006 § 2.4 : faible 1-4, modéré 5-9,
 * élevé 10-16, critique 20-25 ; le score (probabilité × impact) est toujours écrit, jamais porté par la couleur seule.
 */

// — Paliers de criticité (ADR-0006 § 2.4) —————————————————————————————————————

export type RiskBand = 'low' | 'moderate' | 'high' | 'critical';

/** Le palier d'un score : critique à partir de 20, élevé à partir de 10, modéré à partir de 5, faible sinon. */
export function bandOf(score: number): RiskBand {
  return score >= 20 ? 'critical' : score >= 10 ? 'high' : score >= 5 ? 'moderate' : 'low';
}

/** Le score d'une case : probabilité × impact. */
export const scoreOf = (probability: number, impact: number): number => probability * impact;

/** Les cinq niveaux de probabilité et d'impact de la matrice. */
export const RISK_LEVELS = [1, 2, 3, 4, 5] as const;

/** Les probabilités en lignes, de 5 en haut à 1 en bas (comme la v1). */
export const MATRIX_PROBABILITIES = [5, 4, 3, 2, 1] as const;

// — Matrice (`GET /v1/projects/:p/risk-matrix`) —————————————————————————————————

export interface RiskMatrixCell {
  probability: number;
  impact: number;
  count: number;
}

export interface RiskTopEntry {
  key: string;
  project: string;
  probability: number;
  impact: number;
  criticality: number;
}

export interface RiskMatrix {
  cells: RiskMatrixCell[];
  top: RiskTopEntry[];
  total: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const intIn = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;

/** Lit la réponse de `ProjectRisk_matrix` ; `null` si la forme est illisible. */
export function parseRiskMatrix(raw: unknown): RiskMatrix | null {
  if (!isRecord(raw) || !Array.isArray(raw['cells']) || !Array.isArray(raw['top'])) return null;
  const cells: RiskMatrixCell[] = [];
  for (const c of raw['cells']) {
    if (!isRecord(c)) continue;
    const probability = intIn(c['probability'], 1, 5);
    const impact = intIn(c['impact'], 1, 5);
    const count = typeof c['count'] === 'number' && Number.isFinite(c['count']) ? c['count'] : 0;
    if (probability === null || impact === null) continue;
    cells.push({ probability, impact, count });
  }
  const top: RiskTopEntry[] = [];
  for (const t of raw['top']) {
    if (!isRecord(t) || typeof t['key'] !== 'string') continue;
    const probability = intIn(t['probability'], 1, 5);
    const impact = intIn(t['impact'], 1, 5);
    if (probability === null || impact === null) continue;
    top.push({
      key: t['key'],
      project: typeof t['project'] === 'string' ? t['project'] : '',
      probability,
      impact,
      criticality:
        typeof t['criticality'] === 'number' && Number.isFinite(t['criticality'])
          ? t['criticality']
          : probability * impact,
    });
  }
  return {
    cells,
    top,
    total:
      typeof raw['total'] === 'number' && Number.isFinite(raw['total'])
        ? raw['total']
        : cells.reduce((n, c) => n + c.count, 0),
  };
}

/** Le nombre de risques de la case (probabilité, impact) ; 0 si la case n'est pas rendue. */
export function cellCountOf(matrix: RiskMatrix, probability: number, impact: number): number {
  return matrix.cells.find((c) => c.probability === probability && c.impact === impact)?.count ?? 0;
}

/** Les risques ouverts notés, comptés par palier (depuis les cases de la matrice). */
export function bandCountsOf(cells: readonly RiskMatrixCell[]): Record<RiskBand, number> {
  const counts: Record<RiskBand, number> = { low: 0, moderate: 0, high: 0, critical: 0 };
  for (const c of cells) counts[bandOf(scoreOf(c.probability, c.impact))] += c.count;
  return counts;
}

// — Registre (`GET …/search?q=type = risk ORDER BY criticality DESC`) ————————————

/** La requête ATQL du registre des risques : tous les tickets de type « risque », du plus critique au moins. */
export const RISK_ATQL = 'type = risk ORDER BY criticality DESC';

/** Un risque du registre, lu depuis un `Hit` de la recherche. */
export interface RiskHit {
  key: string;
  title: string;
  tracker: string;
  status: string;
  statusName: string;
  statusColor: string | null;
  category: string;
  /** La « catégorie » métier du risque (champ `category` du tracker), quand elle est posée. */
  categoryText: string;
  probability: number | null;
  impact: number | null;
  /** La criticité : lue du `risk` du hit, du champ `criticality`, ou calculée (probabilité × impact). */
  criticality: number | null;
}

const numOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const textOf = (value: unknown): string =>
  value === undefined || value === null ? '' : String(value);

/** Lit un hit de la recherche en risque du registre ; les champs sans rôle sémantique retombent sur leur nom. */
export function riskHitOf(hit: Hit): RiskHit {
  const risk = isRecord(hit['risk']) ? hit['risk'] : null;
  const probability = numOf(risk?.['probability']) ?? numOf(hit.values['probability']);
  const impact = numOf(risk?.['impact']) ?? numOf(hit.values['impact']);
  const criticality =
    numOf(risk?.['criticality']) ??
    numOf(hit.values['criticality']) ??
    (probability !== null && impact !== null ? probability * impact : null);
  return {
    key: hit.key,
    title: hit.title ?? hit.key,
    tracker: hit.tracker,
    status: hit.status,
    statusName: hit.statusName,
    statusColor: hit.statusColor ?? null,
    category: hit.category,
    categoryText: textOf(hit.values['category']),
    probability,
    impact,
    criticality,
  };
}

/** Lit la réponse de la recherche du registre ; une réponse illisible vaut « aucun risque ». */
export function readRiskHits(raw: unknown): RiskHit[] {
  if (!isRecord(raw) || !Array.isArray(raw['hits'])) return [];
  return (raw['hits'] as SearchResult['hits'])
    .filter((h): h is Hit => isRecord(h) && typeof h['key'] === 'string')
    .map(riskHitOf)
    .sort((a, b) => (b.criticality ?? -1) - (a.criticality ?? -1) || a.key.localeCompare(b.key));
}

/** Les risques ouverts du registre, comptés par palier (un risque sans score n'est compté dans aucun palier). */
export function openBandCountsOf(
  risks: readonly RiskHit[],
): Record<RiskBand, number> & { open: number } {
  const counts = { low: 0, moderate: 0, high: 0, critical: 0, open: 0 };
  for (const r of risks) {
    if (r.category === 'done') continue;
    counts.open += 1;
    if (r.criticality !== null) counts[bandOf(r.criticality)] += 1;
  }
  return counts;
}
