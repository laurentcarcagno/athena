/**
 * Chronomètre : modèle pur, sans rendu ni horloge propre. Tout calcul reçoit l'instant (`now`, en millisecondes depuis l'époque).
 *
 * L'état se réduit à deux nombres : la durée déjà cumulée avant le dernier départ, et l'instant de ce départ (`null` en pause). La
 * durée affichée se recalcule à chaque lecture depuis l'horloge : un onglet en arrière-plan, dont les minuteries sont ralenties,
 * ne dérive donc jamais, et l'état se sauvegarde et se restaure tel quel (deux nombres).
 */
export interface TimerState {
  /** Durée cumulée avant le dernier départ, en millisecondes. */
  elapsedMs: number;
  /** Instant du dernier départ ou de la dernière reprise ; `null` quand le chronomètre est en pause. */
  startedAt: number | null;
}

export const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

/** Nouveau chronomètre, démarré à `now`. */
export const startTimer = (now: number): TimerState => ({ elapsedMs: 0, startedAt: now });

export const isRunning = (state: TimerState): boolean => state.startedAt !== null;

/** Durée écoulée à l'instant `now`. Une horloge qui recule (réglage de l'heure) ne donne jamais de durée négative. */
export function elapsedAt(state: TimerState, now: number): number {
  const running = state.startedAt === null ? 0 : Math.max(0, now - state.startedAt);
  return Math.max(0, state.elapsedMs) + running;
}

/** Met en pause : la durée courante est cumulée. Sans effet si le chronomètre est déjà en pause. */
export function pauseTimer(state: TimerState, now: number): TimerState {
  return isRunning(state) ? { elapsedMs: elapsedAt(state, now), startedAt: null } : state;
}

/** Reprend à `now`. Sans effet si le chronomètre tourne déjà. */
export function resumeTimer(state: TimerState, now: number): TimerState {
  return isRunning(state) ? state : { elapsedMs: Math.max(0, state.elapsedMs), startedAt: now };
}

/** Pause si le chronomètre tourne, reprise sinon. */
export function toggleTimer(state: TimerState, now: number): TimerState {
  return isRunning(state) ? pauseTimer(state, now) : resumeTimer(state, now);
}

export interface ElapsedParts {
  hours: number;
  minutes: number;
  seconds: number;
}

/** Heures, minutes et secondes entières d'une durée (la seconde en cours n'est comptée qu'une fois terminée). */
export function splitElapsed(ms: number): ElapsedParts {
  const total = Math.floor(Math.max(0, ms) / MS_PER_SECOND);
  return {
    hours: Math.floor(total / (SECONDS_PER_MINUTE * MINUTES_PER_HOUR)),
    minutes: Math.floor(total / SECONDS_PER_MINUTE) % MINUTES_PER_HOUR,
    seconds: total % SECONDS_PER_MINUTE,
  };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** `h:mm:ss`, les heures sans zéro initial (`1:24:10`), comme la planche. Au-delà de 99 heures le nombre d'heures s'allonge. */
export function formatElapsed(ms: number): string {
  const { hours, minutes, seconds } = splitElapsed(ms);
  return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
}

/**
 * Délai avant que la durée affichée change : le temps restant jusqu'à la prochaine seconde entière de la durée. Une minuterie qui
 * se déclenche à ce moment-là affiche chaque seconde au bon instant, sans dérive cumulée ni rafraîchissement inutile.
 */
export function msToNextSecond(state: TimerState, now: number): number {
  const into = elapsedAt(state, now) % MS_PER_SECOND;
  return MS_PER_SECOND - into;
}
