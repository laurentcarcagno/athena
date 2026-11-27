import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api, errorMessage, useTicketChanges, type Artifact } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { mergeLists, overlay, refusalsOf, sameValue } from './model';
import { useTicketLock, type TicketLock } from './use-ticket-lock';

/**
 * L'édition en place d'un ticket : chaque modification s'affiche tout de suite (optimiste), part au serveur toute seule
 * (`PATCH …/artifacts/:clé` avec la version lue), et le résultat est annoncé par l'état (`status`, `savedAt`).
 *
 * Un seul envoi à la fois : l'API refuse une version périmée (409), donc les modifications qui arrivent pendant un envoi attendent
 * sa réponse et partent ensemble avec la version qu'elle rend. Ce qui arrive ensuite :
 *  - **accepté** : la réponse devient la version du serveur ; une valeur retouchée pendant l'envoi reste en attente ;
 *  - **conflit (409)** : quelqu'un a modifié le ticket entre-temps. La saisie est **gardée** (rien n'est perdu ni écrasé), la version
 *    du serveur est lue, et la personne choisit : appliquer sa saisie sur la nouvelle version (`keepMine`) ou garder celle du serveur
 *    (`keepTheirs`) ;
 *  - **verrou d'une autre personne (423)** : la fiche passe en lecture seule (`lock`), la version du serveur est relue et les modifications en
 *    attente, qui ne peuvent plus partir, sont rendues à `onLockedOut` pour que la personne les copie (rien n'est perdu en silence) ;
 *  - **refus (4xx)** : la valeur revient à celle du serveur et le message du serveur est dit pour ce champ (`errors`) ;
 *  - **panne (réseau, 5xx)** : la saisie reste en attente, `failure` dit ce qui s'est passé, `retry` relance.
 * Une transition attend la fin de l'envoi en cours et part avec la version à jour.
 *
 * Les changements des autres (flux `ticket`) rafraîchissent le ticket quand rien n'est en attente ; sinon le conflit éventuel
 * sera constaté à l'envoi, avec la saisie gardée.
 */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

export interface Conflict {
  /** La version du serveur qui a pris l'avance ; `null` si elle n'a pas pu être lue. */
  latest: Artifact | null;
}

export type TransitionResult = { ok: true } | { ok: false; message: string };

interface State {
  server: Artifact;
  pending: Record<string, unknown>;
  errors: Record<string, string>;
  status: SaveStatus;
  savedAt: number | null;
  conflict: Conflict | null;
  failure: string | null;
  refusal: string | null;
}

export interface TicketEditor {
  /** Le ticket tel qu'il s'affiche : la version du serveur et, par-dessus, les modifications en attente. */
  artifact: Artifact;
  /** La version lue sur le serveur (celle des transitions et des conflits). */
  server: Artifact;
  pending: ReadonlySet<string>;
  errors: Readonly<Record<string, string>>;
  status: SaveStatus;
  savedAt: number | null;
  conflict: Conflict | null;
  failure: string | null;
  /** Un refus du serveur qui ne nomme aucun champ envoyé. */
  refusal: string | null;
  /** Modifie un champ ; `null` le retire. Ne fait rien si la valeur est celle du serveur. */
  edit: (key: string, value: unknown) => void;
  clearError: (key: string) => void;
  retry: () => void;
  /** Rien n'est en attente ni en cours d'envoi : le verrou peut être rendu sans rien perdre. */
  isIdle: () => boolean;
  /** Le verrou d'édition du ticket : pris à la première modification, rendu à la fermeture ; lecture seule quand une autre personne le tient. */
  lock: TicketLock;
  keepMine: () => Promise<void>;
  keepTheirs: () => Promise<void>;
  transition: (name: string) => Promise<TransitionResult>;
}

const enc = encodeURIComponent;
const MAX_TURNS = 20;

/** Un refus que réessayer ne changera pas : la requête est mauvaise (validation, droit), pas le réseau. */
const isRefusal = (error: unknown): error is ApiError =>
  error instanceof ApiError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 408 &&
  error.status !== 429;

export function useTicketEditor(
  project: string,
  initial: Artifact,
  /** Ouvre la fiche du ticket (adresse du contrat) : l'action du toast qui dit qu'une saisie n'a pas été enregistrée après la fermeture. */
  onOpen?: (href: string) => void,
  options: {
    /** La personne modifie ce ticket (sinon rien ne prend le verrou). */
    canEdit?: boolean;
    /** Des modifications en attente n'ont pas pu partir parce qu'une autre personne tient le verrou : leurs valeurs, à rendre à la personne. */
    onLockedOut?: (dropped: Record<string, unknown>) => void;
  } = {},
): TicketEditor {
  const t = useT().ticket.save;
  const base = `/v1/projects/${enc(project)}/artifacts/${enc(initial.key)}`;
  const [state, setState] = useState<State>({
    server: initial,
    pending: {},
    errors: {},
    status: 'idle',
    savedAt: null,
    conflict: null,
    failure: null,
    refusal: null,
  });
  const ref = useRef(state);
  const update = useCallback((patch: Partial<State> | ((s: State) => Partial<State>)) => {
    ref.current = {
      ...ref.current,
      ...(typeof patch === 'function' ? patch(ref.current) : patch),
    };
    setState(ref.current);
  }, []);
  const flight = useRef<Promise<void> | null>(null);
  const lock = useTicketLock(project, initial.key, {
    canEdit: options.canEdit ?? true,
    settle: () => flight.current,
  });
  const lockRef = useRef(lock);
  lockRef.current = lock;
  const lockedOut = useRef(options.onLockedOut);
  lockedOut.current = options.onLockedOut;

  // La fiche peut disparaître (tiroir fermé, autre ticket, autre écran) pendant un envoi : la boucle continue, et ce qu'elle ne peut
  // pas enregistrer (conflit, refus, panne) est dit par un toast qui mène au ticket, jamais en silence.
  const mounted = useRef(true);
  const openTicket = useRef(onOpen);
  openTicket.current = onOpen;
  const warned = useRef(false);
  const words = useRef(t);
  words.current = t;
  const warnLost = useCallback(() => {
    if (warned.current) return;
    warned.current = true;
    const open = openTicket.current;
    // Persistant : la personne est peut-être déjà ailleurs ; le toast reste jusqu'à ce qu'elle l'ait lu ou ait ouvert le ticket.
    notify(
      {
        message: words.current.lost(initial.key),
        ...(open
          ? {
              actionLabel: words.current.openTicket,
              onAction: () => open(`/p/${enc(project)}/a/${enc(initial.key)}`),
            }
          : {}),
      },
      { persistent: true },
    );
  }, [initial.key, project]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // un conflit ou une panne en cours au moment de partir ne serait plus vu de personne
      const s = ref.current;
      if (s.conflict !== null || s.failure !== null) warnLost();
    };
  }, [warnLost]);

  const readLatest = useCallback(async (): Promise<Artifact | null> => {
    try {
      const latest = await api<Artifact>('GET', base);
      return { ...latest, userNames: { ...ref.current.server.userNames, ...latest.userNames } };
    } catch {
      return null;
    }
  }, [base]);

  const send = useCallback(async (): Promise<void> => {
    const sent = ref.current.pending;
    update({ status: 'saving', failure: null, refusal: null });
    try {
      const next = await api<Artifact>('PATCH', base, {
        values: sent,
        version: ref.current.server.version,
      });
      update((s) => {
        // une valeur retouchée pendant l'envoi reste en attente ; les autres sont acquittées
        const rest = Object.fromEntries(
          Object.entries(s.pending).filter(([key, value]) => !(key in sent && value === sent[key])),
        );
        return {
          server: { ...next, userNames: { ...s.server.userNames, ...next.userNames } },
          pending: rest,
          status: 'saved',
          savedAt: Date.now(),
        };
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 423 && error.lock) {
        // Une autre personne tient le verrou : rien ne peut partir. Les modifications en attente sont rendues, la version du serveur relue.
        lockRef.current.noteRefused(error.lock);
        const dropped = ref.current.pending;
        update({ pending: {}, errors: {}, status: 'idle', failure: null, refusal: null });
        if (Object.keys(dropped).length > 0) lockedOut.current?.(dropped);
        const latest = await readLatest();
        if (latest && latest.version >= ref.current.server.version) update({ server: latest });
      } else if (error instanceof ApiError && error.status === 409) {
        const latest = await readLatest();
        update({ conflict: { latest }, status: 'idle' });
      } else if (isRefusal(error)) {
        // Chaque refus va au seul champ qu'il nomme ; ce qui ne nomme aucun champ envoyé est dit en haut (`refusal`).
        const { byField, general } = refusalsOf(error, Object.keys(sent));
        update((s) => ({
          // la valeur refusée revient à celle du serveur, sauf si elle a été retouchée depuis
          pending: Object.fromEntries(
            Object.entries(s.pending).filter(
              ([key, value]) => !(key in sent && value === sent[key]),
            ),
          ),
          errors: { ...s.errors, ...byField },
          refusal: general,
          status: 'failed',
        }));
      } else {
        update({ status: 'failed', failure: errorMessage(error) });
      }
      if (!mounted.current) warnLost();
    }
  }, [base, readLatest, update, warnLost]);

  /** Envoie ce qui est en attente, un envoi à la fois, tant qu'il y a de quoi envoyer et que rien ne bloque. */
  const flush = useCallback((): Promise<void> => {
    if (flight.current) return flight.current;
    const run = (async () => {
      // Garde-fou : une réponse qui n'acquitterait jamais ce qu'on lui envoie ne doit pas faire tourner la boucle sans fin.
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        if (
          Object.keys(ref.current.pending).length === 0 ||
          ref.current.conflict !== null ||
          ref.current.failure !== null
        )
          break;
        await send();
      }
    })().finally(() => {
      flight.current = null;
    });
    flight.current = run;
    return run;
  }, [send]);

  const edit = useCallback(
    (key: string, value: unknown) => {
      update((s) => {
        const pending = { ...s.pending };
        if (sameValue(value, s.server.values[key])) delete pending[key];
        else pending[key] = value;
        const errors = { ...s.errors };
        delete errors[key];
        return { pending, errors };
      });
      // Modifier prend le verrou (déjà tenu : rien ne part) ; le serveur refuse de toute façon l'écriture si une autre personne le tient.
      void lockRef.current.engage();
      void flush();
    },
    [flush, update],
  );

  const clearError = useCallback(
    (key: string) => {
      if (!(key in ref.current.errors)) return;
      update((s) => {
        const errors = { ...s.errors };
        delete errors[key];
        return { errors };
      });
    },
    [update],
  );

  const retry = useCallback(() => {
    update({ failure: null });
    void flush();
  }, [flush, update]);

  const keepMine = useCallback(async () => {
    const conflict = ref.current.conflict;
    if (!conflict) return;
    const latest = conflict.latest ?? (await readLatest());
    if (!latest) {
      update({ failure: '' });
      return;
    }
    // Une liste (choix multiple) se fusionne case par case avec celle du serveur : seules les cases touchées s'appliquent, une valeur
    // ajoutée entre-temps par l'autre personne reste. Les autres champs gardent la saisie telle quelle (c'est le sens du choix).
    const base = ref.current.server.values;
    const merged: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(ref.current.pending)) {
      const list = Array.isArray(value) || (value === null && Array.isArray(base[key]));
      merged[key] = list ? mergeLists(base[key], latest.values[key], value) : value;
      if (list && sameValue(merged[key], latest.values[key])) delete merged[key];
    }
    update({ server: latest, pending: merged, conflict: null, failure: null });
    await flush();
  }, [flush, readLatest, update]);

  const keepTheirs = useCallback(async () => {
    const conflict = ref.current.conflict;
    if (!conflict) return;
    const latest = conflict.latest ?? (await readLatest());
    if (!latest) {
      update({ failure: '' });
      return;
    }
    update({ server: latest, pending: {}, errors: {}, conflict: null, failure: null });
  }, [readLatest, update]);

  const refresh = useCallback(async () => {
    const s = ref.current;
    if (flight.current || s.conflict || Object.keys(s.pending).length > 0) return;
    const latest = await readLatest();
    if (!latest) return;
    // pendant la lecture, une saisie ou un envoi a pu commencer : le conflit sera constaté à l'envoi
    if (flight.current || Object.keys(ref.current.pending).length > 0) return;
    if (latest.version > ref.current.server.version) update({ server: latest });
  }, [readLatest, update]);

  useTicketChanges(project, (change) => {
    if (change.key === initial.key) void refresh();
  });

  // Une relecture du ticket par l'écran (« Réessayer », autre ticket du tiroir) remplace la version du serveur quand rien n'est en attente.
  useEffect(() => {
    if (
      initial.version > ref.current.server.version &&
      Object.keys(ref.current.pending).length === 0
    )
      update({ server: initial });
  }, [initial, update]);

  const transition = useCallback(
    async (name: string): Promise<TransitionResult> => {
      await flush();
      if (
        ref.current.conflict ||
        ref.current.failure !== null ||
        Object.keys(ref.current.pending).length > 0
      )
        return { ok: false, message: '' };
      try {
        const next = await api<Artifact>('POST', `${base}/transitions`, {
          name,
          version: ref.current.server.version,
        });
        update((s) => ({
          server: { ...next, userNames: { ...s.server.userNames, ...next.userNames } },
          savedAt: Date.now(),
        }));
        return { ok: true };
      } catch (error) {
        if (error instanceof ApiError && error.status === 423 && error.lock)
          lockRef.current.noteRefused(error.lock);
        if (error instanceof ApiError && error.status === 409) void refresh();
        return {
          ok: false,
          message: error instanceof ApiError ? error.readable : errorMessage(error),
        };
      }
    },
    [base, flush, refresh, update],
  );

  const isIdle = useCallback(
    () => flight.current === null && Object.keys(ref.current.pending).length === 0,
    [],
  );

  const artifact = useMemo(
    () => ({ ...state.server, values: overlay(state.server.values, state.pending) }),
    [state.server, state.pending],
  );
  const pending = useMemo(() => new Set(Object.keys(state.pending)), [state.pending]);

  return {
    artifact,
    server: state.server,
    pending,
    errors: state.errors,
    status: state.status,
    savedAt: state.savedAt,
    conflict: state.conflict,
    failure: state.failure,
    refusal: state.refusal,
    edit,
    clearError,
    retry,
    isIdle,
    lock,
    keepMine,
    keepTheirs,
    transition,
  };
}
