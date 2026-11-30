import type { SemanticState } from '@athena/ui-v2';

/**
 * Le modèle du rapport Conformité (`/p/:p/rapports/conformite`, L49, motif M-Analyse) : fonctions pures, sans
 * rendu ni appel d'API.
 *
 * Lectures : `GET /v1/projects/:p/conformity[?category=…]` (taux de conformité par clause et par catégorie),
 * `GET /v1/projects/:p/tailoring` (décisions de tailoring posées) et `GET /v1/projects/:p/template` (phases
 * datées, critères et gate du gabarit appliqué). Écritures : `POST …/clauses/import` (import CSV avec rapport
 * ligne par ligne), `PUT …/tailoring` et `DELETE …/tailoring/:category/:clause` (matrice de tailoring),
 * `GET …/conformity/export` (CSV marqué), `PUT …/template/phase/criteria` (confirmer un critère manuel) et
 * `POST …/template/phase/advance` (décision de gate).
 */

// — Conformité (`GET /v1/projects/:p/conformity`) ——————————————————————————————

export type Applicability = 'applicable' | 'not_applicable' | 'modified';

export const APPLICABILITIES: readonly Applicability[] = [
  'applicable',
  'not_applicable',
  'modified',
];

export interface EvidenceItem {
  key: string;
  title: string;
  tracker: string;
}

export interface ConformityRow {
  key: string;
  reference: string;
  title: string;
  standard: string;
  applicability: Applicability;
  justification: string;
  evidence: EvidenceItem[];
  covered: boolean;
}

export interface ConformityTotals {
  clauses: number;
  applicable: number;
  notApplicable: number;
  modified: number;
  covered: number;
  /** `null` quand aucune clause n'est applicable : le taux n'est pas calculable, l'état est dit. */
  rate: number | null;
}

export interface Conformity {
  category: string | null;
  categories: string[];
  totals: ConformityTotals;
  rows: ConformityRow[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const applicabilityOf = (value: unknown): Applicability =>
  value === 'not_applicable' || value === 'modified' ? value : 'applicable';

/** Lit la réponse de `Normative_conformity` ; `null` si la forme est illisible. */
export function parseConformity(raw: unknown): Conformity | null {
  if (!isRecord(raw) || !isRecord(raw['totals'])) return null;
  const totals = raw['totals'];
  const rows: ConformityRow[] = [];
  if (Array.isArray(raw['rows']))
    for (const item of raw['rows']) {
      if (
        !isRecord(item) ||
        typeof item['key'] !== 'string' ||
        typeof item['reference'] !== 'string'
      )
        continue;
      const evidence: EvidenceItem[] = [];
      if (Array.isArray(item['evidence']))
        for (const e of item['evidence'])
          if (isRecord(e) && typeof e['key'] === 'string')
            evidence.push({
              key: e['key'],
              title: str(e['title'], e['key']),
              tracker: str(e['tracker']),
            });
      rows.push({
        key: item['key'],
        reference: item['reference'],
        title: str(item['title']),
        standard: str(item['standard']),
        applicability: applicabilityOf(item['applicability']),
        justification: str(item['justification']),
        evidence,
        covered: item['covered'] === true,
      });
    }
  return {
    category: typeof raw['category'] === 'string' ? raw['category'] : null,
    categories: Array.isArray(raw['categories'])
      ? raw['categories'].filter((c): c is string => typeof c === 'string')
      : [],
    totals: {
      clauses: num(totals['clauses']),
      applicable: num(totals['applicable']),
      notApplicable: num(totals['notApplicable']),
      modified: num(totals['modified']),
      covered: num(totals['covered']),
      rate: typeof totals['rate'] === 'number' ? totals['rate'] : null,
    },
    rows,
  };
}

/** La teinte d'une applicabilité (jamais la couleur seule : le libellé est à côté). */
export function applicabilityState(a: Applicability): SemanticState {
  switch (a) {
    case 'modified':
      return 'at-risk';
    case 'not_applicable':
      return 'blocking';
    default:
      return 'validated';
  }
}

/** La teinte d'une couverture : couverte, non couverte, ou non exigée (clause non applicable). */
export function coveredState(row: Pick<ConformityRow, 'applicability' | 'covered'>): SemanticState {
  if (row.applicability === 'not_applicable') return 'in-progress';
  return row.covered ? 'validated' : 'blocking';
}

// — Tailoring (`GET /v1/projects/:p/tailoring`) ————————————————————————————————

export interface TailoringView {
  clause: string;
  category: string;
  applicability: Applicability;
  justification: string;
  updatedBy: string;
  updatedAt: string;
}

/** Lit la réponse de `Normative_tailoring` ; une réponse illisible vaut « aucun tailoring ». */
export function parseTailoring(raw: unknown): TailoringView[] {
  if (!Array.isArray(raw)) return [];
  const out: TailoringView[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item['clause'] !== 'string') continue;
    out.push({
      clause: item['clause'],
      category: str(item['category'], '*'),
      applicability: applicabilityOf(item['applicability']),
      justification: str(item['justification']),
      updatedBy: str(item['updatedBy']),
      updatedAt: str(item['updatedAt']),
    });
  }
  return out;
}

/** La décision de tailoring d'une clause pour une catégorie : la catégorie exacte, sinon « toutes » (`*`), sinon le défaut (applicable). */
export function tailoringOf(
  tailoring: readonly TailoringView[],
  clause: string,
  category: string,
): TailoringView | null {
  return (
    tailoring.find((t) => t.clause === clause && t.category === category) ??
    tailoring.find((t) => t.clause === clause && t.category === '*') ??
    null
  );
}

export interface TailoringMatrixRow {
  key: string;
  reference: string;
  title: string;
}

export interface TailoringCell {
  applicability: Applicability;
  justification: string;
  /** D'où vient la décision : la catégorie, « toutes » (`*`), ou le défaut (aucun tailoring posé). */
  source: 'category' | 'all' | 'default';
  updatedBy: string;
  updatedAt: string;
}

export interface TailoringMatrix {
  /** Colonnes de la matrice : les catégories de criticité du gabarit. */
  categories: string[];
  rows: TailoringMatrixRow[];
  cellOf: (clause: string, category: string) => TailoringCell;
}

/**
 * La matrice de tailoring (clause × catégorie) : une ligne par clause en vigueur, une colonne par catégorie
 * de criticité du gabarit ; la cellule lit la décision posée pour la catégorie, sinon « toutes », sinon le
 * défaut « applicable ».
 */
export function tailoringMatrixOf(
  rows: readonly Pick<ConformityRow, 'key' | 'reference' | 'title'>[],
  categories: readonly string[],
  tailoring: readonly TailoringView[],
): TailoringMatrix {
  const byClause = new Map(tailoring.map((t) => [`${t.clause}|${t.category}`, t]));
  const cellOf = (clause: string, category: string): TailoringCell => {
    const exact = byClause.get(`${clause}|${category}`);
    if (exact)
      return {
        applicability: exact.applicability,
        justification: exact.justification,
        source: 'category',
        updatedBy: exact.updatedBy,
        updatedAt: exact.updatedAt,
      };
    const all = byClause.get(`${clause}|*`);
    if (all)
      return {
        applicability: all.applicability,
        justification: all.justification,
        source: 'all',
        updatedBy: all.updatedBy,
        updatedAt: all.updatedAt,
      };
    return {
      applicability: 'applicable',
      justification: '',
      source: 'default',
      updatedBy: '',
      updatedAt: '',
    };
  };
  return {
    categories: [...categories],
    rows: rows.map((r) => ({ key: r.key, reference: r.reference, title: r.title })),
    cellOf,
  };
}

/** Le corps de `PUT …/tailoring` (et de `DELETE …/tailoring/:category/:clause` quand on rend applicable). */
export interface TailoringInput {
  clause: string;
  category: string;
  applicability: Applicability;
  justification: string;
}

/** La justification est obligatoire pour une clause non applicable ou modifiée (comme l'API). */
export function tailoringInputError(
  input: Pick<TailoringInput, 'applicability' | 'justification'>,
): 'justification' | null {
  return input.applicability !== 'applicable' && input.justification.trim() === ''
    ? 'justification'
    : null;
}

// — Import de clauses (`POST /v1/projects/:p/clauses/import`) ————————————————————

export interface ImportLine {
  line: number;
  reference: string;
  status: 'created' | 'updated' | 'unchanged' | 'error';
  key?: string;
  message?: string;
}

export interface ImportReport {
  created: number;
  updated: number;
  unchanged: number;
  errors: number;
  lines: ImportLine[];
}

/** Lit le rapport d'import ; `null` si la forme est illisible. */
export function parseImportReport(raw: unknown): ImportReport | null {
  if (!isRecord(raw)) return null;
  const lines: ImportLine[] = [];
  if (Array.isArray(raw['lines']))
    for (const item of raw['lines']) {
      if (
        !isRecord(item) ||
        typeof item['line'] !== 'number' ||
        typeof item['reference'] !== 'string'
      )
        continue;
      const status = item['status'];
      lines.push({
        line: item['line'],
        reference: item['reference'],
        status:
          status === 'created' ||
          status === 'updated' ||
          status === 'unchanged' ||
          status === 'error'
            ? status
            : 'error',
        ...(typeof item['key'] === 'string' ? { key: item['key'] } : {}),
        ...(typeof item['message'] === 'string' ? { message: item['message'] } : {}),
      });
    }
  return {
    created: num(raw['created']),
    updated: num(raw['updated']),
    unchanged: num(raw['unchanged']),
    errors: num(raw['errors']),
    lines,
  };
}

/** La teinte d'une ligne d'import : créée, mise à jour, inchangée, en erreur. */
export function importLineState(status: ImportLine['status']): SemanticState | 'neutral' {
  switch (status) {
    case 'created':
      return 'validated';
    case 'updated':
      return 'in-progress';
    case 'error':
      return 'blocking';
    default:
      return 'neutral';
  }
}

// — Phases, critères et gates (`GET /v1/projects/:p/template`) ————————————————————

export type PhaseDecision = 'go' | 'go_with_reserves' | 'no_go';

export const PHASE_DECISIONS: readonly PhaseDecision[] = ['go', 'go_with_reserves', 'no_go'];

export interface PhaseCriterion {
  label: string;
  stage: 'exit' | 'entry';
  phase: string;
  manual: boolean;
  met: boolean;
  remaining: number;
  checkedBy?: string;
  checkedAt?: string;
  note?: string;
}

export interface PhaseRecord {
  plannedStart: string | null;
  plannedEnd: string | null;
  reviewPlannedOn: string | null;
  reviewHeldOn: string | null;
  decision: PhaseDecision | null;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string;
}

export interface PhaseEntry {
  key: string;
  name: string;
  review: string;
  offTemplate: boolean;
  record: PhaseRecord;
}

export interface PhaseHistoryEntry {
  phase: string;
  field: 'planned_end' | 'review_planned_on';
  from: string | null;
  to: string | null;
  by: string;
  at: string;
}

export interface PhaseCheck {
  key: string;
  name: string;
  review: string;
  next: string | null;
  record: PhaseRecord;
  qaDecides: boolean;
  criteria: PhaseCriterion[];
  canAdvance: boolean;
}

export interface TemplateStatus {
  templateKey: string | null;
  version: string | null;
  latest: string | null;
  upgradable: boolean;
  criticality: string | null;
  phase: string | null;
  phaseCheck: PhaseCheck | null;
  phases: PhaseEntry[];
  phaseHistory: PhaseHistoryEntry[];
}

const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const dayOrNull = (value: unknown): string | null =>
  typeof value === 'string' && DAY.test(value) ? value : null;

const decisionOf = (value: unknown): PhaseDecision | null =>
  value === 'go' || value === 'go_with_reserves' || value === 'no_go' ? value : null;

const recordOf = (raw: unknown): PhaseRecord => {
  const r = isRecord(raw) ? raw : {};
  return {
    plannedStart: dayOrNull(r['plannedStart']),
    plannedEnd: dayOrNull(r['plannedEnd']),
    reviewPlannedOn: dayOrNull(r['reviewPlannedOn']),
    reviewHeldOn: dayOrNull(r['reviewHeldOn']),
    decision: decisionOf(r['decision']),
    decidedBy: typeof r['decidedBy'] === 'string' ? r['decidedBy'] : null,
    decidedAt: typeof r['decidedAt'] === 'string' ? r['decidedAt'] : null,
    note: str(r['note']),
  };
};

/** Lit la réponse de `ProjectTemplate_status` ; `null` si la forme est illisible. */
export function parseTemplateStatus(raw: unknown): TemplateStatus | null {
  if (!isRecord(raw)) return null;
  const check = isRecord(raw['phaseCheck']) ? raw['phaseCheck'] : null;
  const criteria: PhaseCriterion[] = [];
  if (check && Array.isArray(check['criteria']))
    for (const item of check['criteria']) {
      if (!isRecord(item) || typeof item['label'] !== 'string') continue;
      criteria.push({
        label: item['label'],
        stage: item['stage'] === 'entry' ? 'entry' : 'exit',
        phase: str(item['phase']),
        manual: item['manual'] === true,
        met: item['met'] === true,
        remaining: num(item['remaining']),
        ...(typeof item['checkedBy'] === 'string' ? { checkedBy: item['checkedBy'] } : {}),
        ...(typeof item['checkedAt'] === 'string' ? { checkedAt: item['checkedAt'] } : {}),
        ...(typeof item['note'] === 'string' ? { note: item['note'] } : {}),
      });
    }
  const phases: PhaseEntry[] = [];
  if (Array.isArray(raw['phases']))
    for (const item of raw['phases']) {
      if (!isRecord(item) || typeof item['key'] !== 'string') continue;
      phases.push({
        key: item['key'],
        name: str(item['name'], item['key']),
        review: str(item['review']),
        offTemplate: item['offTemplate'] === true,
        record: recordOf(item['record']),
      });
    }
  const phaseHistory: PhaseHistoryEntry[] = [];
  if (Array.isArray(raw['phaseHistory']))
    for (const item of raw['phaseHistory']) {
      if (!isRecord(item) || typeof item['phase'] !== 'string') continue;
      phaseHistory.push({
        phase: item['phase'],
        field: item['field'] === 'review_planned_on' ? 'review_planned_on' : 'planned_end',
        from: dayOrNull(item['from']),
        to: dayOrNull(item['to']),
        by: str(item['by']),
        at: str(item['at']),
      });
    }
  return {
    templateKey: typeof raw['templateKey'] === 'string' ? raw['templateKey'] : null,
    version: typeof raw['version'] === 'string' ? raw['version'] : null,
    latest: typeof raw['latest'] === 'string' ? raw['latest'] : null,
    upgradable: raw['upgradable'] === true,
    criticality: typeof raw['criticality'] === 'string' ? raw['criticality'] : null,
    phase: typeof raw['phase'] === 'string' ? raw['phase'] : null,
    phaseCheck: check
      ? {
          key: str(check['key']),
          name: str(check['name'], str(check['key'])),
          review: str(check['review']),
          next: typeof check['next'] === 'string' ? check['next'] : null,
          record: recordOf(check['record']),
          qaDecides: check['qaDecides'] === true,
          criteria,
          canAdvance: check['canAdvance'] === true,
        }
      : null,
    phases,
    phaseHistory,
  };
}

/** La teinte d'une décision de gate. */
export function decisionState(d: PhaseDecision): SemanticState {
  switch (d) {
    case 'go':
      return 'validated';
    case 'go_with_reserves':
      return 'at-risk';
    default:
      return 'blocking';
  }
}

/** La teinte d'un critère : rempli, à confirmer (manuel), ou non rempli avec le nombre restant. */
export function criterionState(c: Pick<PhaseCriterion, 'manual' | 'met'>): SemanticState {
  if (c.met) return 'validated';
  return c.manual ? 'at-risk' : 'blocking';
}

/** Le corps de `POST …/template/phase/advance`. */
export interface AdvanceInput {
  decision?: PhaseDecision;
  note?: string;
  heldOn?: string;
}

/** Un « no-go » peut être enregistré sans que les critères soient remplis ; toute autre décision exige `canAdvance`. */
export function canDecideGate(
  check: Pick<PhaseCheck, 'canAdvance'>,
  decision: PhaseDecision,
): boolean {
  return decision === 'no_go' || check.canAdvance;
}

/** La note est obligatoire pour une décision autre que « go » (comme la v1). */
export function advanceInputError(input: AdvanceInput): 'note' | null {
  return input.decision !== undefined && input.decision !== 'go' && (input.note ?? '').trim() === ''
    ? 'note'
    : null;
}
