// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react';
import axe from 'axe-core';
import { EventStream, type EventSourceLike } from '@athena/web-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../i18n';
import { ConnectionBanner, LOST_AFTER_MS, useConnection, type Connection } from './network';

/** Flux simulé : le test joue le rôle du serveur et du navigateur (comme `event-stream.test.ts` de web-core). */
class FakeSource implements EventSourceLike {
  static all: FakeSource[] = [];
  readyState = 0;
  private readonly listeners = new Map<string, Array<(event: { data?: unknown }) => void>>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close(): void {
    this.readyState = 2;
  }
  private emit(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? [])
      listener(data === undefined ? {} : { data });
  }
  /** Ouverture suivie du premier battement : seul celui-ci confirme que le serveur accepte le flux. */
  confirms(): void {
    this.readyState = 1;
    this.emit('open');
    this.emit('heartbeat', '{}');
  }
  /** Ouverture seule : le serveur a envoyé ses en-têtes, il n'a encore rien dit. */
  opens(): void {
    this.readyState = 1;
    this.emit('open');
  }
  /** Le serveur refuse dans le flux (quota de 3 flux, après les en-têtes) : un `error` qui porte des données. */
  refuses(): void {
    this.emit('error', JSON.stringify({ message: 'Trop de flux ouverts pour ce compte.' }));
  }
  /** Coupure réseau : le navigateur rouvre seul. */
  drops(): void {
    this.readyState = 0;
    this.emit('error');
  }
  /** Le serveur refuse le flux (quota, session) : le navigateur abandonne. */
  fails(): void {
    this.readyState = 2;
    this.emit('error');
  }
}
const last = () => FakeSource.all[FakeSource.all.length - 1]!;

let onLine = true;
const setOnline = (value: boolean) => {
  onLine = value;
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
};

const stream = () =>
  new EventStream({ open: (url) => new FakeSource(url), random: () => 0, retryMin: 1_000 });
/** Un abonné ouvre le flux, comme la cloche : sans abonné, le flux reste inactif. */
const subscribed = (source: EventStream) => source.on('resync', () => undefined);

beforeEach(() => {
  FakeSource.all = [];
  onLine = true;
  vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => onLine);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useConnection', () => {
  it('en ligne par défaut', () => {
    const fixed = stream();
    const { result } = renderHook(() => useConnection(fixed));
    expect(result.current).toEqual({ kind: 'online' });
  });

  it('hors ligne dès que le navigateur le dit, avec l’heure de la coupure ; en ligne au retour', () => {
    vi.setSystemTime(new Date('2026-11-25T09:12:00'));
    const fixed = stream();
    const { result } = renderHook(() => useConnection(fixed));
    setOnline(false);
    expect(result.current).toEqual({ kind: 'offline', since: new Date('2026-11-25T09:12:00') });
    vi.setSystemTime(new Date('2026-11-25T09:20:00'));
    setOnline(true);
    expect(result.current).toEqual({ kind: 'online' });
    setOnline(false);
    // Une seconde coupure a sa propre heure : celle de la première est oubliée.
    expect(result.current).toEqual({ kind: 'offline', since: new Date('2026-11-25T09:20:00') });
  });

  it('une page chargée hors ligne n’a pas d’heure de coupure', () => {
    onLine = false;
    const fixed = stream();
    const { result } = renderHook(() => useConnection(fixed));
    expect(result.current).toEqual({ kind: 'offline', since: null });
  });

  it('le flux en direct, ouvert puis coupé plus de 15 s, dit que la connexion est perdue ; sa reprise l’efface', () => {
    const source = stream();
    const { result } = renderHook(() => useConnection(source));
    act(() => {
      subscribed(source);
    });
    act(() => last().confirms());
    act(() => last().drops());
    act(() => {
      vi.advanceTimersByTime(LOST_AFTER_MS - 1);
    });
    expect(result.current.kind).toBe('online');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.kind).toBe('lost');
    act(() => last().confirms());
    expect(result.current).toEqual({ kind: 'online' });
  });

  it('un flux qui ne s’est jamais ouvert (refus, quota) ne dit rien du réseau', () => {
    const source = stream();
    const { result } = renderHook(() => useConnection(source));
    act(() => {
      subscribed(source);
    });
    act(() => last().fails());
    act(() => {
      vi.advanceTimersByTime(10 * LOST_AFTER_MS);
    });
    expect(source.status).toBe('retrying');
    expect(result.current).toEqual({ kind: 'online' });
  });

  it('quatrième onglet : `open` puis un refus avec données, répétés bien au-delà de 15 s, ne disent jamais « perdue »', () => {
    const source = stream();
    const { result } = renderHook(() => useConnection(source));
    act(() => {
      subscribed(source);
    });
    for (let i = 0; i < 8; i++) {
      act(() => last().opens());
      act(() => last().refuses());
      act(() => {
        vi.advanceTimersByTime(LOST_AFTER_MS);
      });
      expect(result.current, `essai ${i}`).toEqual({ kind: 'online' });
    }
    expect(FakeSource.all.length).toBeGreaterThan(4);
    expect(source.confirmed).toBe(false);
  });

  it('une reconnexion qui s’ouvre sans se confirmer ne remet pas le délai à zéro : la coupure est dite au bout de 15 s', () => {
    const source = stream();
    const { result } = renderHook(() => useConnection(source));
    act(() => {
      subscribed(source);
    });
    act(() => last().confirms());
    act(() => last().drops());
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    // Le navigateur rouvre, le serveur n'envoie rien : l'état du flux change, pas la perte.
    act(() => last().opens());
    act(() => last().drops());
    act(() => {
      vi.advanceTimersByTime(LOST_AFTER_MS - 5_000);
    });
    expect(result.current.kind).toBe('lost');
  });

  it('de « perdue » à « hors ligne », l’heure est celle du passage à hors ligne', () => {
    vi.setSystemTime(new Date('2026-11-25T09:00:00'));
    const source = stream();
    const { result } = renderHook(() => useConnection(source));
    act(() => {
      subscribed(source);
    });
    act(() => last().confirms());
    act(() => last().drops());
    act(() => {
      vi.advanceTimersByTime(LOST_AFTER_MS);
    });
    expect(result.current).toEqual({ kind: 'lost', since: new Date('2026-11-25T09:00:15') });
    vi.setSystemTime(new Date('2026-11-25T09:05:00'));
    setOnline(false);
    expect(result.current).toEqual({ kind: 'offline', since: new Date('2026-11-25T09:05:00') });
  });

  it('la coupure du navigateur l’emporte sur celle du flux', () => {
    const source = stream();
    const { result } = renderHook(() => useConnection(source));
    act(() => {
      subscribed(source);
    });
    act(() => last().confirms());
    act(() => last().drops());
    act(() => {
      vi.advanceTimersByTime(LOST_AFTER_MS);
    });
    setOnline(false);
    expect(result.current.kind).toBe('offline');
  });
});

describe('ConnectionBanner', () => {
  const show = (connection: Connection, locale: 'fr' | 'en' = 'fr') =>
    render(
      <LocaleProvider locale={locale}>
        <ConnectionBanner connection={connection} />
      </LocaleProvider>,
    );

  it('tant que le réseau est là, la région `status` est dans la page, vide', () => {
    show({ kind: 'online' });
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('le texte arrive dans la région qui était déjà là : la même région, pas une région insérée remplie', () => {
    const view = (connection: Connection) => (
      <LocaleProvider locale="fr">
        <ConnectionBanner connection={connection} />
      </LocaleProvider>
    );
    const { rerender } = render(view({ kind: 'online' }));
    const region = screen.getByRole('status');
    rerender(view({ kind: 'offline', since: null }));
    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toMatch(/^Vous êtes hors ligne\./);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    rerender(view({ kind: 'online' }));
    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('');
  });

  it('hors ligne : l’heure de la coupure, ce que les données sont, quand elles se mettent à jour', () => {
    show({ kind: 'offline', since: new Date('2026-11-25T09:12:00') });
    const status = screen.getByRole('status');
    expect(status.textContent).toMatch(
      /^Vous êtes hors ligne depuis 09:12\. Les données affichées/,
    );
    expect(status.textContent).toContain('au retour du réseau');
  });

  it('hors ligne sans heure connue : la phrase ne l’invente pas', () => {
    show({ kind: 'offline', since: null });
    expect(screen.getByRole('status').textContent).toMatch(/^Vous êtes hors ligne\. Les données/);
  });

  it('connexion perdue : une autre phrase, qui dit qu’un nouvel essai est en cours', () => {
    show({ kind: 'lost', since: null });
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('La connexion à Athena est perdue.');
    expect(status.textContent).toContain('nouvel essai');
  });

  it('en anglais', () => {
    show({ kind: 'offline', since: new Date('2026-11-25T09:12:00') }, 'en');
    expect(screen.getByRole('status').textContent).toMatch(/^You have been offline since /);
  });

  it('axe : aucun défaut', async () => {
    vi.useRealTimers();
    const { container } = show({ kind: 'offline', since: null });
    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
