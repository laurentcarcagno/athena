import { safeHref } from './markdown-model';

/**
 * Modèle d'un graphique : types, bornes, texte de la vue tableau et export CSV. Aucun rendu et aucune dépendance : ce fichier est
 * dans le paquet d'entrée (le moteur de tracé, lui, est chargé à la demande, voir `chart-engine.ts`).
 */

export type ChartKind = 'bar' | 'line' | 'area';

/** Nombre de teintes de la palette de données (`color.data.1` à `8`). Une neuvième série ne reçoit pas de teinte générée. */
export const MAX_SERIES = 8;

export interface ChartCategory {
  /** Clé stable de la catégorie. */
  key: string;
  /** Nom affiché sur l'axe, dans l'infobulle et dans la vue tableau : « Exigences logicielles », « Sprint 12 ». */
  label: string;
}

export interface ChartSeries {
  /** Clé stable de la série (le statut ou l'état qu'elle compte). */
  key: string;
  /** Nom de la série, dans la langue de l'interface : « Validé ». Il est dans la légende, l'infobulle et le tableau. */
  label: string;
  /** Une valeur par catégorie, dans l'ordre des catégories. `null` : pas de valeur (rien n'est tracé, la cellule reste vide). */
  values: readonly (number | null)[];
  /** Adresse de l'objet d'origine de chaque point, dans l'ordre des catégories. Un point sans adresse n'est pas un lien. */
  hrefs?: readonly (string | undefined)[];
  /**
   * Rang de teinte de 1 à 8, tenu par l'entité et non par la place de la série dans la liste : une série filtrée ne repeint pas
   * les autres. Par défaut, la place de la série.
   */
  slot?: number;
}

export type ChartView = 'chart' | 'table';

const countable = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Une valeur qui peut être tracée : un nombre fini. `null`, `NaN` et l'infini ne dessinent rien. */
export const isPlottable = countable;

/** Le graphique a au moins un point à tracer. */
export function hasData(series: readonly ChartSeries[]): boolean {
  return series.some((s) => s.values.some(countable));
}

/** Rang de teinte d'une série (1 à 8) : son `slot` s'il est valide, sinon sa place dans la liste. Au-delà de 8, le rang 8 se répète. */
export function slotOf(series: ChartSeries, index: number): number {
  const wanted = series.slot ?? index + 1;
  return Math.min(MAX_SERIES, Math.max(1, Math.trunc(Number.isFinite(wanted) ? wanted : 1)));
}

/** Les séries tracées : les huit premières. Les suivantes restent dans la vue tableau et l'export, et un avis le dit. */
export function plotted(series: readonly ChartSeries[]): readonly ChartSeries[] {
  return series.slice(0, MAX_SERIES);
}

/** Adresse du point d'une série à une catégorie : `undefined` si le point n'est pas un lien ou n'a pas de valeur. */
export function hrefAt(series: ChartSeries, categoryIndex: number): string | undefined {
  if (!countable(series.values[categoryIndex])) return undefined;
  const href = series.hrefs?.[categoryIndex];
  // Une adresse d'un autre protocole que `http(s)` ou `mailto` (`javascript:`, `data:`) n'est pas un lien.
  return typeof href === 'string' ? (safeHref(href) ?? undefined) : undefined;
}

export interface ChartSummaryInfo {
  kind: ChartKind;
  stacked: boolean;
  horizontal: boolean;
  series: number;
  categories: number;
}

/**
 * Plus grande valeur tracée, ou `undefined` : donnée de la description lue par les technologies d'assistance. Une pile s'additionne
 * (la valeur de la pile est celle qui compte, pas celle d'une part).
 */
export function peak(
  categories: readonly ChartCategory[],
  series: readonly ChartSeries[],
  stacked: boolean,
): { value: number; category: ChartCategory } | undefined {
  let best: { value: number; category: ChartCategory } | undefined;
  categories.forEach((category, index) => {
    const values = series.map((s) => s.values[index]).filter(countable);
    if (values.length === 0) return;
    const value = stacked ? values.reduce((sum, v) => sum + v, 0) : Math.max(...values);
    if (!best || value > best.value) best = { value, category };
  });
  return best;
}

const BOM = '﻿';

/**
 * Cellule CSV : une cellule qui commencerait comme une formule est neutralisée (`'`) et une cellule qui contient un séparateur, un
 * guillemet ou un saut de ligne est mise entre guillemets. Même règle que les exports du serveur (`csvCell`).
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Un nombre écrit pour une machine : point décimal, sans séparateur de milliers. */
const csvNumber = (value: number | null | undefined): string =>
  countable(value) ? String(value) : '';

/**
 * Export CSV de la vue tableau : les mêmes lignes et les mêmes colonnes. Le marquage de l'instance (« Diffusion restreinte ») est
 * écrit en première et en dernière ligne, comme les exports du serveur ; le BOM reste en tête pour que les tableurs lisent l'UTF-8.
 * Les valeurs sont écrites pour une machine (point décimal, sans séparateur) ; les séries au-delà de huit y sont toutes.
 */
export function toCsv(
  categoryHeader: string,
  categories: readonly ChartCategory[],
  series: readonly ChartSeries[],
  marking?: string,
): string {
  const lines = [[categoryHeader, ...series.map((s) => s.label)].map(csvCell).join(',')];
  categories.forEach((category, index) => {
    lines.push(
      [csvCell(category.label), ...series.map((s) => csvNumber(s.values[index]))].join(','),
    );
  });
  const level = (marking ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (level === '') return `${BOM}${lines.join('\n')}\n`;
  // Le marquage vient de l'instance, mais il ouvre le fichier : une formule en tête est neutralisée comme une cellule.
  const safe = /^[=+\-@\t\r]/.test(level) ? `'${level}` : level;
  const cell = `"${safe.replace(/"/g, '""')}"`;
  return `${BOM}${cell}\n${lines.join('\n')}\n${cell}\n`;
}

/** Nom du fichier exporté : le titre, sans caractère que le système de fichiers refuse, plus l'extension. */
export function csvFileName(title: string): string {
  const stem = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${stem === '' ? 'graphique' : stem}.csv`;
}

/** Espace insécable entre une valeur et son unité (« 87 % »). */
const NBSP = String.fromCharCode(160);

/** Une valeur arrondie pour l'affichage, selon la langue ; `—` n'est pas écrit ici, l'absence de valeur est dite par l'appelant. */
export function numberFormatter(
  locale: string | undefined,
  unit?: string,
): (value: number) => string {
  let format: Intl.NumberFormat;
  try {
    format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  } catch {
    format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  }
  return (value) => (unit ? `${format.format(value)}${NBSP}${unit}` : format.format(value));
}
