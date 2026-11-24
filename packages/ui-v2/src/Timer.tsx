import { useEffect, useId, useReducer } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cx } from './cx';
import { Icon } from './icons/Icon';
import {
  elapsedAt,
  formatElapsed,
  isRunning,
  msToNextSecond,
  splitElapsed,
  toggleTimer,
  type ElapsedParts,
  type TimerState,
} from './timer-model';

export interface TimerMessages {
  /** Nom du bouton quand le chronomètre tourne : il dit l'état et l'action (« Chronomètre en cours sur SAT1-TSK-0108, mettre en pause »). */
  running: (ticketKey: string) => string;
  /** Nom du bouton en pause (« Chronomètre en pause sur SAT1-TSK-0108, reprendre »). */
  paused: (ticketKey: string) => string;
  /** Durée écrite en toutes lettres pour le lecteur d'écran (« 1 heure, 24 minutes et 10 secondes »). */
  spoken: (parts: ElapsedParts) => string;
}

export interface TimerProps {
  /** Clé du ticket chronométré, en chasse fixe dans la pilule. */
  ticketKey: string;
  state: TimerState;
  /** Reçoit le nouvel état à chaque pause ou reprise. L'appelant le conserve : le composant n'a aucun état propre. */
  onChange: (next: TimerState) => void;
  messages: TimerMessages;
  /** Horloge, en millisecondes depuis l'époque. Défaut : `Date.now`. Sert aux tests et aux pages de démonstration. */
  now?: () => number;
  className?: string;
}

/**
 * Chronomètre de la barre haute : une pilule qui montre le ticket chronométré et la durée, et dont un appui met en pause ou
 * reprend. En cours, elle est verte avec un point plein et le pictogramme de pause ; en pause, elle est neutre avec un point creux
 * et le pictogramme de reprise : la couleur ne porte jamais seule l'état, le nom du bouton le dit aussi.
 *
 * Elle n'a pas d'état propre (`state` et `onChange` viennent de l'appelant, qui peut le conserver ailleurs) et ne lit la durée qu'à
 * l'horloge : elle se redessine à chaque seconde entière tant qu'elle tourne, jamais quand elle est en pause.
 *
 * Accessibilité : le nom du bouton est fixe (`messages.running` ou `paused`) et ne change qu'à la pause ou à la reprise ; la durée
 * ne figure pas dans le nom, elle est lue à la demande par `aria-describedby`, sans région `live` (annoncer chaque seconde rendrait
 * la page inutilisable). Le texte visible commence par la clé du ticket, qui figure dans le nom (WCAG 2.5.3).
 */
export function Timer({
  ticketKey,
  state,
  onChange,
  messages,
  now = Date.now,
  className,
}: TimerProps) {
  const running = isRunning(state);
  useTick(state, now);
  const elapsed = elapsedAt(state, now());
  const spokenId = useId();
  return (
    <AriaButton
      className={cx('ath-timer', !running && 'ath-timer--paused', className)}
      aria-label={running ? messages.running(ticketKey) : messages.paused(ticketKey)}
      aria-describedby={spokenId}
      onPress={() => onChange(toggleTimer(state, now()))}
    >
      <span className="ath-timer__dot" aria-hidden="true" />
      <span className="ath-timer__key" aria-hidden="true">
        {ticketKey}
      </span>
      <span className="ath-timer__time" aria-hidden="true">
        {formatElapsed(elapsed)}
      </span>
      <Icon name={running ? 'pause' : 'play'} size="sm" className="ath-timer__icon" />
      <span id={spokenId} className="ath-visually-hidden">
        {messages.spoken(splitElapsed(elapsed))}
      </span>
    </AriaButton>
  );
}

/**
 * Redessine le composant à chaque changement de seconde de la durée, tant que le chronomètre tourne. Chaque minuterie vise le
 * prochain passage de seconde (`msToNextSecond`) au lieu de battre à intervalle fixe : l'affichage ne dérive pas.
 */
function useTick(state: TimerState, now: () => number): void {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const running = isRunning(state);
  useEffect(() => {
    if (!running) return undefined;
    let id: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      id = setTimeout(
        () => {
          redraw();
          schedule();
        },
        msToNextSecond(state, now()),
      );
    };
    schedule();
    return () => clearTimeout(id);
    // `now` est stable pour un appelant (horloge) : seul un changement d'état relance la minuterie.
  }, [running, state.startedAt, state.elapsedMs]);
}
