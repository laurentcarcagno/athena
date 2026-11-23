import type { ReactNode } from 'react';
import {
  Checkbox as AriaCheckbox,
  FieldError,
  Label,
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
  Switch as AriaSwitch,
  type CheckboxProps as AriaCheckboxProps,
  type RadioGroupProps as AriaRadioGroupProps,
  type RadioProps as AriaRadioProps,
  type SwitchProps as AriaSwitchProps,
} from 'react-aria-components';
import { cx } from './cx';
import { Icon } from './icons/Icon';

/** Sans libellé visible (case d'une ligne de tableau), `aria-label` est obligatoire. */
type Labelled = { children: ReactNode } | { 'aria-label': string; children?: ReactNode };

export type CheckboxProps = Omit<AriaCheckboxProps, 'className' | 'style' | 'children'> &
  Labelled & { className?: string };

/**
 * Case à cocher. `Espace` la bascule. L'état indéterminé (`isIndeterminate`) est annoncé « partiellement coché » : la sélection
 * partielle d'un tableau l'emploie. La cible est le libellé entier, de 44 px de haut au doigt.
 */
export function Checkbox({ children, className, ...props }: CheckboxProps) {
  return (
    <AriaCheckbox {...props} className={cx('ath-choice', className)}>
      {({ isSelected, isIndeterminate }) => (
        <>
          <span className="ath-choice__box ath-choice__box--check" aria-hidden="true">
            {isIndeterminate ? (
              <Icon name="minus" size="sm" />
            ) : isSelected ? (
              <Icon name="check" size="sm" />
            ) : null}
          </span>
          {children ? <span className="ath-choice__label">{children}</span> : null}
        </>
      )}
    </AriaCheckbox>
  );
}

export type RadioGroupProps = Omit<AriaRadioGroupProps, 'className' | 'style' | 'children'> & {
  label: string;
  errorMessage?: string;
  children: ReactNode;
  className?: string;
};

/** Groupe de boutons radio : un seul choix, les flèches déplacent le choix, `Tab` entre et sort du groupe. */
export function RadioGroup({
  label,
  errorMessage,
  children,
  className,
  isInvalid,
  ...props
}: RadioGroupProps) {
  const invalid = isInvalid ?? (errorMessage !== undefined ? true : undefined);
  return (
    <AriaRadioGroup
      {...props}
      {...(invalid !== undefined ? { isInvalid: invalid } : {})}
      className={cx('ath-radio-group', className)}
    >
      <Label className="ath-field__label">{label}</Label>
      <div className="ath-radio-group__items">{children}</div>
      <FieldError className="ath-field__error">{errorMessage}</FieldError>
    </AriaRadioGroup>
  );
}

export type RadioProps = Omit<AriaRadioProps, 'className' | 'style' | 'children'> & {
  children: ReactNode;
  className?: string;
};

export function Radio({ children, className, ...props }: RadioProps) {
  return (
    <AriaRadio {...props} className={cx('ath-choice', className)}>
      <span className="ath-choice__box ath-choice__box--radio" aria-hidden="true" />
      <span className="ath-choice__label">{children}</span>
    </AriaRadio>
  );
}

export type SwitchProps = Omit<AriaSwitchProps, 'className' | 'style' | 'children'> &
  Labelled & { className?: string };

/** Interrupteur : un réglage qui s'applique tout de suite (`role="switch"`). Pour un choix qu'on valide ensuite, une case. */
export function Switch({ children, className, ...props }: SwitchProps) {
  return (
    <AriaSwitch {...props} className={cx('ath-switch', className)}>
      <span className="ath-switch__track" aria-hidden="true">
        <span className="ath-switch__thumb" />
      </span>
      {children ? <span className="ath-choice__label">{children}</span> : null}
    </AriaSwitch>
  );
}
