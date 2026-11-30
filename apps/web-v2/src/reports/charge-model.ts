/**
 * Le modèle du rapport Charge (`/p/:p/rapports/charge`, L52, motif M-Analyse) : fonctions pures, sans rendu
 * ni appel d'API. Lectures : `GET /v1/projects/:p/allocations` (allocations du projet, en ETP),
 * `GET /v1/projects/:p/planned-vs-consumed?from=…&to=…&granularity=month` (temps planifié contre consommé,
 * par période et par personne) et, selon les rôles, `GET /v1/finance/projects/:p` (finances du projet) avec
 * `GET /v1/finance/projects/:p/time-cost` (coût du temps passé, finance seule).
 */

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

// — Allocations (`GET /v1/projects/:p/allocations`) ————————————————————————————

/** Une allocation du projet : nominative (une personne) ou générique (une équipe et un rôle), en ETP. */
export interface Allocation {
  id: string;
  subject: string | null;
  team: string | null;
  roleLabel: string | null;
  from: string;
  to: string | null;
  fte: number;
}

/** Lit la liste des allocations ; `null` si la forme est illisible. */
export function parseAllocations(raw: unknown): Allocation[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Allocation[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = str(row['id']);
    const from = str(row['from']);
    const fte = num(row['fte']);
    if (!id || !from || fte === null) continue;
    const to = str(row['to']);
    out.push({
      id,
      subject: str(row['subject']),
      team: str(row['team']),
      roleLabel: str(row['roleLabel']),
      from,
      to: to !== null && DAY.test(to) ? to : null,
      fte,
    });
  }
  return out;
}

/** Le total des ETP alloués (nominatifs + besoins génériques). */
export function totalFteOf(allocations: readonly Allocation[]): number {
  return allocations.reduce((n, a) => n + a.fte, 0);
}

/** L’ETP formaté dans la langue de l’interface (« 0,5 »). */
export function fteOf(fte: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(fte);
}

// — Planifié contre consommé (`GET /v1/projects/:p/planned-vs-consumed`) —————————

/** Une période du planifié/consommé : clé (`AAAA-MM` en mois), minutes planifiées et consommées. */
export interface ChargePeriod {
  key: string;
  plannedMinutes: number;
  consumedMinutes: number;
}

export interface PlannedVsConsumed {
  periods: ChargePeriod[];
  byPerson: Array<{ subject: string; name: string; consumedMinutes: number }>;
}

/** Lit la réponse de `planned-vs-consumed` ; `null` si la forme est illisible. */
export function parsePlannedVsConsumed(raw: unknown): PlannedVsConsumed | null {
  if (!isRecord(raw) || !Array.isArray(raw['periods']) || !Array.isArray(raw['byPerson']))
    return null;
  const periods: ChargePeriod[] = [];
  for (const row of raw['periods']) {
    if (!isRecord(row)) continue;
    const key = str(row['key']);
    const plannedMinutes = num(row['plannedMinutes']);
    const consumedMinutes = num(row['consumedMinutes']);
    if (!key || plannedMinutes === null || consumedMinutes === null) continue;
    periods.push({ key, plannedMinutes, consumedMinutes });
  }
  const byPerson: PlannedVsConsumed['byPerson'] = [];
  for (const row of raw['byPerson']) {
    if (!isRecord(row)) continue;
    const subject = str(row['subject']);
    const consumedMinutes = num(row['consumedMinutes']);
    if (!subject || consumedMinutes === null) continue;
    byPerson.push({ subject, name: str(row['name']) ?? subject, consumedMinutes });
  }
  return { periods, byPerson };
}

/**
 * La fenêtre de lecture du planifié/consommé : six mois autour d'aujourd'hui, du premier jour du mois
 * courant moins deux à la fin du mois courant plus trois (comme la carte de la v1), en UTC pour rester
 * stable quel que soit le fuseau du poste. `today` est injectable pour les tests.
 */
export function chargeWindowOf(today: Date = new Date()): { from: string; to: string } {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 2, 1));
  const to = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 4, 0));
  return { from: iso(from), to: iso(to) };
}

/** L'adresse de la lecture : `GET …/planned-vs-consumed?from=…&to=…&granularity=month`. */
export function plannedVsConsumedPathOf(
  project: string,
  window: { from: string; to: string },
): string {
  const q = new URLSearchParams({ from: window.from, to: window.to, granularity: 'month' });
  return `/v1/projects/${encodeURIComponent(project)}/planned-vs-consumed?${q}`;
}

// — Géométrie du graphique planifié/consommé (SVG maison, arbitrage D-43) —————————

/** Géométrie d'un graphique à barres groupées : deux barres par période (planifié, consommé). */
export interface GroupedBarsGeometry {
  width: number;
  height: number;
  pad: number;
  max: number;
  bars: readonly { key: string; plannedMinutes: number; consumedMinutes: number }[];
  /** Le centre horizontal du créneau de la période `i`. */
  centerOf: (i: number) => number;
  /** Le rectangle d'une barre : `kind` vaut `planned` ou `consumed`, `i` est le rang de la période. */
  barOf: (
    i: number,
    kind: 'planned' | 'consumed',
  ) => {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  /** La hauteur de l'axe des ordonnées pour `value` (0 en bas). */
  yOf: (value: number) => number;
}

/**
 * La géométrie du planifié contre consommé : deux barres par période, centrées dans le créneau du mois,
 * en minutes sur l'axe (les libellés les écrivent en h). Les périodes sans aucune valeur sont gardées
 * (le graphique couvre toute la fenêtre).
 */
export function groupedBarsGeometry(
  periods: readonly ChargePeriod[],
  width = 600,
  height = 240,
  pad = 28,
): GroupedBarsGeometry {
  const bars = periods;
  const max = Math.max(1, ...bars.flatMap((p) => [p.plannedMinutes, p.consumedMinutes]));
  const innerHeight = Math.max(1, height - pad * 2);
  const slot = (width - pad * 2) / Math.max(1, bars.length);
  const barWidth = slot * 0.32;
  const gap = slot * 0.06;
  const yOf = (value: number) => pad + innerHeight * (1 - value / max);
  const centerOf = (i: number) => pad + slot * (i + 0.5);
  return {
    width,
    height,
    pad,
    max,
    bars,
    centerOf,
    yOf,
    barOf: (i, kind) => {
      const value = kind === 'planned' ? bars[i]!.plannedMinutes : bars[i]!.consumedMinutes;
      const x = kind === 'planned' ? centerOf(i) - barWidth - gap / 2 : centerOf(i) + gap / 2;
      return {
        x,
        y: yOf(value),
        width: barWidth,
        height: Math.max(0, pad + innerHeight - yOf(value)),
      };
    },
  };
}

/** Le total consommé de la fenêtre, en minutes. */
export function consumedTotalOf(periods: readonly ChargePeriod[]): number {
  return periods.reduce((n, p) => n + p.consumedMinutes, 0);
}

/** Le total planifié de la fenêtre, en minutes. */
export function plannedTotalOf(periods: readonly ChargePeriod[]): number {
  return periods.reduce((n, p) => n + p.plannedMinutes, 0);
}

/** Le libellé d'un mois `AAAA-MM` dans la langue de l'interface (« nov. 2026 »), lu en UTC. */
export function monthLabelOf(key: string, locale: string): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return key;
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

// — Coût du temps passé (`GET /v1/finance/projects/:p/time-cost`) —————————————————

/** Le coût du temps passé d'un projet : coût valorisé, minutes saisies, minutes non valorisées (sans taux). */
export interface TimeCost {
  cost: number;
  minutes: number;
  unpricedMinutes: number;
}

/** Lit la réponse de `time-cost` ; `null` si la forme est illisible. */
export function parseTimeCost(raw: unknown): TimeCost | null {
  if (!isRecord(raw)) return null;
  const cost = num(raw['cost']);
  const minutes = num(raw['minutes']);
  const unpricedMinutes = num(raw['unpricedMinutes']);
  if (cost === null || minutes === null || unpricedMinutes === null) return null;
  return { cost, minutes, unpricedMinutes };
}
