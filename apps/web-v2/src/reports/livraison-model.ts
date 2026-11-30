import { safeHref } from '@athena/ui-v2';
import { parseBackports, parseRepos, type Backport, type CodeRepo } from '../ticket/code-model';
import { searchWithParam } from '../tracker/tracker-model';

/**
 * Le modèle du rapport Livraison (`/p/:p/rapports/livraison`, L51, motif M-Analyse, module `code`) : fonctions
 * pures, sans rendu ni appel d'API. Lectures (API v1 figée, tag Integrations / Agile) : dépôts
 * `GET …/code-repos` (503 « GitLab non configuré » quand GitLab n'est pas branché), pipelines
 * `GET …/pipelines`, indicateurs DORA `GET …/dora?days=…&incident=…` et rétroportages lus ticket par ticket
 * (`GET …/search?q=ORDER BY updated DESC` puis `GET …/artifacts/:key/backports`, borné comme les suspects L48).
 * La période DORA partage `?jours=` du flux cumulé (L47) ; le tracker d'incidents vit dans `?incident=`.
 */

const enc = encodeURIComponent;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

// — Dépôts (`GET /v1/projects/:p/code-repos`) ———————————————————————————————————

export type { CodeRepo };

/** Les dépôts du projet lus, ou « indisponible » quand l'API répond 503 (GitLab non configuré). */
export interface ReposView {
  unavailable: boolean;
  repos: CodeRepo[];
}

/** Lit la réponse de `Integrations_codeRepos` ; `null` si la forme est illisible. */
export const parseCodeRepos = parseRepos;

/** La vue des dépôts depuis la réponse lue : jamais nulle (une forme illisible vaut « aucun dépôt »). */
export function reposViewOf(raw: unknown): ReposView {
  return { unavailable: false, repos: parseRepos(raw) };
}

// — Pipelines (`GET /v1/projects/:p/pipelines`) —————————————————————————————————

export interface PipelineRunView {
  id: number;
  state: string;
  status: string;
  ref: string;
  /** Adresse GitLab du pipeline, seulement si elle est sûre (`http`, `https`). */
  url: string | null;
  at: string;
}

export interface RepoPipelinesView {
  repo: string;
  successRate: number | null;
  running: boolean;
  last: string | null;
  runs: PipelineRunView[];
}

export interface PipelineView {
  /** `false` quand GitLab n'est pas configuré côté API (aucun dépôt n'est alors lu). */
  configured: boolean;
  successRate: number | null;
  running: boolean;
  repos: RepoPipelinesView[];
}

/** Lit la réponse de `Agile_pipelineRuns` ; `null` si la forme est illisible. */
export function parsePipelineView(raw: unknown): PipelineView | null {
  if (!isRecord(raw) || !Array.isArray(raw['repos'])) return null;
  return {
    configured: raw['configured'] === true,
    successRate: num(raw['successRate']),
    running: raw['running'] === true,
    repos: raw['repos'].filter(isRecord).map((r) => ({
      repo: text(r['repo']),
      successRate: num(r['successRate']),
      running: r['running'] === true,
      last: text(r['last']) === '' ? null : text(r['last']),
      runs: Array.isArray(r['runs'])
        ? r['runs']
            .filter(isRecord)
            .map((x) => {
              const url = text(x['url']);
              return {
                id: num(x['id']) ?? 0,
                state: text(x['state']),
                status: text(x['status']),
                ref: text(x['ref']),
                url: url === '' ? null : safeHref(url),
                at: text(x['at']),
              };
            })
            .filter((x) => x.state !== '')
        : [],
    })),
  };
}

/** La vue « vide » des pipelines, posée au chargement. */
export const EMPTY_PIPELINES: PipelineView = {
  configured: false,
  successRate: null,
  running: false,
  repos: [],
};

// — DORA (`GET /v1/projects/:p/dora?days=…&incident=…`) —————————————————————————

export interface DoraView {
  windowDays: number;
  /** Déploiements en production sur la fenêtre. */
  deployments: number;
  /** Déploiements en production par jour sur la fenêtre. */
  deploymentFrequency: number | null;
  /** Médiane en heures entre l'ouverture de la merge request et son déploiement en production. */
  leadTimeHours: number | null;
  /** Part (0 à 1) des artefacts déployés ayant ensuite eu un commit `Reverts`. */
  changeFailureRate: number | null;
  /** Durée moyenne en heures des incidents résolus du tracker d'incidents ; `null` sans tracker choisi. */
  mttrHours: number | null;
}

/** Lit la réponse de `Integrations_dora` ; `null` si la forme est illisible. */
export function parseDora(raw: unknown): DoraView | null {
  if (!isRecord(raw)) return null;
  const windowDays = num(raw['windowDays']);
  const deployments = num(raw['deployments']);
  if (windowDays === null || deployments === null) return null;
  return {
    windowDays,
    deployments,
    deploymentFrequency: num(raw['deploymentFrequency']),
    leadTimeHours: num(raw['leadTimeHours']),
    changeFailureRate: num(raw['changeFailureRate']),
    mttrHours: num(raw['mttrHours']),
  };
}

/** La vue « vide » DORA, posée au chargement. */
export const EMPTY_DORA: DoraView = {
  windowDays: 0,
  deployments: 0,
  deploymentFrequency: null,
  leadTimeHours: null,
  changeFailureRate: null,
  mttrHours: null,
};

/**
 * Le chemin de `GET …/dora` avec la fenêtre (`days`, 1 à 365 acceptés par l'API ; `?jours=` propose 7 à 180)
 * et le tracker d'incidents (`incident`, clé `^[A-Z][A-Z0-9]{1,9}$` validée par le serveur).
 */
export function doraPathOf(project: string, days: number, incident: string): string {
  const q = new URLSearchParams({ days: String(days) });
  if (incident) q.set('incident', incident);
  return `/v1/projects/${enc(project)}/dora?${q}`;
}

// — Paramètres de l'adresse : `?jours=` (fenêtre DORA, comme le flux cumulé L47) et `?incident=` ————

/** La clé de tracker acceptée par l'API pour `incident` (même motif que le filtre tracker de l'activité, L50). */
export const INCIDENT_KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;

/** Le tracker d'incidents lu dans l'adresse ; toute valeur illisible retombe sur « aucun ». */
export function incidentOf(search: string): string {
  const value = new URLSearchParams(search).get('incident') ?? '';
  return INCIDENT_KEY_RE.test(value) ? value : '';
}

/** L'adresse avec le tracker d'incidents posé (`null` le retire) ; les autres paramètres sont conservés. */
export function withIncident(search: string, incident: string | null): string {
  return searchWithParam(
    search,
    'incident',
    incident === '' || incident === null ? null : incident,
  );
}

// — Rétroportages du projet (lus ticket par ticket, borné comme les suspects L48) ———————————————

/** La requête ATQL du balayage : les tickets du projet, les plus récemment modifiés d'abord. */
export const BACKPORT_SCAN_ATQL = 'ORDER BY updated DESC';

/** Combien de tickets sont balayés au plus (un `GET …/artifacts/:key/backports` par ticket). */
export const BACKPORT_SCAN_LIMIT = 50;

/** Le chemin de la recherche du balayage des rétroportages. */
export function backportScanPathOf(project: string): string {
  return `/v1/projects/${enc(project)}/search?q=${enc(BACKPORT_SCAN_ATQL)}&limit=${BACKPORT_SCAN_LIMIT}&offset=0`;
}

/** Une ligne du tableau des rétroportages : un rétroportage d'un ticket du projet. */
export interface BackportRow {
  key: string;
  branch: string;
  state: 'pending' | 'done';
  mr: string | null;
  doneAt: string | null;
}

/**
 * Aplati les rétroportages lus par ticket en lignes triées : en attente d'abord, puis faits, branche
 * croissante, clé croissante. `entries` associe chaque clé de ticket à sa réponse de `…/backports`.
 */
export function backportRowsOf(entries: readonly { key: string; raw: unknown }[]): BackportRow[] {
  const rows: BackportRow[] = [];
  for (const { key, raw } of entries) {
    for (const backport of parseBackports(raw)) rows.push({ key, ...backport });
  }
  return rows.sort(
    (a, b) =>
      (a.state === 'pending' ? 0 : 1) - (b.state === 'pending' ? 0 : 1) ||
      a.branch.localeCompare(b.branch) ||
      a.key.localeCompare(b.key),
  );
}

/** Le résumé des rétroportages : total, en attente, faits. */
export function backportSummaryOf(rows: readonly BackportRow[]): {
  total: number;
  pending: number;
  done: number;
} {
  let pending = 0;
  let done = 0;
  for (const row of rows) {
    if (row.state === 'pending') pending += 1;
    else done += 1;
  }
  return { total: rows.length, pending, done };
}

export type { Backport };
