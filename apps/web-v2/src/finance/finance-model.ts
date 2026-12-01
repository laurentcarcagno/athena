/**
 * Le modèle de l'écran Finances (`/finances?onglet=categories|taux|projet`, lot L60, phase I, motif M-Temps
 * et R9) : fonctions pures, sans rendu ni appel d'API. Lectures : `GET /v1/finance/categories` (catégories de
 * coût), `GET /v1/finance/rates` (taux par profil ou par personne), `GET /v1/projects` (sélecteur du projet,
 * `?projet=`) et `GET /v1/finance/projects/:p` (budget, engagé, réel, prévision, EAC, alertes et courbe en S
 * du projet, parsé par `readFinance` de `dashboard/widget-model`, comme le rapport Charge L52) et
 * `GET /v1/finance/projects/:p/time-cost` (coût du temps passé, lu par `parseTimeCost` du rapport Charge
 * L52). Écritures : `PUT /v1/finance/categories` (créer ou modifier une catégorie), `POST /v1/finance/rates`,
 * `POST /v1/finance/budget` (saisir le budget), `POST /v1/finance/commitments` (ajouter un engagement),
 * `POST /v1/finance/actuals` (ajouter un réel), `PUT /v1/finance/forecasts` (saisir la prévision) et
 * `POST /v1/finance/actuals/import` (import CSV de réels, idempotent — lot L61).
 * Les validations reprennent les schémas zod de l'API (`finance.service.ts`) côté client.
 */

import { readFinance, type Finance } from '../dashboard/widget-model';
import { paramOf, withParam } from '../portfolio/portfolio-model';

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Clé d'une catégorie (`CategoryInput.key` de l'API) : `^[a-z][a-z0-9_-]{1,29}$`. */
export const CATEGORY_KEY = /^[a-z][a-z0-9_-]{1,29}$/;
/** Clé d'un projet (`BudgetInput.project` de l'API) : `^[A-Z][A-Z0-9]{1,9}$`. */
export const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;

export { paramOf, withParam, readFinance, type Finance };

// — Onglets et paramètres d'adresse ———————————————————————————————————————————————

export const FINANCE_ONGLETS = ['categories', 'taux', 'projet'] as const;
export type FinanceOnglet = (typeof FINANCE_ONGLETS)[number];
export const FINANCE_DEFAULT_ONGLET: FinanceOnglet = 'categories';

/** L'onglet lu dans l'adresse (`?onglet=`) ; toute valeur illisible retombe sur les catégories. */
export function ongletOf(search: string): FinanceOnglet {
  const value = paramOf(search, 'onglet');
  return (FINANCE_ONGLETS as readonly string[]).includes(value ?? '')
    ? (value as FinanceOnglet)
    : FINANCE_DEFAULT_ONGLET;
}

/** Le projet choisi dans l'adresse (`?projet=`) ; `null` s'il est absent ou vide. */
export function projetOf(search: string): string | null {
  return paramOf(search, 'projet');
}

// — Catégories (`GET /v1/finance/categories`, `PUT /v1/finance/categories`) ————————————

export const CATEGORY_KINDS = ['internal', 'external', 'license', 'hardware', 'service'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/** Une catégorie de coût : clé, nom et sorte (`kind`). */
export interface CategoryView {
  key: string;
  name: string;
  kind: CategoryKind;
}

/** Lit la liste des catégories ; `null` si la forme est illisible. */
export function parseCategories(raw: unknown): CategoryView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: CategoryView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = str(row['key']);
    const name = str(row['name']);
    const kind = str(row['kind']);
    if (!key || !name || !kind || !(CATEGORY_KINDS as readonly string[]).includes(kind)) continue;
    out.push({ key, name, kind: kind as CategoryKind });
  }
  return out;
}

/** Le corps du `PUT /v1/finance/categories` ; `null` si le formulaire est invalide (schéma `CategoryInput`). */
export function categoryBodyOf(form: {
  key: string;
  name: string;
  kind: string;
}): { key: string; name: string; kind: CategoryKind } | null {
  const key = form.key.trim().toLowerCase();
  const name = form.name.trim();
  if (!CATEGORY_KEY.test(key) || name.length < 1 || name.length > 100) return null;
  if (!(CATEGORY_KINDS as readonly string[]).includes(form.kind)) return null;
  return { key, name, kind: form.kind as CategoryKind };
}

// — Taux (`GET /v1/finance/rates`, `POST /v1/finance/rates`) ————————————————————————

/** Un taux en vigueur : par personne (`subject`) ou par profil (`roleLabel`), taux horaire et date de début. */
export interface RateView {
  subject: string | null;
  roleLabel: string | null;
  hourlyRate: number;
  validFrom: string;
}

/** Lit la liste des taux ; `null` si la forme est illisible. */
export function parseRates(raw: unknown): RateView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: RateView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const subject = str(row['subject']);
    const roleLabel = str(row['roleLabel']);
    const hourlyRate = num(row['hourlyRate']);
    const validFrom = str(row['validFrom']);
    if (hourlyRate === null || !validFrom || !DAY.test(validFrom)) continue;
    if (subject === null && roleLabel === null) continue;
    out.push({ subject, roleLabel, hourlyRate, validFrom });
  }
  return out;
}

/**
 * Le corps du `POST /v1/finance/rates` ; `null` si le formulaire est invalide (schéma `RateInput` : une
 * personne **ou** un profil, pas les deux ; taux entre 0 et 100 000 ; date `AAAA-MM-JJ`).
 */
export function rateBodyOf(form: {
  subject: string;
  roleLabel: string;
  hourlyRate: string;
  validFrom: string;
}): {
  subject?: string;
  roleLabel?: string;
  hourlyRate: number;
  validFrom: string;
} | null {
  const subject = form.subject.trim();
  const roleLabel = form.roleLabel.trim();
  if ((subject === '') === (roleLabel === '')) return null;
  const rate = Number(form.hourlyRate.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(rate) || rate < 0 || rate > 100000 || form.hourlyRate.trim() === '')
    return null;
  if (!DAY.test(form.validFrom)) return null;
  const body: { subject?: string; roleLabel?: string; hourlyRate: number; validFrom: string } = {
    hourlyRate: rate,
    validFrom: form.validFrom,
  };
  if (subject !== '') {
    if (subject.length > 200) return null;
    body.subject = subject;
  } else {
    if (roleLabel.length < 1 || roleLabel.length > 100) return null;
    body.roleLabel = roleLabel;
  }
  return body;
}

// — Budget et engagements (`POST /v1/finance/budget`, `POST /v1/finance/commitments`) ————

export const BUDGET_KINDS = ['initial', 'amendment', 'arbitration'] as const;
export type BudgetKind = (typeof BUDGET_KINDS)[number];

/**
 * Le corps du `POST /v1/finance/budget` ; `null` si le formulaire est invalide (schéma `BudgetInput` :
 * catégorie connue, sorte, montant ; le budget initial est positif).
 */
export function budgetBodyOf(form: {
  project: string;
  category: string;
  kind: string;
  amount: string;
  phase?: string;
  reason?: string;
}): {
  project: string;
  category: string;
  phase?: string;
  kind: BudgetKind;
  amount: number;
  reason: string;
} | null {
  const project = form.project.trim().toUpperCase();
  if (!PROJECT_KEY.test(project) || !CATEGORY_KEY.test(form.category)) return null;
  if (!(BUDGET_KINDS as readonly string[]).includes(form.kind)) return null;
  const amount = Number(form.amount.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(amount) || form.amount.trim() === '' || amount < -1e11 || amount > 1e11)
    return null;
  if (form.kind === 'initial' && amount < 0) return null;
  const phase = (form.phase ?? '').trim();
  const reason = (form.reason ?? '').trim();
  if (phase.length > 80 || reason.length > 500) return null;
  const body: {
    project: string;
    category: string;
    phase?: string;
    kind: BudgetKind;
    amount: number;
    reason: string;
  } = { project, category: form.category, kind: form.kind as BudgetKind, amount, reason };
  if (phase !== '') body.phase = phase;
  return body;
}

/**
 * Le corps du `POST /v1/finance/commitments` ; `null` si le formulaire est invalide (schéma
 * `CommitmentInput` : catégorie connue, montant positif, date d'engagement `AAAA-MM-JJ`).
 */
export function commitmentBodyOf(form: {
  project: string;
  category: string;
  amount: string;
  reference?: string;
  committedOn: string;
}): {
  project: string;
  category: string;
  amount: number;
  reference: string;
  committedOn: string;
} | null {
  const project = form.project.trim().toUpperCase();
  if (!PROJECT_KEY.test(project) || !CATEGORY_KEY.test(form.category)) return null;
  const amount = Number(form.amount.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(amount) || form.amount.trim() === '' || amount < 0) return null;
  const reference = (form.reference ?? '').trim();
  if (reference.length > 100 || !DAY.test(form.committedOn)) return null;
  return { project, category: form.category, amount, reference, committedOn: form.committedOn };
}

// — Réels, prévisions et import CSV (lot L61) ————————————————————————————————————

/** Le montant saisi : nombre fini entre -10¹¹ et 10¹¹ (`Money` de l'API), « 1 234,56 » accepté. */
const moneyOf = (text: string): number | null => {
  if (text.trim() === '') return null;
  const n = Number(text.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < -1e11 || n > 1e11) return null;
  return n;
};

/** La période saisie (`AAAA-MM`) : nettoyée. */
const periodOf = (text: string): string | null => {
  const period = text.trim();
  return isMonthKey(period) ? period : null;
};

/**
 * Le corps du `POST /v1/finance/actuals` ; `null` si le formulaire est invalide (schéma `ActualInput` :
 * catégorie connue, période `AAAA-MM`, montant `Money` — un réel peut être négatif, c'est une correction).
 */
export function actualBodyOf(form: {
  project: string;
  category: string;
  period: string;
  amount: string;
}): { project: string; category: string; period: string; amount: number } | null {
  const project = form.project.trim().toUpperCase();
  if (!PROJECT_KEY.test(project) || !CATEGORY_KEY.test(form.category)) return null;
  const period = periodOf(form.period);
  const amount = moneyOf(form.amount);
  if (period === null || amount === null) return null;
  return { project, category: form.category, period, amount };
}

/**
 * Le corps du `PUT /v1/finance/forecasts` ; `null` si le formulaire est invalide (schéma `ForecastInput` :
 * catégorie connue, période `AAAA-MM`, montant positif ou nul).
 */
export function forecastBodyOf(form: {
  project: string;
  category: string;
  period: string;
  amount: string;
}): { project: string; category: string; period: string; amount: number } | null {
  const body = actualBodyOf(form);
  if (body === null || body.amount < 0) return null;
  return body;
}

/**
 * Le corps du `POST /v1/finance/actuals/import` ; `null` si le fichier est illisible (schéma `ImportBody` :
 * nom de 1 à 200 caractères, contenu de 1 à 20 000 000 caractères).
 */
export function importBodyOf(
  fileName: string,
  content: string,
): { fileName: string; content: string } | null {
  const name = fileName.trim();
  if (name.length < 1 || name.length > 200) return null;
  if (content.length < 1 || content.length > 20_000_000) return null;
  return { fileName: name, content };
}

/** Le compte rendu d'un import de réels (`POST /v1/finance/actuals/import`, idempotent par empreinte). */
export interface ImportReport {
  batchId: string;
  fileName: string;
  rows: number;
  imported: number;
  rejected: Array<{ line: number; reason: string }>;
  alreadyImported: boolean;
}

/** Lit le compte rendu d'un import ; `null` si la forme est illisible. */
export function parseImportReport(raw: unknown): ImportReport | null {
  if (!isRecord(raw)) return null;
  const batchId = str(raw['batchId']);
  const fileName = str(raw['fileName']);
  const rows = num(raw['rows']);
  const imported = num(raw['imported']);
  if (!batchId || !fileName || rows === null || imported === null) return null;
  const rejected = Array.isArray(raw['rejected'])
    ? raw['rejected']
        .filter(isRecord)
        .map((r) => ({ line: num(r['line']) ?? 0, reason: str(r['reason']) ?? '' }))
    : [];
  return {
    batchId,
    fileName,
    rows,
    imported,
    rejected,
    alreadyImported: raw['alreadyImported'] === true,
  };
}

/**
 * Les lignes de données d'un CSV de réels (`projet;catégorie;période;montant`, séparateur `;` ou `,`, en-tête
 * facultatif) : lignes non vides, moins l'en-tête quand la première cellule est « projet ». Comme l'API
 * (`importActuals`), qui rejette ensuite ligne à ligne.
 */
export function csvRowsOf(content: string): { rows: number; header: boolean } {
  const lines = content
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  const header = /^projet$/i.test((lines[0]?.split(/[;,]/)[0] ?? '').trim());
  return { rows: Math.max(0, lines.length - (header ? 1 : 0)), header };
}

// — Courbe en S du projet (SVG maison, arbitrage D-43) ————————————————————————————

export interface SCurvePoint {
  period: string;
  actualCumulative: number;
  forecastCumulative: number;
}

export interface SCurveGeometry {
  width: number;
  height: number;
  pad: number;
  max: number;
  points: readonly SCurvePoint[];
  /** Le centre horizontal du point `i`. */
  xOf: (i: number) => number;
  /** La hauteur de l'axe des ordonnées pour `value` (0 en bas). */
  yOf: (value: number) => number;
  /** Les points d'une des deux courbes, prêts pour un `polyline` SVG. */
  polylineOf: (kind: 'actual' | 'forecast') => string;
}

/**
 * La géométrie de la courbe en S (`curve` de `GET /v1/finance/projects/:p`) : réel cumulé et estimation à
 * terminaison cumulée par période, en euros sur l'axe. Les périodes sans aucune valeur sont gardées.
 */
export function sCurveGeometry(
  points: readonly SCurvePoint[],
  width = 600,
  height = 240,
  pad = 28,
): SCurveGeometry {
  const max = Math.max(1, ...points.flatMap((p) => [p.actualCumulative, p.forecastCumulative]));
  const innerHeight = Math.max(1, height - pad * 2);
  const slot = (width - pad * 2) / Math.max(1, points.length);
  const xOf = (i: number) => pad + slot * (points.length <= 1 ? 0.5 : i / (points.length - 1));
  const yOf = (value: number) => pad + innerHeight * (1 - value / max);
  return {
    width,
    height,
    pad,
    max,
    points,
    xOf,
    yOf,
    polylineOf: (kind) =>
      points
        .map(
          (p, i) =>
            `${xOf(i)},${yOf(kind === 'actual' ? p.actualCumulative : p.forecastCumulative)}`,
        )
        .join(' '),
  };
}

/** La période `AAAA-MM` est valide (schéma `Period` de l'API). */
export function isMonthKey(value: string): boolean {
  return MONTH.test(value);
}
