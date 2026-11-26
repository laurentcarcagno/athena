import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EventStream,
  resetSharedEventStream,
  sharedEventStream,
  STREAM_URL,
  type EventSourceLike,
  type StreamStatus,
} from './event-stream';

/** Flux simulé : le test joue le rôle du serveur et du navigateur. */
class FakeSource implements EventSourceLike {
  static all: FakeSource[] = [];
  readyState = 0;
  closed = false;
  private readonly listeners = new Map<string, Array<(event: { data?: unknown }) => void>>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close(): void {
    this.closed = true;
    this.readyState = 2;
  }
  emit(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? [])
      listener(data === undefined ? {} : { data });
  }
  /** Le serveur envoie un événement. */
  send(type: string, payload: unknown = {}): void {
    this.emit(type, typeof payload === 'string' ? payload : JSON.stringify(payload));
  }
  /** Ouverture suivie du premier message réel : seul celui-ci confirme que le serveur accepte le flux. */
  confirms(): void {
    this.opens();
    this.send('heartbeat');
  }
  opens(): void {
    this.readyState = 1;
    this.emit('open');
  }
  /** Le navigateur a abandonné (réponse d'erreur du serveur) : il ne rouvrira pas. */
  fails(): void {
    this.readyState = 2;
    this.emit('error');
  }
  /** Le serveur refuse dans le flux (quota de 3 flux) : un événement `error` qui porte des données, flux encore ouvert. */
  refuses(): void {
    this.emit('error', JSON.stringify({ message: 'Trop de flux ouverts pour ce compte.' }));
  }
  /** Coupure réseau : le navigateur rouvre seul. */
  drops(): void {
    this.readyState = 0;
    this.emit('error');
  }
}

const last = () => FakeSource.all[FakeSource.all.length - 1]!;
const make = (options: ConstructorParameters<typeof EventStream>[0] = {}) =>
  new EventStream({ open: (url) => new FakeSource(url), random: () => 0, ...options });

beforeEach(() => {
  FakeSource.all = [];
  vi.useFakeTimers();
});
afterEach(() => {
  resetSharedEventStream();
  vi.useRealTimers();
});

describe('ouverture et fermeture', () => {
  it('n’ouvre rien sans abonné, ouvre à l’abonnement avec l’adresse du flux, ferme au dernier départ', () => {
    const stream = make();
    expect(FakeSource.all).toHaveLength(0);
    expect(stream.status).toBe('idle');
    const off = stream.on('unread', () => undefined);
    expect(FakeSource.all).toHaveLength(1);
    expect(last().url).toBe(STREAM_URL);
    expect(stream.status).toBe('connecting');
    last().opens();
    expect(stream.status).toBe('open');
    off();
    expect(last().closed).toBe(true);
    expect(stream.status).toBe('idle');
  });

  it('une seule connexion pour tous les abonnés, quel que soit le type', () => {
    const stream = make();
    const offs = [
      stream.on('ticket', () => undefined),
      stream.on('ticket', () => undefined),
      stream.on('unread', () => undefined),
      stream.on('notification', () => undefined),
    ];
    expect(FakeSource.all).toHaveLength(1);
    offs[0]!();
    offs[1]!();
    offs[2]!();
    expect(last().closed).toBe(false);
    offs[3]!();
    expect(last().closed).toBe(true);
    offs[3]!(); // se désabonner deux fois est sans effet
  });

  it('un nouvel abonnement après la fermeture rouvre un flux', () => {
    const stream = make();
    stream.on('unread', () => undefined)();
    stream.on('unread', () => undefined);
    expect(FakeSource.all).toHaveLength(2);
    expect(FakeSource.all[1]!.closed).toBe(false);
  });

  it('les observateurs d’état ne comptent pas comme abonnés', () => {
    const stream = make();
    const seen: StreamStatus[] = [];
    const stop = stream.watch((s) => seen.push(s));
    expect(FakeSource.all).toHaveLength(0);
    const off = stream.on('unread', () => undefined);
    last().opens();
    off();
    stop();
    expect(seen).toEqual(['idle', 'connecting', 'open', 'idle']);
  });

  it('close() ferme le flux et oublie les abonnés', () => {
    const stream = make();
    const handler = vi.fn();
    stream.on('unread', handler);
    const source = last();
    stream.close();
    expect(source.closed).toBe(true);
    expect(stream.subscribers).toBe(0);
    source.send('unread', { count: 1 });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('distribution', () => {
  it('chaque abonné reçoit les événements de son type, déjà lus', () => {
    const stream = make();
    const tickets = vi.fn();
    const unread = vi.fn();
    stream.on('ticket', tickets);
    stream.on('unread', unread);
    last().opens();
    const change = {
      id: 'e1',
      event: 'artifact.updated',
      key: 'SAT1-BUG-1',
      project: 'SAT1',
      fields: ['title'],
    };
    last().send('ticket', change);
    last().send('unread', { count: 4 });
    last().send('notification', {
      id: 'n1',
      event: 'mention',
      createdAt: '2026-11-23T10:00:00.000Z',
    });
    expect(tickets).toHaveBeenCalledExactlyOnceWith(change);
    expect(unread).toHaveBeenCalledExactlyOnceWith({ count: 4 });
  });

  it('ignore un message illisible, un type inconnu et le battement', () => {
    const stream = make();
    const handler = vi.fn();
    stream.on('unread', handler);
    last().opens();
    last().send('unread', 'pas du json');
    last().send('unread', '3');
    last().send('unread', 'null');
    last().emit('unread');
    last().send('heartbeat', {});
    last().send('inconnu', { count: 1 });
    expect(handler).not.toHaveBeenCalled();
  });

  it('un abonné qui lève une erreur ne prive pas les autres', () => {
    const stream = make();
    const later = vi.fn();
    stream.on('unread', () => {
      throw new Error('boum');
    });
    stream.on('unread', later);
    last().opens();
    last().send('unread', { count: 1 });
    expect(later).toHaveBeenCalledTimes(1);
    expect(() => vi.runOnlyPendingTimers()).toThrow('boum');
  });

  it('un abonné qui se retire pendant la distribution ne perturbe pas la suite', () => {
    const stream = make();
    const second = vi.fn();
    const off = stream.on('unread', () => off());
    stream.on('unread', second);
    last().opens();
    last().send('unread', { count: 1 });
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('reconnexion', () => {
  it('une coupure que le navigateur rattrape seul : état « nouvel essai », puis resync à la réouverture', () => {
    const stream = make();
    const resync = vi.fn();
    stream.on('resync', resync);
    last().confirms();
    expect(resync).not.toHaveBeenCalled(); // la première ouverture n'a rien manqué
    last().drops();
    expect(stream.status).toBe('retrying');
    expect(FakeSource.all).toHaveLength(1);
    last().opens();
    expect(stream.status).toBe('open');
    expect(resync).not.toHaveBeenCalled(); // une ouverture ne prouve rien
    last().send('heartbeat');
    expect(resync).toHaveBeenCalledTimes(1);
    last().send('heartbeat');
    expect(resync).toHaveBeenCalledTimes(1);
  });

  it('un abandon du navigateur (flux refusé) : le gestionnaire rouvre avec une attente qui double, bornée', () => {
    const stream = make({ retryMin: 1000, retryMax: 5000 });
    stream.on('unread', () => undefined);
    const waits: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const before = FakeSource.all.length;
      last().fails();
      expect(last().closed).toBe(true);
      expect(stream.status).toBe('retrying');
      let waited = 0;
      while (FakeSource.all.length === before) {
        vi.advanceTimersByTime(250);
        waited += 250;
      }
      waits.push(waited);
    }
    expect(waits).toEqual([1000, 2000, 4000, 5000, 5000]);
  });

  it('ajoute au plus 20 % d’attente au hasard', () => {
    const stream = make({ retryMin: 1000, retryMax: 30_000, random: () => 1 });
    stream.on('unread', () => undefined);
    last().fails();
    vi.advanceTimersByTime(1199);
    expect(FakeSource.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSource.all).toHaveLength(2);
  });

  it('une ouverture réussie remet l’attente à son minimum', () => {
    const stream = make({ retryMin: 1000, retryMax: 30_000 });
    stream.on('unread', () => undefined);
    last().fails();
    vi.advanceTimersByTime(1000);
    last().fails();
    vi.advanceTimersByTime(2000);
    expect(FakeSource.all).toHaveLength(3);
    last().confirms();
    last().fails();
    vi.advanceTimersByTime(999);
    expect(FakeSource.all).toHaveLength(3);
    vi.advanceTimersByTime(1);
    expect(FakeSource.all).toHaveLength(4);
  });

  it('resync après une reconnexion du gestionnaire, une seule fois', () => {
    const stream = make();
    const resync = vi.fn();
    stream.on('resync', resync);
    last().confirms();
    last().fails();
    vi.advanceTimersByTime(1000);
    expect(resync).not.toHaveBeenCalled();
    last().confirms();
    expect(resync).toHaveBeenCalledTimes(1);
  });

  it('plus personne ne s’abonne pendant l’attente : aucun nouvel essai', () => {
    const stream = make();
    const off = stream.on('unread', () => undefined);
    last().fails();
    off();
    vi.advanceTimersByTime(60_000);
    expect(FakeSource.all).toHaveLength(1);
    expect(stream.status).toBe('idle');
  });

  it('un événement d’un ancien flux est ignoré', () => {
    const stream = make();
    const handler = vi.fn();
    stream.on('unread', handler);
    const old = last();
    old.fails();
    vi.advanceTimersByTime(1000);
    old.send('unread', { count: 9 });
    old.opens();
    expect(handler).not.toHaveBeenCalled();
    expect(stream.status).toBe('retrying'); // tant que le nouveau flux n'est pas ouvert
  });

  it('une ouverture qui lève une exception est réessayée', () => {
    let attempts = 0;
    const stream = new EventStream({
      random: () => 0,
      open: (url) => {
        attempts += 1;
        if (attempts === 1) throw new Error('EventSource indisponible');
        return new FakeSource(url);
      },
    });
    stream.on('unread', () => undefined);
    expect(stream.status).toBe('retrying');
    vi.advanceTimersByTime(1000);
    expect(FakeSource.all).toHaveLength(1);
  });
});

describe('refus du serveur dans le flux', () => {
  it('un `error` qui porte des données ferme le flux et rouvre avec une attente qui double', () => {
    const stream = make({ retryMin: 1000, retryMax: 30_000 });
    stream.on('unread', () => undefined);
    const waits: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const before = FakeSource.all.length;
      last().opens(); // le serveur accepte la connexion, puis refuse
      last().refuses();
      expect(last().closed).toBe(true);
      expect(stream.status).toBe('retrying');
      let waited = 0;
      while (FakeSource.all.length === before) {
        vi.advanceTimersByTime(250);
        waited += 250;
      }
      waits.push(waited);
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000]);
  });

  it('même flux encore ouvert pour le navigateur : le refus l’emporte sur sa reconnexion', () => {
    const stream = make();
    stream.on('unread', () => undefined);
    const source = last();
    source.readyState = 0;
    source.refuses();
    expect(source.closed).toBe(true);
    expect(stream.status).toBe('retrying');
  });

  it('une ouverture seule ne remet pas l’attente à zéro : seul un message réel le fait', () => {
    const stream = make({ retryMin: 1000, retryMax: 30_000 });
    stream.on('unread', () => undefined);
    last().refuses();
    vi.advanceTimersByTime(1000);
    last().opens();
    last().refuses();
    vi.advanceTimersByTime(1999);
    expect(FakeSource.all).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSource.all).toHaveLength(3);
    last().confirms();
    last().fails();
    vi.advanceTimersByTime(1000);
    expect(FakeSource.all).toHaveLength(4);
  });

  it('un flux refusé après son ouverture n’émet pas `resync`', () => {
    const stream = make();
    const resync = vi.fn();
    stream.on('resync', resync);
    last().confirms();
    last().drops();
    last().opens();
    last().refuses();
    vi.advanceTimersByTime(1000);
    last().opens();
    last().refuses();
    expect(resync).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    last().confirms();
    expect(resync).toHaveBeenCalledTimes(1);
  });
});

describe('chien de garde', () => {
  it('rien pendant le silence prévu : le flux est fermé puis rouvert', () => {
    const stream = make({ silenceMs: 60_000 });
    const resync = vi.fn();
    stream.on('resync', resync);
    last().confirms();
    const first = last();
    vi.advanceTimersByTime(59_999);
    expect(first.closed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(first.closed).toBe(true);
    expect(stream.status).toBe('retrying');
    vi.advanceTimersByTime(1000);
    expect(FakeSource.all).toHaveLength(2);
    last().confirms();
    expect(resync).toHaveBeenCalledTimes(1);
  });

  it('le battement et tout événement le remettent à zéro', () => {
    const stream = make({ silenceMs: 60_000 });
    stream.on('unread', () => undefined);
    last().opens();
    for (let i = 0; i < 5; i += 1) {
      vi.advanceTimersByTime(50_000);
      last().send(i % 2 ? 'unread' : 'heartbeat', { count: 0 });
    }
    expect(FakeSource.all).toHaveLength(1);
    expect(last().closed).toBe(false);
  });

  it('une ouverture qui n’aboutit jamais est abandonnée au bout du silence', () => {
    const stream = make({ silenceMs: 60_000 });
    stream.on('unread', () => undefined);
    vi.advanceTimersByTime(60_000);
    expect(FakeSource.all[0]!.closed).toBe(true);
    expect(stream.status).toBe('retrying');
  });
});

describe('flux partagé', () => {
  it('est unique, et se réinitialise', () => {
    expect(sharedEventStream()).toBe(sharedEventStream());
    const before = sharedEventStream();
    resetSharedEventStream();
    expect(sharedEventStream()).not.toBe(before);
  });

  it('ouvre un EventSource avec le cookie de session', () => {
    const created: Array<{ url: string; init: unknown }> = [];
    vi.stubGlobal(
      'EventSource',
      class {
        readyState = 0;
        constructor(url: string, init: unknown) {
          created.push({ url, init });
        }
        addEventListener(): void {}
        close(): void {}
      },
    );
    sharedEventStream().on('unread', () => undefined);
    vi.unstubAllGlobals();
    expect(created).toEqual([{ url: STREAM_URL, init: { withCredentials: true } }]);
  });
});

describe('confirmed : le serveur a parlé', () => {
  it('faux à l’ouverture, vrai au premier message (battement compris), faux à la coupure et à la fermeture', () => {
    const stream = make();
    const seen: boolean[] = [];
    stream.watch(() => seen.push(stream.confirmed));
    const off = stream.on('unread', () => undefined);
    expect(stream.confirmed).toBe(false);
    last().opens();
    expect(stream.status).toBe('open');
    expect(stream.confirmed).toBe(false);
    last().send('heartbeat');
    expect(stream.confirmed).toBe(true);
    last().drops();
    expect(stream.confirmed).toBe(false);
    last().confirms();
    expect(stream.confirmed).toBe(true);
    off();
    expect(stream.confirmed).toBe(false);
    // les observateurs ont été prévenus de chaque changement
    expect(seen).toContain(true);
    expect(seen.at(-1)).toBe(false);
  });

  it('un flux ouvert puis refusé dans le flux (quota de 3) n’est jamais confirmé, même répété', () => {
    const stream = make();
    stream.on('unread', () => undefined);
    for (let i = 0; i < 6; i++) {
      last().opens();
      expect(stream.confirmed, `essai ${i}`).toBe(false);
      last().refuses();
      vi.advanceTimersByTime(60_000);
    }
    expect(FakeSource.all.length).toBeGreaterThan(3);
    expect(stream.confirmed).toBe(false);
  });
});

describe('refused : le serveur a répondu par un refus dans le flux', () => {
  it('vrai au refus écrit dans le flux, faux au premier message réel, à une coupure sans réponse et à la fermeture', () => {
    const stream = make();
    const seen: boolean[] = [];
    stream.watch(() => seen.push(stream.refused));
    const off = stream.on('unread', () => undefined);
    expect(stream.refused).toBe(false);
    last().confirms();
    expect(stream.refused).toBe(false);
    // coupure du réseau, puis le serveur refuse la réouverture (3 flux déjà pris par d'autres onglets)
    last().drops();
    expect(stream.refused).toBe(false);
    last().refuses();
    expect(stream.refused).toBe(true);
    expect(stream.confirmed).toBe(false);
    // nouvel essai : refusé de nouveau, puis le réseau coupe sans réponse du serveur
    vi.advanceTimersByTime(60_000);
    last().opens();
    last().refuses();
    expect(stream.refused).toBe(true);
    vi.advanceTimersByTime(60_000);
    last().drops();
    expect(stream.refused).toBe(false);
    // un message réel remet tout à zéro
    last().refuses();
    expect(stream.refused).toBe(true);
    vi.advanceTimersByTime(60_000);
    last().confirms();
    expect(stream.refused).toBe(false);
    expect(stream.confirmed).toBe(true);
    last().refuses();
    off();
    expect(stream.refused).toBe(false);
    // les observateurs ont été prévenus à chaque passage
    expect(seen).toContain(true);
    expect(seen.at(-1)).toBe(false);
  });

  it('un abandon du navigateur sans données (502 de nginx) n’est pas un refus : il dit une panne', () => {
    const stream = make();
    stream.on('unread', () => undefined);
    last().confirms();
    last().fails();
    expect(stream.refused).toBe(false);
    expect(stream.confirmed).toBe(false);
  });

  it('un silence qui dépasse le chien de garde n’est pas un refus', () => {
    const stream = make({ silenceMs: 1_000 });
    stream.on('unread', () => undefined);
    last().opens();
    last().refuses();
    expect(stream.refused).toBe(true);
    vi.advanceTimersByTime(500);
    last().opens();
    vi.advanceTimersByTime(2_000);
    expect(stream.refused).toBe(false);
  });
});

describe('retryNow : le réseau est revenu', () => {
  it('rouvre tout de suite un flux qui attendait son prochain essai, et repart de l’attente minimale si cet essai échoue', () => {
    const stream = make({ silenceMs: 3_600_000 });
    stream.on('unread', () => undefined);
    last().confirms();
    // une longue panne du serveur : l'attente grandit (1, 2, 4, 8 s…)
    for (let i = 0; i < 5; i++) {
      last().fails();
      vi.advanceTimersByTime(60_000);
    }
    last().fails();
    const before = FakeSource.all.length;
    vi.advanceTimersByTime(1);
    expect(FakeSource.all.length).toBe(before);
    stream.retryNow();
    expect(FakeSource.all.length).toBe(before + 1);
    expect(FakeSource.all[before - 1]!.closed).toBe(true);
    expect(stream.status).toBe('connecting');
    // l'ancienne attente est annulée : aucun second flux ne s'ouvre quand elle expire
    vi.advanceTimersByTime(60_000);
    expect(FakeSource.all.length).toBe(before + 1);
    last().confirms();
    expect(stream.confirmed).toBe(true);
  });

  it('retryNow remet le compteur d’essais à zéro : un essai qui échoue attend le minimum, pas l’attente de la panne', () => {
    const stream = make({ silenceMs: 3_600_000 });
    stream.on('unread', () => undefined);
    last().confirms();
    for (let i = 0; i < 8; i++) {
      last().fails();
      vi.advanceTimersByTime(60_000);
    }
    last().fails();
    const before = FakeSource.all.length;
    stream.retryNow();
    expect(FakeSource.all.length).toBe(before + 1);
    // l'essai immédiat échoue : l'attente suivante est celle du premier échec (retryMin, avec sa part de hasard), pas 30 s
    last().fails();
    vi.advanceTimersByTime(2_000);
    expect(FakeSource.all.length).toBe(before + 2);
  });

  it('remplace un flux que le navigateur rouvre seul, et resync à la confirmation', () => {
    const stream = make();
    const resync = vi.fn();
    stream.on('resync', resync);
    stream.on('unread', () => undefined);
    last().confirms();
    last().drops();
    const first = last();
    stream.retryNow();
    expect(first.closed).toBe(true);
    expect(FakeSource.all.length).toBe(2);
    last().confirms();
    expect(resync).toHaveBeenCalledTimes(1);
  });

  it('sans effet sans abonné, ni quand le serveur parle déjà', () => {
    const stream = make();
    stream.retryNow();
    expect(FakeSource.all).toHaveLength(0);
    stream.on('unread', () => undefined);
    last().confirms();
    stream.retryNow();
    expect(FakeSource.all).toHaveLength(1);
    expect(last().closed).toBe(false);
  });
});
