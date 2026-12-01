/**
 * Le modèle de la section Intégrations de `/p/:p/parametres/integrations` (lot L66, phase J) : fonctions pures,
 * sans rendu ni appel d'API ; les lectures sont défensives (une forme illisible vaut « vide ») et les validations
 * reprennent les schémas zod de l'API figée.
 *
 * Contrat de l'API (tag Integrations, contrôleur `IntegrationsController`) :
 * - dépôts : `GET /v1/projects/{project}/code-repos` → `CodeRepoView[]` (`{ path, defaultBranch }`, 503 « GitLab non
 *   configuré » quand GitLab n'est pas branché) ; `POST …/code-repos` (`AddCodeRepoBody` : `path` 1..200,
 *   `defaultBranch` ≤ 100, « main » par défaut) → `CodeRepoView` ; l'API vérifie que le dépôt existe et est accessible
 *   dans GitLab (422 sinon) ;
 * - GitLab : `POST /v1/projects/{project}/integrations/gitlab` → `{ path, secret }` : crée (ou fait tourner) le secret
 *   du webhook, affiché une seule fois ; `path` est `/hooks/in/gitlab/{org}/{project}` ;
 * - source d'historique : `POST …/integrations/history` → `{ path, secret }` (même forme, `/hooks/in/history/…`) ;
 * - reconstruction : `POST /v1/projects/{project}/rebuild` → `{ trackers, artifacts }` (projet vide exigé, 409 sinon ;
 *   503 « Historique GitLab non configuré » sans dépôt d'historique) ;
 * - migration des clés : `POST …/history/migrate-keys` → `{ moved, removed, commit }` (idempotent, un commit).
 *
 * Toutes les écritures sont réservées au rôle `athena-admin` (`@Roles('athena-admin')`).
 *
 * Règle de la phase J : toute modification de configuration affiche un aperçu d'impact **avant** validation. L'API
 * n'a pas d'opération d'aperçu pour ces ressources (B-19, B-22) : l'aperçu est calculé ici et rendu dans la fenêtre
 * avant le bouton « Valider » (`codeRepoImpactOf`, `hookImpactOf`, `rebuildImpactOf`, `migrateKeysImpactOf`).
 */

// ————————————————————————————————————————————————————————————————————————————
// Dépôts de code reliés (`GET/POST …/code-repos`)

/** Un dépôt relié (`CodeRepoView`). */
export interface CodeRepoView {
  path: string;
  defaultBranch: string;
}

/** Le brouillon du formulaire « Ajouter un dépôt ». */
export interface CodeRepoDraft {
  path: string;
  defaultBranch: string;
}

/** Branche proposée par défaut (`AddCodeRepoBody.defaultBranch` vaut « main » par défaut). */
export const DEFAULT_BRANCH = 'main';

/**
 * Le corps de `POST /v1/projects/{project}/code-repos` (`AddCodeRepoBody`) ; `null` si le brouillon est invalide
 * (`path` 1..200 caractères, `defaultBranch` ≤ 100, « main » si vide).
 */
export function addCodeRepoBodyOf(
  draft: CodeRepoDraft,
): { path: string; defaultBranch: string } | null {
  const path = draft.path.trim();
  let defaultBranch = draft.defaultBranch.trim();
  if (defaultBranch === '') defaultBranch = DEFAULT_BRANCH;
  if (path === '' || path.length > 200) return null;
  if (defaultBranch.length > 100) return null;
  return { path, defaultBranch };
}

/** L'aperçu d'impact d'un ajout de dépôt (règle de la phase J). */
export interface CodeRepoImpact {
  path: string;
  defaultBranch: string;
}

export function codeRepoImpactOf(draft: CodeRepoDraft): CodeRepoImpact | null {
  return addCodeRepoBodyOf(draft);
}

/** Lit `GET /v1/projects/{project}/code-repos`. */
export function readCodeRepos(raw: unknown): CodeRepoView[] {
  if (!Array.isArray(raw)) return [];
  const out: CodeRepoView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const path = asString(row['path']);
    if (path === '') continue;
    out.push({ path, defaultBranch: asString(row['defaultBranch']) || DEFAULT_BRANCH });
  }
  return out;
}

// ————————————————————————————————————————————————————————————————————————————
// Webhooks GitLab et source d'historique (`POST …/integrations/gitlab|history`)

/** La source d'historique ou GitLab qu'un appel branche. */
export const HOOK_KINDS = ['gitlab', 'history'] as const;
export type HookKind = (typeof HOOK_KINDS)[number];
export const isHookKind = (value: unknown): value is HookKind =>
  typeof value === 'string' && (HOOK_KINDS as readonly string[]).includes(value);

/** La réponse des branchements : adresse du webhook et secret affiché une seule fois. */
export interface HookView {
  path: string;
  secret: string;
}

/** Lit la réponse de `POST …/integrations/gitlab` ou `…/integrations/history` ; `null` si illisible. */
export function readHook(raw: unknown): HookView | null {
  if (!isRecord(raw)) return null;
  const path = asString(raw['path']);
  const secret = asString(raw['secret']);
  if (path === '' || secret === '') return null;
  return { path, secret };
}

/** L'adresse absolue du webhook, telle qu'à copier dans GitLab ou la source d'historique. */
export function absoluteHookUrl(path: string, origin: string): string {
  return `${origin.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

/** L'aperçu d'impact d'un branchement (règle de la phase J) : un nouveau secret révoque l'ancien. */
export interface HookImpact {
  kind: HookKind;
}

export function hookImpactOf(kind: HookKind): HookImpact {
  return { kind };
}

// ————————————————————————————————————————————————————————————————————————————
// Reconstruction depuis Git (`POST …/rebuild`)

/** Le résultat d'une reconstruction (`RebuildResult`). */
export interface RebuildResultView {
  trackers: number;
  artifacts: number;
}

/** Lit la réponse de `POST …/rebuild` ; `null` si illisible. */
export function readRebuildResult(raw: unknown): RebuildResultView | null {
  if (!isRecord(raw)) return null;
  const trackers = asCount(raw['trackers']);
  const artifacts = asCount(raw['artifacts']);
  if (trackers === null || artifacts === null) return null;
  return { trackers, artifacts };
}

/** L'aperçu d'impact d'une reconstruction (règle de la phase J). */
export interface RebuildImpact {
  project: string;
}

export function rebuildImpactOf(project: string): RebuildImpact {
  return { project };
}

// ————————————————————————————————————————————————————————————————————————————
// Migration des clés (`POST …/history/migrate-keys`)

/** Le résultat d'une migration des clés. */
export interface MigrateKeysResultView {
  moved: number;
  removed: number;
  commit: string | null;
}

/** Lit la réponse de `POST …/history/migrate-keys` ; `null` si illisible. */
export function readMigrateKeysResult(raw: unknown): MigrateKeysResultView | null {
  if (!isRecord(raw)) return null;
  const moved = asCount(raw['moved']);
  const removed = asCount(raw['removed']);
  if (moved === null || removed === null) return null;
  const commit = raw['commit'];
  return { moved, removed, commit: typeof commit === 'string' && commit !== '' ? commit : null };
}

/** L'aperçu d'impact d'une migration des clés (règle de la phase J). */
export function migrateKeysImpactOf(): { kind: 'migrate-keys' } {
  return { kind: 'migrate-keys' };
}

// ————————————————————————————————————————————————————————————————————————————
// Lecture défensive

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : null;
