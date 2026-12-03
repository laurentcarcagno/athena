/**
 * Modèle pur du lot L75 (phase L) : informations générales du projet, dates des phases du gabarit, cycle de vie.
 *
 * Sources (API figée) :
 * - `GET/PATCH /v1/projects/:p/meta` (`ProjectMeta_get`, `ProjectMeta_patch`, admin et pm responsables) :
 *   `{ plannedStart, plannedEnd, sponsorSubject, description, capacityGranularity }`, mise à jour partielle, `null`
 *   vide un champ ; la fin prévue ne précède pas le début ; description 2 000 au plus ; sponsor = compte connu ;
 * - `GET /v1/projects/:p/template` (`ProjectTemplate_status`) → `{ templateKey, version, phase, phases[{ key, name,
 *   review, offTemplate, record: { plannedStart, plannedEnd, reviewPlannedOn, reviewHeldOn, decision, … } }] }` ;
 *   `PUT …/template/phases/:phase` (`ProjectTemplate_phaseDates`, admin et pm responsables) : `{ plannedStart?,
 *   plannedEnd?, reviewPlannedOn? }` (`null` vide), seulement pour une phase de la version épinglée du gabarit ;
 * - `GET /v1/projects/:p/lifecycle` (`Lifecycle_forProject`) → `{ state, next[{ to, name, category, permitted,
 *   reasonRequired }], history[] }` ; `POST …/lifecycle/transition` (`Lifecycle_transition`, admin, pmo, pm) :
 *   `{ to, reason }`, motif obligatoire vers une catégorie « cancelled ».
 *
 * Aucune de ces écritures n'a d'opération d'aperçu : l'aperçu d'impact est calculé ici (B-19).
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');
const asDay = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

// ————————————————————————————————————————————————————————————————————————————
// Informations générales (`/meta`)

export type Granularity = 'week' | 'month';

export interface MetaView {
  plannedStart: string | null;
  plannedEnd: string | null;
  sponsorSubject: string | null;
  sponsorName: string | null;
  description: string;
  capacityGranularity: Granularity | null;
  updatedAt: string | null;
}

export const EMPTY_META: MetaView = {
  plannedStart: null,
  plannedEnd: null,
  sponsorSubject: null,
  sponsorName: null,
  description: '',
  capacityGranularity: null,
  updatedAt: null,
};

/** Lit `GET /v1/projects/:p/meta` ; une réponse illisible vaut la méta vide. */
export function readMetaView(raw: unknown): MetaView {
  if (!isRecord(raw)) return { ...EMPTY_META };
  const g = raw['capacityGranularity'];
  return {
    plannedStart: asDay(raw['plannedStart']),
    plannedEnd: asDay(raw['plannedEnd']),
    sponsorSubject: asString(raw['sponsorSubject']) || null,
    sponsorName: asString(raw['sponsorName']) || null,
    description: asString(raw['description']),
    capacityGranularity: g === 'week' || g === 'month' ? g : null,
    updatedAt: asString(raw['updatedAt']) || null,
  };
}

/** Le formulaire des informations générales ; `''` = vide. */
export interface MetaDraft {
  plannedStart: string | null;
  plannedEnd: string | null;
  sponsorSubject: string;
  description: string;
  capacityGranularity: '' | Granularity;
}

export const metaDraftOf = (meta: MetaView): MetaDraft => ({
  plannedStart: meta.plannedStart,
  plannedEnd: meta.plannedEnd,
  sponsorSubject: meta.sponsorSubject ?? '',
  description: meta.description,
  capacityGranularity: meta.capacityGranularity ?? '',
});

export const META_DESCRIPTION_MAX = 2000;

export type MetaProblem = 'order' | 'description';

export function metaProblems(draft: MetaDraft): MetaProblem[] {
  const problems: MetaProblem[] = [];
  if (draft.plannedStart && draft.plannedEnd && draft.plannedEnd < draft.plannedStart)
    problems.push('order');
  if (draft.description.length > META_DESCRIPTION_MAX) problems.push('description');
  return problems;
}

export type MetaField =
  | 'plannedStart'
  | 'plannedEnd'
  | 'sponsorSubject'
  | 'description'
  | 'capacityGranularity';

export interface MetaPatch {
  plannedStart?: string | null;
  plannedEnd?: string | null;
  sponsorSubject?: string | null;
  description?: string;
  capacityGranularity?: Granularity | null;
}

/** Le corps de `PATCH …/meta` : les seuls champs changés ; `null` si rien ne change ou si le formulaire a un problème. */
export function metaPatchOf(meta: MetaView, draft: MetaDraft): MetaPatch | null {
  if (metaProblems(draft).length > 0) return null;
  const patch: MetaPatch = {};
  if (draft.plannedStart !== meta.plannedStart) patch.plannedStart = draft.plannedStart;
  if (draft.plannedEnd !== meta.plannedEnd) patch.plannedEnd = draft.plannedEnd;
  const sponsor = draft.sponsorSubject === '' ? null : draft.sponsorSubject;
  if (sponsor !== meta.sponsorSubject) patch.sponsorSubject = sponsor;
  if (draft.description !== meta.description) patch.description = draft.description;
  const granularity = draft.capacityGranularity === '' ? null : draft.capacityGranularity;
  if (granularity !== meta.capacityGranularity) patch.capacityGranularity = granularity;
  return Object.keys(patch).length === 0 ? null : patch;
}

/** Une ligne de l'aperçu : le champ, sa valeur avant et après (`null` = vide). */
export interface Change {
  field: MetaField;
  from: string | null;
  to: string | null;
}

/** L'aperçu d'impact de l'enregistrement : un changement par champ modifié, dans l'ordre du formulaire. */
export function metaChangesOf(meta: MetaView, patch: MetaPatch): Change[] {
  const order: MetaField[] = [
    'plannedStart',
    'plannedEnd',
    'sponsorSubject',
    'description',
    'capacityGranularity',
  ];
  const before: Record<MetaField, string | null> = {
    plannedStart: meta.plannedStart,
    plannedEnd: meta.plannedEnd,
    sponsorSubject: meta.sponsorSubject,
    description: meta.description === '' ? null : meta.description,
    capacityGranularity: meta.capacityGranularity,
  };
  return order
    .filter((field) => field in patch)
    .map((field) => {
      const to = patch[field];
      return { field, from: before[field], to: to === undefined || to === '' ? null : to };
    });
}

// ————————————————————————————————————————————————————————————————————————————
// Phases du gabarit (`/template`)

export interface PhaseView {
  key: string;
  name: string;
  review: string;
  offTemplate: boolean;
  plannedStart: string | null;
  plannedEnd: string | null;
  reviewPlannedOn: string | null;
  reviewHeldOn: string | null;
  decision: string | null;
}

export interface TemplatePhasesView {
  templateKey: string | null;
  version: string | null;
  /** La phase courante du projet. */
  phase: string | null;
  phases: PhaseView[];
}

/** Lit `GET /v1/projects/:p/template` (phases et leurs dates) ; une réponse illisible vaut « sans gabarit ». */
export function readTemplatePhases(raw: unknown): TemplatePhasesView {
  if (!isRecord(raw)) return { templateKey: null, version: null, phase: null, phases: [] };
  const phases: PhaseView[] = [];
  if (Array.isArray(raw['phases']))
    for (const row of raw['phases']) {
      if (!isRecord(row)) continue;
      const key = asString(row['key']);
      if (key === '') continue;
      const record = isRecord(row['record']) ? row['record'] : {};
      phases.push({
        key,
        name: asString(row['name']) || key,
        review: asString(row['review']),
        offTemplate: row['offTemplate'] === true,
        plannedStart: asDay(record['plannedStart']),
        plannedEnd: asDay(record['plannedEnd']),
        reviewPlannedOn: asDay(record['reviewPlannedOn']),
        reviewHeldOn: asDay(record['reviewHeldOn']),
        decision: asString(record['decision']) || null,
      });
    }
  return {
    templateKey: asString(raw['templateKey']) || null,
    version: asString(raw['version']) || null,
    phase: asString(raw['phase']) || null,
    phases,
  };
}

export interface PhaseDatesDraft {
  plannedStart: string | null;
  plannedEnd: string | null;
  reviewPlannedOn: string | null;
}

export type PhaseField = keyof PhaseDatesDraft;

export const phaseDraftOf = (phase: PhaseView): PhaseDatesDraft => ({
  plannedStart: phase.plannedStart,
  plannedEnd: phase.plannedEnd,
  reviewPlannedOn: phase.reviewPlannedOn,
});

/** Le corps de `PUT …/template/phases/:phase` : les dates changées ; `null` si rien ne change ou si la fin précède le début. */
export function phaseDatesBodyOf(
  phase: PhaseView,
  draft: PhaseDatesDraft,
): Partial<PhaseDatesDraft> | null {
  if (draft.plannedStart && draft.plannedEnd && draft.plannedEnd < draft.plannedStart) return null;
  const body: Partial<PhaseDatesDraft> = {};
  for (const field of ['plannedStart', 'plannedEnd', 'reviewPlannedOn'] as const)
    if (draft[field] !== phase[field]) body[field] = draft[field];
  return Object.keys(body).length === 0 ? null : body;
}

/** Les changements d'une phase, pour l'aperçu ; `historized` : la fin et la revue entrent dans l'historique des phases. */
export function phaseChangesOf(
  phase: PhaseView,
  body: Partial<PhaseDatesDraft>,
): { field: PhaseField; from: string | null; to: string | null; historized: boolean }[] {
  return (['plannedStart', 'plannedEnd', 'reviewPlannedOn'] as const)
    .filter((field) => field in body)
    .map((field) => ({
      field,
      from: phase[field],
      to: body[field] ?? null,
      historized: field !== 'plannedStart',
    }));
}

// ————————————————————————————————————————————————————————————————————————————
// Cycle de vie (`/lifecycle`)

export interface LifecycleNext {
  to: string;
  name: string;
  category: string;
  permitted: boolean;
  reasonRequired: boolean;
}

export interface LifecycleHistoryEntry {
  from: string;
  to: string;
  reason: string;
  by: string;
  at: string;
}

export interface LifecycleView {
  state: { key: string; name: string; category: string };
  next: LifecycleNext[];
  history: LifecycleHistoryEntry[];
}

/** Lit `GET /v1/projects/:p/lifecycle` (et la réponse de la transition) ; `null` si illisible. */
export function readLifecycle(raw: unknown): LifecycleView | null {
  if (!isRecord(raw) || !isRecord(raw['state'])) return null;
  const key = asString(raw['state']['key']);
  if (key === '') return null;
  const next: LifecycleNext[] = Array.isArray(raw['next'])
    ? raw['next'].flatMap((n) => {
        if (!isRecord(n)) return [];
        const to = asString(n['to']);
        return to === ''
          ? []
          : [
              {
                to,
                name: asString(n['name']) || to,
                category: asString(n['category']),
                permitted: n['permitted'] === true,
                reasonRequired: n['reasonRequired'] === true,
              },
            ];
      })
    : [];
  const history: LifecycleHistoryEntry[] = Array.isArray(raw['history'])
    ? raw['history'].flatMap((h) =>
        isRecord(h) && asString(h['to']) !== ''
          ? [
              {
                from: asString(h['from']),
                to: asString(h['to']),
                reason: asString(h['reason']),
                by: asString(h['by']),
                at: asString(h['at']),
              },
            ]
          : [],
      )
    : [];
  return {
    state: {
      key,
      name: asString(raw['state']['name']) || key,
      category: asString(raw['state']['category']),
    },
    next,
    history,
  };
}

export const LIFECYCLE_REASON_MAX = 500;

/** Le corps de `POST …/lifecycle/transition` ; `null` si la cible n'est pas permise ou si le motif manque. */
export function transitionBodyOf(
  lifecycle: LifecycleView,
  to: string,
  reason: string,
): { to: string; reason: string } | null {
  const target = lifecycle.next.find((n) => n.to === to && n.permitted);
  if (!target) return null;
  const text = reason.trim();
  if (text.length > LIFECYCLE_REASON_MAX) return null;
  if (target.reasonRequired && text === '') return null;
  return { to, reason: text };
}
