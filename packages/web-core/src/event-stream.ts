/**
 * Flux temps réel de la personne (`GET /v1/me/events`, SSE). Le serveur limite à 3 flux ouverts par personne (R6) : l'application
 * n'en ouvre qu'un, partagé par tous les écrans, qui s'abonnent par type d'événement. Le flux s'ouvre au premier abonnement, se ferme au
 * dernier désabonnement et se rouvre seul après une coupure.
 *
 * Événements du serveur (`EventStreamService`) : `notification`, `unread`, `ticket`, `lock` (verrous d'édition), `heartbeat` (battement toutes les 25 s au plus, jamais
 * remis aux abonnés : il sert de chien de garde). Un type pseudo-événement, `resync`, est remis après chaque reconnexion : des événements
 * ont pu être perdus entre-temps, l'écran recharge ses données.
 *
 * Reconnexion : le navigateur rouvre seul un flux coupé par le réseau ; quand il abandonne (réponse d'erreur du serveur : trop de flux,
 * session expirée) ou quand rien n'arrive pendant `silenceMs`, le gestionnaire ferme le flux et le rouvre lui-même, avec une attente
 * exponentielle bornée et un peu de hasard pour ne pas rouvrir tous les flux ensemble après une panne du serveur.
 */

/** Changement de ticket reçu par le flux : clé, projet, type et noms des champs modifiés, jamais de valeurs. */
export interface TicketChange {
  id: string;
  event: string;
  key: string;
  project: string;
  fields: string[];
}

/**
 * Changement du verrou d'édition d'un ticket (D-39) : `taken` (pris), `released` (rendu), `expired` (échu sans renouvellement), `taken_over`
 * (repris de force : `previousHolder` perd le verrou). Jamais de valeur de champ.
 */
export interface LockChange {
  id: string;
  event: 'taken' | 'released' | 'expired' | 'taken_over';
  key: string;
  project: string;
  /** Identifiant de compte du titulaire concerné (pour `taken_over` : le nouveau). */
  holder: string;
  holderName: string;
  previousHolder?: string;
  previousHolderName?: string;
  since?: string;
  expiresAt?: string;
}

export interface StreamTopics {
  notification: { id: string; event: string; createdAt: string };
  unread: { count: number };
  ticket: TicketChange;
  lock: LockChange;
  /** Remis après chaque reconnexion, sans charge. */
  resync: undefined;
}
export type StreamTopic = keyof StreamTopics;

/** `idle` : aucun abonné, aucun flux ; `connecting` : première ouverture ; `open` ; `retrying` : coupé, nouvel essai en cours ou prévu. */
export type StreamStatus = 'idle' | 'connecting' | 'open' | 'retrying';

type Listener = (event: { data?: unknown }) => void;

/** Ce que le gestionnaire utilise d'un `EventSource`. */
export interface EventSourceLike {
  readonly readyState: number;
  close(): void;
  addEventListener(type: string, listener: Listener): void;
}

export interface EventStreamOptions {
  url?: string;
  /** Ouvre le flux ; par défaut un `EventSource` avec le cookie de session. */
  open?: (url: string) => EventSourceLike;
  /** Première attente avant un nouvel essai, en millisecondes ; elle double à chaque échec. */
  retryMin?: number;
  /** Attente maximale entre deux essais, en millisecondes. */
  retryMax?: number;
  /** Silence qui fait fermer un flux, en millisecondes : plus de deux battements du serveur. */
  silenceMs?: number;
  /** Source de hasard entre 0 et 1 (la reconnexion ajoute jusqu'à 20 % d'attente). */
  random?: () => number;
}

export const STREAM_URL = '/v1/me/events';
export const RETRY_MIN_MS = 1_000;
export const RETRY_MAX_MS = 30_000;
export const SILENCE_MS = 60_000;
/** Part d'attente ajoutée au hasard à chaque nouvel essai. */
const JITTER = 0.2;
/** Nombre de doublements de l'attente au-delà duquel elle ne grandit plus (le plafond `retryMax` la borne bien avant). */
const MAX_DOUBLINGS = 16;
/** `EventSource.CLOSED` : le navigateur a abandonné, il ne rouvrira pas. */
const CLOSED = 2;
const SERVER_TYPES = ['notification', 'unread', 'ticket', 'lock', 'heartbeat'] as const;

const defaultOpen = (url: string): EventSourceLike =>
  new EventSource(url, { withCredentials: true }) as unknown as EventSourceLike;

export class EventStream {
  private readonly options: Required<EventStreamOptions>;
  private readonly handlers: { [T in StreamTopic]: Set<(payload: StreamTopics[T]) => void> } = {
    notification: new Set(),
    unread: new Set(),
    ticket: new Set(),
    lock: new Set(),
    resync: new Set(),
  };
  private readonly watchers = new Set<(status: StreamStatus) => void>();
  private source: EventSourceLike | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private lost = false;
  private current: StreamStatus = 'idle';
  private serverSpoke = false;
  private serverRefused = false;

  constructor(options: EventStreamOptions = {}) {
    this.options = {
      url: options.url ?? STREAM_URL,
      open: options.open ?? defaultOpen,
      retryMin: options.retryMin ?? RETRY_MIN_MS,
      retryMax: options.retryMax ?? RETRY_MAX_MS,
      silenceMs: options.silenceMs ?? SILENCE_MS,
      random: options.random ?? Math.random,
    };
  }

  get status(): StreamStatus {
    return this.current;
  }

  /**
   * Le serveur a parlé sur le flux courant (premier message réel, battement compris). `open` ne le prouve pas : le serveur accepte la
   * connexion puis refuse dans le flux (quota de 3 flux). Faux dès que le flux est coupé ou fermé. Les observateurs d'état (`watch`)
   * sont prévenus quand il change.
   */
  get confirmed(): boolean {
    return this.serverSpoke;
  }

  /**
   * Le dernier essai s'est terminé par un refus que le serveur a **écrit dans le flux** (quota de 3 flux, `error` qui porte des
   * données). Le serveur a répondu : le réseau va, c'est le flux qui est refusé. Un abandon du navigateur sans données (un 502 de
   * nginx quand l'API est tombée, par exemple) n'est pas un refus : il dit une panne. Faux dès qu'un message réel arrive, qu'une
   * coupure sans réponse du serveur survient, et à la fermeture. Les observateurs d'état (`watch`) sont prévenus quand il change.
   */
  get refused(): boolean {
    return this.serverRefused;
  }

  /**
   * Rouvre le flux tout de suite, sans attendre la fin de l'attente exponentielle (jusqu'à `retryMax`) ni le chien de garde : le
   * navigateur dit que le réseau est revenu. Sans effet sans abonné, ni quand le serveur parle déjà sur le flux courant. Le réseau
   * ayant changé, l'attente exponentielle repart de son minimum : si cet essai échoue aussi, le suivant n'attend pas les 30 s
   * accumulées pendant la coupure.
   */
  retryNow(): void {
    if (this.subscribers === 0 || this.serverSpoke) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.attempt = 0;
    this.lost = true;
    this.drop();
    this.connect();
  }

  /** Nombre d'abonnés aux événements (les observateurs d'état ne comptent pas). */
  get subscribers(): number {
    return Object.values(this.handlers).reduce((sum, set) => sum + set.size, 0);
  }

  /** S'abonne à un type d'événement ; renvoie la fonction de désabonnement. Le premier abonnement ouvre le flux. */
  on<T extends StreamTopic>(topic: T, handler: (payload: StreamTopics[T]) => void): () => void {
    const set = this.handlers[topic] as Set<(payload: StreamTopics[T]) => void>;
    set.add(handler);
    if (this.subscribers === 1 && this.source === null && this.retryTimer === null) this.connect();
    return () => {
      if (!set.delete(handler)) return;
      if (this.subscribers === 0) this.disconnect();
    };
  }

  /** Observe l'état du flux (hors ligne, reconnexion) sans l'ouvrir ; l'état courant est remis tout de suite. */
  watch(watcher: (status: StreamStatus) => void): () => void {
    this.watchers.add(watcher);
    watcher(this.current);
    return () => {
      this.watchers.delete(watcher);
    };
  }

  /** Ferme le flux et oublie les abonnés (fin de session, tests). */
  close(): void {
    for (const set of Object.values(this.handlers)) set.clear();
    this.disconnect();
  }

  private setConfirmed(next: boolean): void {
    if (next === this.serverSpoke) return;
    this.serverSpoke = next;
    for (const watcher of [...this.watchers]) this.safely(() => watcher(this.current));
  }

  private setRefused(next: boolean): void {
    if (next === this.serverRefused) return;
    this.serverRefused = next;
    for (const watcher of [...this.watchers]) this.safely(() => watcher(this.current));
  }

  private setStatus(next: StreamStatus): void {
    if (next === this.current) return;
    this.current = next;
    for (const watcher of [...this.watchers]) this.safely(() => watcher(next));
  }

  private connect(): void {
    this.setStatus(this.attempt > 0 ? 'retrying' : 'connecting');
    let source: EventSourceLike;
    try {
      source = this.options.open(this.options.url);
    } catch {
      this.lost = true;
      this.setRefused(false);
      this.scheduleRetry();
      return;
    }
    this.source = source;
    const live = () => this.source === source;
    // Une ouverture ne prouve rien : le serveur peut accepter la connexion puis la refuser dans le flux (quota de 3 flux). Le compteur
    // d'essais et `resync` attendent le premier message réel (battement compris).
    let confirmed = false;
    source.addEventListener('open', () => {
      if (!live()) return;
      this.setStatus('open');
      this.arm();
    });
    for (const type of SERVER_TYPES) {
      source.addEventListener(type, (event) => {
        if (!live()) return;
        this.arm();
        if (!confirmed) {
          confirmed = true;
          this.attempt = 0;
          this.setStatus('open');
          this.setRefused(false);
          this.setConfirmed(true);
          if (this.lost) {
            this.lost = false;
            this.dispatch('resync', undefined);
          }
        }
        if (type === 'heartbeat') return;
        const payload = parse(event.data);
        if (payload !== undefined) this.dispatch(type, payload as StreamTopics[typeof type]);
      });
    }
    source.addEventListener('error', (event) => {
      if (!live()) return;
      this.lost = true;
      confirmed = false;
      // Un `error` qui porte des données est un refus envoyé par le serveur dans le flux : le navigateur ne le rouvrirait pas utilement,
      // et le serveur a répondu (le réseau va). Un `error` sans données ne dit rien de tel.
      this.setRefused(event.data !== undefined);
      this.setConfirmed(false);
      // une rouverture par le navigateur doit se confirmer à son tour
      if (event.data !== undefined || source.readyState === CLOSED) {
        this.drop();
        this.scheduleRetry();
      } else {
        // Le navigateur rouvre seul ; si rien n'aboutit, le chien de garde reprend la main.
        this.setStatus('retrying');
        this.arm();
      }
    });
    this.arm();
  }

  /** Remet le chien de garde à zéro : aucun message pendant `silenceMs` vaut coupure. */
  private arm(): void {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => {
      this.watchdog = null;
      this.lost = true;
      this.setRefused(false);
      this.drop();
      this.scheduleRetry();
    }, this.options.silenceMs);
  }

  private drop(): void {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
    const source = this.source;
    this.source = null;
    source?.close();
    this.setConfirmed(false);
  }

  private scheduleRetry(): void {
    if (this.subscribers === 0) return;
    const base = this.options.retryMin * 2 ** Math.min(this.attempt, MAX_DOUBLINGS);
    const wait = Math.min(this.options.retryMax, base * (1 + JITTER * this.options.random()));
    this.attempt += 1;
    this.setStatus('retrying');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.subscribers > 0) this.connect();
    }, wait);
  }

  private disconnect(): void {
    this.drop();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.attempt = 0;
    this.lost = false;
    this.setRefused(false);
    this.setStatus('idle');
  }

  private dispatch<T extends StreamTopic>(topic: T, payload: StreamTopics[T]): void {
    for (const handler of [...this.handlers[topic]] as Array<(p: StreamTopics[T]) => void>)
      this.safely(() => handler(payload));
  }

  /** Un abonné qui lève une erreur ne prive pas les autres : l'erreur est relancée hors de la distribution. */
  private safely(run: () => void): void {
    try {
      run();
    } catch (error) {
      setTimeout(() => {
        throw error;
      });
    }
  }
}

const parse = (data: unknown): object | undefined => {
  if (typeof data !== 'string') return undefined;
  try {
    const value: unknown = JSON.parse(data);
    return value && typeof value === 'object' ? value : undefined;
  } catch {
    return undefined;
  }
};

let shared: EventStream | null = null;

/** Le flux unique de la fenêtre : toutes les pages s'y abonnent, aucune n'ouvre le sien. */
export function sharedEventStream(): EventStream {
  shared ??= new EventStream();
  return shared;
}

/** Ferme et oublie le flux partagé (déconnexion, tests). */
export function resetSharedEventStream(): void {
  shared?.close();
  shared = null;
}
