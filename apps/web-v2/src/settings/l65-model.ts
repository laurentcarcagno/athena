import { readBoards, type BoardRow } from '../board/board-model';

/**
 * Le modèle des quatre sections livrées en L65 sur `/p/:p/parametres/:s` (phase J) : Boards, Automatisations,
 * Baselines et Approbations. Fonctions pures, sans rendu ni appel d'API ; les lectures sont défensives (une forme
 * illisible vaut « vide ») et les validations reprennent les schémas zod de l'API figée.
 *
 * Contrat de l'API :
 * - boards : `GET /v1/projects/{project}/boards` → `[{ key, name, trackerKeys }]` ; `POST …/boards` →
 *   `{ key, name, trackerKeys[1..20], columns[1..12] : { name[1..100], statuses[0..20], wipLimit? entier ≥ 1 } }` → `{ key }` ;
 *   pas de modification ni de suppression de board côté API ;
 * - automatisations : `GET …/automations` → `RuleView[]` ; `POST …/automations` (`RuleSchema` : nom 1..200, déclencheur,
 *   `everyMinutes` 5..10080 avec condition non vide exigés pour `schedule`, condition ≤ 1000, actions 1..10 :
 *   `comment` corps 1..2000, `transition` nom 1..200, `update` `values` record string ≤ 2000 / nombre / booléen / null) → `{ id }` ;
 *   `POST /v1/automations/{id}/{enable|disable}` → 204 ; `GET /v1/automations/{id}/runs` → `[{ artifactKey, status, detail, at }]` ;
 * - baselines : `GET …/baselines` → `BaselineView[]` ; `POST …/baselines` `{ name 1..61 }` → `BaselineView` ;
 *   `GET …/baselines-diff?from=&to=` → `BaselineDiff` ; `GET …/baselines-diff/export?from=&to=` → `{ filename, csv }` ;
 * - approbations : `GET …/approvals` → `ApprovalObject[]` ; `PUT …/approvals/{type}/{ref}/required` `{ required }` ;
 *   `POST …/approvals/{type}/{ref}/decision` `{ decision: approved|rejected, comment ≤ 2000 }` → `ApprovalObject`.
 *
 * Règle de la phase J : toute modification de configuration affiche un aperçu d'impact **avant** validation. L'API
 * n'a pas d'opération d'aperçu pour ces ressources (B-19, B-21) : l'aperçu est calculé ici depuis les lectures
 * (`boardImpactOf`, `ruleImpactOf`, `toggleImpactOf`, `baselineImpactOf`, `approvalImpactOf`) et rendu dans la
 * fenêtre avant le bouton « Valider ».
 */

export { readBoards, type BoardRow };

// ————————————————————————————————————————————————————————————————————————————
// Boards (tag Agile)

/** Clé de board de l'API (`BoardBody.key`). */
export const BOARD_KEY = /^[a-z][a-z0-9-]{0,39}$/;

/** Une colonne de board saisie (`BoardBody.columns[]`). */
export interface BoardColumnInput {
  name: string;
  statuses: string[];
  wipLimit?: number;
}

/** Le brouillon du formulaire de création de board. */
export interface BoardDraft {
  key: string;
  name: string;
  trackerKeys: string[];
  columns: BoardColumnInput[];
}

/**
 * Les colonnes saisies une par ligne : « nom=statut1,statut2|limite » (comme la v1). Une ligne sans nom est
 * écartée ; une limite non entière ou nulle est ignorée.
 */
export function parseColumns(raw: string): BoardColumnInput[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [head = '', wip = ''] = line.split('|');
      const [name = '', statuses = ''] = head.split('=');
      const limit = wip.trim() === '' ? Number.NaN : Number(wip.trim());
      return {
        name: name.trim(),
        statuses: statuses
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        ...(Number.isInteger(limit) && limit >= 1 ? { wipLimit: limit } : {}),
      };
    })
    .filter((column) => column.name !== '');
}

/**
 * Le corps de `POST /v1/projects/{project}/boards` (`BoardBody`) ; `null` si le brouillon est invalide
 * (clé, nom 1..200, 1..20 trackers, 1..12 colonnes, nom de colonne 1..100, 0..20 statuts, limite entière ≥ 1).
 */
export function boardBodyOf(draft: BoardDraft): {
  key: string;
  name: string;
  trackerKeys: string[];
  columns: { name: string; statuses: string[]; wipLimit?: number }[];
} | null {
  const key = draft.key.trim();
  const name = draft.name.trim();
  const trackerKeys = [...new Set(draft.trackerKeys.map((t) => t.trim()).filter(Boolean))];
  const columns = draft.columns
    .map((c) => ({
      name: c.name.trim(),
      statuses: [...new Set(c.statuses.map((s) => s.trim()).filter(Boolean))],
      ...(c.wipLimit !== undefined ? { wipLimit: c.wipLimit } : {}),
    }))
    .filter((c) => c.name !== '');
  if (!BOARD_KEY.test(key)) return null;
  if (name === '' || name.length > 200) return null;
  if (trackerKeys.length < 1 || trackerKeys.length > 20) return null;
  if (columns.length < 1 || columns.length > 12) return null;
  for (const c of columns) {
    if (c.name.length > 100) return null;
    if (c.statuses.length > 20) return null;
    if (c.wipLimit !== undefined && (!Number.isInteger(c.wipLimit) || c.wipLimit < 1)) return null;
  }
  return { key, name, trackerKeys, columns };
}

/** L'aperçu d'impact d'une création de board (calculé côté client, règle de la phase J). */
export interface BoardImpact {
  key: string;
  name: string;
  trackerCount: number;
  columnCount: number;
  columns: { name: string; statuses: string[]; wipLimit?: number }[];
}

export function boardImpactOf(draft: BoardDraft): BoardImpact | null {
  const body = boardBodyOf(draft);
  if (body === null) return null;
  return {
    key: body.key,
    name: body.name,
    trackerCount: body.trackerKeys.length,
    columnCount: body.columns.length,
    columns: body.columns,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Automatisations (tag Integrations)

/** Les déclencheurs de l'API (`RuleSchema.trigger`). */
export const RULE_TRIGGERS = [
  'artifact.created',
  'artifact.updated',
  'artifact.transitioned',
  'comment.created',
  'code.linked',
  'schedule',
] as const;
export type RuleTrigger = (typeof RULE_TRIGGERS)[number];
export const isRuleTrigger = (value: unknown): value is RuleTrigger =>
  typeof value === 'string' && (RULE_TRIGGERS as readonly string[]).includes(value);

/** Les trois types d'action de l'API (`ActionSchema`). */
export const RULE_ACTION_TYPES = ['comment', 'transition', 'update'] as const;
export type RuleActionType = (typeof RULE_ACTION_TYPES)[number];

/** Une action en cours de saisie (la v1 : `update` porte un champ et une valeur). */
export type RuleActionDraft =
  | { type: 'comment'; body: string }
  | { type: 'transition'; name: string }
  | { type: 'update'; field: string; value: string };

/** Le brouillon du formulaire « Quand / Si / Alors ». */
export interface RuleDraft {
  name: string;
  trigger: RuleTrigger;
  everyMinutes: number;
  condition: string;
  actions: RuleActionDraft[];
}

/** Les identifiants des 3 modèles prêts à l'emploi (les textes viennent du dictionnaire). */
export const RULE_TEMPLATE_IDS = ['blocking', 'approved', 'stuck'] as const;
export type RuleTemplateId = (typeof RULE_TEMPLATE_IDS)[number];

/** Les périodes proposées pour un déclencheur planifié (minutes). */
export const RULE_PERIODS = [60, 1440, 10_080] as const;

/** Le brouillon partant d'un des 3 modèles ; `texts` = `{ name, body }` du dictionnaire. */
export function templateDraftOf(
  id: RuleTemplateId,
  texts: { name: string; body: string },
): RuleDraft {
  if (id === 'blocking')
    return {
      name: texts.name,
      trigger: 'artifact.created',
      everyMinutes: 1440,
      condition: 'severity = bloquante',
      actions: [{ type: 'comment', body: texts.body }],
    };
  if (id === 'approved')
    return {
      name: texts.name,
      trigger: 'artifact.transitioned',
      everyMinutes: 1440,
      condition: 'status = approved',
      actions: [{ type: 'comment', body: texts.body }],
    };
  return {
    name: texts.name,
    trigger: 'schedule',
    everyMinutes: 1440,
    condition: 'status = blocked',
    actions: [{ type: 'comment', body: texts.body }],
  };
}

/** Un brouillon vide (« Quand / Si / Alors » à remplir). */
export const emptyRuleDraft = (): RuleDraft => ({
  name: '',
  trigger: 'artifact.created',
  everyMinutes: 1440,
  condition: '',
  actions: [{ type: 'comment', body: '' }],
});

/** Le corps de `POST /v1/projects/{project}/automations` (`RuleSchema`) ; `null` si invalide. */
export function ruleBodyOf(draft: RuleDraft): {
  name: string;
  trigger: RuleTrigger;
  everyMinutes?: number;
  condition: string;
  actions: (
    | { type: 'comment'; body: string }
    | { type: 'transition'; name: string }
    | { type: 'update'; values: Record<string, string | number | boolean | null> }
  )[];
} | null {
  const name = draft.name.trim();
  const condition = draft.condition.trim();
  if (name === '' || name.length > 200) return null;
  if (!isRuleTrigger(draft.trigger)) return null;
  if (condition.length > 1000) return null;
  if (draft.trigger === 'schedule') {
    if (
      !Number.isInteger(draft.everyMinutes) ||
      draft.everyMinutes < 5 ||
      draft.everyMinutes > 10_080
    )
      return null;
    if (condition === '') return null;
  }
  const actions: (
    | { type: 'comment'; body: string }
    | { type: 'transition'; name: string }
    | { type: 'update'; values: Record<string, string | number | boolean | null> }
  )[] = [];
  for (const action of draft.actions) {
    if (action.type === 'comment') {
      const body = action.body.trim();
      if (body === '' || body.length > 2000) return null;
      actions.push({ type: 'comment', body });
    } else if (action.type === 'transition') {
      const transition = action.name.trim();
      if (transition === '' || transition.length > 200) return null;
      actions.push({ type: 'transition', name: transition });
    } else {
      const field = action.field.trim();
      if (field === '' || field.length > 2000) return null;
      actions.push({ type: 'update', values: { [field]: action.value } });
    }
  }
  if (actions.length < 1 || actions.length > 10) return null;
  return {
    name,
    trigger: draft.trigger,
    ...(draft.trigger === 'schedule' ? { everyMinutes: draft.everyMinutes } : {}),
    condition,
    actions,
  };
}

/** Une action telle que l'API la rend (`RuleView.actions[]`). */
export type RuleActionView =
  | { type: 'comment'; body: string }
  | { type: 'transition'; name: string }
  | { type: 'update'; values: Record<string, unknown> };

/** Une règle (`GET …/automations`, `RuleView`). */
export interface RuleView {
  id: string;
  name: string;
  enabled: boolean;
  trigger: string;
  condition: string;
  actions: RuleActionView[];
}

/** Une exécution d'une règle (`GET /v1/automations/:id/runs`). */
export interface RuleRunView {
  artifactKey: string;
  status: string;
  detail: string;
  at: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';
const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const readAction = (raw: unknown): RuleActionView | null => {
  if (!isRecord(raw)) return null;
  const type = asString(raw['type']);
  if (type === 'comment') return { type, body: asString(raw['body']) };
  if (type === 'transition') return { type, name: asString(raw['name']) };
  if (type === 'update') {
    const values: Record<string, unknown> = {};
    if (isRecord(raw['values']))
      for (const [k, v] of Object.entries(raw['values']))
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null)
          values[k] = v;
    return { type, values };
  }
  return null;
};

/** Lit `GET /v1/projects/{project}/automations`. */
export function readRules(raw: unknown): RuleView[] {
  if (!Array.isArray(raw)) return [];
  const out: RuleView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = asString(row['id']);
    if (id === '') continue;
    const actions: RuleActionView[] = [];
    if (Array.isArray(row['actions']))
      for (const a of row['actions']) {
        const action = readAction(a);
        if (action) actions.push(action);
      }
    out.push({
      id,
      name: asString(row['name']) || id,
      enabled: row['enabled'] === true,
      trigger: asString(row['trigger']),
      condition: asString(row['condition']),
      actions,
    });
  }
  return out;
}

/** Lit `GET /v1/automations/:id/runs`. */
export function readRuleRuns(raw: unknown): RuleRunView[] {
  if (!Array.isArray(raw)) return [];
  const out: RuleRunView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    out.push({
      artifactKey: asString(row['artifactKey']),
      status: asString(row['status']),
      detail: asString(row['detail']),
      at: asString(row['at']),
    });
  }
  return out;
}

/**
 * Le résumé textuel d'une action lue : `comment(b)`, `transition(n)`, `update(f)` fournis par le dictionnaire.
 */
export function actionSummaryOf(
  action: RuleActionView,
  labels: {
    comment: (body: string) => string;
    transition: (name: string) => string;
    update: (fields: string) => string;
  },
): string {
  if (action.type === 'comment') {
    const body = action.body;
    return labels.comment(body.length > 40 ? `${body.slice(0, 40)}…` : body);
  }
  if (action.type === 'transition') return labels.transition(action.name);
  return labels.update(Object.keys(action.values).join(', '));
}

/** L'aperçu d'impact d'une création de règle (règle de la phase J). */
export interface RuleImpact {
  name: string;
  trigger: RuleTrigger;
  condition: string;
  everyMinutes?: number;
  actionCount: number;
}

export function ruleImpactOf(draft: RuleDraft): RuleImpact | null {
  if (ruleBodyOf(draft) === null) return null;
  return {
    name: draft.name.trim(),
    trigger: draft.trigger,
    condition: draft.condition.trim(),
    ...(draft.trigger === 'schedule' ? { everyMinutes: draft.everyMinutes } : {}),
    actionCount: draft.actions.length,
  };
}

/** L'aperçu d'impact d'une activation / désactivation (règle de la phase J). */
export function toggleImpactOf(rule: RuleView, enable: boolean): { name: string; enable: boolean } {
  return { name: rule.name, enable };
}

// ————————————————————————————————————————————————————————————————————————————
// Baselines (tag Integrations)

/** Le corps de `POST …/baselines` (`CreateBaselineBody`) ; `null` si le nom est invalide (1..61). */
export function baselineBodyOf(name: string): { name: string } | null {
  const clean = name.trim();
  if (clean === '' || clean.length > 61) return null;
  return { name: clean };
}

/** Une baseline (`GET …/baselines`, `BaselineView`). */
export interface BaselineView {
  name: string;
  gitTag: string;
  gitSha: string;
  docShas: Record<string, string | null>;
  createdBy: string;
  createdAt: string;
}

/** Lit `GET /v1/projects/{project}/baselines`. */
export function readBaselines(raw: unknown): BaselineView[] {
  if (!Array.isArray(raw)) return [];
  const out: BaselineView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const name = asString(row['name']);
    if (name === '') continue;
    const docShas: Record<string, string | null> = {};
    if (isRecord(row['docShas']))
      for (const [k, v] of Object.entries(row['docShas']))
        docShas[k] = typeof v === 'string' ? v : null;
    out.push({
      name,
      gitTag: asString(row['gitTag']),
      gitSha: asString(row['gitSha']),
      docShas,
      createdBy: asString(row['createdBy']),
      createdAt: asString(row['createdAt']),
    });
  }
  return out;
}

/** Les exigences d'une source entre deux baselines (`DocDiff`). */
export interface DocDiffView {
  source: string;
  from: string | null;
  to: string | null;
  added: { uid: string; title: string }[];
  modified: { uid: string; title: string }[];
  removed: { uid: string; title: string }[];
}

/** La comparaison de deux baselines (`GET …/baselines-diff`, `BaselineDiff`). */
export interface BaselineDiffView {
  created: string[];
  modified: string[];
  deleted: string[];
  trackers: string[];
  docs: DocDiffView[];
}

const readNodes = (raw: unknown): { uid: string; title: string }[] => {
  if (!Array.isArray(raw)) return [];
  const out: { uid: string; title: string }[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const uid = asString(row['uid']);
    if (uid === '') continue;
    out.push({ uid, title: asString(row['title']) });
  }
  return out;
};

/** Lit `GET …/baselines-diff?from=&to=`. */
export function readBaselineDiff(raw: unknown): BaselineDiffView | null {
  if (!isRecord(raw)) return null;
  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
  const docs: DocDiffView[] = [];
  if (Array.isArray(raw['docs']))
    for (const d of raw['docs']) {
      if (!isRecord(d)) continue;
      const source = asString(d['source']);
      if (source === '') continue;
      docs.push({
        source,
        from: typeof d['from'] === 'string' ? d['from'] : null,
        to: typeof d['to'] === 'string' ? d['to'] : null,
        added: readNodes(d['added']),
        modified: readNodes(d['modified']),
        removed: readNodes(d['removed']),
      });
    }
  return {
    created: strings(raw['created']),
    modified: strings(raw['modified']),
    deleted: strings(raw['deleted']),
    trackers: strings(raw['trackers']),
    docs,
  };
}

/** Le nombre total de différences d'une comparaison (comme la v1). */
export function diffCountOf(diff: BaselineDiffView): number {
  return (
    diff.created.length +
    diff.modified.length +
    diff.deleted.length +
    diff.trackers.length +
    diff.docs.reduce(
      (n, d) =>
        n + d.added.length + d.modified.length + d.removed.length + (d.from !== d.to ? 1 : 0),
      0,
    )
  );
}

/** Lit `GET …/baselines-diff/export` (`{ filename, csv }`) ; `null` si illisible. */
export function readBaselineExport(raw: unknown): { filename: string; csv: string } | null {
  if (!isRecord(raw)) return null;
  const filename = asString(raw['filename']);
  const csv = asString(raw['csv']);
  if (filename === '' || csv === '') return null;
  return { filename, csv };
}

/** Les 8 premiers caractères d'un SHA (affichage), ou `null`. */
export const shortSha = (sha: string | null): string | null =>
  sha !== null && sha !== '' ? sha.slice(0, 8) : null;

/** L'aperçu d'impact d'une création de baseline (règle de la phase J). */
export function baselineImpactOf(name: string): { name: string } | null {
  return baselineBodyOf(name);
}

// ————————————————————————————————————————————————————————————————————————————
// Approbations (tag Approval)

/** Les types d'objet approuvables (`APPROVAL_TYPES`). */
export const APPROVAL_TYPES = ['release', 'baseline'] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];
export const isApprovalType = (value: unknown): value is ApprovalType =>
  typeof value === 'string' && (APPROVAL_TYPES as readonly string[]).includes(value);

/** Les états d'approbation (`ApprovalState`). */
export const APPROVAL_STATES = ['not_required', 'pending', 'approved', 'rejected'] as const;
export type ApprovalState = (typeof APPROVAL_STATES)[number];

/** Un refus l'emporte, une approbation suffit sinon ; sans exigence ni décision, « non requise » (`approvalState`). */
export function approvalStateOf(
  requires: boolean,
  decisions: readonly { decision: string }[],
): ApprovalState {
  if (decisions.some((d) => d.decision === 'rejected')) return 'rejected';
  if (decisions.some((d) => d.decision === 'approved')) return 'approved';
  return requires ? 'pending' : 'not_required';
}

/** Une décision rendue (`ApprovalDecision`). */
export interface ApprovalDecisionView {
  approver: string;
  approverName: string;
  decision: 'approved' | 'rejected';
  comment: string;
  decidedAt: string;
}

/** Un objet approuvable (`ApprovalObject`). */
export interface ApprovalObjectView {
  type: ApprovalType;
  ref: string;
  id: string;
  requiresApproval: boolean;
  state: ApprovalState;
  decisions: ApprovalDecisionView[];
}

/** Lit `GET /v1/projects/{project}/approvals` ; l'état est celui de l'API, recalculé s'il est illisible. */
export function readApprovals(raw: unknown): ApprovalObjectView[] {
  if (!Array.isArray(raw)) return [];
  const out: ApprovalObjectView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const type = row['type'];
    const ref = asString(row['ref']);
    const id = asString(row['id']);
    if (!isApprovalType(type) || ref === '' || id === '') continue;
    const decisions: ApprovalDecisionView[] = [];
    if (Array.isArray(row['decisions']))
      for (const d of row['decisions']) {
        if (!isRecord(d)) continue;
        const decision = asString(d['decision']);
        if (decision !== 'approved' && decision !== 'rejected') continue;
        decisions.push({
          approver: asString(d['approver']),
          approverName: asString(d['approverName']),
          decision,
          comment: asString(d['comment']),
          decidedAt: asString(d['decidedAt']),
        });
      }
    const requiresApproval = row['requiresApproval'] === true;
    const state = asString(row['state']);
    out.push({
      type,
      ref,
      id,
      requiresApproval,
      state: (APPROVAL_STATES as readonly string[]).includes(state)
        ? (state as ApprovalState)
        : approvalStateOf(requiresApproval, decisions),
      decisions,
    });
  }
  return out;
}

/** Le corps de `PUT …/approvals/{type}/{ref}/required` (`RequiredInput`). */
export const requiredBodyOf = (required: boolean): { required: boolean } => ({ required });

/** Le corps de `POST …/approvals/{type}/{ref}/decision` (`DecisionInput`) ; `null` si invalide. */
export function decisionBodyOf(
  decision: string,
  comment: string,
): { decision: 'approved' | 'rejected'; comment: string } | null {
  if (decision !== 'approved' && decision !== 'rejected') return null;
  const clean = comment.trim();
  if (clean.length > 2000) return null;
  return { decision, comment: clean };
}

/** L'aperçu d'impact d'une exigence / levée d'exigence (règle de la phase J). */
export function approvalRequiredImpactOf(
  object: Pick<ApprovalObjectView, 'type' | 'ref'>,
  required: boolean,
): { type: ApprovalType; ref: string; required: boolean } {
  return { type: object.type, ref: object.ref, required };
}

/** L'aperçu d'impact d'une décision (règle de la phase J). */
export function approvalDecisionImpactOf(
  object: Pick<ApprovalObjectView, 'type' | 'ref'>,
  decision: 'approved' | 'rejected',
): { type: ApprovalType; ref: string; decision: 'approved' | 'rejected' } {
  return { type: object.type, ref: object.ref, decision };
}
