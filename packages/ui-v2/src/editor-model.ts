/**
 * Logique pure de l'éditeur Markdown : la mise en forme de la sélection, la détection d'une saisie qui appelle des suggestions
 * (`@` pour une personne, une clé de ticket) et le filtre de ces suggestions. Le composant ne fait que brancher ces fonctions sur
 * la zone de texte.
 */

export type FormatCommand =
  | 'bold'
  | 'italic'
  | 'code'
  | 'link'
  | 'bullet-list'
  | 'numbered-list'
  | 'quote';

export interface Selection {
  start: number;
  end: number;
}

/** Remplacer `[from, to)` par `insert`, puis sélectionner `[selectStart, selectEnd)` dans le texte obtenu. */
export interface TextEdit {
  from: number;
  to: number;
  insert: string;
  selectStart: number;
  selectEnd: number;
}

export interface FormatLabels {
  /** Texte du lien quand rien n'est sélectionné (« texte du lien »). */
  linkText: string;
}

/** Début de l'adresse d'un lien inséré : le protocole, que la personne complète. */
export const LINK_URL_PLACEHOLDER = 'https://';

const WRAPPERS = { bold: '**', italic: '*', code: '`' } as const;

/** Applique `**`, `*` ou `` ` `` autour de la sélection, ou les retire s'ils y sont déjà (touche une deuxième fois). */
function wrap(text: string, { start, end }: Selection, mark: string): TextEdit {
  const before = text.slice(0, start);
  const selected = text.slice(start, end);
  const after = text.slice(end);

  // Les marques entourent la sélection : on les retire (`**mot**` avec « mot » sélectionné).
  if (before.endsWith(mark) && after.startsWith(mark)) {
    // Un `*` seul d'un `**` n'est pas l'italique : il y faut ni `**` collé à gauche, ni à droite.
    const doubled = mark === '*' && (before.endsWith('**') || after.startsWith('**'));
    if (!doubled) {
      return {
        from: start - mark.length,
        to: end + mark.length,
        insert: selected,
        selectStart: start - mark.length,
        selectEnd: end - mark.length,
      };
    }
  }
  // Les marques sont dans la sélection (`**mot**` entièrement sélectionné).
  if (
    selected.length >= mark.length * 2 + 1 &&
    selected.startsWith(mark) &&
    selected.endsWith(mark) &&
    !(mark === '*' && (selected.startsWith('**') || selected.endsWith('**')))
  ) {
    return {
      from: start,
      to: end,
      insert: selected.slice(mark.length, -mark.length),
      selectStart: start,
      selectEnd: end - mark.length * 2,
    };
  }

  return {
    from: start,
    to: end,
    insert: `${mark}${selected}${mark}`,
    selectStart: start + mark.length,
    selectEnd: end + mark.length,
  };
}

/** Début et fin des lignes entières qui touchent la sélection. */
function lineRange(text: string, { start, end }: Selection): { from: number; to: number } {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  // Une sélection qui s'arrête juste après un retour à la ligne ne prend pas la ligne suivante.
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', last);
  return { from, to: next < 0 ? text.length : next };
}

const BULLET = /^(\s*)[-*+] /;
const NUMBER = /^(\s*)\d+[.)] /;
/** Une marque de liste, de l'un ou l'autre type : passer d'une liste à puces à une liste numérotée remplace la marque. */
const ANY_LIST = /^(\s*)(?:[-*+]|\d+[.)]) /;
const QUOTED = /^(\s*)> ?/;

function prefixLines(
  text: string,
  selection: Selection,
  has: RegExp,
  strip: RegExp,
  prefix: (index: number) => string,
): TextEdit {
  const { from, to } = lineRange(text, selection);
  const lines = text.slice(from, to).split('\n');
  const filled = lines.filter((line) => line.trim() !== '');
  const everyLine = filled.length > 0 && filled.every((line) => has.test(line));
  let count = 0;
  const changed = lines
    .map((line) => {
      if (line.trim() === '') return line;
      if (everyLine) return line.replace(strip, '$1');
      return `${prefix(count++)}${line.replace(strip, '$1')}`;
    })
    .join('\n');
  return { from, to, insert: changed, selectStart: from, selectEnd: from + changed.length };
}

/** La modification que demande une commande de la barre d'outils (ou un raccourci) sur la sélection. */
export function formatEdit(
  text: string,
  selection: Selection,
  command: FormatCommand,
  labels: FormatLabels,
): TextEdit {
  switch (command) {
    case 'bold':
    case 'italic':
      return wrap(text, selection, WRAPPERS[command]);
    case 'code': {
      const selected = text.slice(selection.start, selection.end);
      if (selected.includes('\n')) {
        // Plusieurs lignes : un bloc de code, chaque fin de ligne est gardée.
        const insert = `\`\`\`\n${selected}\n\`\`\``;
        return {
          from: selection.start,
          to: selection.end,
          insert,
          selectStart: selection.start + 4,
          selectEnd: selection.start + 4 + selected.length,
        };
      }
      return wrap(text, selection, WRAPPERS.code);
    }
    case 'link': {
      const selected = text.slice(selection.start, selection.end);
      if (selected === '') {
        const insert = `[${labels.linkText}](${LINK_URL_PLACEHOLDER})`;
        return {
          from: selection.start,
          to: selection.end,
          insert,
          selectStart: selection.start + 1,
          selectEnd: selection.start + 1 + labels.linkText.length,
        };
      }
      const urlStart = selection.start + selected.length + 3;
      return {
        from: selection.start,
        to: selection.end,
        insert: `[${selected}](${LINK_URL_PLACEHOLDER})`,
        selectStart: urlStart,
        selectEnd: urlStart + LINK_URL_PLACEHOLDER.length,
      };
    }
    case 'bullet-list':
      return prefixLines(text, selection, BULLET, ANY_LIST, () => '- ');
    case 'numbered-list':
      return prefixLines(text, selection, NUMBER, ANY_LIST, (index) => `${index + 1}. `);
    case 'quote':
      return prefixLines(text, selection, QUOTED, QUOTED, () => '> ');
  }
}

/** Applique une modification à un texte (le composant passe par la zone de texte ; les tests passent par ici). */
export function applyEdit(text: string, edit: TextEdit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}

// ---------------------------------------------------------------------------------------------------------------------
// Suggestions

export type TriggerKind = 'mention' | 'ticket';

export interface Trigger {
  kind: TriggerKind;
  /** Ce qui est tapé après `@` (mention), ou la clé commencée (ticket), sans la casse. */
  query: string;
  /** Début et fin (exclue) du mot à remplacer, `@` compris. */
  from: number;
  to: number;
}

const MENTION_WORD = /^@([A-Za-z0-9._-]*)$/;
const TICKET_WORD = /^[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9-]*$/;

/**
 * Le mot qui précède le curseur appelle-t-il des suggestions ? `@` en tête de mot : une personne. Un mot de la forme
 * `SAT1-`, `SAT1-REQ-04` (lettres, chiffres, au moins un tiret) : une clé de ticket. Une adresse de courriel (`a@b.fr`) n'est pas
 * une mention : le `@` doit être au début du mot.
 */
export function detectTrigger(text: string, caret: number): Trigger | null {
  let from = caret;
  while (from > 0 && !/\s/.test(text[from - 1] ?? '')) from--;
  const word = text.slice(from, caret);
  const mention = MENTION_WORD.exec(word);
  if (mention) return { kind: 'mention', query: mention[1] ?? '', from, to: caret };
  if (TICKET_WORD.test(word)) return { kind: 'ticket', query: word, from, to: caret };
  return null;
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** Rang d'une correspondance : 0 début de l'identifiant, 1 début d'un mot du nom, 2 ailleurs, `-1` aucune. */
function rank(query: string, handle: string, name: string): number {
  const q = fold(query);
  if (q === '') return 0;
  const h = fold(handle);
  if (h.startsWith(q)) return 0;
  const n = fold(name);
  if (n.split(/[\s'’-]+/).some((word) => word.startsWith(q))) return 1;
  return h.includes(q) || n.includes(q) ? 2 : -1;
}

/** Personnes qui correspondent à ce qui suit `@` : les débuts d'identifiant d'abord, sans casse ni accents. */
export function filterMentionables<T extends { handle: string; name: string }>(
  people: readonly T[],
  query: string,
  limit: number,
): T[] {
  return people
    .map((person, index) => ({ person, index, rank: rank(query, person.handle, person.name) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.person);
}

/** Tickets dont la clé commence par ce qui est tapé (sans casse). L'ordre de l'appelant est gardé. */
export function filterTickets<T extends { key: string }>(
  tickets: readonly T[],
  query: string,
  limit: number,
): T[] {
  const q = query.toUpperCase();
  return tickets.filter((ticket) => ticket.key.toUpperCase().startsWith(q)).slice(0, limit);
}

/** Remplace le mot déclencheur par la suggestion choisie, suivie d'une espace ; le curseur se place après. */
export function completionEdit(trigger: Trigger, insertion: string): TextEdit {
  const insert = `${insertion} `;
  const caret = trigger.from + insert.length;
  return { from: trigger.from, to: trigger.to, insert, selectStart: caret, selectEnd: caret };
}

/** Mesures (en pixels, dans la fenêtre) qui décident de la place de la liste de suggestions. */
export interface ListRoom {
  /** Hauteur de la liste. */
  listHeight: number;
  /** Haut de la liste, posée sous la zone. */
  listTop: number;
  /** Haut et bas de la zone de texte. */
  fieldTop: number;
  fieldBottom: number;
  /** Limites de ce qui rogne la liste : le parent qui défile le plus proche, borné par la fenêtre. */
  boundTop: number;
  boundBottom: number;
}

/**
 * La liste est posée sous la zone ; elle passe au-dessus quand le parent qui défile (un tiroir, une modale) ou la fenêtre la
 * rognerait en bas et qu'il y a plus de place en haut. Sans place des deux côtés, celle qui en a le plus.
 */
export function listPlacement(room: ListRoom): 'bottom' | 'top' {
  const gap = Math.max(room.listTop - room.fieldBottom, 0);
  const below = room.boundBottom - room.listTop;
  const above = room.fieldTop - gap - room.boundTop;
  if (below >= room.listHeight) return 'bottom';
  if (above >= room.listHeight) return 'top';
  return above > below ? 'top' : 'bottom';
}
