import { useMemo, useRef, useState } from 'react';
import { TextField } from '@athena/ui-v2';
import type { Dictionary } from '../i18n';
import {
  atqlSuggestions,
  type AtqlScope,
  type AtqlSuggestion,
  type SearchScope,
} from './search-model';

type SearchDict = Dictionary['search'];

/** Les champs natifs proposés par l'auto-complétion ATQL, avant les champs du périmètre. */
const BUILTIN_FIELDS = [
  'key',
  'project',
  'tracker',
  'type',
  'status',
  'category',
  'text',
  'assignee',
  'created_by',
  'created',
  'updated',
  'startdate',
  'duedate',
  'probability',
  'impact',
  'criticality',
] as const;

/**
 * Le champ de saisie ATQL avec auto-complétion : la liste des suggestions se pose sous le champ (`role="listbox"`,
 * `aria-activedescendant` sur le champ) ; `↓`/`↑` parcourent, `Entrée` ou `Tab` insèrent, `Échap` ferme. L'insertion remplace
 * le mot partiel à la position du curseur (`atqlSuggestions` donne la plage). Le nombre de suggestions est annoncé
 * (région `status`). `Entrée` sans liste ouverte soumet la recherche.
 */
export function AtqlInput({
  value,
  onChange,
  onSubmit,
  scope,
  t,
  invalid,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  /** Périmètre de l'auto-complétion (projets, trackers, champs du projet) ; `null` : champs natifs seuls. */
  scope: SearchScope | null;
  t: SearchDict;
  invalid: string | null;
}) {
  const listId = 'ath-recherche-atql-list';
  const cursorRef = useRef(value.length);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const atqlScope = useMemo<AtqlScope>(
    () => ({
      fields: [
        ...BUILTIN_FIELDS.map((key) => ({ key, label: t.atql.fields[key] ?? key })),
        ...(scope?.fields ?? []),
      ],
      projects: scope?.projects ?? [],
      trackers: scope?.trackers ?? [],
      statuses: scope?.statuses ?? [],
      functions: Object.entries(t.atql.functions).map(([name, f]) => ({
        name,
        insert: f.insert,
        detail: f.detail,
      })),
      valueFunctions: Object.entries(t.atql.valueFunctions).map(([name, f]) => ({
        name,
        insert: f.insert,
        detail: f.detail,
      })),
      keywords: [...t.atql.keywords],
      operators: Object.values(t.atql.operators),
    }),
    [scope, t],
  );

  const list = useMemo(
    () => atqlSuggestions(value, cursorRef.current, atqlScope),
    [value, atqlScope],
  );
  const items = open ? list.items : [];
  const activeId =
    items.length > 0 ? `${listId}-${items[Math.min(active, items.length - 1)]!.id}` : undefined;

  const accept = (item: AtqlSuggestion) => {
    const [start, end] = list.range;
    const next = value.slice(0, start) + item.insert + value.slice(end);
    cursorRef.current = start + item.insert.length;
    onChange(next);
    setActive(0);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    cursorRef.current = event.currentTarget.selectionStart ?? value.length;
    if (items.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive((a) => (a + 1) % items.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((a) => (a - 1 + items.length) % items.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        accept(items[Math.min(active, items.length - 1)]!);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      setOpen(false);
      onSubmit();
    }
  };

  return (
    <div className="ath-recherche__field">
      <TextField
        label={t.input.atqlLabel}
        mono
        value={value}
        isInvalid={invalid !== null}
        placeholder={t.input.atqlPlaceholder}
        hint={t.input.atqlHint}
        onChange={(next) => {
          cursorRef.current = next.length;
          setActive(0);
          setOpen(true);
          onChange(next);
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => {
          cursorRef.current = (event.target as HTMLInputElement).selectionStart ?? value.length;
          setOpen(true);
        }}
        onClick={(event) => {
          cursorRef.current = (event.target as HTMLInputElement).selectionStart ?? value.length;
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-autocomplete="list"
        {...(open
          ? {
              'aria-haspopup': 'listbox' as const,
              'aria-expanded': true,
              ...(items.length > 0
                ? {
                    'aria-controls': listId,
                    ...(activeId !== undefined ? { 'aria-activedescendant': activeId } : {}),
                  }
                : {}),
            }
          : {})}
      />
      <span role="status" className="ath-visually-hidden">
        {open ? (items.length > 0 ? t.input.suggestions(items.length) : t.input.noSuggestion) : ''}
      </span>
      {open && items.length > 0 ? (
        <div className="ath-recherche__suggest">
          <ul role="listbox" id={listId} aria-label={t.input.atqlLabel}>
            {items.map((item, i) => (
              <li
                key={item.id}
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={i === Math.min(active, items.length - 1)}
                aria-label={t.input.applySuggestion(item.label)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  accept(item);
                }}
                onMouseEnter={() => setActive(i)}
              >
                <span className="ath-recherche__suggest-label">{item.label}</span>
                {item.detail ? (
                  <span className="ath-recherche__suggest-detail">{item.detail}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
