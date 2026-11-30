import { RISK_ATQL, type RiskHit } from '../reports/risques-model';

/**
 * Le modèle de la fiche projet imprimable (`/p/:p/fiche`, L52) : fonctions pures, sans rendu ni appel d'API.
 * Lectures : `GET /v1/projects/:p/kpis`, `…/meta`, `…/status-notes?limit=1`, `…/lifecycle`, `…/template` et
 * `…/search?q=type = risk ORDER BY criticality DESC` (les cinq risques ouverts notés les plus critiques,
 * comme la fiche de la v1, lot 18 T-0206).
 */

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

// — Cycle de vie (`GET /v1/projects/:p/lifecycle`) —————————————————————————————

/** L'état courant du projet dans son cycle de vie. */
export interface LifecycleState {
  key: string;
  name: string;
}

/** Lit la réponse de `GET …/lifecycle` ; `null` si la forme est illisible. */
export function readLifecycleState(raw: unknown): LifecycleState | null {
  if (!isRecord(raw) || !isRecord(raw['state'])) return null;
  const key = str(raw['state']['key']);
  const name = str(raw['state']['name']);
  if (!key || !name) return null;
  return { key, name };
}

// — Risques principaux (`GET …/search?q=type = risk ORDER BY criticality DESC`) ————

/** Le nombre de risques principaux affichés sur la fiche. */
export const SHEET_RISK_LIMIT = 5;

/** L'adresse de la recherche des risques du projet (registre complet, borné à 50 comme le rapport Risques). */
export function sheetRiskSearchPathOf(project: string): string {
  const q = `q=${encodeURIComponent(RISK_ATQL)}&limit=50&offset=0`;
  return `/v1/projects/${encodeURIComponent(project)}/search?${q}`;
}

/** Les risques ouverts notés, du plus critique au moins, tronqués à `limit` (la fiche en montre cinq). */
export function topRisksOf(risks: readonly RiskHit[], limit: number = SHEET_RISK_LIMIT): RiskHit[] {
  return risks.filter((r) => r.category !== 'done' && r.criticality !== null).slice(0, limit);
}
