import {
  Input,
  TextArea as AriaTextArea,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';
import { cx } from './cx';
import { FieldChrome, invalidOf, type FieldTextProps } from './FieldChrome';

type Shared = Omit<AriaTextFieldProps, 'className' | 'style' | 'children'> &
  FieldTextProps & {
    placeholder?: string;
    /** Police à chasse fixe, pour une clé, une durée, une valeur de filtre. */
    mono?: boolean;
    className?: string;
  };

export type TextFieldProps = Shared;

/**
 * Champ texte sur une ligne. Le libellé est lié au champ, l'aide et l'erreur le décrivent (`aria-describedby`). `type` suit
 * les types HTML (`text`, `search`, `email`, `url`, `tel`, `password`).
 */
export function TextField({
  label,
  hideLabel,
  hint,
  errorMessage,
  placeholder,
  mono,
  className,
  isInvalid,
  ...props
}: TextFieldProps) {
  const invalid = invalidOf(isInvalid, errorMessage);
  return (
    <AriaTextField
      {...props}
      {...(invalid !== undefined ? { isInvalid: invalid } : {})}
      className={cx('ath-field', className)}
    >
      <FieldChrome
        label={label}
        {...(hideLabel ? { hideLabel } : {})}
        {...(hint ? { hint } : {})}
        {...(errorMessage ? { errorMessage } : {})}
      >
        <Input
          className={cx('ath-input', mono && 'ath-input--mono')}
          {...(placeholder ? { placeholder } : {})}
        />
      </FieldChrome>
    </AriaTextField>
  );
}

export type TextAreaProps = Shared & {
  /** Lignes affichées avant tout redimensionnement. */
  rows?: number;
};

/** Zone de texte sur plusieurs lignes, redimensionnable en hauteur. */
export function TextArea({
  label,
  hideLabel,
  hint,
  errorMessage,
  placeholder,
  mono,
  rows,
  className,
  isInvalid,
  ...props
}: TextAreaProps) {
  const invalid = invalidOf(isInvalid, errorMessage);
  return (
    <AriaTextField
      {...props}
      {...(invalid !== undefined ? { isInvalid: invalid } : {})}
      className={cx('ath-field', className)}
    >
      <FieldChrome
        label={label}
        {...(hideLabel ? { hideLabel } : {})}
        {...(hint ? { hint } : {})}
        {...(errorMessage ? { errorMessage } : {})}
      >
        <AriaTextArea
          className={cx('ath-input ath-input--area', mono && 'ath-input--mono')}
          {...(rows ? { rows } : {})}
          {...(placeholder ? { placeholder } : {})}
        />
      </FieldChrome>
    </AriaTextField>
  );
}
