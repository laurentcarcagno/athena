/**
 * Lecture d'un sous-ensemble de Markdown, sans HTML : le texte devient un arbre que `Markdown.tsx` transforme en éléments React.
 * Rien n'est jamais écrit en HTML brut (aucun `dangerouslySetInnerHTML`) : une balise saisie reste du texte, une adresse de lien
 * passe par `safeHref`. Fonctions pures, testées seules.
 *
 * Reconnu : paragraphes (un retour à la ligne est un saut de ligne), titres `#` à `######`, listes à puces et numérotées
 * (imbriquées par un retrait de deux espaces), citations `>`, blocs de code ` ``` `, gras, italique, code en ligne, liens
 * `[texte](adresse)`, mentions `@identifiant` et clés de ticket (`SAT1-REQ-0042`). Non reconnu, laissé tel quel : images, tableaux,
 * HTML, liens automatiques, notes.
 */

export type Inline =
  | { type: 'text'; value: string }
  | { type: 'break' }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; value: string }
  | { type: 'link'; href: string; children: Inline[] }
  | { type: 'mention'; handle: string }
  | { type: 'ticket'; key: string };

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { type: 'quote'; children: Block[] }
  | { type: 'code'; lang: string; value: string };

/** Forme d'une clé de ticket : projet, tracker, numéro (`SAT1-REQ-0042`). */
export const TICKET_KEY = /[A-Z][A-Z0-9]{0,15}-[A-Z][A-Z0-9]{0,15}-\d{1,9}/;
const TICKET_KEY_AT = new RegExp(`${TICKET_KEY.source}(?![A-Za-z0-9_-])`, 'y');
/** Identifiant d'une personne après `@` : lettres, chiffres, point, tiret et soulignement, sans point ni tiret au bord. */
export const MENTION_HANDLE = /[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?/;
const MENTION_AT = new RegExp(`@(${MENTION_HANDLE.source})`, 'y');

const ESCAPABLE = '\\`*_{}[]()#+-.!@<>~|';
const WORD = /[\p{L}\p{N}]/u;

/** Adresses permises : `http(s)`, `mailto`, ou relatives. Tout autre protocole (`javascript:`, `data:`…) est refusé. */
export function safeHref(url: string): string | null {
  const href = url.trim();
  if (href === '') return null;
  // Une espace ou un caractère de contrôle dans l'adresse (`java\tscript:`) : le navigateur les ignore en lisant le protocole.
  if (/[\u0000- \u007f-\u009f]/.test(href)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href)?.[1]?.toLowerCase();
  if (scheme === undefined) return href;
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto' ? href : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Lignes de texte

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const QUOTE = /^ {0,3}>[ \t]?/;
const LIST = /^( *)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const indentOf = (line: string) => line.length - line.trimStart().length;
const isBlank = (line: string) => line.trim() === '';

/** Une ligne qui ouvre un bloc : elle interrompt un paragraphe (une liste numérotée seulement si elle commence à 1). */
function startsBlock(line: string): boolean {
  if (FENCE.test(line) || HEADING.test(line) || QUOTE.test(line)) return true;
  const list = LIST.exec(line);
  if (!list) return false;
  const marker = list[2] ?? '';
  return !/^\d/.test(marker) || parseInt(marker, 10) === 1;
}

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (isBlank(line)) {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1] ?? '```';
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        const current = lines[i] ?? '';
        const closing = current.trim();
        if (closing.startsWith(marker) && closing.replace(new RegExp(`^${marker[0]}+`), '') === '')
          break;
        body.push(current);
        i++;
      }
      i++; // la clôture (ou la fin du texte quand elle manque)
      blocks.push({ type: 'code', lang: fence[2] ?? '', value: body.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: (heading[1]?.length ?? 1) as 1 | 2 | 3 | 4 | 5 | 6,
        children: parseInline(heading[2] ?? ''),
      });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] ?? '')) {
        inner.push((lines[i] ?? '').replace(QUOTE, ''));
        i++;
      }
      blocks.push({ type: 'quote', children: parseBlocks(inner) });
      continue;
    }

    const list = LIST.exec(line);
    if (list) {
      const parsed = parseList(lines, i);
      blocks.push(parsed.block);
      i = parsed.next;
      continue;
    }

    const text: string[] = [];
    while (i < lines.length) {
      const current = lines[i] ?? '';
      if (isBlank(current) || (text.length > 0 && startsBlock(current))) break;
      text.push(current.trim());
      i++;
    }
    blocks.push({ type: 'paragraph', children: parseInline(text.join('\n')) });
  }
  return blocks;
}

function parseList(lines: string[], start: number): { block: Block; next: number } {
  const first = LIST.exec(lines[start] ?? '') as RegExpExecArray;
  const base = first[1]?.length ?? 0;
  const ordered = /^\d/.test(first[2] ?? '');
  const items: Block[][] = [];
  let i = start;
  while (i < lines.length) {
    const marker = LIST.exec(lines[i] ?? '');
    if (!marker || marker[1]!.length >= base + 2 || /^\d/.test(marker[2] ?? '') !== ordered) break;
    const content = [marker[3] ?? ''];
    i++;
    while (i < lines.length) {
      const current = lines[i] ?? '';
      if (isBlank(current)) break;
      if (indentOf(current) >= base + 2) {
        content.push(current.slice(base + 2));
      } else if (!startsBlock(current) && !LIST.test(current)) {
        content.push(current.trimStart()); // continuation paresseuse du paragraphe
      } else {
        break;
      }
      i++;
    }
    items.push(parseBlocks(content));
  }
  return {
    block: {
      type: 'list',
      ordered,
      start: ordered ? parseInt(first[2] ?? '1', 10) : 1,
      items,
    },
    next: i,
  };
}

/** Lit un texte Markdown : une liste de blocs. Un texte vide donne une liste vide. */
export function parseMarkdown(source: string): Block[] {
  return parseBlocks(source.replace(/\r\n?/g, '\n').split('\n'));
}

// ---------------------------------------------------------------------------------------------------------------------
// Texte en ligne

/** Cherche la fermeture d'un gras ou d'un italique : une suite de `n` fois `mark`, précédée d'un caractère qui n'est pas une espace. */
function findClosing(src: string, from: number, mark: string, n: number): number {
  let j = from;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') {
      j += 2;
      continue;
    }
    if (c === '`') {
      // Un code en ligne masque les marques qu'il contient.
      let run = 0;
      while (src[j + run] === '`') run++;
      const close = src.indexOf('`'.repeat(run), j + run);
      j = close < 0 ? j + run : close + run;
      continue;
    }
    if (c === mark) {
      let run = 0;
      while (src[j + run] === mark) run++;
      const before = src[j - 1] ?? '';
      const after = src[j + run] ?? '';
      const closes =
        run === n && j > from && !/\s/.test(before) && !(mark === '_' && WORD.test(after));
      if (closes) return j;
      j += run;
      continue;
    }
    j++;
  }
  return -1;
}

/** Cherche le `]` qui ferme le `[` de `open` (les crochets imbriqués comptent) ; `-1` s'il manque. */
function findBracket(src: string, open: number): number {
  let depth = 0;
  for (let j = open; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') j++;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) return j;
  }
  return -1;
}

/** Cherche le `)` qui ferme le `(` de `open` (les parenthèses équilibrées d'une adresse comptent) ; `-1` s'il manque. */
function findParen(src: string, open: number): number {
  let depth = 0;
  for (let j = open; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') j++;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return j;
    else if (c === '\n') return -1;
  }
  return -1;
}

function parseInline(src: string, insideLink = false): Inline[] {
  const out: Inline[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer !== '') out.push({ type: 'text', value: buffer });
    buffer = '';
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i] as string;

    if (c === '\\' && i + 1 < src.length && ESCAPABLE.includes(src[i + 1] as string)) {
      buffer += src[i + 1];
      i += 2;
      continue;
    }

    if (c === '\n') {
      flush();
      out.push({ type: 'break' });
      i++;
      continue;
    }

    if (c === '`') {
      let run = 0;
      while (src[i + run] === '`') run++;
      const fence = '`'.repeat(run);
      const close = src.indexOf(fence, i + run);
      if (close >= 0 && src[close + run] !== '`') {
        flush();
        let value = src.slice(i + run, close).replace(/\n/g, ' ');
        if (value.length > 1 && value.startsWith(' ') && value.endsWith(' '))
          value = value.slice(1, -1);
        out.push({ type: 'code', value });
        i = close + run;
        continue;
      }
      buffer += fence;
      i += run;
      continue;
    }

    if (c === '[' && !insideLink) {
      const end = findBracket(src, i);
      if (end > 0 && src[end + 1] === '(') {
        const close = findParen(src, end + 1);
        if (close > 0) {
          const target =
            src
              .slice(end + 2, close)
              .trim()
              .split(/\s+/)[0] ?? '';
          const label = src.slice(i + 1, end);
          const href = safeHref(target);
          flush();
          const children = parseInline(label === '' ? target : label, true);
          // Une adresse refusée garde le texte du lien, sans lien : rien ne s'exécute, rien ne disparaît.
          if (href === null) out.push(...children);
          else out.push({ type: 'link', href, children });
          i = close + 1;
          continue;
        }
      }
    }

    if (c === '*' || c === '_') {
      let run = 0;
      while (src[i + run] === c) run++;
      const n = Math.min(run, 3);
      const next = src[i + n] ?? '';
      const intraword = c === '_' && WORD.test(src[i - 1] ?? '');
      if (!intraword && next !== '' && !/\s/.test(next)) {
        const close = findClosing(src, i + n, c, n);
        if (close > 0) {
          const inner = parseInline(src.slice(i + n, close), insideLink);
          flush();
          if (n === 1) out.push({ type: 'em', children: inner });
          else if (n === 2) out.push({ type: 'strong', children: inner });
          else out.push({ type: 'strong', children: [{ type: 'em', children: inner }] });
          i = close + n;
          continue;
        }
      }
      buffer += c.repeat(run);
      i += run;
      continue;
    }

    if (c === '@' && !/[\p{L}\p{N}_@.+/-]/u.test(src[i - 1] ?? '')) {
      MENTION_AT.lastIndex = i;
      const match = MENTION_AT.exec(src);
      if (match) {
        flush();
        out.push({ type: 'mention', handle: match[1] as string });
        i += match[0].length;
        continue;
      }
    }

    if (c >= 'A' && c <= 'Z' && !/[A-Za-z0-9_/-]/.test(src[i - 1] ?? '')) {
      TICKET_KEY_AT.lastIndex = i;
      const match = TICKET_KEY_AT.exec(src);
      if (match) {
        flush();
        out.push({ type: 'ticket', key: match[0] });
        i += match[0].length;
        continue;
      }
    }

    buffer += c;
    i++;
  }
  flush();
  return out;
}
