import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  api,
  currentUser,
  errorMessage,
  useLockChanges,
  useStreamEvent,
  type LockChange,
  type LockInfo,
} from '@athena/web-core';

/**
 * Le verrou d'édition d'un ticket, côté fiche (L24c, D-39 côté serveur, D-40 côté v2). Le serveur tient le verrou ; la fiche le prend quand une
 * modification commence, le renouvelle tant qu'on édite, le rend quand elle se ferme, et se met en lecture seule quand une autre personne le tient.
 *
 * États : `free` (personne ne le tient, ou il n'est pas connu), `mine` (je le tiens), `other` (une autre personne le tient : fiche en lecture seule).
 *
 * Ce qui fait bouger l'état, et pourquoi il ne repose pas sur les événements seuls (leur curseur est un horodatage : un événement dont la
 * transaction se termine après un plus récent peut être manqué) :
 *  - la lecture à l'ouverture (`GET …/lock`) et après chaque reconnexion du flux (`resync`) ;
 *  - les événements `lock` du flux partagé ;
 *  - **chaque `PUT` de renouvellement** : sa réponse dit si je tiens encore le verrou (un `423` : on me l'a repris, même si l'événement s'est perdu) ;
 *  - **chaque `423` d'une écriture** de la fiche (`noteRefused`) ;
 *  - tant qu'une autre personne le tient, une relecture périodique (un événement `released` manqué ne laisse pas la fiche bloquée).
 *
 * Renouvellement et rendu : l'activité (`engage`, à chaque ouverture d'un champ, chaque frappe, chaque modification) est horodatée. Tant que la
 * dernière activité a moins de `LOCK_IDLE_MS`, un renouvellement part toutes les `LOCK_RENEW_MS` ; au-delà, le verrou est rendu. Il est rendu aussi à
 * la fermeture de la fiche (après la fin des envois en cours, pour ne pas laisser un autre le prendre entre deux) et à la fermeture de l'onglet
 * (`pagehide`, requête qui survit à la page).
 */
export type LockState =
  | { kind: 'free' }
  | { kind: 'mine'; since: number; expiresAt: number }
  | { kind: 'other'; holder: string; holderName: string; since: number; expiresAt: number };

/** Intervalle entre deux renouvellements tant que l'on édite (le serveur expire le verrou cinq minutes après le dernier). */
export const LOCK_RENEW_MS = 60_000;
/** Sans activité depuis ce délai (cinq minutes), le verrou est rendu. */
export const LOCK_IDLE_MS = 300_000;
/** Relecture du verrou tant qu'une autre personne le tient (rattrape un événement manqué). */
export const LOCK_RECHECK_MS = 30_000;
/** Pas du minuteur interne (les trois délais ci-dessus sont des multiples). */
export const LOCK_TICK_MS = 5_000;
/**
 * Délai entre une annulation sans modification (`Échap`, clic ailleurs) et le rendu du verrou : passer d'un champ à l'autre en annulant le
 * premier ne rend ni ne reprend rien (pas de `DELETE` puis `PUT`), et la bannière des autres sessions ne clignote pas. Une ouverture
 * de champ dans ce délai garde le verrou tel quel.
 */
export const LOCK_RELEASE_DELAY_MS = 3_000;

/** Qui a repris la main sur moi : la fiche le dit et rend les saisies qui n'ont pas pu partir. */
export interface LockLoss {
  holderName: string;
}

export interface TicketLock {
  state: LockState;
  /** Renseigné quand une autre personne m'a repris le verrou ; efface par `dismissLoss`. */
  loss: LockLoss | null;
  dismissLoss: () => void;
  /**
   * Une modification commence ou continue (champ ouvert, frappe, case, choix). Prend le verrou s'il est libre, sinon horodate l'activité.
   * Vaut `false` quand une autre personne le tient (la modification ne doit pas partir) ; `true` sinon, y compris quand la prise a échoué sur
   * une panne (le serveur contrôle chaque écriture : le verrou n'est pas le seul rempart).
   */
  engage: () => Promise<boolean>;
  /**
   * Programme le rendu du verrou (une modification annulée sans rien changer : `Échap`, clic ailleurs), après `LOCK_RELEASE_DELAY_MS`. Le rendu
   * est abandonné si une modification recommence dans ce délai (`engage`), et `stillIdle`, relu au moment de rendre, doit encore dire que rien
   * n'est ouvert ni en attente. Sans effet si je ne tiens pas le verrou, ou si cet onglet n'a rien modifié.
   */
  release: (stillIdle?: () => boolean) => void;
  /** Une écriture a reçu `423` : le verrou d'une autre personne. */
  noteRefused: (info: LockInfo) => void;
  /** Reprise forcée (chef du projet, administrateur). */
  takeover: () => Promise<{ ok: true } | { ok: false; message: string }>;
}

const ms = (iso: string | undefined, fallback: number): number => {
  const value = iso === undefined ? NaN : Date.parse(iso);
  return Number.isNaN(value) ? fallback : value;
};

const mineState = (since: string | undefined, expiresAt: string | undefined): LockState => ({
  kind: 'mine',
  since: ms(since, Date.now()),
  expiresAt: ms(expiresAt, Date.now()),
});

interface LockView {
  holder: string;
  holderName: string;
  since: string;
  expiresAt: string;
  mine: boolean;
}

const fromView = (view: LockView | null | undefined): LockState =>
  !view
    ? { kind: 'free' }
    : view.mine
      ? mineState(view.since, view.expiresAt)
      : {
          kind: 'other',
          holder: view.holder,
          holderName: view.holderName,
          since: ms(view.since, Date.now()),
          expiresAt: ms(view.expiresAt, Date.now()),
        };

const otherFrom = (info: {
  holder: string;
  holderName: string;
  since?: string | undefined;
  expiresAt?: string | undefined;
}): LockState => ({
  kind: 'other',
  holder: info.holder,
  holderName: info.holderName,
  since: ms(info.since, Date.now()),
  expiresAt: ms(info.expiresAt, Date.now()),
});

const enc = encodeURIComponent;

export function useTicketLock(
  project: string,
  ticketKey: string,
  options: {
    /** Faux : la personne ne modifie pas ce ticket (lecture seule de toute façon) : rien ne se prend ; le verrou d'autrui se lit tout de même. */
    canEdit: boolean;
    /** Les envois de la fiche encore en cours : le rendu à la fermeture les attend. */
    settle?: () => Promise<void> | null;
  },
): TicketLock {
  const base = `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}/lock`;
  const [state, setState] = useState<LockState>({ kind: 'free' });
  const [loss, setLoss] = useState<LockLoss | null>(null);
  const ref = useRef<LockState>(state);
  const live = useRef(true);
  const lastActivity = useRef(0);
  const lastRenewed = useRef(0);
  const lastChecked = useRef(0);
  const lastFailure = useRef(0);
  const acquiring = useRef<Promise<boolean> | null>(null);
  // Rendu différé (`release`) : le minuteur, et le nombre d'`engage` qu'il a vus (une ouverture de champ pendant l'attente l'abandonne).
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const engageCount = useRef(0);
  // Mon verrou a échu pendant que j'éditais : si une autre personne le prend ensuite, c'est une perte comme une reprise de force.
  const expiredEngaged = useRef(false);
  const settle = useRef(options.settle);
  settle.current = options.settle;
  const canEdit = useRef(options.canEdit);
  canEdit.current = options.canEdit;

  const set = useCallback((next: LockState, lostTo?: string) => {
    const was = ref.current;
    ref.current = next;
    // un état « autre » vient d'être établi : la prochaine relecture périodique part dans `LOCK_RECHECK_MS`, pas tout de suite
    if (next.kind === 'other') lastChecked.current = Date.now();
    if (live.current) {
      setState(next);
      // Un verrou que je tenais (ou qui a échu pendant que j'éditais) est maintenant à une autre personne : perte, reprise de force ou non.
      if (
        lostTo !== undefined &&
        next.kind === 'other' &&
        (was.kind === 'mine' || expiredEngaged.current)
      ) {
        expiredEngaged.current = false;
        setLoss({ holderName: lostTo });
      } else if (next.kind === 'mine') {
        expiredEngaged.current = false;
        setLoss(null);
      }
    }
  }, []);

  const refused = useCallback(
    (info: LockInfo) => {
      const next = otherFrom(info);
      set(next, info.holderName);
    },
    [set],
  );

  /** Relit le verrou : recale l'état sur ce que dit le serveur. */
  const reload = useCallback(async () => {
    lastChecked.current = Date.now();
    try {
      const reply = await api<{ lock: LockView | null }>('GET', base);
      const next = fromView(reply.lock);
      // mon verrou a échu pendant que j'éditais : si une autre personne le prend ensuite, c'est une perte
      if (ref.current.kind === 'mine' && next.kind === 'free' && lastActivity.current !== 0)
        expiredEngaged.current = true;
      set(next, next.kind === 'other' ? next.holderName : undefined);
    } catch {
      // Ni lecture ni droit de lecture : la fiche ne montre aucun verrou, et le serveur refuse de toute façon l'écriture d'autrui.
    }
  }, [base, set]);

  /** Prend le verrou, ou le renouvelle (la réponse recale l'état). `423` : une autre personne le tient (ou me l'a repris). */
  const acquire = useCallback((): Promise<boolean> => {
    if (acquiring.current) return acquiring.current;
    const run = (async () => {
      try {
        const reply = await api<{ lock: LockView }>('PUT', base);
        lastRenewed.current = Date.now();
        set(fromView(reply.lock));
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status === 423 && error.lock) {
          refused(error.lock);
          return false;
        }
        lastFailure.current = Date.now();
        return true;
      } finally {
        acquiring.current = null;
      }
    })();
    acquiring.current = run;
    return run;
  }, [base, refused, set]);

  const cancelRelease = useCallback(() => {
    if (releaseTimer.current !== null) clearTimeout(releaseTimer.current);
    releaseTimer.current = null;
  }, []);

  const engage = useCallback(async (): Promise<boolean> => {
    if (!canEdit.current) return false;
    engageCount.current += 1;
    cancelRelease();
    lastActivity.current = Date.now();
    const current = ref.current;
    if (current.kind === 'other') return false;
    if (current.kind === 'mine') return true;
    // une prise qui vient d'échouer sur une panne n'est pas rejouée à chaque frappe
    if (Date.now() - lastFailure.current < LOCK_RENEW_MS && lastFailure.current !== 0) return true;
    return acquire();
  }, [acquire, cancelRelease]);

  const takeover = useCallback(async () => {
    try {
      const reply = await api<{ lock: LockView }>('POST', `${base}/takeover`);
      lastRenewed.current = Date.now();
      lastActivity.current = Date.now();
      set(fromView(reply.lock));
      return { ok: true } as const;
    } catch (error) {
      return { ok: false, message: errorMessage(error) } as const;
    }
  }, [base, set]);

  const release = useCallback(
    (stillIdle?: () => boolean) => {
      cancelRelease();
      const seen = engageCount.current;
      releaseTimer.current = setTimeout(() => {
        releaseTimer.current = null;
        void (async () => {
          // Une prise en cours se termine d'abord : elle dit si je tiens le verrou. Pendant cette attente un champ a pu s'ouvrir (`engage`) :
          // l'état est donc relu après l'attente, pas avant.
          if (acquiring.current) await acquiring.current;
          if (!live.current || engageCount.current !== seen) return;
          if (stillIdle && !stillIdle()) return;
          if (ref.current.kind !== 'mine' || lastActivity.current === 0) return;
          ref.current = { kind: 'free' };
          if (live.current) setState(ref.current);
          lastActivity.current = 0;
          await api('DELETE', base).catch(() => undefined);
        })();
      }, LOCK_RELEASE_DELAY_MS);
    },
    [base, cancelRelease],
  );

  // — événements du flux : pris, rendu, échu, repris de force
  useLockChanges(project, (change: LockChange) => {
    if (change.key !== ticketKey) return;
    const me = currentUser()?.id;
    const isMe = (id: string | undefined) => id !== undefined && me !== undefined && id === me;
    const current = ref.current;
    switch (change.event) {
      case 'taken':
        if (isMe(change.holder)) set(mineState(change.since, change.expiresAt));
        else set(otherFrom(change), change.holderName); // perte si je le tenais, ou s'il avait échu pendant que j'éditais
        break;
      case 'taken_over':
        if (isMe(change.previousHolder)) set(otherFrom(change), change.holderName);
        else if (isMe(change.holder)) set(mineState(change.since, change.expiresAt));
        else set(otherFrom(change));
        break;
      case 'released':
      case 'expired':
        if (change.event === 'expired' && current.kind === 'mine' && isMe(change.holder))
          expiredEngaged.current = lastActivity.current !== 0;
        if (
          (current.kind === 'other' && current.holder === change.holder) ||
          (current.kind === 'mine' && isMe(change.holder))
        )
          set({ kind: 'free' });
        break;
    }
  });
  // Après une reconnexion du flux des événements ont pu être perdus : on relit.
  useStreamEvent('resync', () => void reload());

  // — vie du verrou pour ce ticket : lecture, minuteur, rendu à la fermeture
  useEffect(() => {
    live.current = true;
    ref.current = { kind: 'free' };
    setState(ref.current);
    setLoss(null);
    lastActivity.current = 0;
    lastRenewed.current = 0;
    lastFailure.current = 0;
    expiredEngaged.current = false;
    engageCount.current = 0;
    void reload();

    // Seul l'onglet qui a modifié (`engage`) renouvelle et rend : le verrou est par personne, un autre onglet de la même personne qui ne fait que
    // lire ne doit pas le rendre sous les doigts de celui qui édite.
    const engaged = () => lastActivity.current !== 0;
    const release = (keepalive: boolean) => {
      if (ref.current.kind !== 'mine' || !engaged()) return;
      ref.current = { kind: 'free' };
      if (live.current) setState(ref.current);
      api('DELETE', base, undefined, keepalive ? { keepalive: true } : {}).catch(() => undefined);
    };

    const tick = () => {
      const now = Date.now();
      const current = ref.current;
      if (current.kind === 'mine') {
        if (!engaged()) return;
        if (now - lastActivity.current >= LOCK_IDLE_MS) release(false);
        else if (now - lastRenewed.current >= LOCK_RENEW_MS) void acquire();
      } else if (current.kind === 'other' && now - lastChecked.current >= LOCK_RECHECK_MS) {
        void reload();
      }
    };
    const timer = setInterval(tick, LOCK_TICK_MS);
    // L'onglet se ferme : la requête de rendu doit survivre à la page.
    const onHide = () => release(true);
    window.addEventListener('pagehide', onHide);

    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', onHide);
      // un rendu différé n'a plus d'objet : la fermeture rend le verrou elle-même, ci-dessous
      cancelRelease();
      live.current = false;
      // La fiche se ferme : le verrou est rendu une fois les envois en cours terminés (un autre ne peut pas le prendre entre deux). La
      // requête ne dépend plus de l'état du hook, qui peut déjà servir un autre ticket.
      if (ref.current.kind === 'mine' && engaged()) {
        const pending = settle.current?.() ?? null;
        void Promise.resolve(pending)
          .catch(() => undefined)
          .then(() => api('DELETE', base).catch(() => undefined));
      }
    };
  }, [base, reload, acquire, cancelRelease]);

  const dismissLoss = useCallback(() => setLoss(null), []);

  return { state, loss, dismissLoss, engage, release, noteRefused: refused, takeover };
}
