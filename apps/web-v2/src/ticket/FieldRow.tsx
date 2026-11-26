import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type MutableRefObject,
} from 'react';
import {
  Avatar,
  Button,
  Checkbox,
  DatePicker,
  MarkdownView,
  Select,
  TextArea,
  TextField,
  type SelectOption,
} from '@athena/ui-v2';
import type { Field } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { pageOf } from '../shell/drawer/ticket-param';
import { bcp47, formatDay, formatNumber } from './format';
import { draftOf, isEmptyValue, parseDraft, sameValue } from './model';

/**
 * Une ligne de la fiche : le libellé et la valeur d'un champ, modifiable sur place quand la personne peut l'écrire.
 *
 * Texte, nombre et texte riche : la valeur est un bouton ; il ouvre la saisie, `Entrée` enregistre (texte et nombre ; `Ctrl Entrée`
 * pour le texte riche), la perte du focus aussi, `Échap` annule et rend le focus au bouton. Choix, date et case à cocher : le contrôle
 * est là en permanence, la modification part dès qu'elle est faite. Les autres types (liste multiple, personne, types des plugins)
 * se lisent seulement : leurs éditeurs viennent avec le lot des types de champs (L24).
 *
 * Rien n'est envoyé d'ici : `onCommit` reçoit la valeur (`null` retire le champ) et l'éditeur de la fiche la porte au serveur.
 */
export interface FieldRowProps {
  field: Field;
  value: unknown;
  /** La personne écrit ce champ, et la fiche sait l'éditer. */
  editable: boolean;
  /** La valeur est affichée mais pas encore acquittée par le serveur. */
  pending: boolean;
  /** Le refus du serveur pour ce champ, tant que la personne n'a pas retouché. */
  error: string | undefined;
  userNames: Readonly<Record<string, string>> | undefined;
  onCommit: (value: unknown) => void;
  onDismissError: () => void;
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
      default:
        return String(value);
    }
  };
}

const optionsOf = (field: Field): string[] =>
  Array.isArray(field.config['options'])
    ? (field.config['options'] as unknown[]).filter((o): o is string => typeof o === 'string')
    : [];

/** Texte, nombre, texte riche : la valeur ouvre la saisie. */
export function InPlaceText({
  field,
  value,
  multiline,
  onCommit,
  onDismissError,
  trigger,
}: {
  field: Field;
  value: unknown;
  multiline: boolean;
  onCommit: (value: unknown) => void;
  onDismissError: () => void;
  /** Le contenu du bouton qui ouvre la saisie, quand elle est fermée. */
  trigger: (open: () => void, opener: MutableRefObject<HTMLButtonElement | null>) => ReactNode;
}) {
  const t = useT().ticket.fields;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  // `Échap` annule : la perte de focus qui suit (le champ disparaît) ne doit pas enregistrer.
  const cancelled = useRef(false);

  const open = () => {
    cancelled.current = false;
    onDismissError();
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
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelled.current = true;
      close(true);
    } else if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commit(true);
    }
  };
  const onBlur = () => {
    if (!cancelled.current) commit(false);
  };

  if (!editing) return <>{trigger(open, opener)}</>;
  const shared = {
    label: field.label,
    hideLabel: true,
    autoFocus: true,
    value: draft,
    onChange: (next: string) => {
      setDraft(next);
      setProblem(null);
    },
    onKeyDown,
    onBlur,
    hint: multiline ? t.hintLong : t.hintText,
    ...(problem ? { errorMessage: problem } : {}),
  };
  return multiline ? (
    <TextArea {...shared} rows={8} />
  ) : (
    <TextField
      {...shared}
      {...(field.type === 'number' ? { inputMode: 'decimal' as const } : {})}
    />
  );
}

/**
 * Choix et date : la valeur s'écrit en texte, comme les autres ; elle ouvre le sélecteur ou le calendrier. Le sélecteur se referme
 * quand la liste se referme (choix fait ou `Échap`), et le focus revient à la valeur.
 */
function InPlaceChoice({
  text,
  label,
  children,
}: {
  text: string;
  label: string;
  children: (done: () => void) => ReactNode;
}) {
  const t = useT().ticket.fields;
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const done = () => {
    setEditing(false);
    requestAnimationFrame(() => opener.current?.focus());
  };
  if (!editing)
    return (
      <button
        ref={opener}
        type="button"
        className="ath-ticket__value"
        aria-label={`${text || t.empty}, ${t.edit(label)}`}
        onClick={() => setEditing(true)}
      >
        {text || <span className="ath-ticket__empty">{t.empty}</span>}
      </button>
    );
  return <div>{children(done)}</div>;
}

export function FieldRow({
  field,
  value,
  editable,
  pending,
  error,
  userNames,
  onCommit,
  onDismissError,
  layout,
  titleLevel,
}: FieldRowProps) {
  const Title = titleLevel;
  const t = useT().ticket;
  const locale = useLocale();
  const display = useDisplay(field, userNames);
  const text = display(value);
  const label = field.label;

  let control: ReactNode;
  if (editable && field.type === 'select') {
    const options: SelectOption[] = [
      ...(field.required ? [] : [{ id: '', label: t.fields.none }]),
      ...optionsOf(field).map((o) => ({ id: o, label: o })),
    ];
    control = (
      <InPlaceChoice text={text} label={label}>
        {(done) => (
          <Select
            label={label}
            hideLabel
            options={options}
            value={typeof value === 'string' ? value : ''}
            placeholder={t.fields.choose}
            defaultOpen
            onChange={(id) => onCommit(id === '' ? null : id)}
            onOpenChange={(isOpen) => {
              if (!isOpen) done();
            }}
          />
        )}
      </InPlaceChoice>
    );
  } else if (editable && field.type === 'date') {
    control = (
      <InPlaceChoice text={text} label={label}>
        {(done) => (
          <DatePicker
            label={label}
            hideLabel
            defaultOpen
            value={typeof value === 'string' ? value : null}
            locale={bcp47(locale)}
            messages={t.fields.dates}
            onChange={(next) => {
              onCommit(next);
              done();
            }}
            onOpenChange={(isOpen) => {
              if (!isOpen) done();
            }}
          />
        )}
      </InPlaceChoice>
    );
  } else if (editable && field.type === 'checkbox') {
    control = (
      <Checkbox isSelected={value === true} onChange={(next) => onCommit(next)} aria-label={label}>
        {value === true ? t.fields.yes : t.fields.no}
      </Checkbox>
    );
  } else if (editable) {
    const multiline = field.type === 'richtext';
    control = (
      <InPlaceText
        field={field}
        value={value}
        multiline={multiline}
        onCommit={onCommit}
        onDismissError={onDismissError}
        trigger={(open, opener) =>
          multiline ? (
            <div className="ath-ticket__prose">
              {text ? (
                <MarkdownView source={text} ticketHref={(key) => pageOf(key) ?? '/'} />
              ) : (
                <span className="ath-ticket__empty">{t.fields.empty}</span>
              )}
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
              {text || <span className="ath-ticket__empty">{t.fields.empty}</span>}
            </button>
          )
        }
      />
    );
  } else if (field.type === 'richtext') {
    control = text ? (
      <div className="ath-ticket__prose">
        <MarkdownView source={text} ticketHref={(key) => pageOf(key) ?? '/'} />
      </div>
    ) : (
      <span className="ath-ticket__empty">{t.fields.empty}</span>
    );
  } else if (field.type === 'user' && text) {
    control = (
      <span className="ath-ticket__person">
        <Avatar name={text} size="sm" decorative />
        {text}
      </span>
    );
  } else {
    control = text ? (
      <span className="ath-ticket__text">{text}</span>
    ) : (
      <span className="ath-ticket__empty">{t.fields.empty}</span>
    );
  }

  const problem = error ? (
    <p role="alert" className="ath-ticket__field-error">
      {t.fields.refused(label, error)}
    </p>
  ) : null;
  // L'état « en attente » s'écrit : la couleur ne le porte pas seule, et un contrôle (choix, case) n'a pas de texte à atténuer.
  const waiting = pending ? <span className="ath-ticket__pending">{t.fields.pending}</span> : null;

  if (layout === 'block')
    return (
      <section className="ath-ticket__block" data-pending={pending || undefined}>
        <Title className="ath-ticket__block-title">{label}</Title>
        {control}
        {waiting}
        {problem}
      </section>
    );
  return (
    <>
      <dt className="ath-ticket__label">{label}</dt>
      <dd className="ath-ticket__field" data-pending={pending || undefined}>
        {control}
        {waiting}
        {problem}
      </dd>
    </>
  );
}
