/**
 * Modèle pur de « Créer un scénario » (L80, phase L) : `POST /v1/portfolios/:clé/scenarios` (admin, pmo, module
 * `ppm.demand`), corps `ScenarioInput = { name 1..100, changes[1..30] }`, chaque changement :
 * - `shift_ticket` : `{ ticket 1..60, shiftDays entier −365..365 }` (décaler un ticket) ;
 * - `allocate` : `{ team /^[a-z0-9][a-z0-9-]{1,29}$/, project /^[A-Z][A-Z0-9]{1,9}$/, from, to (AAAA-MM-JJ), fte ]0, 20] }`
 *   (réallouer des ETP d'une équipe sur un projet) ;
 * - `budget_delta` : `{ project, amount −1e9..1e9 }` (écart budgétaire, en euros).
 *
 * Un scénario n'écrit rien dans le plan officiel : il est évalué ensuite (`…/evaluate`, livré en L57).
 */

export type ChangeKind = 'shift_ticket' | 'allocate' | 'budget_delta';
export const CHANGE_KINDS: readonly ChangeKind[] = ['shift_ticket', 'allocate', 'budget_delta'];
export const SCENARIO_NAME_MAX = 100;
export const CHANGES_MAX = 30;

const TEAM_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const PROJECT_RE = /^[A-Z][A-Z0-9]{1,9}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Un changement du formulaire : tous les champs, seuls ceux du type choisi comptent. `id` : identifiant local. */
export interface ChangeDraft {
  id: string;
  kind: ChangeKind;
  ticket: string;
  shiftDays: string;
  team: string;
  project: string;
  from: string | null;
  to: string | null;
  fte: string;
  amount: string;
}

export const emptyChange = (id: string, kind: ChangeKind = 'shift_ticket'): ChangeDraft => ({
  id,
  kind,
  ticket: '',
  shiftDays: '',
  team: '',
  project: '',
  from: null,
  to: null,
  fte: '',
  amount: '',
});

/** Un nombre saisi (virgule décimale acceptée, espaces ignorés) ; `null` si illisible. */
export function numberOf(raw: string): number | null {
  const text = raw.replace(/[\s  ]/g, '').replace(',', '.');
  if (text === '' || !/^[-+]?\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

export type ChangeProblem =
  | 'ticket'
  | 'shift'
  | 'team'
  | 'project'
  | 'dates'
  | 'order'
  | 'fte'
  | 'amount';

export function changeProblems(change: ChangeDraft): ChangeProblem[] {
  const problems: ChangeProblem[] = [];
  if (change.kind === 'shift_ticket') {
    const ticket = change.ticket.trim();
    if (ticket === '' || ticket.length > 60) problems.push('ticket');
    const shift = numberOf(change.shiftDays);
    if (shift === null || !Number.isInteger(shift) || shift === 0 || Math.abs(shift) > 365)
      problems.push('shift');
    return problems;
  }
  if (!PROJECT_RE.test(change.project)) problems.push('project');
  if (change.kind === 'allocate') {
    if (!TEAM_RE.test(change.team)) problems.push('team');
    if (
      change.from === null ||
      change.to === null ||
      !DAY_RE.test(change.from) ||
      !DAY_RE.test(change.to)
    )
      problems.push('dates');
    else if (change.to < change.from) problems.push('order');
    const fte = numberOf(change.fte);
    if (fte === null || fte <= 0 || fte > 20) problems.push('fte');
    return problems;
  }
  const amount = numberOf(change.amount);
  if (amount === null || amount === 0 || Math.abs(amount) > 1e9) problems.push('amount');
  return problems;
}

export type ChangeBody =
  | { kind: 'shift_ticket'; ticket: string; shiftDays: number }
  | { kind: 'allocate'; team: string; project: string; from: string; to: string; fte: number }
  | { kind: 'budget_delta'; project: string; amount: number };

export function changeBodyOf(change: ChangeDraft): ChangeBody | null {
  if (changeProblems(change).length > 0) return null;
  if (change.kind === 'shift_ticket')
    return {
      kind: 'shift_ticket',
      ticket: change.ticket.trim().toUpperCase(),
      shiftDays: numberOf(change.shiftDays)!,
    };
  if (change.kind === 'allocate')
    return {
      kind: 'allocate',
      team: change.team,
      project: change.project,
      from: change.from!,
      to: change.to!,
      fte: numberOf(change.fte)!,
    };
  return { kind: 'budget_delta', project: change.project, amount: numberOf(change.amount)! };
}

export interface ScenarioBody {
  name: string;
  changes: ChangeBody[];
}

/** Le corps du `POST` ; `null` si le nom ou un changement est invalide, ou si le nombre de changements sort de 1..30. */
export function scenarioBodyOf(name: string, changes: readonly ChangeDraft[]): ScenarioBody | null {
  const n = name.trim();
  if (n === '' || n.length > SCENARIO_NAME_MAX) return null;
  if (changes.length < 1 || changes.length > CHANGES_MAX) return null;
  const bodies = changes.map(changeBodyOf);
  if (bodies.some((b) => b === null)) return null;
  return { name: n, changes: bodies as ChangeBody[] };
}
