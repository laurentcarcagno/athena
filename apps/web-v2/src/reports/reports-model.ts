import { searchWithParam } from '../tracker/tracker-model';
import type { FlowDay, Velocity } from '../dashboard/widget-model';

/**
 * Le modèle de l'écran Rapports (`/p/:p/rapports/:r`, phase H, motif M-Analyse) : fonctions pures, sans rendu
 * ni appel d'API. Le contrat des rapports est celui de `urls.md` (section « Rapports ») et de `REPORTS` dans
 * `shell/rail-model.ts` ; L47 livre le rapport Avancement, L48 la Traçabilité, L49 la Conformité, L50 les Risques
 * et l'Activité, L51 la Livraison, L52 la Charge ; les autres montrent la note de non-livraison.
 */

// — Rapports du contrat ————————————————————————————————————————————————————————

export interface ReportInfo {
  /** Segment d'adresse (`/p/:p/rapports/:r`). */
  id: string;
  /** Livré (L47 Avancement, L48 Traçabilité, L49 Conformité, L50 Risques et Activité, L51 Livraison, L52 Charge) : seul un rapport livré a un contenu. */
  delivered: boolean;
}

/** Les huit rapports du contrat, dans l'ordre de `urls.md`. */
export const REPORT_INFOS: readonly ReportInfo[] = [
  { id: 'avancement', delivered: true },
  { id: 'tracabilite', delivered: true },
  { id: 'conformite', delivered: true },
  { id: 'risques', delivered: true },
  { id: 'livraison', delivered: true },
  { id: 'activite', delivered: true },
  { id: 'charge', delivered: true },
  { id: 'finances', delivered: false },
];

/** Le rapport de `:r` ; `null` si l'adresse ne porte pas un rapport du contrat (la coque dit « Page introuvable »). */
export function reportOf(param: string | undefined): ReportInfo | null {
  if (!param) return null;
  return REPORT_INFOS.find((r) => r.id === param) ?? null;
}

// — Période du flux cumulé, dans l'adresse (`?jours=`) ————————————————————————

/** Les périodes proposées pour le flux cumulé (`GET …/flow?days=…` accepte 1 à 180 jours). */
export const FLOW_PERIODS = [7, 30, 90, 180] as const;
export type FlowPeriod = (typeof FLOW_PERIODS)[number];

/** La période du flux cumulé demandée par l'adresse : 30 jours par défaut, toute valeur hors liste retombe sur le défaut. */
export const FLOW_DEFAULT_PERIOD: FlowPeriod = 30;

export function joursOf(search: string): FlowPeriod {
  const value = Number(new URLSearchParams(search).get('jours'));
  return (FLOW_PERIODS as readonly number[]).includes(value)
    ? (value as FlowPeriod)
    : FLOW_DEFAULT_PERIOD;
}

/** L'adresse avec `jours` posée à `period` (les autres paramètres sont conservés) ; le défaut le retire. */
export function withJours(search: string, period: FlowPeriod): string {
  return searchWithParam(search, 'jours', period === FLOW_DEFAULT_PERIOD ? null : String(period));
}

// — Géométrie des graphiques (SVG maison, arbitrage D-43) —————————————————————

/** Géométrie d'un graphique pleine page, sur le modèle du burndown (L42) : grille, axes et échelles. */
export interface ChartGeometry {
  width: number;
  height: number;
  pad: number;
  xOf: (index: number) => number;
  yOf: (value: number) => number;
  max: number;
}

const chart = (
  count: number,
  max: number,
  width: number,
  height: number,
  pad: number,
): ChartGeometry => {
  const innerWidth = Math.max(1, width - pad * 2);
  const innerHeight = Math.max(1, height - pad * 2);
  const last = Math.max(1, count - 1);
  return {
    width,
    height,
    pad,
    xOf: (index) => pad + (innerWidth * index) / last,
    yOf: (value) => pad + innerHeight * (1 - value / max),
    max,
  };
};

/** Le graphique de vélocité : géométrie de ligne plus les barres (sprints avec engagé ou réalisé) et le créneau de chaque sprint. */
export type VelocityGeometry = ChartGeometry & {
  bars: readonly { sprint: string; committed: number; completed: number }[];
  /** Le centre horizontal du créneau du sprint `i` (libellé dessous, paire de barres centrée dessus). */
  centerOf: (i: number) => number;
};

/**
 * La géométrie du graphique de vélocité : deux barres par sprint (engagé, réalisé) et la ligne de la moyenne.
 * Les barres sont groupées par sprint, centrées dans le créneau du sprint.
 */
export function velocityGeometry(
  v: Velocity,
  width = 600,
  height = 240,
  pad = 28,
): VelocityGeometry {
  const bars = v.sprints.filter((s) => s.committed > 0 || s.completed > 0);
  const max = Math.max(1, ...bars.flatMap((s) => [s.committed, s.completed]), v.average);
  const g = chart(Math.max(1, bars.length), max, width, height, pad);
  const slot = (width - pad * 2) / Math.max(1, bars.length);
  return { ...g, bars, centerOf: (i) => pad + slot * (i + 0.5) };
}

/** Le rectangle d'une barre de vélocité : `kind` vaut `committed` ou `completed`, `i` est le rang du sprint. */
export function velocityBarOf(
  g: VelocityGeometry,
  i: number,
  kind: 'committed' | 'completed',
): { x: number; y: number; width: number; height: number } {
  const slot = (g.width - g.pad * 2) / Math.max(1, g.bars.length);
  const barWidth = slot * 0.32;
  const gap = slot * 0.06;
  const value = kind === 'committed' ? g.bars[i]!.committed : g.bars[i]!.completed;
  const x = kind === 'committed' ? g.centerOf(i) - barWidth - gap / 2 : g.centerOf(i) + gap / 2;
  return {
    x,
    y: g.yOf(value),
    width: barWidth,
    height: Math.max(0, g.pad + (g.height - g.pad * 2) - g.yOf(value)),
  };
}

/**
 * La géométrie du flux cumulé : aires empilées par catégorie (à faire, en cours, terminés), comme la carte du
 * tableau de bord mais en pleine page avec grille et axe des dates.
 */
export function flowGeometry(
  days: readonly FlowDay[],
  width = 600,
  height = 240,
  pad = 28,
): ChartGeometry & { days: readonly FlowDay[] } {
  const max = Math.max(1, ...days.map((d) => d.todo + d.in_progress + d.done));
  return { ...chart(Math.max(1, days.length), max, width, height, pad), days };
}

/** Les points du polygone de la couche `k` (0 = à faire, 1 = + en cours, 2 = + terminés) du flux cumulé. */
export function flowLayerPointsOf(
  g: ChartGeometry & { days: readonly FlowDay[] },
  k: number,
): string {
  return g.days
    .map((d, i) => {
      const v = [d.todo, d.in_progress, d.done].slice(0, k + 1).reduce((a, b) => a + b, 0);
      return `${g.xOf(i)},${g.yOf(v)}`;
    })
    .join(' ');
}

/** L'aire empilée de la couche `k` : aller jusqu'au sommet, retour par la couche du dessous. */
export function flowAreaPointsOf(
  g: ChartGeometry & { days: readonly FlowDay[] },
  k: number,
): string {
  const lower = flowLayerPointsOf(g, k - 1 < 0 ? 0 : k - 1)
    .split(' ')
    .reverse()
    .join(' ');
  return `${flowLayerPointsOf(g, k)} ${lower}`;
}
