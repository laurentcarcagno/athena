// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { fr } from '../i18n/fr';
import { FavoriteToggle } from './FavoriteToggle';
import { PinsContext, usePinStore, useVisit } from './pins';
import { pinEntryOf, type PinEntry } from './pins-model';
import { toastQueue } from './toasts';

const F = fr.pins;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

/** `GET /v1/me/pins` (un favori, un récent), `PUT …/favorite` et `POST …/visit` consignés ; `refuse` : le PUT répond 500. */
function stubPins(options: { refuse?: boolean } = {}): Call[] {
  const calls: Call[] = [];
  let favorites = [
    { id: 'f1', kind: 'tracker', project: 'SAT1', ref: 'REQ', label: 'Exigences', favorite: true },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      const body = init?.body !== undefined ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, ...(body !== undefined ? { body } : {}) });
      if (url === '/v1/me/pins' && method === 'GET')
        return json(200, {
          favorites,
          recents: [
            {
              id: 'r1',
              kind: 'item',
              project: 'SAT1',
              ref: 'SAT1-REQ-0007',
              label: 'Ancien',
              favorite: false,
            },
          ],
        });
      if (url === '/v1/me/pins/favorite') {
        if (options.refuse) return json(500, { error: 'panne' });
        const b = body as PinEntry & { favorite: boolean };
        favorites = b.favorite
          ? [...favorites, { id: 'f2', ...b }]
          : favorites.filter((p) => !(p.kind === b.kind && p.ref === b.ref));
        return new Response(null, { status: 204 });
      }
      if (url === '/v1/me/pins/visit') return new Response(null, { status: 204 });
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

/** La coque réduite au magasin : les favoris rendus en liste (comme le rail), une étoile et une visite. */
function Harness({ write, entry }: { write: boolean; entry: PinEntry | null }) {
  const store = usePinStore(true, write);
  return (
    <PinsContext.Provider value={store}>
      <ul aria-label="favoris">
        {store.favorites.map((p) => (
          <li key={p.id}>{p.label}</li>
        ))}
      </ul>
      <Page entry={entry} />
      <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
    </PinsContext.Provider>
  );
}

function Page({ entry }: { entry: PinEntry | null }) {
  useVisit(entry);
  return <FavoriteToggle entry={entry} subject={F.subjects.item('SAT1-REQ-0042')} />;
}

const ENTRY = pinEntryOf('item', 'SAT1', 'SAT1-REQ-0042', 'Capteur stellaire')!;

beforeEach(() => {
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => vi.unstubAllGlobals());

describe('étoile « Favori » et visites (L81)', () => {
  it('ouvrir un ticket enregistre une visite, une seule fois, puis relit les favoris', async () => {
    const calls = stubPins();
    const view = render(<Harness write entry={ENTRY} />);
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'POST')).toEqual([
        { method: 'POST', url: '/v1/me/pins/visit', body: ENTRY },
      ]),
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.url === '/v1/me/pins' && c.method === 'GET')).toHaveLength(2),
    );
    // un nouveau titre n'est pas une seconde visite
    view.rerender(<Harness write entry={{ ...ENTRY, label: 'Capteur stellaire v2' }} />);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('l’étoile met le ticket en favori puis l’en retire : PUT, liste à jour, toasts', async () => {
    const calls = stubPins();
    const user = userEvent.setup();
    render(<Harness write entry={ENTRY} />);
    const star = await screen.findByRole('button', {
      name: F.label(F.subjects.item('SAT1-REQ-0042')),
    });
    expect(star.getAttribute('aria-pressed')).toBe('false');
    await user.click(star);
    const list = screen.getByRole('list', { name: 'favoris' });
    await waitFor(() => expect(within(list).getByText('Capteur stellaire')).toBeTruthy());
    expect(await screen.findByText(F.added('Capteur stellaire'))).toBeTruthy();
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'));
    await user.click(star);
    await waitFor(() => expect(within(list).queryByText('Capteur stellaire')).toBeNull());
    expect(await screen.findByText(F.removed('Capteur stellaire'))).toBeTruthy();
    expect(calls.filter((c) => c.method === 'PUT')).toEqual([
      { method: 'PUT', url: '/v1/me/pins/favorite', body: { ...ENTRY, favorite: true } },
      { method: 'PUT', url: '/v1/me/pins/favorite', body: { ...ENTRY, favorite: false } },
    ]);
  });

  it('un refus de l’API remet la liste et le dit', async () => {
    stubPins({ refuse: true });
    const user = userEvent.setup();
    render(<Harness write entry={ENTRY} />);
    const star = await screen.findByRole('button', {
      name: F.label(F.subjects.item('SAT1-REQ-0042')),
    });
    await user.click(star);
    expect(await screen.findByText(F.failed('Capteur stellaire'))).toBeTruthy();
    const list = screen.getByRole('list', { name: 'favoris' });
    expect(within(list).queryByText('Capteur stellaire')).toBeNull();
    expect(star.getAttribute('aria-pressed')).toBe('false');
  });

  it('sans droit d’écriture (directeur) : ni étoile ni visite ; hors de la coque : rien', async () => {
    const calls = stubPins();
    render(<Harness write={false} entry={ENTRY} />);
    await waitFor(() => expect(calls.map((c) => c.url)).toContain('/v1/me/pins'));
    expect(screen.queryByRole('button', { name: /Favori/ })).toBeNull();
    expect(calls.some((c) => c.method !== 'GET')).toBe(false);
    const alone = render(<FavoriteToggle entry={ENTRY} subject="x" />);
    expect(alone.container.querySelector('button')).toBeNull();
  });
});
