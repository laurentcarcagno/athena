import { coreMessages } from './messages';

/**
 * Ce que dit le refus `423` d'une écriture sur un ticket dont une autre personne tient le verrou d'édition (D-39) : le ticket, qui le tient,
 * depuis quand et jusqu'à quand. Jamais une valeur de champ.
 */
export interface LockInfo {
  key: string;
  /** Identifiant de compte du titulaire. */
  holder: string;
  /** Nom affiché du titulaire. */
  holderName: string;
  /** Instant de la prise (ISO). */
  since: string;
  /** Échéance si rien ne renouvelle le verrou (ISO). */
  expiresAt: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details: string[],
    /** Le verrou en cause quand le serveur répond `423` (`code` `locked`). */
    readonly lock?: LockInfo,
  ) {
    super(message);
  }
  /** Message lisible : cause principale puis détails de validation. */
  get readable(): string {
    return this.details.length ? `${this.message} ${this.details.join(' ; ')}` : this.message;
  }
}

export class UnauthorizedError extends ApiError {
  constructor() {
    super(coreMessages().sessionExpired, 401, 'unauthorized', []);
  }
}

/** Trop de requêtes (429) : jamais une déconnexion ; `retryAfter` en secondes (ADR-0005, T-0142). */
export class RateLimitedError extends ApiError {
  constructor(
    message: string,
    readonly retryAfter: number,
  ) {
    super(message, 429, 'rate_limited', []);
  }
}

/** Attente avant un nouvel essai : l'en-tête `Retry-After`, bornée à 1 s au moins et 120 s au plus, 20 s à défaut. */
const RETRY_DEFAULT = 20;
const RETRY_MAX = 120;
const retryAfterOf = (response: Response) =>
  Math.min(RETRY_MAX, Math.max(1, Number(response.headers.get('Retry-After')) || RETRY_DEFAULT));

/**
 * Suivi des écritures en cours (barre de progression, bouton occupé). L'application le branche au démarrage : la logique partagée
 * ne connaît aucun composant. Sans suivi branché, les écritures partent sans rien signaler.
 */
export interface WriteActivity {
  begin(): void;
  end(): void;
}
let activity: WriteActivity | null = null;
export const setWriteActivity = (next: WriteActivity | null): void => {
  activity = next;
};

/** Message d'une erreur à montrer à la personne : le message du serveur et ses détails, sinon le message générique. */
export const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.readable : coreMessages().generic;

export interface Session {
  authenticated: boolean;
  user?: {
    id?: string;
    username: string;
    name: string;
    email: string | null;
    roles: string[];
    groups: string[];
  };
  csrf?: string;
  /** Niveau de protection de l'instance (absent : aucun bandeau). */
  protectionLevel?: string;
}

let csrf: string | null = null;
let me: { id: string; name: string } | null = null;
/** Compte connecté (identifiant porté par le champ Responsable, et nom affiché) ; null avant le chargement de la session. */
export const currentUser = () => me;

export async function loadSession(): Promise<Session> {
  const response = await fetch('/auth/session', { credentials: 'include' });
  if (response.status === 429)
    throw new RateLimitedError(coreMessages().tooManyRequests, retryAfterOf(response));
  const session = (await response.json()) as Session;
  csrf = session.csrf ?? null;
  me = session.user
    ? { id: session.user.id ?? session.user.username, name: session.user.name }
    : null;
  return session;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Écritures en cours, par méthode, adresse et corps : un double clic ne produit qu'une requête (audit F-08). */
const inflight = new Map<string, Promise<unknown>>();

/**
 * Appel JSON authentifié par le cookie de session. Les écritures portent le jeton CSRF. Une écriture identique à une écriture encore
 * en cours (même méthode, même adresse, même corps) n'est pas renvoyée : les deux appelants reçoivent la même réponse.
 */
export function api<T>(
  method: Method,
  path: string,
  body?: unknown,
  options: ApiOptions = {},
): Promise<T> {
  if (method === 'GET') return send<T>(method, path, body, options);
  const key = `${method} ${path} ${body === undefined ? '' : JSON.stringify(body)}`;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  activity?.begin();
  const call = send<T>(method, path, body, options).finally(() => {
    inflight.delete(key);
    activity?.end();
  });
  inflight.set(key, call);
  return call;
}

type ErrorPayload = { error?: string; message?: string; details?: string[]; lock?: LockInfo };

const failure = (response: Response, payload: ErrorPayload): ApiError =>
  new ApiError(
    payload.message ?? coreMessages().error,
    response.status,
    payload.error ?? 'error',
    payload.details ?? [],
    ...(response.status === 423 && payload.lock ? [payload.lock] : []),
  );

/** Réponse 429 : jamais une déconnexion ; le message du serveur s'il y en a un. */
async function rateLimited(response: Response): Promise<RateLimitedError> {
  const payload = (await response.json().catch(() => ({}))) as ErrorPayload;
  return new RateLimitedError(
    payload.message ?? coreMessages().tooManyRequests,
    retryAfterOf(response),
  );
}

/** `keepalive` : la requête survit à la fermeture de la page (rendre un verrou quand l'onglet se ferme). */
export interface ApiOptions {
  keepalive?: boolean;
}

async function send<T>(
  method: Method,
  path: string,
  body?: unknown,
  options: ApiOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrf) headers['X-CSRF-Token'] = csrf;
  const response = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    ...(options.keepalive ? { keepalive: true } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 401) throw new UnauthorizedError();
  if (response.status === 429) throw await rateLimited(response);
  if (response.status === 204) return undefined as T;
  const payload = (await response.json().catch(() => ({}))) as ErrorPayload;
  if (!response.ok) throw failure(response, payload);
  return payload as T;
}

/** Envoie un fichier brut (corps binaire) avec le jeton CSRF. */
export async function upload<T>(
  path: string,
  file: File,
  method: 'POST' | 'PUT' = 'POST',
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/octet-stream',
    'X-File-Type': file.type,
  };
  if (csrf) headers['X-CSRF-Token'] = csrf;
  const response = await fetch(`${path}?name=${encodeURIComponent(file.name)}`, {
    method,
    headers,
    credentials: 'include',
    body: file,
  });
  if (response.status === 401) throw new UnauthorizedError();
  if (response.status === 429) throw await rateLimited(response);
  const payload = (await response.json().catch(() => ({}))) as ErrorPayload;
  if (!response.ok) throw failure(response, payload);
  return payload as T;
}

export async function logout(): Promise<string> {
  const response = await fetch('/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: csrf ? { 'X-CSRF-Token': csrf } : {},
  });
  csrf = null;
  me = null;
  return ((await response.json()) as { logoutUrl: string }).logoutUrl;
}

/**
 * Adresse de connexion. `returnTo` est l'adresse complète à retrouver après la connexion, préfixe de l'application compris
 * (la racine `/` depuis le retrait de la v1, L72) : le BFF ramène à cette adresse telle quelle.
 */
export const loginUrl = (returnTo: string) =>
  `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

// --- Types de l'API ---

/** Disposition de la vue détails d'un ticket : des sections titrées, chacune une grille de 3 colonnes (`LayoutSchema` de l'API). */
export interface TrackerLayout {
  sections: Array<{ title: string; fields: Array<{ key: string; span: 1 | 2 | 3 }> }>;
}

export interface Hit {
  key: string;
  project?: string;
  title?: string;
  tracker: string;
  status: string;
  statusName: string;
  statusColor?: string | null;
  category: string;
  values: Record<string, unknown>;
  version: number;
  updatedAt: string;
  risk?: { probability: number | null; impact: number | null; criticality: number | null };
}
export interface SearchResult {
  total: number;
  totalCapped?: boolean;
  hits: Hit[];
}
export interface Field {
  id: string;
  key: string;
  label: string;
  type: string;
  config: Record<string, unknown>;
  required: boolean;
  isContent?: boolean;
  semanticRole: string | null;
  readRoles?: string[] | null;
  writeRoles?: string[] | null;
}
export interface TrackerTypeEntry {
  key: string;
  name: string;
  description: string;
  category: 'engineering' | 'development' | 'verification' | 'management';
  defaultViews: string[];
  baseFields: Array<{
    key: string;
    label: string;
    type: string;
    required?: boolean;
    config?: Record<string, unknown>;
    semanticRole?: string;
  }>;
  builtin: boolean;
  modified: boolean;
}
export interface TrackerOverview {
  key: string;
  name: string;
  typeKey: string | null;
  category: string;
  artifacts: number;
  mine: number;
  lastActivity: string | null;
  statuses: Array<{
    key: string;
    name: string;
    category: string;
    color?: string | null;
    count: number;
  }>;
}
export interface TrackerDefinition {
  key: string;
  name: string;
  typeKey?: string | null;
  historyMode?: 'direct' | 'merge_request';
  layout?: TrackerLayout | null;
  fields: Field[];
  statuses: Array<{
    id: string;
    key: string;
    name: string;
    category: string;
    color?: string | null;
  }>;
  transitions: Array<{
    id: string;
    name: string;
    fromStatusId: string | null;
    toStatusId: string;
    conditions?: Array<{ type: string; roles?: string[] }>;
  }>;
}
export interface Artifact {
  id: string;
  key: string;
  trackerKey: string;
  status: string;
  values: Record<string, unknown>;
  version: number;
  exportControl?: 'ITAR' | 'EAR' | 'dual_use';
  userNames?: Record<string, string>;
}
export interface AttachmentView {
  id: string;
  name: string;
  contentType: string;
  size: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}
export interface SavedFilter {
  id: string;
  name: string;
  query: string;
  owner: string;
  shared: boolean;
  trackerKey?: string | null;
  view?: string;
  columns?: string[] | null;
  isDefault?: boolean;
}
export interface Revision {
  version: number;
  diff: Record<string, { from: unknown; to: unknown }>;
  names?: Record<string, string>;
  gitSha: string | null;
  at: string;
  actor: string;
}
export interface BoardCardRef {
  ref: string;
  state?: string;
  pipeline: string | null;
}
export interface BoardView {
  key: string;
  name: string;
  unmapped: number;
  trackers?: string[];
  columns: Array<{
    name: string;
    /** Clés des statuts de la colonne. */
    statuses?: string[];
    /** Teinte nommée du premier statut coloré de la colonne (point de l'en-tête). */
    color?: string | null;
    wipLimit: number | null;
    count: number;
    overLimit: boolean;
    creatable?: boolean;
    cards: Array<{
      key: string;
      tracker: string;
      title: string;
      status: string;
      statusName: string;
      statusColor?: string | null;
      assignee: string | null;
      version: number;
      trackerName?: string | null;
      assigneeName?: string | null;
      priority?: string | null;
      priorityLabel?: string | null;
      due?: string | null;
      estimate?: string | null;
      estimateLabel?: string | null;
      blocked?: boolean;
      /** Clé du ticket non terminé qui bloque la carte. */
      blockedBy?: string | null;
      /** Un lien non revu touche la carte. */
      suspect?: boolean;
      /** Dernière merge request liée, avec l'état de son pipeline. */
      mr?: BoardCardRef | null;
      /** Dernière branche liée, avec l'état du dernier pipeline connu. */
      branch?: BoardCardRef | null;
    }>;
  }>;
}
