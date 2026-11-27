// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSession, resetSharedEventStream } from '@athena/web-core';
import {
  LOCK_IDLE_MS,
  LOCK_RECHECK_MS,
  LOCK_RELEASE_DELAY_MS,
  LOCK_RENEW_MS,
  LOCK_TICK_MS,
  useTicketLock,
} from './use-ticket-lock';

const ME = 'u-ada';
const KEY = 'SAT1-REQ-0042';
const PATH = `/v1/projects/SAT1/artifacts/${KEY}/lock`;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const view = (holder: string, holderName: string, at = '2026-11-26T10:00:00.000Z') => ({
  holder,
  holderName,
  since: at,
  expiresAt: '2026-11-26T10:05:00.000Z',
  mine: holder === ME,
});
const lockedBody = (holderName = 'Alice Martin') => ({
  error: 'locked',
  message: `Le ticket ${KEY} est en cours de modification par ${holderName}.`,
  details: [],
  lock: {
    key: KEY,
    holder: 'u-alice',
    holderName,
    since: '2026-11-26T10:00:00.000Z',
    expiresAt: '2026-11-26T10:05:00.000Z',
  },
});

class FakeSource {
  static all: FakeSource[] = [];
  readyState = 1;
  private listeners = new Map<string, ((event: { data?: unknown }) => void)[]>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.readyState = 2;
  }
  emit(type: string, data: unknown) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data: JSON.stringify(data) });
  }
}

interface Call {
  method: string;
  url: string;
  keepalive: boolean | undefined;
}
let calls: Call[];
/** Ce que dit le serveur : `GET`, `PUT` et `DELETE` du verrou. */
let server: {
  held: ReturnType<typeof view> | null;
  put: () => Response | Promise<Response>;
  del: () => Response | Promise<Response>;
  takeover: () => Response | Promise<Response>;
};

beforeEach(async () => {
  FakeSource.all = [];
  calls = [];
  server = {
    held: null,
    put: () => json(200, { lock: view(ME, 'Ada') }),
    del: () => new Response(null, { status: 204 }),
    takeover: () => json(200, { lock: view(ME, 'Ada'), previousHolder: 'u-alice' }),
  };
  vi.stubGlobal('EventSource', FakeSource);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: { id: ME, username: 'ada', name: 'Ada', email: null, roles: [], groups: [] },
        });
      calls.push({ url, method, keepalive: init?.keepalive });
      if (url.endsWith('/lock/takeover')) return server.takeover();
      if (method === 'GET') return json(200, { lock: server.held });
      if (method === 'DELETE') return server.del();
      return server.put();
    }),
  );
  await loadSession();
  calls = [];
  vi.useFakeTimers({
    toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'],
  });
});
afterEach(() => {
  vi.useRealTimers();
  resetSharedEventStream();
  vi.unstubAllGlobals();
});

const count = (method: string) => calls.filter((c) => c.method === method).length;
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(options: { canEdit?: boolean; settle?: () => Promise<void> | null } = {}) {
  const hook = renderHook(() =>
    useTicketLock('SAT1', KEY, {
      canEdit: options.canEdit ?? true,
      ...(options.settle ? { settle: options.settle } : {}),
    }),
  );
  await advance(0);
  return hook;
}
const emit = (type: string, data: unknown) => act(async () => FakeSource.all[0]!.emit(type, data));
const change = (event: string, extra: Record<string, unknown> = {}) => ({
  id: '1',
  event,
  key: KEY,
  project: 'SAT1',
  holder: 'u-alice',
  holderName: 'Alice Martin',
  since: '2026-11-26T10:00:00.000Z',
  expiresAt: '2026-11-26T10:05:00.000Z',
  ...extra,
});

describe('lecture du verrou', () => {
  it('à l’ouverture : libre sans verrou, lecture seule quand une autre personne le tient', async () => {
    const free = await mount();
    expect(free.result.current.state).toEqual({ kind: 'free' });
    free.unmount();
    server.held = view('u-alice', 'Alice Martin');
    const held = await mount();
    expect(held.result.current.state).toMatchObject({ kind: 'other', holderName: 'Alice Martin' });
    expect(held.result.current.loss).toBeNull();
  });

  it('une lecture refusée ou en panne ne bloque pas la fiche', async () => {
    vi.mocked(fetch).mockImplementation(async () => json(403, { error: 'forbidden' }));
    const { result } = await mount();
    expect(result.current.state).toEqual({ kind: 'free' });
  });

  it('après une reconnexion du flux, le verrou est relu', async () => {
    const { result } = await mount();
    const before = count('GET');
    server.held = view('u-alice', 'Alice Martin');
    // une coupure puis une réouverture : le flux remet `resync` au premier message qui suit
    await act(async () => {
      const source = FakeSource.all[0]!;
      source.emit('error', undefined);
    });
    await advance(5_000);
    await act(async () => FakeSource.all[FakeSource.all.length - 1]!.emit('heartbeat', {}));
    expect(count('GET')).toBeGreaterThan(before);
    expect(result.current.state).toMatchObject({ kind: 'other' });
  });
});

describe('prise', () => {
  it('la première modification prend le verrou ; les suivantes ne renvoient rien', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    expect(count('PUT')).toBe(1);
    expect(result.current.state.kind).toBe('mine');
    await act(async () => void (await result.current.engage()));
    await act(async () => void (await result.current.engage()));
    expect(count('PUT')).toBe(1);
  });

  it('deux modifications simultanées ne font qu’une prise', async () => {
    const { result } = await mount();
    await act(async () => {
      await Promise.all([result.current.engage(), result.current.engage()]);
    });
    expect(count('PUT')).toBe(1);
  });

  it('une autre personne le tient : rien ne se prend, la modification est refusée', async () => {
    server.held = view('u-alice', 'Alice Martin');
    const { result } = await mount();
    let allowed = true;
    await act(async () => {
      allowed = await result.current.engage();
    });
    expect(allowed).toBe(false);
    expect(count('PUT')).toBe(0);
  });

  it('423 à la prise (prise juste avant par une autre personne) : lecture seule, sans « perte »', async () => {
    server.put = () => json(423, lockedBody());
    const { result } = await mount();
    let allowed = true;
    await act(async () => {
      allowed = await result.current.engage();
    });
    expect(allowed).toBe(false);
    expect(result.current.state).toMatchObject({ kind: 'other', holderName: 'Alice Martin' });
    expect(result.current.loss).toBeNull(); // je ne l'avais pas : je n'ai rien perdu
  });

  it('une panne à la prise ne bloque pas la modification et n’est pas rejouée à chaque frappe', async () => {
    server.put = () => json(503, { error: 'unavailable' });
    const { result } = await mount();
    let allowed = false;
    await act(async () => {
      allowed = await result.current.engage();
    });
    expect(allowed).toBe(true);
    expect(result.current.state.kind).toBe('free');
    await act(async () => void (await result.current.engage()));
    await act(async () => void (await result.current.engage()));
    expect(count('PUT')).toBe(1);
  });

  it('sans droit d’écriture, rien ne se prend', async () => {
    const { result } = await mount({ canEdit: false });
    let allowed = true;
    await act(async () => {
      allowed = await result.current.engage();
    });
    expect(allowed).toBe(false);
    expect(count('PUT')).toBe(0);
  });
});

describe('renouvellement et rendu après inactivité', () => {
  it('renouvelle toutes les minutes tant que l’on édite, et rend le verrou après cinq minutes sans activité', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    expect(count('PUT')).toBe(1);

    await advance(LOCK_RENEW_MS + LOCK_TICK_MS);
    expect(count('PUT')).toBe(2);
    // activité : le délai d'inactivité repart
    await act(async () => void (await result.current.engage()));
    await advance(LOCK_RENEW_MS);
    expect(count('PUT')).toBe(3);
    expect(count('DELETE')).toBe(0);

    // plus aucune activité : le dernier renouvellement part tant que moins de cinq minutes se sont écoulées, puis le verrou est rendu
    await advance(LOCK_IDLE_MS);
    expect(count('DELETE')).toBe(1);
    expect(result.current.state.kind).toBe('free');
    const puts = count('PUT');
    await advance(LOCK_RENEW_MS * 3);
    expect(count('PUT')).toBe(puts); // rendu : plus rien ne le renouvelle
  });

  it('un onglet qui n’a rien modifié ne renouvelle ni ne rend le verrou de la personne', async () => {
    server.held = view(ME, 'Ada'); // tenu par un autre onglet de la même personne
    const { result, unmount } = await mount();
    expect(result.current.state.kind).toBe('mine');
    await advance(LOCK_IDLE_MS + LOCK_RENEW_MS);
    expect(count('PUT')).toBe(0);
    expect(count('DELETE')).toBe(0);
    unmount();
    await advance(0);
    expect(count('DELETE')).toBe(0);
  });

  it('un renouvellement qui reçoit 423 : on m’a repris le verrou, même si l’événement s’est perdu', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    server.put = () => json(423, lockedBody('Paul Manager'));
    await advance(LOCK_RENEW_MS + LOCK_TICK_MS);
    expect(result.current.state).toMatchObject({ kind: 'other', holderName: 'Paul Manager' });
    expect(result.current.loss).toEqual({ holderName: 'Paul Manager' });
    result.current.dismissLoss;
    act(() => result.current.dismissLoss());
    expect(result.current.loss).toBeNull();
  });

  it('un renouvellement qui réussit recale l’état sur ce que dit le serveur', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    server.put = () =>
      json(200, { lock: { ...view(ME, 'Ada'), expiresAt: '2026-11-26T10:30:00.000Z' } });
    await advance(LOCK_RENEW_MS + LOCK_TICK_MS);
    expect(result.current.state).toMatchObject({
      kind: 'mine',
      expiresAt: Date.parse('2026-11-26T10:30:00.000Z'),
    });
  });
});

describe('événements du flux', () => {
  it('pris par une autre personne, puis rendu : lecture seule, puis libre', async () => {
    const { result } = await mount();
    await emit('lock', change('taken'));
    expect(result.current.state).toMatchObject({ kind: 'other', holderName: 'Alice Martin' });
    await emit('lock', change('released'));
    expect(result.current.state).toEqual({ kind: 'free' });
  });

  it('échu : libre ; l’événement d’une autre personne que le titulaire connu ne libère rien', async () => {
    const { result } = await mount();
    await emit('lock', change('taken'));
    await emit('lock', change('released', { holder: 'u-bob', holderName: 'Bob Durand' }));
    expect(result.current.state.kind).toBe('other');
    await emit('lock', change('expired'));
    expect(result.current.state.kind).toBe('free');
  });

  it('les événements d’un autre ticket sont ignorés', async () => {
    const { result } = await mount();
    await emit('lock', change('taken', { key: 'SAT1-REQ-0099' }));
    expect(result.current.state.kind).toBe('free');
  });

  it('repris de force : la personne qui perd le verrou est prévenue (perte), celle qui le prend le tient', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    await emit(
      'lock',
      change('taken_over', { holder: 'u-pm', holderName: 'Paul Manager', previousHolder: ME }),
    );
    expect(result.current.state).toMatchObject({ kind: 'other', holderName: 'Paul Manager' });
    expect(result.current.loss).toEqual({ holderName: 'Paul Manager' });
    // le verrou est ensuite repris par moi (reprise forcée à mon tour) : la perte s'efface
    await emit(
      'lock',
      change('taken_over', { holder: ME, holderName: 'Ada', previousHolder: 'u-pm' }),
    );
    expect(result.current.state.kind).toBe('mine');
    expect(result.current.loss).toBeNull();
  });

  it('un tiers qui reprend à un autre : la fiche suit le nouveau titulaire, sans « perte »', async () => {
    const { result } = await mount();
    await emit('lock', change('taken'));
    await emit(
      'lock',
      change('taken_over', {
        holder: 'u-pm',
        holderName: 'Paul Manager',
        previousHolder: 'u-alice',
      }),
    );
    expect(result.current.state).toMatchObject({ kind: 'other', holderName: 'Paul Manager' });
    expect(result.current.loss).toBeNull();
  });

  it('un événement `released` manqué : la relecture périodique libère la fiche', async () => {
    server.held = view('u-alice', 'Alice Martin');
    const { result } = await mount();
    expect(result.current.state.kind).toBe('other');
    server.held = null; // l'autre personne a rendu, mais l'événement ne nous est jamais parvenu
    await advance(LOCK_RECHECK_MS + LOCK_TICK_MS);
    expect(result.current.state.kind).toBe('free');
  });
});

describe('recalage par un refus d’écriture', () => {
  it('un 423 d’une écriture met la fiche en lecture seule et, si je tenais le verrou, dit la perte', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    act(() => result.current.noteRefused(lockedBody('Paul Manager').lock));
    expect(result.current.state).toMatchObject({ kind: 'other', holderName: 'Paul Manager' });
    expect(result.current.loss).toEqual({ holderName: 'Paul Manager' });
  });

  it('sans verrou tenu auparavant, le refus met en lecture seule sans parler de perte', async () => {
    const { result } = await mount();
    act(() => result.current.noteRefused(lockedBody().lock));
    expect(result.current.state.kind).toBe('other');
    expect(result.current.loss).toBeNull();
  });
});

describe('rendu à la fermeture', () => {
  it('la fiche se ferme : le verrou est rendu après la fin des envois en cours, pas avant', async () => {
    let finish: () => void = () => undefined;
    const sending = new Promise<void>((resolve) => (finish = resolve));
    const { result, unmount } = await mount({ settle: () => sending });
    await act(async () => void (await result.current.engage()));
    unmount();
    await advance(0);
    expect(count('DELETE')).toBe(0); // un envoi est en cours : le verrou reste tenu jusqu'à sa réponse
    finish();
    await advance(0);
    expect(count('DELETE')).toBe(1);
    expect(calls.find((c) => c.method === 'DELETE')!.url).toBe(PATH);
  });

  it('sans envoi en cours, le verrou est rendu tout de suite ; sans verrou tenu, rien n’est envoyé', async () => {
    const mine = await mount();
    await act(async () => void (await mine.result.current.engage()));
    mine.unmount();
    await advance(0);
    expect(count('DELETE')).toBe(1);

    calls = [];
    const none = await mount();
    none.unmount();
    await advance(0);
    expect(count('DELETE')).toBe(0);
  });

  it('l’onglet se ferme (pagehide) : la requête de rendu survit à la page, et seul l’onglet qui édite rend', async () => {
    const editing = await mount();
    await act(async () => void (await editing.result.current.engage()));
    window.dispatchEvent(new Event('pagehide'));
    await advance(0);
    const del = calls.filter((c) => c.method === 'DELETE');
    expect(del).toHaveLength(1);
    expect(del[0]!.keepalive).toBe(true);
    expect(editing.result.current.state.kind).toBe('free');
  });
});

describe('reprise forcée', () => {
  it('réussie : la personne qui reprend tient le verrou', async () => {
    server.held = view('u-alice', 'Alice Martin');
    const { result } = await mount();
    let outcome: Awaited<ReturnType<typeof result.current.takeover>> | undefined;
    await act(async () => {
      outcome = await result.current.takeover();
    });
    expect(outcome).toEqual({ ok: true });
    expect(result.current.state.kind).toBe('mine');
    expect(calls.some((c) => c.method === 'POST' && c.url === `${PATH}/takeover`)).toBe(true);
  });

  it('refusée (pas chef du projet) : le message du serveur, le verrou d’autrui reste', async () => {
    server.held = view('u-alice', 'Alice Martin');
    server.takeover = () =>
      json(403, { error: 'forbidden', message: 'Réservé au chef du projet.', details: [] });
    const { result } = await mount();
    let outcome: Awaited<ReturnType<typeof result.current.takeover>> | undefined;
    await act(async () => {
      outcome = await result.current.takeover();
    });
    expect(outcome).toEqual({ ok: false, message: 'Réservé au chef du projet.' });
    expect(result.current.state.kind).toBe('other');
  });
});

describe('rendu différé (annulation sans modification)', () => {
  it('release rend le verrou après le délai, une seule fois ; sans verrou tenu ou sans modification, rien n’est envoyé', async () => {
    const { result } = await mount();
    result.current.release();
    await advance(LOCK_RELEASE_DELAY_MS);
    expect(count('DELETE')).toBe(0);
    await act(async () => void (await result.current.engage()));
    result.current.release();
    // pas tout de suite : la fiche reste verrouillée pendant le délai
    await advance(LOCK_RELEASE_DELAY_MS - 1);
    expect(count('DELETE')).toBe(0);
    expect(result.current.state.kind).toBe('mine');
    await advance(1);
    expect(count('DELETE')).toBe(1);
    expect(result.current.state.kind).toBe('free');
    result.current.release();
    await advance(LOCK_RELEASE_DELAY_MS);
    expect(count('DELETE')).toBe(1);
  });

  it('release attend la fin d’une prise en cours (ouvrir puis annuler aussitôt)', async () => {
    const { result } = await mount();
    await act(async () => {
      void result.current.engage();
      result.current.release();
    });
    await advance(LOCK_RELEASE_DELAY_MS);
    expect(count('PUT')).toBe(1);
    expect(count('DELETE')).toBe(1);
    expect(result.current.state.kind).toBe('free');
  });

  it('annuler un champ puis en ouvrir un autre dans le délai ne rend ni ne reprend rien (pas de DELETE puis PUT)', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    result.current.release();
    await advance(LOCK_RELEASE_DELAY_MS - 1_000);
    await act(async () => void (await result.current.engage()));
    await advance(LOCK_RELEASE_DELAY_MS * 2);
    expect(count('PUT')).toBe(1);
    expect(count('DELETE')).toBe(0);
    expect(result.current.state.kind).toBe('mine');
  });

  it('un champ ouvert pendant l’attente de la prise (course) empêche le rendu : l’état est relu après l’attente', async () => {
    let answer: (r: Response) => void = () => undefined;
    server.put = () => new Promise<Response>((resolve) => (answer = resolve));
    const { result } = await mount();
    await act(async () => {
      void result.current.engage(); // A s'ouvre : la prise part
      result.current.release(); // A s'annule
    });
    await advance(LOCK_RELEASE_DELAY_MS); // le délai passe, la prise n'a pas encore répondu
    await act(async () => void result.current.engage()); // B s'ouvre
    await act(async () => answer(json(200, { lock: view(ME, 'Ada') })));
    await advance(0);
    expect(count('DELETE')).toBe(0);
    expect(result.current.state.kind).toBe('mine');
  });

  it('l’appelant relit « rien n’est ouvert » au moment de rendre : un envoi parti entre-temps empêche le rendu', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    let idle = true;
    result.current.release(() => idle);
    idle = false;
    await advance(LOCK_RELEASE_DELAY_MS);
    expect(count('DELETE')).toBe(0);
    expect(result.current.state.kind).toBe('mine');
  });

  it('la fermeture de la fiche abandonne le rendu différé (elle rend elle-même le verrou, une seule fois)', async () => {
    const { result, unmount } = await mount();
    await act(async () => void (await result.current.engage()));
    result.current.release();
    unmount();
    await advance(LOCK_RELEASE_DELAY_MS * 2);
    expect(count('DELETE')).toBe(1);
  });

  it('un onglet qui n’a rien modifié ne rend pas le verrou de la personne', async () => {
    server.held = view(ME, 'Ada');
    const { result } = await mount();
    result.current.release();
    await advance(LOCK_RELEASE_DELAY_MS);
    expect(count('DELETE')).toBe(0);
    expect(result.current.state.kind).toBe('mine');
  });
});

describe('perte après expiration', () => {
  it('mon verrou échoit pendant que j’édite, puis une autre personne le prend : alerte de perte, comme une reprise de force', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    await emit('lock', change('expired', { holder: ME, holderName: 'Ada' }));
    expect(result.current.state.kind).toBe('free');
    expect(result.current.loss).toBeNull();
    await emit('lock', change('taken', { holder: 'u-pm', holderName: 'Paul Manager' }));
    expect(result.current.state).toMatchObject({ kind: 'other', holderName: 'Paul Manager' });
    expect(result.current.loss).toEqual({ holderName: 'Paul Manager' });
  });

  it('même chose quand le verrou est pris par une autre personne alors que je le croyais encore tenu (événement d’expiration manqué)', async () => {
    const { result } = await mount();
    await act(async () => void (await result.current.engage()));
    await emit('lock', change('taken', { holder: 'u-pm', holderName: 'Paul Manager' }));
    expect(result.current.loss).toEqual({ holderName: 'Paul Manager' });
  });

  it('une personne qui n’éditait pas n’a rien perdu quand le verrou d’un autre se prend après une expiration', async () => {
    const { result } = await mount();
    await emit('lock', change('expired', { holder: ME, holderName: 'Ada' }));
    await emit('lock', change('taken', { holder: 'u-pm', holderName: 'Paul Manager' }));
    expect(result.current.state.kind).toBe('other');
    expect(result.current.loss).toBeNull();
  });
});
