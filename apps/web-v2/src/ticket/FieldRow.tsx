import {
  useContext,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type MutableRefObject,
} from 'react';
import {
  Avatar,
  Button,
  Checkbox,
  DatePicker,
  Icon,
  MarkdownEditor,
  MarkdownView,
  Select,
  TextField,
  type Mentionable,
  type SelectOption,
  type TicketSuggestion,
} from '@athena/ui-v2';
import { coreMessages, type Field } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { pageOf } from '../shell/drawer/ticket-param';
import { fieldTypeReader, plainReading } from './field-types';
import { bcp47, formatDay, formatNumber } from './format';
import {
  choicesOf,
  draftOf,
  isEmptyValue,
  isPluginType,
  parseDraft,
  pickedOf,
  sameValue,
  toggled,
} from './model';
import type { People } from './use-project-people';
import { MentionSearchContext } from './use-mention-search';

/**
 * Une ligne de la fiche : le libellé et la valeur d'un champ, modifiable sur place quand la personne peut l'écrire.
 *
 * Texte, nombre et texte riche : la valeur est un bouton ; il ouvre la saisie, `Entrée` enregistre (texte et nombre ; `Ctrl Entrée`
 * pour le texte riche, dans l'éditeur Markdown), la perte du focus aussi, `Échap` annule et rend le focus au bouton. Choix, personne
 * et date : la valeur s'écrit en texte et ouvre son sélecteur, la modification part dès qu'elle est faite. Choix multiple : la valeur
 * ouvre une suite de cases, chaque case part dès qu'elle est cochée, « Terminé » ou `Échap` referme. Case à cocher : le contrôle est
 * là en permanence. Un type de plugin se lit seulement (`field-types.tsx`).
 *
 * Rien n'est envoyé d'ici : `onCommit` reçoit la valeur (`null` retire le champ) et l'éditeur de la fiche la porte au serveur.
 */
export interface FieldRowProps {
  field: Field;
  value: unknown;
  /** La personne écrit ce champ, et la fiche sait l'éditer. */
  editable: boolean;
  /** Les rôles qui seuls écrivent ce champ, quand la personne écrit le ticket sans eux : le champ le dit. `null` : aucune restriction pour elle. */
  restriction: readonly string[] | null;
  /** La valeur est affichée mais pas encore acquittée par le serveur. */
  pending: boolean;
  /** Le refus du serveur pour ce champ, tant que la personne n'a pas retouché. */
  error: string | undefined;
  userNames: Readonly<Record<string, string>> | undefined;
  /** Les personnes que l'on peut choisir (champ « personne »). */
  people: People;
  /** Personnes proposées après « @ » dans l'éditeur Markdown d'un texte riche (L27) ; le rendu les reconnaît aussi. */
  mentionables?: readonly Mentionable[];
  /** Tickets proposés quand on tape une clé dans l'éditeur Markdown d'un texte riche (L27). */
  tickets?: readonly TicketSuggestion[];
  onCommit: (value: unknown) => void;
  onDismissError: () => void;
  /**
   * `true` : une modification commence ou continue (champ ouvert, frappe) : la fiche prend le verrou d'édition du ticket, ou le garde (D-40).
   * `false` : le champ se referme sans rien modifier (`Échap`, clic ailleurs sans changement, sélecteur refermé sans choix) : la fiche peut rendre
   * le verrou. Un choix fait ou une valeur saisie passe par `onCommit`, jamais par `onEditing(false)`.
   */
  onEditing?: (active: boolean) => void;
  /** Le champ disparaît (une valeur qui le rendait visible a changé) pendant qu'une saisie de texte est ouverte : elle est rendue, pas perdue. */
  onLostDraft?: (draft: string) => void;
  /** `block` : un champ de contenu (texte riche) sous son titre ; `row` : libellé et valeur côte à côte. */
  layout: 'row' | 'block';
  /** Niveau des intertitres : sous le titre du ticket (`h1` en page, `h2` dans le tiroir). */
  titleLevel: 'h2' | 'h3';
}

function useDisplay(field: Field, userNames: FieldRowProps['userNames']) {
  const t = useT().ticket.fields;
  const locale = useLocale();
  return (value: unknown): string => {
    if (isEmptyValue(value)) return '';
    switch (field.type) {
      case 'number':
        return typeof value === 'number' ? formatNumber(value, locale) : String(value);
      case 'date':
        return typeof value === 'string' ? formatDay(value, locale) : String(value);
      case 'checkbox':
        return value === true ? t.yes : t.no;
      case 'user':
        return typeof value === 'string' ? (userNames?.[value] ?? value) : String(value);
      case 'multiselect':
        return Array.isArray(value) ? value.map(String).join(', ') : String(value);
      case 'text':
      case 'richtext':
      case 'select':
        return String(value);
      default:
        return plainReading(value, t);
    }
  };
}

const optionsOf = (field: Field): string[] =>
  Array.isArray(field.config['options'])
    ? (field.config['options'] as unknown[]).filter((o): o is string => typeof o === 'string')
    : [];

/**
 * Un éditeur fait de plusieurs contrôles (éditeur Markdown et sa barre d'outils, suite de cases) se quitte quand le focus sort de
 * l'ensemble, pas quand il passe d'un contrôle à l'autre. Safari ne donne pas le focus à un bouton ou une case au clic : un appui à
 * l'intérieur n'est donc jamais pris pour une sortie.
 */
function useLeave(onLeave: () => void) {
  const pointer = useRef(false);
  return {
    onMouseDown: () => {
      pointer.current = true;
      // le relâchement peut se faire hors de l'ensemble (texte glissé au-dehors) : c'est la fenêtre qui l'attend
      window.addEventListener(
        'mouseup',
        () => {
          pointer.current = false;
        },
        { once: true },
      );
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (pointer.current) return;
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
        return;
      onLeave();
    },
  };
}

/** Texte, nombre, texte riche : la valeur ouvre la saisie. */
export function InPlaceText({
  field,
  value,
  multiline,
  mentionables,
  tickets,
  onCommit,
  onDismissError,
  onEditing,
  onLostDraft,
  trigger,
}: {
  field: Field;
  value: unknown;
  multiline: boolean;
  /** Mentions « @ » et citations de tickets proposées dans l'éditeur Markdown du texte riche (L27). */
  mentionables?: readonly Mentionable[];
  tickets?: readonly TicketSuggestion[];
  onCommit: (value: unknown) => void;
  onDismissError: () => void;
  onEditing?: (active: boolean) => void;
  onLostDraft?: (draft: string) => void;
  /** Le contenu du bouton qui ouvre la saisie, quand elle est fermée. */
  trigger: (open: () => void, opener: MutableRefObject<HTMLButtonElement | null>) => ReactNode;
}) {
  const t = useT().ticket.fields;
  // Les personnes à mentionner cherchées pour le ticket ouvert (L85) ; hors d'une fiche, la liste `mentionables`.
  const mentionSearch = useContext(MentionSearchContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const editor = useRef<HTMLDivElement | null>(null);
  // `Échap` annule : la perte de focus qui suit (le champ disparaît) ne doit pas enregistrer.
  const cancelled = useRef(false);

  // Le champ se démonte avec une saisie ouverte et non vide, sans que la personne l'ait annulée : la fiche la lui rend (toast).
  const live = useRef({ editing, draft, value });
  live.current = { editing, draft, value };
  const lost = useRef(onLostDraft);
  lost.current = onLostDraft;
  useEffect(
    () => () => {
      const s = live.current;
      if (s.editing && !cancelled.current && s.draft.trim() !== '' && s.draft !== draftOf(s.value))
        lost.current?.(s.draft);
    },
    [],
  );

  // L'éditeur Markdown s'ouvre avec le focus dans sa zone de texte.
  useEffect(() => {
    if (editing && multiline) editor.current?.querySelector('textarea')?.focus();
  }, [editing, multiline]);

  const open = () => {
    cancelled.current = false;
    onDismissError();
    onEditing?.(true);
    setDraft(draftOf(value));
    setProblem(null);
    setEditing(true);
  };
  const close = (refocus: boolean) => {
    setEditing(false);
    if (refocus) requestAnimationFrame(() => opener.current?.focus());
  };
  const commit = (refocus: boolean) => {
    const parsed = parseDraft(field, draft);
    if (!parsed.ok) {
      setProblem(parsed.reason === 'number' ? t.invalidNumber : t.required);
      return;
    }
    close(refocus);
    if (!sameValue(parsed.value, value)) onCommit(parsed.value);
    else onEditing?.(false); // rien n'a changé : le champ se referme sans rien modifier
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelled.current = true;
      close(true);
      onEditing?.(false);
    } else if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commit(true);
    }
  };
  const onBlur = () => {
    if (!cancelled.current) commit(false);
  };
  const leave = useLeave(onBlur);
  const onChange = (next: string) => {
    setDraft(next);
    setProblem(null);
    onEditing?.(true);
  };

  if (!editing) return <>{trigger(open, opener)}</>;
  if (multiline)
    return (
      <div ref={editor} className="ath-ticket__editor" onKeyDown={onKeyDown} {...leave}>
        <MarkdownEditor
          label={field.label}
          hideLabel
          value={draft}
          onChange={onChange}
          rows={8}
          hint={t.hintLong}
          messages={t.editor}
          mentionables={mentionables ?? []}
          {...(mentionSearch ? { mentionSearch } : {})}
          tickets={tickets ?? []}
          ticketHref={(key) => pageOf(key) ?? '/'}
          {...(problem ? { errorMessage: problem } : {})}
        />
      </div>
    );
  return (
    <TextField
      label={field.label}
      hideLabel
      autoFocus
      value={draft}
      onChange={onChange}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      hint={t.hintText}
      {...(problem ? { errorMessage: problem } : {})}
      {...(field.type === 'number' ? { inputMode: 'decimal' as const } : {})}
    />
  );
}

/**
 * Choix, personne, date et choix multiple : la valeur s'écrit en texte, comme les autres ; elle ouvre le sélecteur, le calendrier ou
 * les cases. Le contrôle se referme quand le choix est fait ou sur `Échap` (`done`), et le focus revient à la valeur, mais seulement
 * s'il est perdu : une personne qui a cliqué sur un autre champ ou tabulé plus loin garde le sien.
 */
function InPlaceChoice({
  text,
  label,
  lead,
  onEditing,
  chosen,
  children,
}: {
  text: string;
  label: string;
  /** `true` quand la valeur s'ouvre (une modification commence) ; `false` quand le sélecteur se referme sans qu'un choix ait été fait. */
  onEditing?: (active: boolean) => void;
  /** Un choix a été fait pendant cette ouverture (il passe par `onCommit`) : la fermeture n'est pas une annulation. */
  chosen?: () => boolean;
  /** Devant le texte de la valeur (l'avatar d'une personne). */
  lead?: ReactNode;
  children: (done: () => void) => ReactNode;
}) {
  const t = useT().ticket.fields;
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const done = () => {
    // `done` peut être appelé plus d'une fois (choix, puis fermeture de la liste) : l'annulation n'est dite qu'à la première fermeture
    if (editing && chosen?.() === false) onEditing?.(false);
    setEditing(false);
    requestAnimationFrame(() => {
      const active = document.activeElement;
      // Perdu (`body`), ou resté dans le contrôle qui vient de se fermer (sa liste est dans un calque à part) : on le rend à la valeur.
      const lost =
        active === null ||
        active === document.body ||
        box.current?.contains(active) === true ||
        active.closest('[role="listbox"], [role="dialog"]') !== null;
      if (lost) opener.current?.focus();
    });
  };
  if (!editing)
    return (
      <button
        ref={opener}
        type="button"
        className="ath-ticket__value"
        aria-label={`${text || t.empty}, ${t.edit(label)}`}
        onClick={() => {
          onEditing?.(true);
          setEditing(true);
        }}
      >
        {text ? lead : null}
        {text || <span className="ath-ticket__empty">{t.empty}</span>}
      </button>
    );
  return <div ref={box}>{children(done)}</div>;
}

/** Les cases d'un champ à choix multiple : chaque case part dès qu'elle est cochée ; « Terminé », `Échap` ou la sortie du focus referment. */
function MultiplePicker({
  field,
  value,
  onCommit,
  onDone,
}: {
  field: Field;
  value: unknown;
  onCommit: (value: unknown) => void;
  onDone: () => void;
}) {
  const t = useT().ticket.fields;
  const [problem, setProblem] = useState<string | null>(null);
  const picked = pickedOf(value);
  const choices = choicesOf(field, value);
  const leave = useLeave(onDone);
  const group = useRef<HTMLDivElement | null>(null);
  const change = (id: string, on: boolean) => {
    const next = toggled(choices, picked, id, on);
    if (next === null && field.required) {
      setProblem(t.required);
      return;
    }
    setProblem(null);
    // Une valeur qui n'est plus proposée disparaît de la liste dès qu'elle est décochée, avec la case qui a le focus : il passe à la
    // case voisine (ou au groupe), sinon il tomberait sur la page et `Échap` ne fermerait plus rien.
    if (!on && choices.find((c) => c.id === id)?.stale) {
      const boxes = [
        ...(group.current?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? []),
      ];
      const at = boxes.findIndex((box) => box === document.activeElement);
      const neighbour = at < 0 ? undefined : (boxes[at + 1] ?? boxes[at - 1]);
      requestAnimationFrame(() => (neighbour?.isConnected ? neighbour : group.current)?.focus());
    }
    onCommit(next);
  };
  return (
    <div
      ref={group}
      tabIndex={-1}
      role="group"
      aria-label={field.label}
      className="ath-ticket__choices"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onDone();
      }}
      {...leave}
    >
      {choices.map((choice, index) => (
        <Checkbox
          key={choice.id}
          isSelected={picked.includes(choice.id)}
          onChange={(on) => change(choice.id, on)}
          autoFocus={index === 0}
        >
          {choice.stale ? t.staleChoice(choice.id) : choice.id}
        </Checkbox>
      ))}
      {problem ? (
        <p role="alert" className="ath-ticket__field-error">
          {problem}
        </p>
      ) : null}
      <Button variant="secondary" size="sm" onPress={onDone}>
        {t.done}
      </Button>
    </div>
  );
}

export function FieldRow({
  field,
  value,
  editable,
  restriction,
  pending,
  error,
  userNames,
  people,
  mentionables,
  tickets,
  onCommit,
  onDismissError,
  onEditing,
  onLostDraft,
  layout,
  titleLevel,
}: FieldRowProps) {
  const Title = titleLevel;
  const t = useT().ticket;
  const locale = useLocale();
  const display = useDisplay(field, userNames);
  const text = display(value);
  const label = field.label;
  const plugin = isPluginType(field.type);
  // Un champ « personne » ne s'écrit que quand la liste des personnes est lue : sans elle, la valeur se lit seulement.
  const peopleReady = people.status === 'ready' ? people.people : null;
  const peopleFailed = field.type === 'user' && editable && people.status === 'failed';
  const peopleLoading = field.type === 'user' && editable && people.status === 'loading';
  const canEdit = editable && !plugin && (field.type !== 'user' || peopleReady !== null);
  // Un sélecteur (choix, personne, date, cases) qui se referme sans qu'un choix soit passé par `onCommit` est une annulation : le verrou peut être rendu.
  const chosenNow = useRef(false);
  const begin = (active: boolean) => {
    if (active) chosenNow.current = false;
    onEditing?.(active);
  };
  const commitChoice = (next: unknown) => {
    chosenNow.current = true;
    onCommit(next);
  };
  const choiceProps = { onEditing: begin, chosen: () => chosenNow.current };

  const empty = <span className="ath-ticket__empty">{t.fields.empty}</span>;
  // Un texte riche se rend en Markdown : mentions reconnues, clés de tickets en liens (L27).
  const prose = text ? (
    <MarkdownView
      source={text}
      mentionables={mentionables ?? []}
      ticketHref={(key) => pageOf(key) ?? '/'}
    />
  ) : (
    empty
  );

  let control: ReactNode;
  if (canEdit && (field.type === 'select' || field.type === 'user')) {
    const known: SelectOption[] =
      field.type === 'select'
        ? optionsOf(field).map((o) => ({ id: o, label: o }))
        : (peopleReady ?? []).map((p) => ({ id: p.id, label: p.name }));
    const current = typeof value === 'string' ? value : '';
    // La valeur gardée par le ticket reste choisissable même si la liste ne la propose plus (personne sortie du projet).
    const options: SelectOption[] = [
      ...(field.required ? [] : [{ id: '', label: t.fields.none }]),
      ...known,
      ...(current !== '' && !known.some((o) => o.id === current)
        ? [{ id: current, label: field.type === 'user' ? text : current }]
        : []),
    ];
    control = (
      <InPlaceChoice
        text={text}
        label={label}
        lead={field.type === 'user' ? <Avatar name={text} size="sm" decorative /> : undefined}
        {...choiceProps}
      >
        {(done) => (
          <Select
            label={label}
            hideLabel
            options={options}
            value={current}
            placeholder={t.fields.choose}
            defaultOpen
            onChange={(id) => commitChoice(id === '' ? null : id)}
            onOpenChange={(isOpen) => {
              if (!isOpen) done();
            }}
          />
        )}
      </InPlaceChoice>
    );
  } else if (canEdit && field.type === 'multiselect') {
    control = (
      <InPlaceChoice text={text} label={label} {...choiceProps}>
        {(done) => (
          <MultiplePicker field={field} value={value} onCommit={commitChoice} onDone={done} />
        )}
      </InPlaceChoice>
    );
  } else if (canEdit && field.type === 'date') {
    control = (
      <InPlaceChoice text={text} label={label} {...choiceProps}>
        {(done) => (
          <DatePicker
            label={label}
            hideLabel
            defaultOpen
            value={typeof value === 'string' ? value : null}
            locale={bcp47(locale)}
            messages={t.fields.dates}
            onChange={(next) => {
              commitChoice(next);
              done();
            }}
            onOpenChange={(isOpen) => {
              if (!isOpen) done();
            }}
          />
        )}
      </InPlaceChoice>
    );
  } else if (canEdit && field.type === 'checkbox') {
    control = (
      <Checkbox isSelected={value === true} onChange={(next) => onCommit(next)} aria-label={label}>
        {value === true ? t.fields.yes : t.fields.no}
      </Checkbox>
    );
  } else if (canEdit) {
    const multiline = field.type === 'richtext';
    control = (
      <InPlaceText
        field={field}
        value={value}
        multiline={multiline}
        {...(mentionables ? { mentionables } : {})}
        {...(tickets ? { tickets } : {})}
        onCommit={onCommit}
        onDismissError={onDismissError}
        {...(onEditing ? { onEditing } : {})}
        {...(onLostDraft ? { onLostDraft } : {})}
        trigger={(open, opener) =>
          multiline ? (
            <div className="ath-ticket__prose">
              {prose}
              <Button ref={opener} variant="ghost" size="sm" onPress={open}>
                {t.fields.edit(label)}
              </Button>
            </div>
          ) : (
            <button
              ref={opener}
              type="button"
              className="ath-ticket__value"
              aria-label={`${text || t.fields.empty}, ${t.fields.edit(label)}`}
              onClick={open}
            >
              {text || empty}
            </button>
          )
        }
      />
    );
  } else if (plugin) {
    const read = fieldTypeReader(field.type);
    control = read ? (
      <span className="ath-ticket__text" data-field-type={field.type}>
        {read(value, field)}
      </span>
    ) : text ? (
      <span className="ath-ticket__text" data-field-type={field.type}>
        {text}
      </span>
    ) : (
      empty
    );
  } else if (field.type === 'richtext') {
    control = <div className="ath-ticket__prose">{prose}</div>;
  } else if (field.type === 'user' && text) {
    control = (
      <span className="ath-ticket__person">
        <Avatar name={text} size="sm" decorative />
        {text}
      </span>
    );
  } else {
    control = text ? <span className="ath-ticket__text">{text}</span> : empty;
  }

  const problem = error ? (
    <p role="alert" className="ath-ticket__field-error">
      {t.fields.refused(label, error)}
    </p>
  ) : null;
  // Ce qui explique qu'un champ ne se modifie pas s'écrit sous sa valeur, en clair : ni une info-bulle ni un texte masqué.
  const roleNames: Record<string, string> = coreMessages().roleNames;
  const rolesText = restriction
    ? restriction.map((role) => roleNames[role] ?? role).join(', ')
    : '';
  const notes = (
    <>
      {peopleFailed ? <p className="ath-ticket__hint">{t.fields.peopleFailed}</p> : null}
      {peopleLoading ? <p className="ath-ticket__hint">{t.fields.peopleLoading}</p> : null}
      {restriction ? (
        <p className="ath-ticket__hint">
          <Icon name="lock" size="sm" />
          {t.fields.restricted(rolesText)}
        </p>
      ) : null}
      {plugin ? <p className="ath-ticket__hint">{t.fields.pluginTitle(field.type)}</p> : null}
    </>
  );
  // L'état « en attente » s'écrit : la couleur ne le porte pas seule, et un contrôle (choix, case) n'a pas de texte à atténuer.
  const waiting = pending ? <span className="ath-ticket__pending">{t.fields.pending}</span> : null;

  if (layout === 'block')
    return (
      <section className="ath-ticket__block" data-pending={pending || undefined}>
        <Title className="ath-ticket__block-title">{label}</Title>
        {control}
        {waiting}
        {notes}
        {problem}
      </section>
    );
  return (
    <>
      <dt className="ath-ticket__label">
        {label}
        {plugin ? <span className="ath-ticket__mark">{t.fields.plugin}</span> : null}
      </dt>
      <dd className="ath-ticket__field" data-pending={pending || undefined}>
        {control}
        {waiting}
        {notes}
        {problem}
      </dd>
    </>
  );
}
