import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Lecture des documents de `docs/ui-v2/` : tableaux Markdown rattachés au titre qui les précède. */

// `import.meta.dirname` et `join`, pas `new URL` : sous jsdom, `URL` est celle du navigateur simulé, qui n'ouvre pas de fichier.
const DOCS = join(import.meta.dirname, '..', '..', '..', 'docs', 'ui-v2');

export function readDoc(name: string): string {
  return readFileSync(join(DOCS, name), 'utf8');
}

export interface Table {
  /** Dernier titre (de niveau 2 à 4) avant le tableau. */
  readonly heading: string;
  readonly header: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/** Retire les apostrophes de code d'une cellule (`GET /x` devient GET /x). */
export function unquote(cell: string): string {
  return cell.replace(/^`|`$/g, '');
}

export function readTables(markdown: string, source: string): Table[] {
  const tables: Table[] = [];
  const lines = markdown.split(/\r?\n/);
  let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const h = /^#{2,4}\s+(.+?)\s*$/.exec(line);
    if (h) {
      heading = h[1]!;
      continue;
    }
    if (!line.startsWith('|')) continue;
    const header = cells(line);
    const separator = lines[i + 1] ?? '';
    if (!/^\|\s*-+/.test(separator)) continue;
    const rows: string[][] = [];
    let j = i + 2;
    for (; j < lines.length && lines[j]!.startsWith('|'); j++) {
      const row = cells(lines[j]!);
      if (row.length !== header.length)
        throw new Error(
          `${source}, tableau « ${heading} » : ${header.length} colonnes attendues, ${row.length} trouvées : ${lines[j]}`,
        );
      rows.push(row);
    }
    tables.push({ heading, header, rows });
    i = j - 1;
  }
  return tables;
}

/** Les tableaux dont l'en-tête est exactement `header`. */
export function tablesWith(all: readonly Table[], header: readonly string[]): Table[] {
  return all.filter(
    (t) => t.header.length === header.length && t.header.every((h, k) => h === header[k]),
  );
}

/** Rôles de l'inventaire : `tous` vaut les huit rôles ; `public` et `compte connecté` ne sont pas des rôles. */
export const ROLE_ORDER = [
  'admin',
  'pm',
  'pmo',
  'director',
  'manager',
  'qa',
  'finance',
  'team-member',
] as const;

export function parseRoles(cell: string): string[] {
  if (cell === 'tous') return [...ROLE_ORDER];
  return cell
    .split(',')
    .map((r) => r.trim())
    .filter((r) => (ROLE_ORDER as readonly string[]).includes(r));
}
