import { safeHref } from '@athena/ui-v2';

/**
 * Le code d'un ticket : références GitLab (`Integrations_codeRefs`), rétroportages (`Integrations_backports`) et dépôts du projet
 * (`Integrations_codeRepos`). L'API ne type pas ses réponses (OpenAPI sans schéma de sortie) : la lecture est défensive, une ligne
 * qu'on ne comprend pas est écartée sans faire échouer le reste. Fonctions pures.
 */

export type CodeKind = 'commit' | 'branch' | 'mr';

export interface CodeRef {
  kind: CodeKind;
  /** Hachage du commit, nom de la branche ou numéro (`iid`) de la merge request. */
  ref: string;
  title: string;
  /** Adresse dans GitLab, seulement si elle est sûre (`http`, `https`). */
  url: string | null;
  /** Merge request : `opened`, `merged`, `closed` ; vide pour une branche ou un commit. */
  state: string;
  /** État du dernier pipeline de GitLab (`success`, `failed`, `running`…), ou `null`. */
  pipeline: string | null;
}

const KINDS: readonly string[] = ['commit', 'branch', 'mr'];
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const recordOf = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export function parseCodeRefs(raw: unknown): CodeRef[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): CodeRef[] => {
    const row = recordOf(item);
    if (!row || !KINDS.includes(text(row.kind)) || text(row.ref) === '') return [];
    const url = text(row.url);
    const pipeline = text(row.pipeline);
    return [
      {
        kind: row.kind as CodeKind,
        ref: text(row.ref),
        title: text(row.title),
        url: url === '' ? null : safeHref(url),
        state: text(row.state),
        pipeline: pipeline === '' ? null : pipeline,
      },
    ];
  });
}

export const refsOf = (refs: readonly CodeRef[], kind: CodeKind): CodeRef[] =>
  refs.filter((ref) => ref.kind === kind);

/** La référence la plus récente de ce type (l'API les rend de la plus ancienne à la plus récente), pour le bloc Développement. */
export const latestOf = (refs: readonly CodeRef[], kind: CodeKind): CodeRef | undefined =>
  [...refs].reverse().find((ref) => ref.kind === kind);

/** Les états d'un pipeline de GitLab ramenés à quatre : réussi, en échec, en cours, autre (annulé, ignoré, manuel…). */
export type PipelineOutcome = 'success' | 'failed' | 'running' | 'other';

const RUNNING = [
  'created',
  'pending',
  'running',
  'preparing',
  'scheduled',
  'waiting_for_resource',
  'waiting_for_callback',
];

export function pipelineOutcome(pipeline: string | null): PipelineOutcome | null {
  if (pipeline === null) return null;
  if (pipeline === 'success') return 'success';
  if (pipeline === 'failed') return 'failed';
  return RUNNING.includes(pipeline) ? 'running' : 'other';
}

/** Un nom de branche de ticket : `bugfix/` ou `feature/`, puis la clé (le serveur n'ouvre une merge request que depuis une telle branche). */
export const isTicketBranch = (branch: string, ticketKey: string): boolean =>
  /^(bugfix|feature)\//.test(branch) && branch.includes(ticketKey);

export interface Backport {
  /** Branche de maintenance visée (`release/1.2`). */
  branch: string;
  state: 'pending' | 'done';
  /** Numéro (`iid`) de la merge request qui a livré le rétroportage, quand il est fait. */
  mr: string | null;
  doneAt: string | null;
}

export function parseBackports(raw: unknown): Backport[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): Backport[] => {
    const row = recordOf(item);
    if (!row || text(row.branch) === '') return [];
    const state = row.state === 'done' ? 'done' : row.state === 'pending' ? 'pending' : null;
    if (state === null) return [];
    return [
      {
        branch: text(row.branch),
        state,
        mr: text(row.mr) === '' ? null : text(row.mr),
        doneAt: text(row.doneAt) === '' ? null : text(row.doneAt),
      },
    ];
  });
}

export interface CodeRepo {
  path: string;
  defaultBranch: string;
}

export function parseRepos(raw: unknown): CodeRepo[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): CodeRepo[] => {
    const row = recordOf(item);
    if (!row || text(row.path) === '') return [];
    return [{ path: text(row.path), defaultBranch: text(row.defaultBranch) }];
  });
}

export const BRANCH_TYPES = ['feature', 'bugfix'] as const;
export type BranchType = (typeof BRANCH_TYPES)[number];

/** Le type de branche proposé : `bugfix` pour une anomalie, `feature` pour le reste. */
export const branchTypeFor = (trackerTypeKey: string | null | undefined): BranchType =>
  trackerTypeKey === 'bug' ? 'bugfix' : 'feature';

/** Les branches de maintenance que le serveur accepte : `release/` puis 1 à 60 caractères (`planBackports`). */
export const BACKPORT_BRANCH = /^release\/[0-9A-Za-z._-]{1,60}$/;
export const BACKPORT_MAX = 20;

export type BackportInput =
  | { ok: true; branches: string[] }
  | { ok: false; reason: 'empty' | 'invalid' | 'many'; invalid: string[] };

/**
 * Les branches saisies, séparées par des virgules, des espaces ou des retours à la ligne. `1.2` devient `release/1.2` : on tape la
 * version, le préfixe est ajouté. Les doublons sont retirés, les erreurs sont nommées.
 */
export function backportInput(text: string): BackportInput {
  const names = text
    .split(/[\s,;]+/)
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .map((name) => (name.startsWith('release/') ? name : `release/${name}`));
  const branches = [...new Set(names)];
  if (branches.length === 0) return { ok: false, reason: 'empty', invalid: [] };
  const invalid = branches.filter((branch) => !BACKPORT_BRANCH.test(branch));
  if (invalid.length > 0) return { ok: false, reason: 'invalid', invalid };
  if (branches.length > BACKPORT_MAX) return { ok: false, reason: 'many', invalid: [] };
  return { ok: true, branches };
}
