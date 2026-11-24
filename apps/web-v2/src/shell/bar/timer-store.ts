import { useSyncExternalStore } from 'react';
import { startTimer, type TimerState } from '@athena/ui-v2';

/**
 * Le chronomètre de la personne : un seul à la fois, gardé dans le navigateur (`localStorage`) sous le nom de la personne. Ce n'est
 * pas une donnée du compte : l'API n'a ni chronomètre ni état de travail en cours, seulement `Worklog_add` (temps passé, en minutes
 * entières). Le chronomètre vit donc dans le navigateur jusqu'à « Terminer », qui enregistre le temps (`StopTimerDialog`).
 *
 * L'état est celui du composant `Timer` (`elapsedMs` et `startedAt`) : la durée se recalcule à la lecture, un onglet en arrière-plan ne
 * dérive pas. Les autres onglets du même navigateur suivent par l'événement `storage`. Tout accès au stockage peut échouer (fenêtre
 * privée, stockage bloqué) : alors il n'y a pas de chronomètre, rien ne casse.
 *
 * Qui démarre un chronomètre : la fiche du ticket (`startTracking`), dans un lot suivant ; la barre n'en crée jamais.
 */

export interface TimerTarget {
  /** Clé du projet du ticket chronométré. */
  project: string;
  /** Clé du ticket (`SAT1-TSK-0108`). */
  ticket: string;
}

export interface StoredTimer extends TimerTarget {
  state: TimerState;
  /** Jour où le chronomètre a démarré, `AAAA-MM-JJ` (heure locale) : le jour proposé à l'enregistrement. */
  day: string;
}

export const TIMER_PREFIX = 'athena.v2.timer.';
export const timerKey = (user: string): string => `${TIMER_PREFIX}${encodeURIComponent(user)}`;

/** Jour local d'un instant, `AAAA-MM-JJ`. */
export function localDay(at: number): string {
  const date = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const isNonNegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Lit un chronomètre enregistré ; une valeur qui n'a pas la bonne forme n'est pas un chronomètre. */
export function parseTimer(raw: string | null): StoredTimer | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    if (!value || typeof value !== 'object') return null;
    const { project, ticket, day, elapsedMs, startedAt } = value;
    if (typeof project !== 'string' || project === '') return null;
    if (typeof ticket !== 'string' || ticket === '') return null;
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    if (!isNonNegative(elapsedMs)) return null;
    if (startedAt !== null && !isNonNegative(startedAt)) return null;
    return { project, ticket, day, state: { elapsedMs, startedAt: startedAt as number | null } };
  } catch {
    return null;
  }
}

const storageOf = (): Storage | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

const listeners = new Set<() => void>();
const notifyAll = () => {
  for (const listener of [...listeners]) listener();
};

export function readTimer(
  user: string,
  storage: Pick<Storage, 'getItem'> | undefined = storageOf(),
): StoredTimer | null {
  try {
    return parseTimer(storage?.getItem(timerKey(user)) ?? null);
  } catch {
    return null;
  }
}

export function writeTimer(
  user: string,
  timer: StoredTimer | null,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = storageOf(),
): void {
  try {
    if (timer)
      storage?.setItem(
        timerKey(user),
        JSON.stringify({
          project: timer.project,
          ticket: timer.ticket,
          day: timer.day,
          elapsedMs: timer.state.elapsedMs,
          startedAt: timer.state.startedAt,
        }),
      );
    else storage?.removeItem(timerKey(user));
  } catch {
    // Stockage plein ou bloqué : le chronomètre ne survit pas au rechargement, rien d'autre.
  }
  notifyAll();
}

export type StartResult =
  | { started: true; timer: StoredTimer }
  /** Un autre chronomètre existe déjà : l'appelant demande s'il faut le terminer d'abord, il n'est jamais écrasé en silence. */
  | { started: false; current: StoredTimer };

/**
 * Démarre le chronomètre d'un ticket. S'il y en a déjà un sur ce ticket, il tourne (reprise) ; sur un autre ticket, rien ne change et
 * l'appelant reçoit le chronomètre en cours : deux chronomètres ensemble donneraient du temps double.
 */
export function startTracking(
  user: string,
  target: TimerTarget,
  now: number = Date.now(),
): StartResult {
  const current = readTimer(user);
  if (current) {
    if (current.project !== target.project || current.ticket !== target.ticket)
      return { started: false, current };
    if (current.state.startedAt !== null) return { started: true, timer: current };
    const resumed: StoredTimer = {
      ...current,
      state: { elapsedMs: current.state.elapsedMs, startedAt: now },
    };
    writeTimer(user, resumed);
    return { started: true, timer: resumed };
  }
  const timer: StoredTimer = { ...target, day: localDay(now), state: startTimer(now) };
  writeTimer(user, timer);
  return { started: true, timer };
}

export const changeTimer = (user: string, state: TimerState): void => {
  const current = readTimer(user);
  if (current) writeTimer(user, { ...current, state });
};

export const clearTimer = (user: string): void => writeTimer(user, null);

let cache: { key: string; raw: string | null; value: StoredTimer | null } | null = null;

/** Le chronomètre lu dans le stockage ; la même valeur tant que le texte enregistré ne change pas (condition de `useSyncExternalStore`). */
function snapshot(user: string): StoredTimer | null {
  const key = timerKey(user);
  let raw: string | null = null;
  try {
    raw = storageOf()?.getItem(key) ?? null;
  } catch {
    raw = null;
  }
  if (cache && cache.key === key && cache.raw === raw) return cache.value;
  cache = { key, raw, value: parseTimer(raw) };
  return cache.value;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Un autre onglet écrit : l'événement `storage` n'arrive que dans les autres fenêtres du même navigateur.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(TIMER_PREFIX)) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Le chronomètre de la personne (`user` : son nom de connexion), ou `null`. Il suit les autres onglets. */
export function useStoredTimer(user: string): StoredTimer | null {
  return useSyncExternalStore(
    subscribe,
    () => (user ? snapshot(user) : null),
    () => null,
  );
}
