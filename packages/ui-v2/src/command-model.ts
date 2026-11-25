import type { IconName } from './icons/paths';
import type { SemanticState, StatusTone } from './Pill';

/**
 * Données et filtre de la palette de commandes. Aucun rendu ici : les fonctions sont pures et testées seules.
 *
 * La palette ne cherche rien elle-même sur le réseau : l'appelant lui donne des groupes de lignes (tickets, actions, vues) et le
 * texte saisi. Le filtre local ne garde que les lignes qui contiennent tous les mots saisis, sans tenir compte de la casse ni des
 * accents ; l'ordre est celui de l'appelant (le classement des résultats d'une recherche serveur lui appartient).
 */

/** Ce que fait la ligne : `open` mène quelque part (ticket, vue, document), `run` exécute une action. */
export type CommandKind = 'open' | 'run';

export interface CommandItemType {
  /** Lettre de la puce (« R », « T », « A »). Décorative : le libellé ci-dessous est lu à sa place. */
  letter: string;
  /** Nom du type, lu par les lecteurs d'écran (« Exigence »). */
  label: string;
  /** Teinte de la puce, choisie par le tracker. Gris par défaut. */
  tone?: StatusTone;
}

export interface CommandItem {
  /** Identifiant unique dans la palette, sans espace en tête ni en queue (cmdk le rogne). */
  id: string;
  /** Texte de la ligne. Les mots cherchés y sont surlignés. */
  label: string;
  /** `open` (défaut) ou `run`. Seules les lignes `run` restent affichées après un `>` (« commandes seules »). */
  kind?: CommandKind;
  /** Clé de ticket (`SAT1-REQ-0042`), en police à chasse fixe, surlignée comme le libellé. */
  ticketKey?: string;
  /** Puce de type de ticket. */
  type?: CommandItemType;
  /** Pictogramme d'une action, d'une vue ou d'un document (sans puce de type). */
  icon?: IconName;
  /** Texte à droite : projet, statut, mode d'ouverture (« SAT1 · Traçabilité », « Échec »). Il est cherché mais non surligné. */
  meta?: string;
  /** Teinte du texte à droite (« Échec » en rouge). Le texte garde le sens, la teinte ne le porte jamais seule. */
  metaState?: SemanticState;
  /** Touches de l'accord qui lance la même action ailleurs (`['C', 'A']`). Affichage seul : l'écoute du clavier est celle de l'écran. */
  chord?: readonly string[];
  /** Autres mots qui retrouvent la ligne sans s'y afficher. */
  keywords?: readonly string[];
  /** La ligne reste affichée quelle que soit la saisie (action qui porte sur le résultat du dessus). Elle ne résiste pas au mode `>`. */
  alwaysShown?: boolean;
}

export interface CommandGroup {
  id: string;
  /** Titre du groupe (« Tickets »). */
  heading: string;
  items: readonly CommandItem[];
}

export type CommandMode = 'all' | 'commands';

/** `Ctrl ↵` (ou `⌘ ↵`) ouvre la ligne dans le tiroir au lieu de la page. */
export type CommandOpenHow = 'default' | 'drawer';

export interface ParsedQuery {
  mode: CommandMode;
  /** Le texte cherché : la saisie sans le `>` du mode, rognée. */
  text: string;
}

/** Un `>` en tête de saisie ne garde que les commandes (comme dans les éditeurs de code). */
export function parseQuery(raw: string): ParsedQuery {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith('>')) return { mode: 'commands', text: trimmed.slice(1).trim() };
  return { mode: 'all', text: raw.trim() };
}

/** Chaque caractère sans ses accents et en minuscules, avec la position du caractère d'origine d'où il vient. */
function foldWithMap(text: string): { folded: string; origin: number[]; end: number[] } {
  let folded = '';
  const origin: number[] = [];
  const end: number[] = [];
  let index = 0;
  let previous = 0;
  for (const ch of text) {
    const next = index + ch.length;
    const piece = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    // Un accent déjà séparé de sa lettre (« e » puis U+0301) ne compte pas : il suit la lettre, qu'un surlignage emporte avec lui.
    if (piece === '') for (let k = previous; k < end.length; k += 1) end[k] = next;
    else previous = origin.length;
    for (const unit of piece) {
      folded += unit;
      for (let k = 0; k < unit.length; k += 1) {
        origin.push(index);
        end.push(next);
      }
    }
    index = next;
  }
  return { folded, origin, end };
}

/** Texte comparable : minuscules, sans accents. */
export function fold(text: string): string {
  return foldWithMap(text).folded;
}

/** Les mots de la saisie, comparables. */
export function wordsOf(text: string): string[] {
  return fold(text)
    .split(/\s+/)
    .filter((word) => word.length > 0);
}

function haystackOf(item: CommandItem): string {
  return fold(
    [item.label, item.ticketKey, item.meta, ...(item.keywords ?? [])]
      .filter((part): part is string => Boolean(part))
      .join(' '),
  );
}

/**
 * Le motif d'un mot cherché. Un mot est cherché tel quel, sauf ses nombres : les zéros de tête d'une clé de ticket ne se tapent pas
 * (`req-42` retrouve `SAT1-REQ-0042`), le motif admet donc des zéros avant chaque suite de chiffres. Un nombre se cherche à partir de
 * son premier chiffre : `42` retrouve `0042` et `420`, pas `142`.
 */
const patterns = new Map<string, RegExp>();
export function wordPattern(word: string): RegExp {
  const known = patterns.get(word);
  if (known) return known;
  const source = word
    .split(/(\d+)/)
    .map((part, index) =>
      index % 2 === 1
        ? `(?<!\\d)0*${part.replace(/^0+(?=\d)/, '')}`
        : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  const pattern = new RegExp(source, 'gu');
  if (patterns.size > 500) patterns.clear();
  patterns.set(word, pattern);
  return pattern;
}

/** La ligne contient-elle tous les mots ? Sans mot, tout passe. */
export function matches(item: CommandItem, words: readonly string[]): boolean {
  if (item.alwaysShown || words.length === 0) return true;
  const haystack = haystackOf(item);
  return words.every((word) => {
    const pattern = wordPattern(word);
    pattern.lastIndex = 0;
    return pattern.test(haystack);
  });
}

export interface FilteredCommands {
  mode: CommandMode;
  words: string[];
  /** Groupes non vides, dans l'ordre de l'appelant. */
  groups: CommandGroup[];
  count: number;
}

/** Applique le mode `>` puis le filtre local. Les groupes vides disparaissent. */
export function filterGroups(
  groups: readonly CommandGroup[],
  raw: string,
  filter: 'local' | 'none' = 'local',
): FilteredCommands {
  const { mode, text } = parseQuery(raw);
  const words = wordsOf(text);
  const kept: CommandGroup[] = [];
  let count = 0;
  for (const group of groups) {
    const items = group.items.filter(
      (item) =>
        (mode === 'all' || item.kind === 'run') && (filter === 'none' || matches(item, words)),
    );
    if (items.length === 0) continue;
    kept.push({ ...group, items });
    count += items.length;
  }
  return { mode, words, groups: kept, count };
}

export interface HighlightPart {
  text: string;
  match: boolean;
}

/**
 * Découpe `text` en morceaux, ceux des mots cherchés marqués. La recherche ignore casse et accents (`tracabilite` trouve
 * « Traçabilité ») et les morceaux gardent les lettres d'origine. Les mots qui se chevauchent donnent un seul morceau.
 */
export function highlight(text: string, words: readonly string[]): HighlightPart[] {
  if (words.length === 0 || text.length === 0) return [{ text, match: false }];
  const { folded, origin, end } = foldWithMap(text);
  const ranges: [number, number][] = [];
  for (const word of words) {
    if (word.length === 0) continue;
    const pattern = wordPattern(word);
    pattern.lastIndex = 0;
    for (let found = pattern.exec(folded); found; found = pattern.exec(folded)) {
      if (found[0].length === 0) {
        pattern.lastIndex += 1;
        continue;
      }
      ranges.push([origin[found.index]!, end[found.index + found[0].length - 1]!]);
    }
  }
  if (ranges.length === 0) return [{ text, match: false }];
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const [start, stop] of merged) {
    if (start > cursor) parts.push({ text: text.slice(cursor, start), match: false });
    parts.push({ text: text.slice(start, stop), match: true });
    cursor = stop;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false });
  return parts;
}
