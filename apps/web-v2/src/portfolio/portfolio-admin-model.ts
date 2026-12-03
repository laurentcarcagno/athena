/**
 * Modèle pur du lot L79 (phase L) : gestion des portefeuilles et rattachement des projets.
 *
 * Sources (API figée) :
 * - `POST /v1/portfolios` (admin, pmo) : `{ key: /^[a-z0-9][a-z0-9-]{1,29}$/, name 1..100, description ≤ 500,
 *   owner ≤ 200 | null }` (`owner` : sujet d'un compte) ; 409 si la clé existe ;
 * - `PATCH /v1/portfolios/:clé` (admin, pmo) : `{ name?, description?, owner? }` ;
 * - `DELETE /v1/portfolios/:clé` (admin, pmo) : supprime le portefeuille et ce qui lui appartient (instantanés, revues,
 *   décisions, scénarios) ; les projets restent, seul leur rattachement disparaît ;
 * - `PUT /v1/portfolios/:clé/projects/:projet` (admin, pmo, pm) : `{ health?: 'ok' | 'attention' | 'critical' | null,
 *   note? ≤ 500, kind?: 'delivery' | 'pilot', purpose? ≤ 200 }` : rattache, ou met à jour (champ absent = inchangé ;
 *   `health: null` rend la santé calculée) ;
 * - `DELETE …/projects/:projet` (admin, pmo, pm).
 *
 * L'API n'a pas d'aperçu : il est calculé ici (B-19).
 */

export const PORTFOLIO_KEY_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;
export const PORTFOLIO_NAME_MAX = 100;
export const PORTFOLIO_DESCRIPTION_MAX = 500;
export const PROJECT_NOTE_MAX = 500;
export const PROJECT_PURPOSE_MAX = 200;

export type Health = 'ok' | 'attention' | 'critical';
export const HEALTHS: readonly Health[] = ['ok', 'attention', 'critical'];
export type ProjectKind = 'delivery' | 'pilot';
export const PROJECT_KINDS: readonly ProjectKind[] = ['delivery', 'pilot'];

/** La clé saisie, mise en forme : minuscules, espaces et tirets bas en tirets. */
export const normalizePortfolioKey = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');

export interface PortfolioDraft {
  key: string;
  name: string;
  description: string;
  /** Sujet du compte responsable ; `''` : aucun. */
  owner: string;
}

export const EMPTY_PORTFOLIO_DRAFT: PortfolioDraft = {
  key: '',
  name: '',
  description: '',
  owner: '',
};

export type PortfolioProblem = 'key' | 'keyTaken' | 'name' | 'description';

/** Les problèmes du formulaire ; `taken` : clés des portefeuilles connus (création seulement). */
export function portfolioProblems(
  draft: PortfolioDraft,
  taken: readonly string[] | null,
): PortfolioProblem[] {
  const problems: PortfolioProblem[] = [];
  if (taken !== null) {
    const key = normalizePortfolioKey(draft.key);
    if (!PORTFOLIO_KEY_RE.test(key)) problems.push('key');
    else if (taken.includes(key)) problems.push('keyTaken');
  }
  const name = draft.name.trim();
  if (name === '' || name.length > PORTFOLIO_NAME_MAX) problems.push('name');
  if (draft.description.length > PORTFOLIO_DESCRIPTION_MAX) problems.push('description');
  return problems;
}

export interface PortfolioCreateBody {
  key: string;
  name: string;
  description?: string;
  owner: string | null;
}

export function portfolioCreateBodyOf(
  draft: PortfolioDraft,
  taken: readonly string[],
): PortfolioCreateBody | null {
  if (portfolioProblems(draft, taken).length > 0) return null;
  const description = draft.description.trim();
  return {
    key: normalizePortfolioKey(draft.key),
    name: draft.name.trim(),
    ...(description ? { description } : {}),
    owner: draft.owner === '' ? null : draft.owner,
  };
}

/** Ce que le portefeuille est aujourd'hui, pour le formulaire de modification. */
export interface PortfolioCurrent {
  name: string;
  description: string;
  /** Sujet du responsable, s'il est connu (l'en-tête ne rend que son nom). */
  owner: string;
}

export interface PortfolioPatch {
  name?: string;
  description?: string;
  owner?: string | null;
}

/** Le `PATCH` : seulement ce qui change ; `null` si le formulaire est invalide ou ne change rien. */
export function portfolioPatchOf(
  current: PortfolioCurrent,
  draft: PortfolioDraft,
): PortfolioPatch | null {
  if (portfolioProblems(draft, null).length > 0) return null;
  const patch: PortfolioPatch = {};
  const name = draft.name.trim();
  const description = draft.description.trim();
  if (name !== current.name) patch.name = name;
  if (description !== current.description) patch.description = description;
  if (draft.owner !== current.owner) patch.owner = draft.owner === '' ? null : draft.owner;
  return Object.keys(patch).length === 0 ? null : patch;
}

// — Projets du portefeuille ———————————————————————————————————————————————————

export interface AttachDraft {
  project: string;
  kind: ProjectKind;
  purpose: string;
}

export const EMPTY_ATTACH: AttachDraft = { project: '', kind: 'delivery', purpose: '' };

export interface ProjectBody {
  health?: Health | null;
  note?: string;
  kind?: ProjectKind;
  purpose?: string;
}

/** Le corps du rattachement ; `null` sans projet, projet déjà rattaché ou objet trop long. */
export function attachBodyOf(draft: AttachDraft, attached: readonly string[]): ProjectBody | null {
  if (draft.project === '' || attached.includes(draft.project)) return null;
  const purpose = draft.purpose.trim();
  if (purpose.length > PROJECT_PURPOSE_MAX) return null;
  return { kind: draft.kind, ...(purpose ? { purpose } : {}) };
}

/** La santé d'un projet : `computed` rend la santé calculée. */
export interface OverrideDraft {
  health: Health | 'computed';
  note: string;
}

export interface ProjectHealthNow {
  health: Health;
  overridden: boolean;
  note: string;
}

export const overrideDraftOf = (now: ProjectHealthNow): OverrideDraft => ({
  health: now.overridden ? now.health : 'computed',
  note: now.note,
});

/**
 * Le corps qui force (ou rend calculée) la santé d'un projet et change sa note : seulement ce qui change ; `null` si
 * rien ne change, si la note dépasse 500 caractères ou si une santé forcée n'est pas expliquée.
 */
export function overrideBodyOf(now: ProjectHealthNow, draft: OverrideDraft): ProjectBody | null {
  const note = draft.note.trim();
  if (note.length > PROJECT_NOTE_MAX) return null;
  if (draft.health !== 'computed' && note === '') return null;
  const body: ProjectBody = {};
  const before = now.overridden ? now.health : 'computed';
  if (draft.health !== before) body.health = draft.health === 'computed' ? null : draft.health;
  if (note !== now.note.trim()) body.note = note;
  return Object.keys(body).length === 0 ? null : body;
}
