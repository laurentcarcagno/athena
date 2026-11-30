// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ActiviteView } from './ActiviteView';
import { activiteResponse } from './reports-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.reports.activite;

const TRACKERS = [
  { key: 'RSK', name: 'Risques' },
  { key: 'REQ', name: 'Exigences' },
  { key: 'BUG', name: 'Anomalies' },
];

const session = () =>
  json(200, {
    authenticated: true,
    csrf: 'x',
    user: {
      id: 'u1',
      username: 'pm.dev',
      name: 'Pierre',
      email: null,
      roles: ['athena-pm', 'athena-team-member'],
      groups: [],
    },
  });

/** L'API simulée : session, trackers du projet et lectures du rapport Activité (L50) ; `fail` force une 500. */
function stubApi(options: { fail?: 'activity'; empty?: boolean } = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url === '/auth/session') return session();
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/projects/ARI/trackers') return json(200, TRACKERS);
      if (options.empty && url.startsWith('/v1/projects/ARI/activity'))
        return json(200, { items: [], next: null, people: [] });
      const act = activiteResponse(String(init?.method ?? 'GET'), url, options);
      if (act) return act;
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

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
}

let lastSearch = '';
function SearchProbe() {
  lastSearch = useLocation().search;
  return null;
}

function mount(entry = '/p/ARI/rapports/activite') {
  return render(
    <SessionProvider>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/p/:p/rapports/activite" element={<ActiviteView project="ARI" />} />
        </Routes>
        <SearchProbe />
      </MemoryRouter>
    </SessionProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  lastSearch = '';
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('rapport Activité (L50)', () => {
  it('flux du plus récent au plus ancien : date, personne, phrase de l’événement, ticket en lien', async () => {
    stubApi();
    mount();
    const table = await screen.findByRole('table', { name: T.tableCaption('ARI') });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    expect(rows[0]?.textContent).toContain('Alice');
    expect(rows[0]?.textContent).toContain('a créé le ticket');
    expect(rows[1]?.textContent).toContain('Bob');
    expect(rows[1]?.textContent).toContain('a fait passer de');
    expect(rows[1]?.textContent).toContain('open');
    expect(rows[1]?.textContent).toContain('in_progress');
    expect(rows[2]?.textContent).toContain('a modifié');
    expect(rows[2]?.textContent).toContain('title');
    expect(rows[2]?.textContent).toContain('priority');
    expect(rows[3]?.textContent).toContain('a commenté');
    // ticket en lien vers la fiche
    expect(
      within(rows[0]!)
        .getByRole('link', { name: 'Ticket ARI-RSK-0001 du tracker RSK' })
        .getAttribute('href'),
    ).toBe('/p/ARI/a/ARI-RSK-0001');
  });

  it('« Voir les événements plus anciens » charge la page suivante par curseur et l’ajoute', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    mount();
    const more = await screen.findByRole('button', { name: T.older });
    await user.click(more);
    await waitFor(() =>
      expect(
        calls.some(
          (u) => u === '/v1/projects/ARI/activity?before=2026-11-29T10%3A00%3A00.000Z%7Ce4',
        ),
      ).toBe(true),
    );
    const table = screen.getByRole('table', { name: T.tableCaption('ARI') });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    expect(rows[4]?.textContent).toContain('ARI-BUG-0007');
    // plus de page suivante : le bouton disparaît
    expect(screen.queryByRole('button', { name: T.older })).toBeNull();
  });

  it('les filtres posent ?t= / ?a= / ?k= dans l’adresse et relisent le flux filtré', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    const { container } = mount();
    await screen.findByRole('table', { name: T.tableCaption('ARI') });
    // filtre type d’événement = « Transitions »
    const selects = container.querySelectorAll('.ath-reports__select .ath-select__button');
    await user.click(selects[2]!);
    await user.click(await screen.findByRole('option', { name: T.kinds.transition }));
    expect(lastSearch).toBe('?k=transition');
    await waitFor(() =>
      expect(calls.some((u) => u === '/v1/projects/ARI/activity?kind=transition')).toBe(true),
    );
    const table = screen.getByRole('table', { name: T.tableCaption('ARI') });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain('a fait passer de');
    // filtre tracker = RSK par-dessus : les deux filtres sont posés
    await user.click(container.querySelectorAll('.ath-reports__select .ath-select__button')[0]!);
    await user.click(await screen.findByRole('option', { name: 'Risques (RSK)' }));
    expect(lastSearch).toContain('t=RSK');
    expect(lastSearch).toContain('k=transition');
    await waitFor(() =>
      expect(calls.some((u) => u.includes('tracker=RSK') && u.includes('kind=transition'))).toBe(
        true,
      ),
    );
    // aucun événement RSK n’est une transition : état vide dit
    expect(await screen.findByText(T.empty, { exact: false })).toBeTruthy();
  });

  it('flux en panne : état d’erreur avec « Réessayer », puis la lecture repart', async () => {
    const user = userEvent.setup();
    stubApi({ fail: 'activity' });
    mount();
    expect(await screen.findByText(T.loadError.title)).toBeTruthy();
    stubApi(); // la panne est levée
    await user.click(screen.getByRole('button', { name: T.loadError.retry }));
    expect(await screen.findByRole('table', { name: T.tableCaption('ARI') })).toBeTruthy();
  });

  it('état vide : aucun événement, pas de tableau', async () => {
    stubApi({ empty: true });
    mount();
    expect(await screen.findByText(T.empty, { exact: false })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
