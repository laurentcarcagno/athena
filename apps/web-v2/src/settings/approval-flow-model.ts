/**
 * Modèle pur du lot L77 (phase L) : circuit d'approbation d'un tracker.
 *
 * Sources (API figée) :
 * - `GET /v1/projects/:p/trackers/:t/approval-flow` (`ItemApproval_flow`) → `{ enabled, configured, steps[{ id,
 *   position, name, kind: 'review' | 'approval', approvers[{ subject, displayName }], role: 'athena-qa' | null,
 *   minApprovals }] }` ;
 * - `PUT …/approval-flow` (`ItemApproval_setFlow`, admin et pm) : `FlowInput = { enabled, steps[1..20] }`, chaque
 *   étape `{ name 1..120, kind, approvers[≤ 50 sujets connus], role?: 'athena-qa', minApprovals 1..20 }` ; une étape
 *   désigne des personnes ou le rôle assurance qualité ; sans ce rôle, le nombre de décisions requises ne dépasse pas
 *   le nombre de personnes désignées. Le PUT remplace le circuit et **invalide les décisions en cours** sur les tickets
 *   du tracker.
 *
 * L'API n'a pas d'opération d'aperçu : l'aperçu d'impact est calculé ici (B-19).
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

export type StepKind = 'review' | 'approval';
export const STEP_KINDS: readonly StepKind[] = ['review', 'approval'];
export const QA_ROLE = 'athena-qa';

export interface Approver {
  subject: string;
  displayName: string;
}

export interface FlowStepView {
  name: string;
  kind: StepKind;
  approvers: Approver[];
  qa: boolean;
  minApprovals: number;
}

export interface FlowView {
  configured: boolean;
  enabled: boolean;
  steps: FlowStepView[];
}

export const NO_FLOW: FlowView = { configured: false, enabled: false, steps: [] };

/** Lit `GET …/approval-flow` ; une étape sans nom est écartée, un type inconnu vaut « approbation ». */
export function readFlow(raw: unknown): FlowView {
  if (!isRecord(raw)) return NO_FLOW;
  const steps: FlowStepView[] = [];
  if (Array.isArray(raw['steps']))
    for (const row of raw['steps']) {
      if (!isRecord(row)) continue;
      const name = asString(row['name']);
      if (name === '') continue;
      const approvers: Approver[] = Array.isArray(row['approvers'])
        ? row['approvers'].flatMap((a) => {
            if (!isRecord(a)) return [];
            const subject = asString(a['subject']);
            return subject === ''
              ? []
              : [{ subject, displayName: asString(a['displayName']) || subject }];
          })
        : [];
      const min = row['minApprovals'];
      steps.push({
        name,
        kind: row['kind'] === 'review' ? 'review' : 'approval',
        approvers,
        qa: row['role'] === QA_ROLE,
        minApprovals: typeof min === 'number' && Number.isInteger(min) && min >= 1 ? min : 1,
      });
    }
  return {
    configured: raw['configured'] === true,
    enabled: raw['enabled'] === true,
    steps,
  };
}

export const STEP_NAME_MAX = 120;
export const STEPS_MAX = 20;
export const APPROVERS_MAX = 50;

/** Une étape du formulaire ; `id` : identifiant local, stable pendant l'édition (clé React, focus). */
export interface StepDraft {
  id: string;
  name: string;
  kind: StepKind;
  approvers: string[];
  qa: boolean;
  minApprovals: string;
}

export interface FlowDraft {
  enabled: boolean;
  steps: StepDraft[];
}

export const stepDraftOf = (step: FlowStepView, id: string): StepDraft => ({
  id,
  name: step.name,
  kind: step.kind,
  approvers: step.approvers.map((a) => a.subject),
  qa: step.qa,
  minApprovals: String(step.minApprovals),
});

export const emptyStep = (id: string): StepDraft => ({
  id,
  name: '',
  kind: 'approval',
  approvers: [],
  qa: false,
  minApprovals: '1',
});

/** Le formulaire repart du circuit lu ; un tracker sans circuit commence avec une étape vide, circuit activé. */
export function flowDraftOf(flow: FlowView): FlowDraft {
  if (!flow.configured || flow.steps.length === 0)
    return { enabled: true, steps: [emptyStep('s1')] };
  return {
    enabled: flow.enabled,
    steps: flow.steps.map((step, i) => stepDraftOf(step, `s${i + 1}`)),
  };
}

export type StepProblem = 'name' | 'designee' | 'min' | 'tooMany';

/** Les problèmes d'une étape, en miroir de `StepInput`. */
export function stepProblems(step: StepDraft): StepProblem[] {
  const problems: StepProblem[] = [];
  const name = step.name.trim();
  if (name === '' || name.length > STEP_NAME_MAX) problems.push('name');
  const approvers = new Set(step.approvers);
  if (approvers.size === 0 && !step.qa) problems.push('designee');
  if (approvers.size > APPROVERS_MAX) problems.push('tooMany');
  const min = Number(step.minApprovals.trim());
  if (
    !Number.isInteger(min) ||
    min < 1 ||
    min > 20 ||
    (!step.qa && approvers.size > 0 && min > approvers.size)
  )
    problems.push('min');
  return problems;
}

export interface StepBody {
  name: string;
  kind: StepKind;
  approvers: string[];
  role: typeof QA_ROLE | null;
  minApprovals: number;
}

export interface FlowBody {
  enabled: boolean;
  steps: StepBody[];
}

/** Le corps de `PUT …/approval-flow` ; `null` si une étape a un problème ou si le nombre d'étapes sort de 1..20. */
export function flowBodyOf(draft: FlowDraft): FlowBody | null {
  if (draft.steps.length < 1 || draft.steps.length > STEPS_MAX) return null;
  if (draft.steps.some((s) => stepProblems(s).length > 0)) return null;
  return {
    enabled: draft.enabled,
    steps: draft.steps.map((s) => ({
      name: s.name.trim(),
      kind: s.kind,
      approvers: [...new Set(s.approvers)],
      role: s.qa ? QA_ROLE : null,
      minApprovals: Number(s.minApprovals.trim()),
    })),
  };
}

/** Déplace l'étape `index` de `delta` (−1 : monter, +1 : descendre) ; hors bornes, le formulaire ne change pas. */
export function moveStep(draft: FlowDraft, index: number, delta: -1 | 1): FlowDraft {
  const target = index + delta;
  if (index < 0 || index >= draft.steps.length || target < 0 || target >= draft.steps.length)
    return draft;
  const steps = [...draft.steps];
  const [moved] = steps.splice(index, 1);
  steps.splice(target, 0, moved!);
  return { ...draft, steps };
}

/** Le circuit enregistré équivaut-il au formulaire ? (comparaison des corps, ordre des personnes compris) */
export function flowUnchanged(flow: FlowView, body: FlowBody): boolean {
  if (!flow.configured) return false;
  const before = flowBodyOf(flowDraftOf(flow));
  return before !== null && JSON.stringify(before) === JSON.stringify(body);
}

/** L'aperçu de l'enregistrement : activation, étapes avant et après, décisions en cours invalidées. */
export interface FlowImpact {
  activation: 'enabled' | 'disabled' | 'unchanged';
  created: boolean;
  stepsBefore: number;
  stepsAfter: number;
  /** Le PUT invalide toujours les décisions en cours sur les tickets du tracker. */
  invalidates: true;
}

export function flowImpactOf(flow: FlowView, body: FlowBody): FlowImpact {
  const wasEnabled = flow.configured && flow.enabled;
  return {
    activation: body.enabled === wasEnabled ? 'unchanged' : body.enabled ? 'enabled' : 'disabled',
    created: !flow.configured,
    stepsBefore: flow.steps.length,
    stepsAfter: body.steps.length,
    invalidates: true,
  };
}
