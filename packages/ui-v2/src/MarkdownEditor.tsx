import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  TextArea as AriaTextArea,
  TextField as AriaTextField,
  Toolbar,
} from 'react-aria-components';
import { Avatar } from './Avatar';
import { IconButton } from './Button';
import { cx } from './cx';
import {
  completionEdit,
  detectTrigger,
  filterMentionables,
  filterTickets,
  formatEdit,
  listPlacement,
  type FormatCommand,
  type TextEdit,
  type TriggerKind,
} from './editor-model';
import { FieldChrome, invalidOf, type FieldTextProps } from './FieldChrome';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/paths';
import { MarkdownView, type Mentionable } from './MarkdownView';
import { ToggleButton } from './ToggleButton';

/** Un ticket que l'on peut citer : la clé s'insère dans le texte, le titre aide à choisir. */
export interface TicketSuggestion {
  key: string;
  title: string;
}

/**
 * Personnes cherchées par l'appelant (le serveur, par exemple) plutôt que filtrées dans une liste connue d'avance : `onQuery` reçoit
 * le texte qui suit `@` (vide juste après `@`), `results` porte les personnes trouvées pour la dernière recherche et `pending` reste
 * vrai tant qu'elle n'a pas répondu.
 */
export interface MentionSearch {
  results: readonly Mentionable[];
  pending: boolean;
  onQuery: (query: string) => void;
}

export interface MarkdownEditorMessages {
  /** Nom de la barre d'outils (« Mise en forme »). */
  toolbar: string;
  bold: string;
  italic: string;
  code: string;
  link: string;
  bulletList: string;
  numberedList: string;
  quote: string;
  /** Bouton à bascule qui montre le texte mis en forme (« Aperçu »). */
  preview: string;
  /** Nom du groupe qui contient l'aperçu : reçoit le libellé du champ (« Aperçu de Description »). */
  previewOf: (label: string) => string;
  /** Aperçu d'un texte vide. */
  previewEmpty: string;
  /** Texte d'un lien inséré sans sélection (« texte du lien »). */
  linkText: string;
  /** Noms des listes de suggestions. */
  mentionList: string;
  ticketList: string;
  /** Mention sans résultat : dit ce qui a été cherché et quoi faire. */
  noMention: (query: string) => string;
  /** Annonce, à l'ouverture et à chaque changement : « 3 personnes proposées ». */
  suggestions: (count: number, kind: TriggerKind) => string;
}

export interface MarkdownEditorProps extends FieldTextProps {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Personnes proposées après `@`, et nommées dans l'aperçu. Sans elles (ni `mentionSearch`), `@` n'ouvre rien. */
  mentionables?: readonly Mentionable[];
  /**
   * Recherche des personnes par l'appelant : les suggestions de `@` viennent alors de `mentionSearch.results`, et `mentionables` ne
   * sert plus qu'à nommer les personnes dans l'aperçu.
   */
  mentionSearch?: MentionSearch;
  /** Tickets proposés quand on tape une clé (`SAT1-`). Sans eux, rien ne s'ouvre. */
  tickets?: readonly TicketSuggestion[];
  /** Adresse d'un ticket dans l'aperçu. */
  ticketHref?: (key: string) => string;
  /** Adresse du profil d'une personne dans l'aperçu. */
  mentionHref?: (handle: string) => string;
  messages: MarkdownEditorMessages;
  /** Lignes affichées avant tout redimensionnement. */
  rows?: number;
  /** Nombre maximal de suggestions affichées. */
  maxSuggestions?: number;
  placeholder?: string;
  name?: string;
  isDisabled?: boolean;
  isReadOnly?: boolean;
  isRequired?: boolean;
  isInvalid?: boolean;
  className?: string;
}

const DEFAULT_ROWS = 6;
const DEFAULT_SUGGESTIONS = 8;

const COMMANDS: readonly {
  command: FormatCommand;
  icon: IconName;
  label: keyof MarkdownEditorMessages;
  shortcut?: string;
  keyShortcuts?: string;
}[] = [
  {
    command: 'bold',
    icon: 'bold',
    label: 'bold',
    shortcut: 'Ctrl B',
    keyShortcuts: 'Control+B Meta+B',
  },
  {
    command: 'italic',
    icon: 'italic',
    label: 'italic',
    shortcut: 'Ctrl I',
    keyShortcuts: 'Control+I Meta+I',
  },
  { command: 'code', icon: 'code', label: 'code' },
  { command: 'link', icon: 'link', label: 'link' },
  { command: 'bullet-list', icon: 'list', label: 'bulletList' },
  { command: 'numbered-list', icon: 'list-ordered', label: 'numberedList' },
  { command: 'quote', icon: 'quote', label: 'quote' },
];

interface Option {
  id: string;
  kind: TriggerKind;
  /** Texte écrit dans le champ. */
  insertion: string;
  /** Ce qui se lit sur la ligne. */
  primary: string;
  secondary: string;
}

function useText(
  value: string | undefined,
  defaultValue: string | undefined,
  onChange: ((value: string) => void) | undefined,
) {
  const [inner, setInner] = useState(defaultValue ?? '');
  const controlled = value !== undefined;
  const set = useCallback(
    (next: string) => {
      if (!controlled) setInner(next);
      onChange?.(next);
    },
    [controlled, onChange],
  );
  return [controlled ? value : inner, set] as const;
}

/**
 * Remplace une plage de la zone de texte par le navigateur (`insertText`), qui garde l'historique d'annulation (`Ctrl Z` défait une
 * mise en forme). `execCommand` est déprécié mais reste la seule voie qui garde cet historique ; si elle manque ou échoue, le
 * composant écrit le texte par son état.
 */
function insertNatively(element: HTMLTextAreaElement, edit: TextEdit): boolean {
  if (typeof document.execCommand !== 'function' || edit.insert === '') return false;
  try {
    element.focus();
    element.setSelectionRange(edit.from, edit.to);
    return document.execCommand('insertText', false, edit.insert);
  } catch {
    return false;
  }
}

/**
 * Éditeur Markdown : une zone de texte et sa barre d'outils (gras, italique, code, lien, listes, citation), un bouton « Aperçu »
 * qui montre le texte mis en forme, des suggestions de mention (`@`) et de clé de ticket.
 *
 * - **Zone de texte, pas d'éditeur riche.** Le texte reste du Markdown en clair dans un `<textarea>` natif : clavier, lecteur
 *   d'écran, correction orthographique et annulation sont ceux du navigateur, aucune balise `<style>` n'est injectée (CSP).
 * - **Barre d'outils** : un seul arrêt de `Tab`, les flèches parcourent les boutons. `Ctrl B` et `Ctrl I` agissent dans la zone.
 *   `Tab` quitte la zone (aucun piège au clavier).
 * - **Suggestions** : le texte reste dans la zone, le focus aussi (`aria-activedescendant`). `↓` et `↑` parcourent, `Entrée` ou `Tab`
 *   choisissent, `Échap` ferme sans fermer la modale ou le tiroir qui contient l'éditeur. La liste se pose sous la zone, pas sous le
 *   curseur. Le nombre de suggestions est annoncé (région `status`).
 * - **Aperçu** : le texte rendu par `MarkdownView` (aucun HTML brut). Les boutons de mise en forme sont inactifs pendant l'aperçu.
 */
export function MarkdownEditor({
  label,
  hideLabel,
  hint,
  errorMessage,
  value,
  defaultValue,
  onChange,
  mentionables = [],
  mentionSearch,
  tickets = [],
  ticketHref,
  mentionHref,
  messages,
  rows = DEFAULT_ROWS,
  maxSuggestions = DEFAULT_SUGGESTIONS,
  placeholder,
  className,
  isInvalid,
  isDisabled,
  isReadOnly,
  ...fieldProps
}: MarkdownEditorProps) {
  const listId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useText(value, defaultValue, onChange);
  const [caret, setCaret] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const pending = useRef<{ start: number; end: number } | null>(null);
  const invalid = invalidOf(isInvalid, errorMessage);
  const editable = !isDisabled && !isReadOnly;

  const sync = useCallback(() => {
    const element = input.current;
    if (!element) return;
    setCaret(element.selectionStart === element.selectionEnd ? element.selectionEnd : -1);
  }, []);

  const trigger = useMemo(() => detectTrigger(text, caret), [text, caret]);
  const people = mentionSearch ? mentionSearch.results : mentionables;

  // Recherche par l'appelant : chaque nouveau texte après `@` lui est transmis, tant que la zone a le focus.
  const onQuery = useRef(mentionSearch?.onQuery);
  onQuery.current = mentionSearch?.onQuery;
  const mentionQuery =
    trigger?.kind === 'mention' && focused && editable && !previewing ? trigger.query : null;
  useEffect(() => {
    if (mentionQuery !== null) onQuery.current?.(mentionQuery);
  }, [mentionQuery]);

  const options = useMemo<Option[]>(() => {
    if (!trigger) return [];
    if (trigger.kind === 'mention') {
      return filterMentionables(people, trigger.query, maxSuggestions).map((person) => ({
        id: `mention-${person.handle}`,
        kind: 'mention',
        insertion: `@${person.handle}`,
        primary: person.name,
        secondary: `@${person.handle}`,
      }));
    }
    return filterTickets(tickets, trigger.query, maxSuggestions).map((ticket) => ({
      id: `ticket-${ticket.key}`,
      kind: 'ticket',
      insertion: ticket.key,
      primary: ticket.title,
      secondary: ticket.key,
    }));
  }, [trigger, people, tickets, maxSuggestions]);

  // `@` sans personne à proposer, ou une clé sans ticket qui y ressemble : rien ne s'ouvre. Une mention qui ne trouve personne
  // le dit ; une clé qui ne trouve rien se tait (un mot à tiret, « non-volatile », n'est pas forcément une clé). Une recherche
  // de l'appelant en cours, sans résultat encore, ne dit rien : « personne » n'est dit qu'une fois la réponse connue.
  const suggestable =
    trigger !== null &&
    editable &&
    focused &&
    !previewing &&
    dismissed !== trigger.from &&
    (trigger.kind === 'mention'
      ? mentionSearch
        ? options.length > 0 || !mentionSearch.pending
        : mentionables.length > 0
      : options.length > 0);
  const open = suggestable;
  const current = Math.min(active, Math.max(options.length - 1, 0));
  const activeId = open && options.length > 0 ? `${listId}-${options[current]?.id}` : undefined;

  useLayoutEffect(() => setActive(0), [trigger?.kind, trigger?.query, trigger?.from]);

  // La liste passe au-dessus de la zone quand un parent qui défile (tiroir, modale) ou la fenêtre la rognerait en bas.
  useLayoutEffect(() => {
    const box = body.current;
    const panel = list.current;
    if (!box || !panel) return;
    panel.removeAttribute('data-placement');
    const field = box.getBoundingClientRect();
    const own = panel.getBoundingClientRect();
    let bound = { top: 0, bottom: window.innerHeight };
    // La page elle-même (`body`) défile dans la fenêtre, dont la hauteur borne déjà.
    for (
      let parent = box.parentElement;
      parent && parent !== document.body;
      parent = parent.parentElement
    ) {
      if (getComputedStyle(parent).overflowY === 'visible') continue;
      const rect = parent.getBoundingClientRect();
      bound = { top: Math.max(bound.top, rect.top), bottom: Math.min(bound.bottom, rect.bottom) };
    }
    const place = listPlacement({
      listHeight: own.height,
      listTop: own.top,
      fieldTop: field.top,
      fieldBottom: field.bottom,
      boundTop: bound.top,
      boundBottom: bound.bottom,
    });
    if (place === 'top') panel.setAttribute('data-placement', 'top');
  }, [open, options.length, text]);

  // Une sélection demandée par une mise en forme ou une complétion s'applique une fois le nouveau texte dans la zone.
  useLayoutEffect(() => {
    const element = input.current;
    const wanted = pending.current;
    if (!element || !wanted) return;
    pending.current = null;
    element.setSelectionRange(wanted.start, wanted.end);
    sync();
  }, [text, sync]);

  const commit = (edit: TextEdit) => {
    const element = input.current;
    if (!element) return;
    pending.current = { start: edit.selectStart, end: edit.selectEnd };
    const next = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
    if (insertNatively(element, edit)) {
      // Le navigateur a écrit le texte et prévenu la zone (événement `input`) ; la sélection se place maintenant.
      if (element.value === next) {
        element.setSelectionRange(edit.selectStart, edit.selectEnd);
        pending.current = null;
        sync();
      }
      return;
    }
    element.focus();
    setText(next);
    if (next === text) {
      element.setSelectionRange(edit.selectStart, edit.selectEnd);
      pending.current = null;
      sync();
    }
  };

  const format = (command: FormatCommand) => {
    const element = input.current;
    if (!element) return;
    commit(
      formatEdit(text, { start: element.selectionStart, end: element.selectionEnd }, command, {
        linkText: messages.linkText,
      }),
    );
  };

  const choose = (option: Option | undefined) => {
    if (!option || !trigger) return;
    commit(completionEdit(trigger, option.insertion));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (open && trigger) {
      if (event.key === 'Escape') {
        // Ferme la liste seulement : la modale ou le tiroir qui contient l'éditeur ne voit pas cet `Échap`.
        event.preventDefault();
        event.stopPropagation();
        setDismissed(trigger.from);
        return;
      }
      if (options.length > 0) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setActive((current + step + options.length) % options.length);
          return;
        }
        if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
          event.preventDefault();
          choose(options[current]);
          return;
        }
      }
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      const key = event.key.toLowerCase();
      if (key === 'b' || key === 'i') {
        event.preventDefault();
        format(key === 'b' ? 'bold' : 'italic');
      }
    }
  };

  const listLabel = trigger?.kind === 'ticket' ? messages.ticketList : messages.mentionList;
  const announcement = !open
    ? ''
    : options.length > 0
      ? messages.suggestions(options.length, trigger?.kind ?? 'mention')
      : messages.noMention(trigger?.query ?? '');
  const hasSuggestions =
    mentionSearch !== undefined || mentionables.length > 0 || tickets.length > 0;

  return (
    <AriaTextField
      {...fieldProps}
      value={text}
      onChange={(next) => {
        setText(next);
        sync();
      }}
      {...(isDisabled ? { isDisabled } : {})}
      {...(isReadOnly ? { isReadOnly } : {})}
      {...(invalid !== undefined ? { isInvalid: invalid } : {})}
      className={cx('ath-field', className)}
    >
      <FieldChrome
        label={label}
        {...(hideLabel ? { hideLabel } : {})}
        {...(hint ? { hint } : {})}
        {...(errorMessage ? { errorMessage } : {})}
      >
        <div className="ath-editor">
          <Toolbar className="ath-editor__toolbar" aria-label={messages.toolbar}>
            {COMMANDS.map(({ command, icon, label: key, shortcut, keyShortcuts }) => (
              <IconButton
                key={command}
                icon={icon}
                label={messages[key] as string}
                size="sm"
                isDisabled={!editable || previewing}
                {...(shortcut ? { shortcut } : {})}
                {...(keyShortcuts ? { keyShortcuts } : {})}
                onPress={() => format(command)}
              />
            ))}
            <ToggleButton
              size="sm"
              className="ath-editor__preview-toggle"
              isSelected={previewing}
              onChange={setPreviewing}
            >
              <Icon name="eye" size="sm" />
              {messages.preview}
            </ToggleButton>
          </Toolbar>
          <div ref={body} className="ath-editor__body">
            <AriaTextArea
              ref={input}
              className="ath-editor__input"
              rows={rows}
              hidden={previewing}
              {...(placeholder ? { placeholder } : {})}
              {...(hasSuggestions ? { 'aria-autocomplete': 'list' as const } : {})}
              {...(open
                ? {
                    'aria-haspopup': 'listbox' as const,
                    ...(options.length > 0 ? { 'aria-controls': listId } : {}),
                    ...(activeId ? { 'aria-activedescendant': activeId } : {}),
                  }
                : {})}
              onKeyDown={onKeyDown}
              onKeyUp={sync}
              onSelect={sync}
              onClick={sync}
              onFocus={() => {
                setFocused(true);
                sync();
              }}
              onBlur={() => setFocused(false)}
            />
            {previewing ? (
              <div
                className="ath-editor__preview"
                role="group"
                aria-label={messages.previewOf(label)}
              >
                {text.trim() === '' ? (
                  <p className="ath-prose__empty">{messages.previewEmpty}</p>
                ) : (
                  <MarkdownView
                    source={text}
                    mentionables={mentionables}
                    {...(ticketHref ? { ticketHref } : {})}
                    {...(mentionHref ? { mentionHref } : {})}
                  />
                )}
              </div>
            ) : null}
            {open ? (
              <div ref={list} className="ath-editor__list">
                {options.length > 0 ? (
                  <ul
                    role="listbox"
                    id={listId}
                    aria-label={listLabel}
                    className="ath-editor__options"
                  >
                    {options.map((option, index) => (
                      <li
                        key={option.id}
                        id={`${listId}-${option.id}`}
                        role="option"
                        aria-selected={index === current}
                        className="ath-editor__option"
                        // Garder le focus dans la zone : un appui sur la liste ne doit pas la fermer par la perte de focus.
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseMove={() => setActive(index)}
                        onClick={() => choose(option)}
                      >
                        {option.kind === 'mention' ? (
                          <>
                            <Avatar name={option.primary} size="sm" decorative />
                            <span className="ath-editor__primary">{option.primary}</span>
                            <span className="ath-editor__meta" translate="no">
                              {option.secondary}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="ath-editor__meta" translate="no">
                              {option.secondary}
                            </span>
                            <span className="ath-editor__primary">{option.primary}</span>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ath-editor__empty">{messages.noMention(trigger?.query ?? '')}</p>
                )}
              </div>
            ) : null}
          </div>
          <div role="status" className="ath-visually-hidden">
            {announcement}
          </div>
        </div>
      </FieldChrome>
    </AriaTextField>
  );
}
