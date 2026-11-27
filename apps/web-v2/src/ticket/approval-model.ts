/**
 * Le circuit d'approbation d'un ticket (`GET …/artifacts/:key/approval`) : étapes ordonnées définies sur le tracker, décisions
 * nominatives et horodatées, étape courante et droit de décider de la personne connectée. L'API ne type pas ses réponses : la
 * lecture est défensive, une valeur qu'on ne comprend pas prend la valeur la plus sûre (étape en attente, pas de décision).
 * Fonctions pures.
 */

export type ApprovalState = 'not_required' | 'pending' | 'approved' | 'rejected';
export type StepState = 'done' | 'current' | 'waiting' | 'rejected';
export type DecisionKind = 'approved' | 'rejected';

export interface ApprovalDecision {
  approver: string;
  approverName: string;
  decision: DecisionKind;
  comment: string;
  decidedAt: string;
}

export interface ApprovalStep {
  id: string;
  position: number;
  name: string;
  kind: 'review' | 'approval';
  approvers: Array<{ subject: string; displayName: string }>;
  role: 'athena-qa' | null;
  minApprovals: number;
  state: StepState;
  decisions: ApprovalDecision[];
}

export interface ApprovalView {
  configured: boolean;
  enabled: boolean;
  state: ApprovalState;
  currentStep: number | null;
  steps: ApprovalStep[];
  invalidated: { at: string; version: number | null; count: number } | null;
  canDecide: boolean;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const recordOf = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const numberOf = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const boolOf = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const STATES: readonly ApprovalState[] = ['not_required', 'pending', 'approved', 'rejected'];
const STEP_STATES: readonly StepState[] = ['done', 'current', 'waiting', 'rejected'];
const DECISIONS: readonly DecisionKind[] = ['approved', 'rejected'];

function parseDecision(raw: unknown): ApprovalDecision | null {
  const row = recordOf(raw);
  if (!row) return null;
  const decision = text(row['decision']);
  if (!DECISIONS.includes(decision as DecisionKind)) return null;
  return {
    approver: text(row['approver']),
    approverName: text(row['approverName']),
    decision: decision as DecisionKind,
    comment: text(row['comment']),
    decidedAt: text(row['decidedAt']),
  };
}

function parseStep(raw: unknown): ApprovalStep | null {
  const row = recordOf(raw);
  if (!row) return null;
  const id = text(row['id']);
  if (id === '') return null;
  const kind = text(row['kind']) === 'review' ? 'review' : 'approval';
  const state = text(row['state']);
  const approvers = (Array.isArray(row['approvers']) ? row['approvers'] : []).flatMap(
    (item): Array<{ subject: string; displayName: string }> => {
      const person = recordOf(item);
      if (!person) return [];
      const subject = text(person['subject']);
      if (subject === '') return [];
      return [{ subject, displayName: text(person['displayName']) || subject }];
    },
  );
  return {
    id,
    position: numberOf(row['position'], 0),
    name: text(row['name']),
    kind,
    approvers,
    role: text(row['role']) === 'athena-qa' ? 'athena-qa' : null,
    minApprovals: Math.max(1, numberOf(row['minApprovals'], 1)),
    state: STEP_STATES.includes(state as StepState) ? (state as StepState) : 'waiting',
    decisions: (Array.isArray(row['decisions']) ? row['decisions'] : []).flatMap((item) => {
      const decision = parseDecision(item);
      return decision ? [decision] : [];
    }),
  };
}

/** La vue du circuit d'approbation, avec les valeurs sûres pour tout ce qui manque. */
export function parseApproval(raw: unknown): ApprovalView {
  const row = recordOf(raw);
  if (!row)
    return {
      configured: false,
      enabled: false,
      state: 'not_required',
      currentStep: null,
      steps: [],
      invalidated: null,
      canDecide: false,
    };
  const state = text(row['state']);
  const invalidatedRow = recordOf(row['invalidated']);
  return {
    configured: boolOf(row['configured'], false),
    enabled: boolOf(row['enabled'], false),
    state: STATES.includes(state as ApprovalState) ? (state as ApprovalState) : 'not_required',
    currentStep: typeof row['currentStep'] === 'number' ? (row['currentStep'] as number) : null,
    steps: (Array.isArray(row['steps']) ? row['steps'] : []).flatMap((item) => {
      const step = parseStep(item);
      return step ? [step] : [];
    }),
    invalidated: invalidatedRow
      ? {
          at: text(invalidatedRow['at']),
          version:
            typeof invalidatedRow['version'] === 'number'
              ? (invalidatedRow['version'] as number)
              : null,
          count: numberOf(invalidatedRow['count'], 0),
        }
      : null,
    canDecide: boolOf(row['canDecide'], false),
  };
}

/** Le nombre de décisions favorables d'une étape. */
export const approvalsOf = (step: ApprovalStep): number =>
  step.decisions.filter((decision) => decision.decision === 'approved').length;
