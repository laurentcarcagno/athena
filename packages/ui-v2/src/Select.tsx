import {
  Button as AriaButton,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  type Key,
  type SelectProps as AriaSelectProps,
} from 'react-aria-components';
import { cx } from './cx';
import { FieldChrome, invalidOf, type FieldTextProps } from './FieldChrome';
import { Icon } from './icons/Icon';

export interface SelectOption {
  id: string;
  label: string;
  /** Langue du libellé quand elle diffère de celle de la page (WCAG 3.1.2) : un nom de langue s'écrit dans sa langue. */
  lang?: string;
  isDisabled?: boolean;
}

export type SelectProps = Omit<
  AriaSelectProps<SelectOption>,
  | 'className'
  | 'style'
  | 'children'
  | 'items'
  | 'selectedKey'
  | 'defaultSelectedKey'
  | 'onSelectionChange'
  | 'placeholder'
  | 'value'
  | 'defaultValue'
  | 'onChange'
> &
  FieldTextProps & {
    options: readonly SelectOption[];
    /** Texte tant que rien n'est choisi. */
    placeholder?: string;
    value?: string | null;
    defaultValue?: string | null;
    onChange?: (id: string) => void;
    className?: string;
  };

/**
 * Sélecteur à choix unique. Le bouton ouvre une liste : `Entrée`, `Espace` ou `↓` l'ouvrent, les flèches et la frappe d'une
 * lettre déplacent le choix, `Entrée` le valide, `Échap` ferme et rend le focus au bouton. Le choix se lit au bouton et
 * s'envoie dans le formulaire par `name`.
 */
export function Select({
  label,
  hideLabel,
  hint,
  errorMessage,
  options,
  placeholder,
  value,
  defaultValue,
  onChange,
  className,
  isInvalid,
  ...props
}: SelectProps) {
  const invalid = invalidOf(isInvalid, errorMessage);
  return (
    <AriaSelect
      {...props}
      {...(placeholder ? { placeholder } : {})}
      {...(value !== undefined ? { selectedKey: value } : {})}
      {...(defaultValue !== undefined ? { defaultSelectedKey: defaultValue } : {})}
      onSelectionChange={(key: Key | null) => {
        if (key !== null) onChange?.(String(key));
      }}
      {...(invalid !== undefined ? { isInvalid: invalid } : {})}
      className={cx('ath-field', className)}
    >
      <FieldChrome
        label={label}
        {...(hideLabel ? { hideLabel } : {})}
        {...(hint ? { hint } : {})}
        {...(errorMessage ? { errorMessage } : {})}
      >
        <AriaButton className="ath-input ath-select__button">
          <SelectValue className="ath-select__value" />
          <Icon name="chevron-down" className="ath-select__chevron" />
        </AriaButton>
      </FieldChrome>
      <Popover className="ath-popover">
        <ListBox className="ath-listbox" items={options}>
          {(o) => (
            <ListBoxItem
              id={o.id}
              textValue={o.label}
              className="ath-listbox__option"
              {...(o.isDisabled ? { isDisabled: true } : {})}
            >
              <span {...(o.lang ? { lang: o.lang } : {})}>{o.label}</span>
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
