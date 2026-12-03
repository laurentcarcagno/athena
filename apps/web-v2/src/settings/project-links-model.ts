/**
 * Modèle pur du lot L76 (phase L) : types de lien et règles de couverture propres à un projet.
 *
 * Sources (API figée) :
 * - `GET /v1/projects/:p/link-types` (`Core_listLinkTypes`) → `[{ key, outwardLabel, inwardLabel, hierarchical,
 *   ordered, scope: 'project' | 'organization' }]` : les types du projet, puis ceux de l'organisation qu'aucun type du
 *   projet de même clé ne remplace ; `POST …/link-types` (`Core_createLinkType`, admin et pm responsables) :
 *   `{ key, outwardLabel, inwardLabel, hierarchical? }`. L'API n'offre ni modification ni suppression d'un type de
 *   lien de projet.
 * - `GET /v1/projects/:p/coverage` (`Coverage_evaluate`) : chaque règle applicable au projet (`scope`) et son
 *   résultat — celles de l'organisation, remplacées par celles du projet de même clé ; `GET /v1/coverage-rules`
 *   (règles de l'organisation) ; `POST/PUT/DELETE /v1/projects/:p/coverage-rules[/:key]` (`Coverage_*Project`,
 *   admin) : corps `CoverageRuleInput`, le même que pour l'organisation (modèle partagé `admin/l67-model.ts`).
 *
 * Aucune de ces écritures n'a d'opération d'aperçu : l'aperçu d'impact est calculé ici (B-19).
 */
import {
  LINK_TYPE_KEY_RE,
  isRecord,
  asString,
  readCoverageRules,
  type CoverageRuleView,
} from '../admin/l67-model';

export { LINK_TYPE_KEY_RE };

// ————————————————————————————————————————————————————————————————————————————
// Types de lien du projet

export type Scope = 'project' | 'organization';

export interface ProjectLinkTypeView {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
  hierarchical: boolean;
  ordered: boolean;
  scope: Scope;
}

/** Lit `GET /v1/projects/:p/link-types` ; une ligne sans clé est écartée, une portée inconnue vaut « organisation ». */
export function readProjectLinkTypes(raw: unknown): ProjectLinkTypeView[] {
  if (!Array.isArray(raw)) return [];
  const out: ProjectLinkTypeView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = asString(row['key']);
    if (key === '') continue;
    out.push({
      key,
      outwardLabel: asString(row['outwardLabel']) || key,
      inwardLabel: asString(row['inwardLabel']) || key,
      hierarchical: row['hierarchical'] === true,
      ordered: row['ordered'] === true,
      scope: row['scope'] === 'project' ? 'project' : 'organization',
    });
  }
  return out;
}

export const LINK_LABEL_MAX = 100;

export interface LinkTypeDraft {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
  hierarchical: boolean;
}

export const EMPTY_LINK_TYPE_DRAFT: LinkTypeDraft = {
  key: '',
  outwardLabel: '',
  inwardLabel: '',
  hierarchical: false,
};

/** La clé saisie, normalisée : minuscules, espaces et tirets en tirets bas. */
export const normalizeLinkKey = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

export type LinkTypeProblem = 'key' | 'keyTaken' | 'outward' | 'inward';

/**
 * Les problèmes du formulaire : clé `^[a-z][a-z0-9_]{0,39}$`, libre parmi les types **du projet** (un type de
 * l'organisation de même clé se remplace dans le projet), libellés 1 à 100.
 */
export function linkTypeProblems(
  draft: LinkTypeDraft,
  types: readonly ProjectLinkTypeView[],
): LinkTypeProblem[] {
  const problems: LinkTypeProblem[] = [];
  const key = normalizeLinkKey(draft.key);
  if (!LINK_TYPE_KEY_RE.test(key)) problems.push('key');
  else if (types.some((t) => t.scope === 'project' && t.key === key)) problems.push('keyTaken');
  const outward = draft.outwardLabel.trim();
  const inward = draft.inwardLabel.trim();
  if (outward === '' || outward.length > LINK_LABEL_MAX) problems.push('outward');
  if (inward === '' || inward.length > LINK_LABEL_MAX) problems.push('inward');
  return problems;
}

export interface LinkTypeBody {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
  hierarchical: boolean;
}

/** Le corps de `POST /v1/projects/:p/link-types` ; `null` si le formulaire a un problème. */
export function linkTypeBodyOf(
  draft: LinkTypeDraft,
  types: readonly ProjectLinkTypeView[],
): LinkTypeBody | null {
  if (linkTypeProblems(draft, types).length > 0) return null;
  return {
    key: normalizeLinkKey(draft.key),
    outwardLabel: draft.outwardLabel.trim(),
    inwardLabel: draft.inwardLabel.trim(),
    hierarchical: draft.hierarchical,
  };
}

/** L'aperçu de la création : le type créé et, s'il y en a un, le type de l'organisation qu'il remplace dans le projet. */
export function linkTypeImpactOf(
  body: LinkTypeBody,
  types: readonly ProjectLinkTypeView[],
): { body: LinkTypeBody; replaces: ProjectLinkTypeView | null } {
  return {
    body,
    replaces: types.find((t) => t.scope === 'organization' && t.key === body.key) ?? null,
  };
}

// ————————————————————————————————————————————————————————————————————————————
// Règles de couverture du projet

/** Une règle applicable au projet ; `scope` : la règle est-elle propre au projet ou héritée de l'organisation. */
export interface ProjectRuleView extends CoverageRuleView {
  scope: Scope;
}

/** Lit `GET /v1/projects/:p/coverage` (ou `GET /v1/coverage-rules`) en règles ; une portée inconnue vaut « organisation ». */
export function readProjectRules(raw: unknown): ProjectRuleView[] {
  return readCoverageRules(raw).map((rule) => ({
    ...rule,
    scope: rule.scope === 'project' ? 'project' : 'organization',
  }));
}

/** Les clés déjà prises par une règle **du projet** (une règle de l'organisation de même clé se remplace). */
export const projectRuleKeys = (rules: readonly ProjectRuleView[]): string[] =>
  rules.filter((r) => r.scope === 'project').map((r) => r.key);

/**
 * Ce qu'une écriture change à la règle de l'organisation de même clé : à la création, la règle du projet la
 * remplace ; à la suppression, elle s'applique de nouveau. `null` si l'organisation n'a pas de règle de cette clé.
 */
export const orgRuleOf = (
  orgRules: readonly CoverageRuleView[],
  key: string,
): CoverageRuleView | null => orgRules.find((r) => r.key === key.trim()) ?? null;
