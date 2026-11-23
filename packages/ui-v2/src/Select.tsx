import { useEffect, useRef, useState } from 'react';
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
  | 'isOpen'
  | 'defaultOpen'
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
 *
 * La liste est un `Popover` non modal : un popover modal appelle `usePreventScroll`, qui injecte sur iOS une balise `<style>`
 * refusée par la CSP de production (voir `csp.ts`). Conséquences :
 * - la page n'est pas masquée aux lecteurs d'écran pendant que la liste est ouverte ;
 * - la liste se ferme à `Échap`, au choix d'une option et quand le focus quitte la liste vers un autre élément, mais pas
 *   d'elle-même à un appui sur une zone non focalisable : le composant écoute `pointerdown` sur le document, en capture, et
 *   ferme la liste pour tout appui hors du bouton et de la liste ;
 * - ce `pointerdown` est aussi celui qui commence un geste de défilement au doigt : poser le doigt sur la page pour la faire
 *   défiler ferme la liste (le défilement d'un parent la ferme aussi). C'est voulu : une liste ouverte ne suit pas la page.
 * Les tests de `TextField.test.tsx` couvrent ces fermetures et l'absence de `<style>` sur iOS.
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
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLElement>(null);
  // Un popover non modal ne se ferme pas à l'appui sur une zone non focalisable de la page (la perte du focus n'a pas de cible) :
  // on ferme la liste à tout appui hors du bouton et de la liste. `pointerdown` est écouté en capture, avant les autres gestionnaires.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);
  return (
    <AriaSelect
      {...props}
      isOpen={open}
      onOpenChange={(next) => {
        setOpen(next);
        props.onOpenChange?.(next);
      }}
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
        <AriaButton ref={buttonRef} className="ath-input ath-select__button">
          <SelectValue className="ath-select__value" />
          <Icon name="chevron-down" className="ath-select__chevron" />
        </AriaButton>
      </FieldChrome>
      <Popover ref={popoverRef} className="ath-popover" isNonModal>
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
