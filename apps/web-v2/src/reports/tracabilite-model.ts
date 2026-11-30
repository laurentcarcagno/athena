import type { GaugeTone } from '@athena/ui-v2';
import { parseLinks, type LinkRow } from '../ticket/links-model';

/**
 * Le modèle du rapport Traçabilité (`/p/:p/rapports/tracabilite`, L48, motif M-Analyse) : fonctions pures, sans
 * rendu ni appel d'API. Lectures : `GET …/coverage` (règles de l'organisation et du projet avec leur taux),
 * `GET …/trackers`, `GET …/link-types`, `GET …/matrix?rows=…&cols=…&type=…` (matrice entre deux trackers) et
 * `GET …/search?q=suspect()` puis `GET …/artifacts/:key/links` (liens suspects). Écritures : création d'un lien
 * depuis une cellule vide (`POST …/artifacts/:key/links`) et acquittement groupé (`POST …/links/:id/clear-suspect`).
 */

// — Règles de couverture (`GET /v1/projects/:p/coverage`) —————————————————————

export type CoverageLevel = 'ok' | 'warning' | 'critical' | 'none';

export interface CoverageRuleResult {
  key: string;
  scope: 'project' | 'organization';
  name: string;
  fromTracker: string;
  linkType: string;
  direction: 'in' | 'out' | 'any';
  minCount: number;
  statuses: string[];
  threshold: { target: number; warning?: number | undefined };
  total: number;
  covered: number;
  rate: number | null;
  level: CoverageLevel;
  suspect: number;
  gaps: Array<{ key: string; title: string }>;
  atql: { total: string; gaps: string; suspect: string };
  error: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/** Lit la réponse de `Coverage_evaluate` sans rien supposer : une règle illisible est ignorée, jamais une panne. */
export function parseCoverage(raw: unknown): CoverageRuleResult[] {
  if (!Array.isArray(raw)) return [];
  const rules: CoverageRuleResult[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item['key'] !== 'string' || typeof item['name'] !== 'string')
      continue;
    const threshold = isRecord(item['threshold']) ? item['threshold'] : {};
    const atql = isRecord(item['atql']) ? item['atql'] : {};
    rules.push({
      key: item['key'],
      scope: item['scope'] === 'project' ? 'project' : 'organization',
      name: item['name'],
      fromTracker: typeof item['fromTracker'] === 'string' ? item['fromTracker'] : '',
      linkType: typeof item['linkType'] === 'string' ? item['linkType'] : '',
      direction:
        item['direction'] === 'in' || item['direction'] === 'out' ? item['direction'] : 'any',
      minCount: num(item['minCount'], 1),
      statuses: Array.isArray(item['statuses'])
        ? item['statuses'].filter((s): s is string => typeof s === 'string')
        : [],
      threshold: {
        target: num(threshold['target'], 100),
        warning: typeof threshold['warning'] === 'number' ? threshold['warning'] : undefined,
      },
      total: num(item['total']),
      covered: num(item['covered']),
      rate: typeof item['rate'] === 'number' ? item['rate'] : null,
      level:
        item['level'] === 'ok' || item['level'] === 'warning' || item['level'] === 'critical'
          ? item['level']
          : 'none',
      suspect: num(item['suspect']),
      gaps: Array.isArray(item['gaps'])
        ? item['gaps']
            .filter(
              (g): g is { key: string; title: string } =>
                isRecord(g) && typeof g['key'] === 'string',
            )
            .map((g) => ({
              key: g['key'],
              title: typeof g['title'] === 'string' ? g['title'] : g['key'],
            }))
        : [],
      atql: {
        total: typeof atql['total'] === 'string' ? atql['total'] : '',
        gaps: typeof atql['gaps'] === 'string' ? atql['gaps'] : '',
        suspect: typeof atql['suspect'] === 'string' ? atql['suspect'] : '',
      },
      error: typeof item['error'] === 'string' ? item['error'] : null,
    });
  }
  return rules;
}

/** Le jugement d'une règle porté par une teinte de jauge (jamais par la couleur seule : le libellé est à côté). */
export function levelTone(level: CoverageLevel): GaugeTone | 'neutral' {
  switch (level) {
    case 'ok':
      return 'validated';
    case 'warning':
      return 'at-risk';
    case 'critical':
      return 'blocking';
    default:
      return 'neutral';
  }
}

/** Le score de couverture du projet : part des items visés couverts, toutes règles confondues. */
export interface CoverageScore {
  /** `null` quand aucune règle ne vise d'item (taux non calculable) : l'état est dit, pas un 0 %. */
  percent: number | null;
  covered: number;
  total: number;
  /** Items en défaut, toutes règles confondues (les « trous »). */
  gaps: number;
  /** L'objectif le plus haut des règles (celui de la CDR quand une règle le porte). */
  target: number;
}

export function scoreOf(rules: readonly CoverageRuleResult[]): CoverageScore {
  const counted = rules.filter((r) => r.rate !== null && r.total > 0);
  const covered = counted.reduce((sum, r) => sum + Math.min(r.covered, r.total), 0);
  const total = counted.reduce((sum, r) => sum + r.total, 0);
  return {
    percent: total === 0 ? null : Math.round((100 * covered) / total),
    covered,
    total,
    gaps: rules.reduce((sum, r) => sum + Math.max(0, r.total - r.covered), 0),
    target: rules.length === 0 ? 100 : Math.max(...rules.map((r) => r.threshold.target)),
  };
}

// — Matrice (`GET /v1/projects/:p/matrix?rows=…&cols=…&type=…`) —————————————————

export interface MatrixItem {
  key: string;
  title: string;
  status: string;
  statusName: string;
  statusColor: string | null;
  category: string;
}

export interface MatrixRow extends MatrixItem {
  /** Au moins un lien de ce type avec un item du tracker en colonnes. */
  linked: boolean;
}

export interface MatrixData {
  type: { key: string; outwardLabel: string; inwardLabel: string };
  rows: MatrixRow[];
  cols: MatrixItem[];
  totalRows: number;
  totalCols: number;
  uncoveredRows: number;
  links: Array<{ row: string; col: string; suspect: boolean }>;
}

/** Lit la réponse de `Matrix_get` ; `null` si la forme est illisible. */
export function parseMatrix(raw: unknown): MatrixData | null {
  if (!isRecord(raw)) return null;
  const type = isRecord(raw['type']) ? raw['type'] : null;
  const item = (v: unknown): MatrixItem | null => {
    if (!isRecord(v) || typeof v['key'] !== 'string') return null;
    return {
      key: v['key'],
      title: typeof v['title'] === 'string' && v['title'] !== '' ? v['title'] : v['key'],
      status: typeof v['status'] === 'string' ? v['status'] : '',
      statusName: typeof v['statusName'] === 'string' ? v['statusName'] : '',
      statusColor: typeof v['statusColor'] === 'string' ? v['statusColor'] : null,
      category: typeof v['category'] === 'string' ? v['category'] : '',
    };
  };
  const rows: MatrixRow[] = [];
  if (Array.isArray(raw['rows']))
    for (const v of raw['rows']) {
      const it = item(v);
      if (it) rows.push({ ...it, linked: isRecord(v) && v['linked'] === true });
    }
  const cols: MatrixItem[] = [];
  if (Array.isArray(raw['cols']))
    for (const v of raw['cols']) {
      const it = item(v);
      if (it) cols.push(it);
    }
  const links: MatrixData['links'] = [];
  if (Array.isArray(raw['links']))
    for (const v of raw['links'])
      if (isRecord(v) && typeof v['row'] === 'string' && typeof v['col'] === 'string')
        links.push({ row: v['row'], col: v['col'], suspect: v['suspect'] === true });
  if (!type || typeof type['key'] !== 'string') return null;
  return {
    type: {
      key: type['key'],
      outwardLabel: typeof type['outwardLabel'] === 'string' ? type['outwardLabel'] : type['key'],
      inwardLabel: typeof type['inwardLabel'] === 'string' ? type['inwardLabel'] : type['key'],
    },
    rows,
    cols,
    totalRows: num(raw['totalRows'], rows.length),
    totalCols: num(raw['totalCols'], cols.length),
    uncoveredRows: num(raw['uncoveredRows']),
    links,
  };
}

/** Les cases remplies de la matrice : clé « ligne|colonne » → lien suspect. */
export function cellMapOf(matrix: MatrixData): Map<string, boolean> {
  return new Map(matrix.links.map((l) => [`${l.row}|${l.col}`, l.suspect]));
}

// — Sélecteurs : trackers et types de lien ————————————————————————————————————

export interface TrackerOption {
  key: string;
  name: string;
}

/** Lit `GET /v1/projects/:p/trackers` ; une réponse illisible vaut « aucune option ». */
export function readTrackerOptions(raw: unknown): TrackerOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is { key: string; name: string } =>
        isRecord(row) && typeof row['key'] === 'string' && typeof row['name'] === 'string',
    )
    .map((row) => ({ key: row.key, name: row.name }));
}

export interface LinkTypeOption {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
}

/** Lit `GET /v1/projects/:p/link-types` ; une réponse illisible vaut « aucune option ». */
export function readLinkTypeOptions(raw: unknown): LinkTypeOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is { key: string; outwardLabel: string; inwardLabel: string } =>
        isRecord(row) && typeof row['key'] === 'string' && typeof row['outwardLabel'] === 'string',
    )
    .map((row) => ({
      key: row.key,
      outwardLabel: row.outwardLabel,
      inwardLabel: typeof row['inwardLabel'] === 'string' ? row['inwardLabel'] : row.outwardLabel,
    }));
}

export interface MatrixPick {
  rows: string;
  cols: string;
  type: string;
}

/**
 * La matrice par défaut : le premier tracker en lignes, le premier autre tracker en colonnes, le type
 * « vérifie » s'il existe (`verifies`) sinon le premier type. Les trois sélecteurs restent modifiables.
 */
export function defaultMatrixPick(
  trackers: readonly TrackerOption[],
  types: readonly LinkTypeOption[],
): MatrixPick | null {
  if (trackers.length === 0) return null;
  const rows = trackers[0]!.key;
  const cols = (trackers.find((t) => t.key !== rows) ?? trackers[0]!).key;
  const type = (types.find((t) => t.key === 'verifies') ?? types[0])?.key ?? '';
  return { rows, cols, type };
}

// — Liens suspects (`GET …/search?q=suspect()` puis `GET …/artifacts/:key/links`) —

export interface SuspectLink {
  /** Identifiant du lien (pour `POST …/links/:id/clear-suspect`). */
  id: string;
  /** Clé du ticket dont les liens ont été lus (l'item rendu par `suspect()`). */
  from: string;
  type: string;
  label: string;
  other: string | null;
  direction: 'outward' | 'inward';
}

/** Lit la réponse de `Core_search` : les clés des items ayant au moins un lien suspect. */
export function parseSearchKeys(raw: unknown): string[] {
  if (!isRecord(raw) || !Array.isArray(raw['hits'])) return [];
  return raw['hits']
    .filter((hit): hit is { key: string } => isRecord(hit) && typeof hit['key'] === 'string')
    .map((hit) => hit.key);
}

/** Les liens suspects lus sur un ticket : ceux marqués `suspect` dans `Core_listLinks`. */
export function suspectLinksOf(from: string, raw: unknown): SuspectLink[] {
  return parseLinks(raw)
    .filter((row): row is LinkRow & { suspect: true } => row.suspect)
    .map((row) => ({
      id: row.id,
      from,
      type: row.type,
      label: row.label,
      other: row.other,
      direction: row.direction,
    }));
}

/** La requête ATQL des items avec au moins un lien suspect (prédicat `suspect()`, T-0065). */
export const SUSPECT_ATQL = 'suspect()';

/** L'adresse de la recherche du projet exécutant une requête ATQL (`?atql=…`, urls.md « Paramètres de requête »). */
export function searchHref(project: string, atql: string): string {
  return `/p/${encodeURIComponent(project)}/recherche?atql=${encodeURIComponent(atql)}`;
}

// — Export CSV —————————————————————————————————————————————————————————————————

const csvCell = (value: string): string =>
  /[",;\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/** Le contenu CSV de la matrice : une ligne par item en lignes, une colonne par item en colonnes, « 1 » (ou « 1! » si suspect). */
export function matrixCsv(data: Pick<MatrixData, 'rows' | 'cols' | 'links'>): string {
  const filled = new Map(data.links.map((l) => [`${l.row}|${l.col}`, l.suspect]));
  const header = ['', ...data.cols.map((c) => csvCell(c.key))].join(',');
  const lines = data.rows.map((r) =>
    [
      csvCell(r.key),
      ...data.cols.map((c) => {
        const cell = filled.get(`${r.key}|${c.key}`);
        return cell === undefined ? '' : cell ? '1!' : '1';
      }),
    ].join(','),
  );
  return [header, ...lines].join('\n') + '\n';
}

/**
 * Le contenu CSV du rapport entier : en-tête (projet, date, score), les règles avec leur taux, puis la matrice.
 * Un export en deux blocs séparés par une ligne vide, lisible dans un tableur.
 */
export function tracabiliteCsv(input: {
  project: string;
  generatedAt: string;
  score: CoverageScore;
  rules: readonly CoverageRuleResult[];
  matrix: MatrixData | null;
  matrixPick: MatrixPick | null;
  suspects: readonly SuspectLink[];
}): string {
  const { project, generatedAt, score, rules, matrix, matrixPick, suspects } = input;
  const lines: string[] = [
    `# Athena — Traçabilité ${csvCell(project)}`,
    `# Généré le ${csvCell(generatedAt)}`,
    `# Score de couverture : ${score.percent === null ? '—' : `${score.percent} %`} (${score.covered}/${score.total} items couverts, objectif ${score.target} %)`,
    '',
    '# Règles de couverture',
    ['règle', 'portée', 'taux', 'couverts', 'visés', 'suspects'].map(csvCell).join(','),
    ...rules.map((r) =>
      [
        r.name,
        r.scope === 'project' ? 'projet' : 'organisation',
        r.rate === null ? '—' : `${r.rate} %`,
        String(r.covered),
        String(r.total),
        String(r.suspect),
      ]
        .map(csvCell)
        .join(','),
    ),
    '',
    '# Liens suspects',
    ['ticket', 'relation', 'autre ticket'].map(csvCell).join(','),
    ...suspects.map((s) => [s.from, s.label, s.other ?? ''].map(csvCell).join(',')),
    '',
  ];
  if (matrix && matrixPick) {
    lines.push(
      `# Matrice ${csvCell(matrixPick.rows)} × ${csvCell(matrixPick.cols)} — lien « ${matrix.type.outwardLabel} » (${matrix.totalRows} lignes, ${matrix.totalCols} colonnes, ${matrix.uncoveredRows} non couvertes)`,
    );
    lines.push(matrixCsv(matrix).trimEnd());
  }
  return lines.join('\n') + '\n';
}

/** Le nom de fichier de l'export CSV du rapport. */
export function tracabiliteFileName(project: string): string {
  return `tracabilite-${project.toLowerCase()}.csv`;
}

/** Télécharge un texte (export CSV) par le navigateur, comme l'export des notes de version (L46). */
export function downloadTextFile(fileName: string, content: string, type: string): void {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
