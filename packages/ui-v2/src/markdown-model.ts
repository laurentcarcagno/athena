/**
 * Lecture d'un sous-ensemble de Markdown, sans HTML : le texte devient un arbre que `MarkdownView.tsx` transforme en éléments React.
 * Rien n'est jamais écrit en HTML brut (aucun `dangerouslySetInnerHTML`) : une balise saisie reste du texte, une adresse de lien
 * passe par `safeHref`. Fonctions pures, testées seules.
 *
 * Reconnu : paragraphes (un retour à la ligne est un saut de ligne), titres `#` à `######`, listes à puces et numérotées
 * (imbriquées par un retrait de deux espaces), citations `>`, blocs de code ` ``` ` ou `~~~`, gras, italique, code en ligne, liens
 * `[texte](adresse)`, mentions `@identifiant` et clés de ticket (`SAT1-REQ-0042`). Non reconnu, laissé tel quel : images, tableaux,
 * HTML, liens automatiques, notes.
 *
 * Le texte vient d'une personne : la lecture ne doit ni planter ni geler la page, quel que soit ce qu'elle écrit.
 * - **Profondeur plafonnée** : citations et listes imbriquées au-delà de `MAX_BLOCK_DEPTH`, gras et italiques imbriqués au-delà de
 *   `MAX_INLINE_DEPTH`, le reste est lu comme du texte (aucune récursion sans limite, donc aucun dépassement de pile).
 * - **Temps (quasi) linéaire** : les crochets et les parenthèses sont appariés en un seul passage, une recherche de fermeture qui a
 *   échoué n'est jamais refaite plus loin (gras, italique, code en ligne), et aucune expression régulière ne revient en arrière sur
 *   une longue ligne : les expressions de ligne ne sont pas ancrées en fin (`.` ne reconnaît ni U+2028 ni U+2029 : un `(.*)$`
 *   reculerait), le reste de la ligne se prend avec `slice`. Reste un coût d'environ n^1,5 pour des suites d'accents graves de
 *   longueurs toutes différentes (une recherche échouée par longueur).
 * - **Une seule règle de saut** : `findClosing` (recherche de la fermeture d'un gras ou d'un italique) saute exactement ce que saute
 *   `parseInline` (échappement, code en ligne, lien). Sans cela, la mémoire des recherches échouées ferait perdre du gras ou de
 *   l'italique. `parseMarkdown(texte, { memo: false })` lit sans cette mémoire : les tests comparent les deux sur des textes tirés
 *   au hasard.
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

/** Niveaux de citations et de listes imbriquées lus comme tels ; au-delà, le reste des lignes est du texte. */
export const MAX_BLOCK_DEPTH = 8;
/** Niveaux de gras, d'italiques et de textes de lien imbriqués lus comme tels ; au-delà, le reste est du texte. */
export const MAX_INLINE_DEPTH = 16;

/** Forme d'une clé de ticket : projet, tracker, numéro (`SAT1-REQ-0042`). */
export const TICKET_KEY = /[A-Z][A-Z0-9]{0,15}-[A-Z][A-Z0-9]{0,15}-\d{1,9}/;
const TICKET_KEY_AT = new RegExp(`${TICKET_KEY.source}(?![A-Za-z0-9_-])`, 'y');
/** Identifiant d'une personne après `@` : lettres, chiffres, point, tiret et soulignement, sans point ni tiret au bord. */
export const MENTION_HANDLE = /[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?/;
const MENTION_AT = new RegExp(`@(${MENTION_HANDLE.source})`, 'y');

/** Les caractères qu'une barre oblique inversée échappe : la seule liste, lue aussi pour l'adresse d'un lien. */
const ESCAPABLE = '\\`*_{}[]()#+-.!@<>~|';
const ESCAPED = new RegExp(`\\\\([${[...ESCAPABLE].map((c) => `\\${c}`).join('')}])`, 'g');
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
// Lignes de texte. Aucune de ces expressions n'est ancrée en fin de ligne : le reste de la ligne se prend avec `slice`.

const FENCE_AT = /^ {0,3}(`{3,}|~{3,})/;
const HEADING_AT = /^ {0,3}(#{1,6})(?=[ \t]|$)/;
const QUOTE = /^ {0,3}>[ \t]?/;
const LIST_AT = /^( *)([-*+]|\d{1,9}[.)])[ \t]+/;
const indentOf = (line: string) => line.length - line.trimStart().length;
const isBlank = (line: string) => line.trim() === '';

/**
 * Ouverture d'un bloc de code : la fermeture attendue et la langue (le premier mot après la barrière), ou `null`. Une barrière
 * de ` ne peut pas contenir de ` dans sa ligne d'ouverture (c'est alors du code en ligne) ; une barrière `~~~` le peut.
 */
function fenceOf(line: string): { marker: string; lang: string } | null {
  const match = FENCE_AT.exec(line);
  if (!match) return null;
  const marker = match[1] as string;
  const info = line.slice(match[0].length).trim();
  if (marker[0] === '`' && info.includes('`')) return null;
  return { marker, lang: info.split(/\s/, 1)[0] ?? '' };
}

/**
 * Titre `# texte` : le niveau et le texte, sans la fermeture facultative ` ##`. Un `#` seul, ou suivi d'espaces, est un titre vide
 * (CommonMark). Pas d'expression régulière sur le texte : linéaire.
 */
function headingOf(line: string): { level: 1 | 2 | 3 | 4 | 5 | 6; text: string } | null {
  const match = HEADING_AT.exec(line);
  if (!match) return null;
  let text = line.slice(match[0].length).trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === '#') end--;
  if (end < text.length && (end === 0 || /[ \t]/.test(text[end - 1] as string)))
    text = text.slice(0, end).trimEnd();
  return { level: (match[1] as string).length as 1 | 2 | 3 | 4 | 5 | 6, text };
}

/** Élément de liste : le retrait, la marque et le texte de la première ligne, ou `null`. */
function listOf(line: string): { indent: number; marker: string; content: string } | null {
  const match = LIST_AT.exec(line);
  if (!match) return null;
  return {
    indent: (match[1] as string).length,
    marker: match[2] as string,
    content: line.slice(match[0].length),
  };
}

/** Une ligne qui ouvre un bloc : elle interrompt un paragraphe (une liste numérotée seulement si elle commence à 1). */
function startsBlock(line: string): boolean {
  if (fenceOf(line) || headingOf(line) || QUOTE.test(line)) return true;
  const list = listOf(line);
  if (!list) return false;
  return !/^\d/.test(list.marker) || parseInt(list.marker, 10) === 1;
}

/** Les recherches échouées ne sont retenues que si la mémoire est active (`parseMarkdown(texte, { memo: false })` la coupe). */
let memoEnabled = true;

function parseBlocks(lines: string[], depth: number): Block[] {
  // Au-delà du plafond, le reste est du texte : une citation ou une liste de 5 000 niveaux ne fait pas 5 000 appels imbriqués.
  if (depth >= MAX_BLOCK_DEPTH) {
    const text = lines
      .map((line) => line.trim())
      .join('\n')
      .trim();
    return text === '' ? [] : [{ type: 'paragraph', children: parseInline(text, false, 0) }];
  }
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (isBlank(line)) {
      i++;
      continue;
    }

    const fence = fenceOf(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        const current = lines[i] ?? '';
        const closing = current.trim();
        if (
          closing.startsWith(fence.marker) &&
          closing[0] === fence.marker[0] &&
          closing.replaceAll(fence.marker[0] as string, '') === ''
        )
          break;
        body.push(current);
        i++;
      }
      i++; // la clôture (ou la fin du texte quand elle manque)
      blocks.push({ type: 'code', lang: fence.lang, value: body.join('\n') });
      continue;
    }

    const heading = headingOf(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading.level,
        children: parseInline(heading.text, false, 0),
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
      blocks.push({ type: 'quote', children: parseBlocks(inner, depth + 1) });
      continue;
    }

    if (listOf(line)) {
      const parsed = parseList(lines, i, depth);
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
    blocks.push({ type: 'paragraph', children: parseInline(text.join('\n'), false, 0) });
  }
  return blocks;
}

function parseList(lines: string[], start: number, depth: number): { block: Block; next: number } {
  const first = listOf(lines[start] ?? '') as NonNullable<ReturnType<typeof listOf>>;
  const base = first.indent;
  const ordered = /^\d/.test(first.marker);
  const items: Block[][] = [];
  let i = start;
  while (i < lines.length) {
    const item = listOf(lines[i] ?? '');
    if (!item || item.indent >= base + 2 || /^\d/.test(item.marker) !== ordered) break;
    const content = [item.content];
    i++;
    while (i < lines.length) {
      const current = lines[i] ?? '';
      if (isBlank(current)) break;
      if (indentOf(current) >= base + 2) {
        content.push(current.slice(base + 2));
      } else if (!startsBlock(current) && !listOf(current)) {
        content.push(current.trimStart()); // continuation paresseuse du paragraphe
      } else {
        break;
      }
      i++;
    }
    items.push(parseBlocks(content, depth + 1));
  }
  return {
    block: {
      type: 'list',
      ordered,
      start: ordered ? parseInt(first.marker, 10) : 1,
      items,
    },
    next: i,
  };
}

/** Réglages de lecture réservés aux tests : le composant n'en passe aucun. */
export interface ParseOptions {
  /**
   * Coupe la mémoire des recherches de fermeture échouées (plus lent sur un texte pathologique, même résultat : les tests comparent
   * les deux lectures).
   * @internal
   */
  memo?: boolean;
}

/**
 * Lit un texte Markdown : une liste de blocs. Un texte vide donne une liste vide.
 */
export function parseMarkdown(source: string, options: ParseOptions = {}): Block[] {
  const previous = memoEnabled;
  memoEnabled = options.memo ?? true;
  try {
    return parseBlocks(source.replace(/\r\n?/g, '\n').split('\n'), 0);
  } finally {
    memoEnabled = previous;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Texte en ligne

/** Un échappement : une barre oblique inversée suivie d'un caractère de `ESCAPABLE`. */
const isEscape = (src: string, j: number) =>
  src[j] === '\\' && j + 1 < src.length && ESCAPABLE.includes(src[j + 1] as string);

/**
 * Crochets et parenthèses appariés en un seul passage. Un `[` apparié à un `]` (les crochets imbriqués comptent) donne `brackets`,
 * une `(` appariée à une `)` sur la même ligne (les parenthèses équilibrées d'une adresse comptent) donne `parens`. Un caractère
 * échappé ne compte pas. Un signe sans pareil n'est pas dans la table : sa recherche coûte une lecture.
 */
interface Pairs {
  brackets: Map<number, number>;
  parens: Map<number, number>;
}

function pair(src: string): Pairs {
  const brackets = new Map<number, number>();
  const parens = new Map<number, number>();
  const squares: number[] = [];
  let round: number[] = [];
  for (let j = 0; j < src.length; j++) {
    const c = src[j];
    if (isEscape(src, j)) j++;
    else if (c === '[') squares.push(j);
    else if (c === ']') {
      const open = squares.pop();
      if (open !== undefined) brackets.set(open, j);
    } else if (c === '(') round.push(j);
    else if (c === ')') {
      const open = round.pop();
      if (open !== undefined) parens.set(open, j);
    } else if (c === '\n') round = [];
  }
  return { brackets, parens };
}

/** Un lien `[texte](adresse)` qui commence en `i` : la position du `]` et celle du `)`, ou `null`. */
function linkAt(pairs: Pairs, src: string, i: number): { end: number; close: number } | null {
  const end = pairs.brackets.get(i);
  if (end === undefined || src[end + 1] !== '(') return null;
  const close = pairs.parens.get(end + 1);
  return close === undefined ? null : { end, close };
}

/**
 * Fin d'un code en ligne : la position de la fermeture de `run` accents graves cherchée depuis `from`, ou `-1`. Une recherche
 * échouée est retenue par longueur : plus loin, il n'y a pas de fermeture non plus.
 */
function fenceClose(src: string, from: number, run: number, failed: Map<number, number>): number {
  const at = memoEnabled ? failed.get(run) : undefined;
  if (at !== undefined && at <= from) return -1;
  const close = src.indexOf('`'.repeat(run), from);
  if (close < 0 && memoEnabled) failed.set(run, from);
  return close;
}

/** Un code en ligne qui commence en `i` (`run` accents graves) : la position de sa fermeture, ou `-1` (les accents sont alors du texte). */
function codeCloseAt(src: string, i: number, run: number, failed: Map<number, number>): number {
  const close = fenceClose(src, i + run, run, failed);
  return close >= 0 && src[close + run] !== '`' ? close : -1;
}

interface Scan {
  src: string;
  insideLink: boolean;
  pairs: () => Pairs;
  fences: Map<number, number>;
}

/**
 * Cherche la fermeture d'un gras ou d'un italique : une suite de `n` fois `mark`, précédée d'un caractère qui n'est pas une
 * espace. Elle saute exactement ce que saute `parseInline` : un échappement, un code en ligne, un lien (hors d'un texte de lien).
 */
function findClosing(scan: Scan, from: number, mark: string, n: number): number {
  const { src } = scan;
  let j = from;
  while (j < src.length) {
    const c = src[j];
    if (isEscape(src, j)) {
      j += 2;
      continue;
    }
    if (c === '`') {
      let run = 0;
      while (src[j + run] === '`') run++;
      const close = codeCloseAt(src, j, run, scan.fences);
      j = close >= 0 ? close + run : j + run;
      continue;
    }
    if (c === '[' && !scan.insideLink) {
      const link = linkAt(scan.pairs(), src, j);
      if (link) {
        j = link.close + 1;
        continue;
      }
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

function parseInline(src: string, insideLink: boolean, depth: number): Inline[] {
  if (depth >= MAX_INLINE_DEPTH) return src === '' ? [] : [{ type: 'text', value: src }];
  const out: Inline[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer !== '') out.push({ type: 'text', value: buffer });
    buffer = '';
  };
  let table: Pairs | null = null;
  const pairs = () => (table ??= pair(src));
  // Une fermeture introuvable à partir d'une position l'est aussi plus loin : on ne la cherche qu'une fois par marque.
  const noClosing = new Map<string, number>();
  const scan: Scan = { src, insideLink, pairs, fences: new Map<number, number>() };

  let i = 0;
  while (i < src.length) {
    const c = src[i] as string;

    if (isEscape(src, i)) {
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
      const close = codeCloseAt(src, i, run, scan.fences);
      if (close >= 0) {
        flush();
        let value = src.slice(i + run, close).replace(/\n/g, ' ');
        if (value.length > 1 && value.startsWith(' ') && value.endsWith(' '))
          value = value.slice(1, -1);
        out.push({ type: 'code', value });
        i = close + run;
        continue;
      }
      buffer += '`'.repeat(run);
      i += run;
      continue;
    }

    if (c === '[' && !insideLink) {
      const link = linkAt(pairs(), src, i);
      if (link) {
        // Les barres obliques inversées de l'adresse sont retirées : `a\)b` est l'adresse `a)b`.
        const target = (
          src
            .slice(link.end + 2, link.close)
            .trim()
            .split(/\s+/)[0] ?? ''
        ).replace(ESCAPED, '$1');
        const label = src.slice(i + 1, link.end);
        const href = safeHref(target);
        flush();
        const children = parseInline(label === '' ? target : label, true, depth + 1);
        // Une adresse refusée garde le texte du lien, sans lien : rien ne s'exécute, rien ne disparaît.
        if (href === null) out.push(...children);
        else out.push({ type: 'link', href, children });
        i = link.close + 1;
        continue;
      }
    }

    if (c === '*' || c === '_') {
      let run = 0;
      while (src[i + run] === c) run++;
      const n = Math.min(run, 3);
      const next = src[i + n] ?? '';
      const intraword = c === '_' && WORD.test(src[i - 1] ?? '');
      if (!intraword && next !== '' && !/\s/.test(next)) {
        const memo = `${c}${n}`;
        const failedAt = memoEnabled ? noClosing.get(memo) : undefined;
        const close =
          failedAt !== undefined && failedAt <= i + n ? -1 : findClosing(scan, i + n, c, n);
        if (close < 0 && memoEnabled) noClosing.set(memo, i + n);
        if (close > 0) {
          const inner = parseInline(src.slice(i + n, close), insideLink, depth + 1);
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
