import { useMemo, useRef, useState } from 'react';
import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DatePicker as AriaDatePicker,
  DateSegment,
  Dialog,
  Group,
  Heading,
  I18nProvider,
  Popover,
  type DatePickerProps as AriaDatePickerProps,
} from 'react-aria-components';
import { getLocalTimeZone, isToday, type DateValue } from '@internationalized/date';
import { cx } from './cx';
import {
  createIsWorkingDay,
  dateErrorMessage,
  firstDayOf,
  parseIso,
  toIso,
  type WorkingCalendar,
} from './date-model';
import { keepOpenForTrigger, useDismissOnOutsidePress, useTriggerToggle } from './dismiss';
import { FieldChrome, invalidOf, type FieldTextProps } from './FieldChrome';
import { Icon } from './icons/Icon';

/** Messages de validation, dans la langue du champ : React Aria n'écrit les siens qu'en anglais. */
export interface DatePickerMessages {
  /** Date non ouvrée saisie (« Ce jour n'est pas ouvré. Choisissez un jour ouvré. »). */
  unavailable: string;
  /** Date avant `min`. */
  beforeMin: string;
  /** Date après `max`. */
  afterMax: string;
}

export type DatePickerProps = FieldTextProps &
  Pick<
    AriaDatePickerProps<DateValue>,
    'isDisabled' | 'isReadOnly' | 'isRequired' | 'isInvalid' | 'name' | 'autoFocus'
  > & {
    messages: DatePickerMessages;
    /** Date choisie, `AAAA-MM-JJ` (la forme de l'API) ; `null` : aucune. Sans `value`, le composant garde son état. */
    value?: string | null;
    defaultValue?: string | null;
    /** Reçoit `AAAA-MM-JJ`, ou `null` quand la date est effacée. Une saisie incomplète n'appelle rien. */
    onChange?: (value: string | null) => void;
    /** Bornes incluses, `AAAA-MM-JJ`. Un jour hors des bornes est grisé et ne se choisit pas. */
    min?: string;
    max?: string;
    /**
     * Calendrier ouvré de l'organisation. Un jour non ouvré (week-end, jour férié, absence) est barré, ne se choisit pas au
     * calendrier et rend la saisie invalide. Sans lui, tous les jours sont permis.
     */
    workingCalendar?: WorkingCalendar;
    /** Langue du champ, du calendrier et des messages (BCP 47 : `fr-FR`, `en-GB`). Défaut : celle du navigateur. */
    locale?: string;
    /** Calendrier ouvert à l'affichage (galerie, captures). Sans effet une fois monté ; `isOpen` le contrôle. */
    defaultOpen?: boolean;
    isOpen?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
    className?: string;
  };

/**
 * Sélecteur de dates : un champ à segments (jour, mois, année, dans l'ordre de la langue) et un calendrier. On saisit au clavier
 * ou on choisit au calendrier ; les flèches parcourent les jours, `PageHaut` et `PageBas` les mois (avec `Maj`, les années),
 * `Début` et `Fin` la semaine, `Échap` ferme et rend le focus au bouton.
 *
 * Localisé par React Aria (`@internationalized/date`) : ordre des segments, noms des mois et des jours, premier jour de la
 * semaine et noms accessibles viennent de `locale`. Seuls les messages de validation (React Aria les écrit en anglais) sont fournis
 * par l'appelant (`messages`) : le paquet n'embarque aucun texte de langue.
 *
 * Jours ouvrés : `workingCalendar` marque les jours non ouvrés comme indisponibles. Ils restent affichés (le mois garde sa
 * forme) mais barrés, pas seulement atténués : la couleur ne porte jamais seule l'information. Le lecteur d'écran les reçoit en
 * `aria-disabled`. Une date non ouvrée saisie au clavier est signalée invalide, en direct, avec `messages.unavailable`.
 * Le bouton du calendrier est une bascule : un appui sur un calendrier ouvert le referme (`useTriggerToggle`, React Aria ne fait
 * qu'ouvrir). `Échap`, le choix d'un jour et un appui hors du champ le ferment aussi.
 *
 * Le calendrier est un popover non modal, comme la liste du `Select` : un popover modal appelle `usePreventScroll`, qui injecte sur
 * iOS une balise `<style>` refusée par la CSP de production (voir `csp.ts`). L'appui à l'extérieur est écouté par le composant
 * (`useDismissOnOutsidePress`).
 */
export function DatePicker({
  label,
  hideLabel,
  hint,
  errorMessage,
  value,
  defaultValue,
  onChange,
  min,
  max,
  workingCalendar,
  locale,
  messages,
  isOpen,
  defaultOpen = false,
  onOpenChange,
  isInvalid,
  className,
  ...props
}: DatePickerProps) {
  const invalid = invalidOf(isInvalid, errorMessage);
  const [inner, setInner] = useState(defaultOpen);
  const open = isOpen ?? inner;
  const groupRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLElement>(null);
  const change = (next: boolean) => {
    setInner(next);
    onOpenChange?.(next);
  };
  useDismissOnOutsidePress(open, () => change(false), [groupRef, popoverRef]);
  // Un appui sur le bouton d'un calendrier ouvert le referme (React Aria ne fait qu'ouvrir) : voir `useTriggerToggle`.
  const mayChange = useTriggerToggle(buttonRef, open, change);

  const isUnavailable = useMemo(() => {
    if (!workingCalendar) return undefined;
    const working = createIsWorkingDay(workingCalendar);
    return (date: DateValue) => !working(date);
  }, [workingCalendar]);
  const minValue = parseIso(min);
  const maxValue = parseIso(max);
  const picker = (
    <AriaDatePicker<DateValue>
      {...props}
      isOpen={open}
      onOpenChange={(next) => {
        if (mayChange(next)) change(next);
      }}
      // La validation suit la saisie : un jour non ouvré ou hors des bornes est signalé tout de suite, pas à la perte du focus.
      validationBehavior="aria"
      {...(value !== undefined ? { value: parseIso(value) } : {})}
      {...(defaultValue !== undefined ? { defaultValue: parseIso(defaultValue) } : {})}
      onChange={(next) => onChange?.(toIso(next))}
      {...(minValue ? { minValue } : {})}
      {...(maxValue ? { maxValue } : {})}
      {...(isUnavailable ? { isDateUnavailable: isUnavailable } : {})}
      {...(invalid !== undefined ? { isInvalid: invalid } : {})}
      className={cx('ath-field', className)}
    >
      <FieldChrome
        label={label}
        {...(hideLabel ? { hideLabel } : {})}
        {...(hint ? { hint } : {})}
        {...(errorMessage ? { errorMessage } : {})}
        errorContent={(validation) =>
          dateErrorMessage(validation.validationDetails, validation.validationErrors, messages)
        }
      >
        <Group ref={groupRef} className="ath-input ath-datefield">
          <DateInput className="ath-datefield__input">
            {(segment) => <DateSegment segment={segment} className="ath-datefield__segment" />}
          </DateInput>
          {/* Le nom accessible du bouton (« Calendrier ») vient de React Aria, dans la langue du champ. */}
          <AriaButton
            ref={buttonRef}
            className="ath-btn ath-btn--ghost ath-btn--icon ath-btn--sm ath-datefield__trigger"
          >
            <Icon name="calendar" />
          </AriaButton>
        </Group>
      </FieldChrome>
      <Popover
        ref={popoverRef}
        className="ath-popover ath-popover--panel ath-popover--calendar"
        isNonModal
        placement="bottom start"
        {...keepOpenForTrigger(groupRef)}
      >
        <Dialog className="ath-popover__panel">
          <Calendar
            className="ath-calendar"
            {...(firstDayOf(workingCalendar)
              ? { firstDayOfWeek: firstDayOf(workingCalendar)! }
              : {})}
          >
            <div className="ath-calendar__header">
              <AriaButton
                slot="previous"
                className="ath-btn ath-btn--ghost ath-btn--icon ath-btn--sm"
              >
                <Icon name="chevron-left" />
              </AriaButton>
              <Heading className="ath-calendar__title" />
              <AriaButton slot="next" className="ath-btn ath-btn--ghost ath-btn--icon ath-btn--sm">
                <Icon name="chevron-right" />
              </AriaButton>
            </div>
            <CalendarGrid className="ath-calendar__grid" weekdayStyle="short">
              <CalendarGridHeader>
                {(day) => (
                  <CalendarHeaderCell className="ath-calendar__weekday">{day}</CalendarHeaderCell>
                )}
              </CalendarGridHeader>
              <CalendarGridBody>
                {(date) => (
                  <CalendarCell
                    date={date}
                    className={cx(
                      'ath-calendar__cell',
                      isToday(date, getLocalTimeZone()) && 'ath-calendar__cell--today',
                    )}
                  />
                )}
              </CalendarGridBody>
            </CalendarGrid>
          </Calendar>
        </Dialog>
      </Popover>
    </AriaDatePicker>
  );
  return locale ? <I18nProvider locale={locale}>{picker}</I18nProvider> : picker;
}
