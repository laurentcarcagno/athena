/**
 * Modèle pur de l'écran Planning, vue Versions (`/p/:p/planning?vue=versions`, lot L43, motif M-Temps) :
 * lecteurs des réponses de l'API figée (`GET …/roadmap`, `POST …/releases`, `GET …/releases/:id/items`,
 * `POST/DELETE …/releases/:id/items…`, `POST …/releases/:id/publish`, `GET …/releases/:id/notes`, lot 9 T-0117)
 * et aides de calcul (paramètre `vue`, validation du formulaire, géométrie de la frise avec repère du jour).
 * Aucun accès réseau ici : les hooks (`use-versions.ts`) appellent l'API, ce fichier lit et calcule.
 */

import type { SemanticState } from '@athena/ui-v2';

// — Paramètre `vue` du planning ———————————————————————————————————————————————————————————————————————————————————

/** Les quatre vues du planning (`urls.md`, paramètre `vue`). */
export const PLANNING_VIEWS = ['gantt', 'board', 'liste', 'versions'] as const;
export type PlanningVue = (typeof PLANNING_VIEWS)[number];

/**
 * La vue demandée par l'adresse : `versions` par défaut tant que le Gantt n'est pas livré (L44), toute valeur
 * inconnue retombe sur la vue par défaut (comme `:vue` d'un tracker retombe sur `tableau`, D-04).
 */
export function vueOf(search: string): PlanningVue {
  const value = new URLSearchParams(search).get('vue');
  return (PLANNING_VIEWS as readonly string[]).includes(value ?? '')
    ? (value as PlanningVue)
    : 'versions';
}

/** L'adresse du planning avec `vue` posée à `vue`, les autres paramètres conservés. */
export function withVue(search: string, vue: PlanningVue): string {
  const params = new URLSearchParams(search);
  params.set('vue', vue);
  const text = params.toString();
  return text ? `?${text}` : '';
}

// — Roadmap (`GET /v1/projects/:p/roadmap` → tableau de versions, T-0117) ———————————————————————————————————————————

/** Une version du projet, telle que la roadmap la rend (triée par date de début). */
export interface ReleaseView {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  state: string;
  items: number;
  doneItems: number;
  totalPoints: number;
  donePoints: number;
  /** Avancement rendu par l'API, entre 0 et 1 (points si possible, sinon éléments). */
  progress: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Lit la roadmap ; `null` si la forme est illisible. */
export function readRoadmap(raw: unknown): ReleaseView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ReleaseView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const name = str(row['name']);
    const endsOn = str(row['endsOn']);
    if (!name || !endsOn) continue;
    out.push({
      id: str(row['id']) ?? name,
      name,
      startsOn: str(row['startsOn']) ?? endsOn,
      endsOn,
      state: str(row['state']) ?? 'planned',
      items: num(row['items']) ?? 0,
      doneItems: num(row['doneItems']) ?? 0,
      totalPoints: num(row['totalPoints']) ?? 0,
      donePoints: num(row['donePoints']) ?? 0,
      progress: Math.min(1, Math.max(0, num(row['progress']) ?? 0)),
    });
  }
  return out;
}

export type ReleaseState = 'planned' | 'released';

/** L'état d'une version : `released` si publié, `planned` sinon (et pour toute valeur inconnue). */
export const releaseStateOf = (state: string): ReleaseState =>
  state === 'released' ? 'released' : 'planned';

/** L'état sémantique rendu par la pastille d'une version. */
export const RELEASE_STATE_PILL: Record<ReleaseState, SemanticState> = {
  planned: 'in-progress',
  released: 'validated',
};

/** La version à ouvrir par défaut : la première non publiée, sinon la première. */
export const defaultReleaseOf = (releases: readonly ReleaseView[]): ReleaseView | null =>
  releases.find((r) => releaseStateOf(r.state) === 'planned') ?? releases[0] ?? null;

/** Le pourcentage d'avancement écrit (« 42 % »). */
export const progressPercentOf = (release: ReleaseView): number =>
  Math.round(release.progress * 100);

// — Contenu d'une version (`GET …/releases/:id/items`) ————————————————————————————————————————————————————————————

/** Un ticket d'une version, par tracker puis par numéro (T-0117). */
export interface ReleaseItem {
  key: string;
  statusName: string;
  done: boolean;
  title: string;
  points: number;
}

/** Lit le contenu d'une version ; `null` si la forme est illisible. */
export function readReleaseItems(raw: unknown): ReleaseItem[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ReleaseItem[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = str(row['key']);
    if (!key) continue;
    out.push({
      key,
      statusName: str(row['statusName']) ?? '',
      done: row['done'] === true,
      title: str(row['title']) ?? key,
      points: num(row['points']) ?? 0,
    });
  }
  return out;
}

/** Le corps d'ajout d'un ticket à une version (`POST …/releases/:id/items`) : la clé du ticket. */
export const assignBodyOf = (key: string): { artifact: string } => ({ artifact: key });

// — Notes de version (`GET …/releases/:id/notes` → `{ markdown }`, tag Integrations) —————————————————————————————————

/** Lit les notes de version (Markdown) ; `null` si la forme est illisible. */
export function readReleaseNotes(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  const markdown = raw['markdown'];
  return typeof markdown === 'string' ? markdown : null;
}

/** Le nom de fichier de l'export des notes : `notes-<version>.md`, réduit aux caractères sûrs. */
export function notesFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `notes-${slug || 'version'}.md`;
}

// — Écritures ————————————————————————————————————————————————————————————————————————————————————————————————————

/** Le corps de création d'une version (`POST …/releases`) : les dates sont au format `AAAA-MM-JJ` (celui de l'API). */
export interface ReleaseInput {
  name: string;
  startsOn: string;
  endsOn: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Valide le formulaire de création et rend le corps à envoyer ; `null` si un champ obligatoire manque ou si la fin
 * précède le début. Les dates sont au format `AAAA-MM-JJ`.
 */
export function buildReleaseInput(form: {
  name: string;
  startsOn: string | null;
  endsOn: string | null;
}): { body: ReleaseInput; error: 'name' | 'dates' | 'order' | null } {
  const name = form.name.trim();
  if (!name) return { body: { name, startsOn: '', endsOn: '' }, error: 'name' };
  if (!form.startsOn || !form.endsOn || !ISO_DAY.test(form.startsOn) || !ISO_DAY.test(form.endsOn))
    return {
      body: { name, startsOn: form.startsOn ?? '', endsOn: form.endsOn ?? '' },
      error: 'dates',
    };
  if (form.endsOn < form.startsOn)
    return { body: { name, startsOn: form.startsOn, endsOn: form.endsOn }, error: 'order' };
  return { body: { name, startsOn: form.startsOn, endsOn: form.endsOn }, error: null };
}

// — Frise (`roadmap` datée, repère du jour) ————————————————————————————————————————————————————————————————————————

/** `AAAA-MM-JJ` d'une date, en UTC (les dates de l'API sont des jours sans fuseau). */
const dayUtc = (iso: string): number =>
  Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** Le jour d'aujourd'hui au format `AAAA-MM-JJ` (heure locale). */
export const todayIso = (now: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** Un jour du domaine de la frise, à reporter en abscisse. */
export interface FriseTick {
  date: string;
  x: number;
}

/** La géométrie de la frise tracée en SVG : domaine [début, fin] élargi d'un jour de chaque côté et du jour courant. */
export interface FriseGeometry {
  /** Premier jour tracé (`AAAA-MM-JJ`). */
  from: string;
  /** Dernier jour tracé (`AAAA-MM-JJ`). */
  to: string;
  /** Abscisse d'un jour dans le cadre de `width` (0 à gauche, `width` à droite). */
  xOf: (date: string) => number;
  /** Les graduations : un jour par mois du domaine. */
  ticks: FriseTick[];
  /** Abscisse du repère du jour, ou `null` si aujourd'hui est hors du domaine. */
  todayX: number | null;
}

const DAY_MS = 86_400_000;
const isoOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * La géométrie de la frise pour des versions et un jour donnés, dans un cadre SVG de `width` unités avec la marge
 * `pad`. Le domaine court du plus petit `startsOn` au plus grand `endsOn`, élargi pour contenir `today`, avec un
 * jour de marge de chaque côté ; une frise sans version a un domaine d'un jour.
 */
export function roadmapGeometry(
  releases: readonly ReleaseView[],
  today: string,
  width = 1000,
  pad = 8,
): FriseGeometry {
  const days = releases.flatMap((r) => [r.startsOn, r.endsOn]);
  const validDay = (d: string): number | null =>
    ISO_DAY.test(d) && !Number.isNaN(dayUtc(d)) ? dayUtc(d) : null;
  const todayMs = validDay(today);
  const pool = [
    ...days.map(validDay).filter((n): n is number => n !== null),
    ...(todayMs !== null ? [todayMs] : []),
  ];
  const fromMs = pool.length > 0 ? Math.min(...pool) - DAY_MS : 0;
  const toMs = pool.length > 0 ? Math.max(...pool) + DAY_MS : DAY_MS;
  const span = Math.max(1, toMs - fromMs);
  const inner = Math.max(1, width - pad * 2);
  const xOf = (date: string): number =>
    pad + (inner * ((validDay(date) ?? fromMs) - fromMs)) / span;
  const ticks: FriseTick[] = [];
  for (let ms = fromMs; ms <= toMs; ms += DAY_MS) {
    const iso = isoOf(ms);
    if (iso.slice(8, 10) === '01') ticks.push({ date: iso, x: xOf(iso) });
  }
  if (ticks.length === 0 || ticks[0]!.date !== isoOf(fromMs))
    ticks.unshift({ date: isoOf(fromMs), x: xOf(isoOf(fromMs)) });
  return {
    from: isoOf(fromMs),
    to: isoOf(toMs),
    xOf,
    ticks,
    todayX: todayMs !== null ? xOf(today) : null,
  };
}
