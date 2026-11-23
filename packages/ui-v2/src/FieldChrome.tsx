import type { ReactNode } from 'react';
import { FieldError, Label, Text } from 'react-aria-components';

export interface FieldTextProps {
  /** Libellé du champ. Toujours fourni : `hideLabel` le garde pour les lecteurs d'écran seulement. */
  label: string;
  hideLabel?: boolean;
  /** Aide sous le champ (format attendu, contrainte). */
  hint?: string;
  /** Message d'erreur : il passe le champ à `aria-invalid`. Dit ce qui ne va pas et comment le corriger. */
  errorMessage?: string;
}

/** Libellé, contrôle, aide et erreur d'un champ, dans l'ordre de lecture. Interne : `TextField`, `TextArea` et `Select` l'emploient. */
export function FieldChrome({
  label,
  hideLabel,
  hint,
  errorMessage,
  children,
}: FieldTextProps & { children: ReactNode }) {
  const labelNode = <Label className="ath-field__label">{label}</Label>;
  return (
    <>
      {hideLabel ? <div className="ath-visually-hidden">{labelNode}</div> : labelNode}
      {children}
      {hint ? (
        <Text slot="description" className="ath-field__hint">
          {hint}
        </Text>
      ) : null}
      <FieldError className="ath-field__error">{errorMessage}</FieldError>
    </>
  );
}

/** `errorMessage` rend le champ invalide, sauf si l'appelant décide autrement avec `isInvalid`. */
export const invalidOf = (
  isInvalid: boolean | undefined,
  errorMessage: string | undefined,
): boolean | undefined => isInvalid ?? (errorMessage !== undefined ? true : undefined);
