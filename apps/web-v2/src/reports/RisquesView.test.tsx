// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { RisquesView } from './RisquesView';
import { risquesResponse } from './reports-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.reports.risques;

const session = () =>
  json(200, {
    authenticated: true,
    csrf: 'x',
    user: {
      id: 'u1',
      username: 'qa.dev',
      name: 'Quentin',
      email: null,
      roles: ['athena-qa', 'athena-team-member'],
      groups: [],
    },
  });

/** L'API simulée : session et lectures du rapport Risques (L50) ; `fail` force une 500. */
function stubApi(options: { fail?: 'risk-matrix' | 'search' } = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url === '/auth/session') return session();
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      const risks = risquesResponse(String(init?.method ?? 'GET'), url, options);
      if (risks) return risks;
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

function mount() {
  return render(
    <SessionProvider>
      <MemoryRouter initialEntries={['/p/ARI/rapports/risques']}>
        <RisquesView project="ARI" />
      </MemoryRouter>
    </SessionProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('rapport Risques (L50)', () => {
  it('matrice 5 × 5 : 25 cases, score écrit dans chacune, compte dans les cases peuplées, 4 paliers nommés', async () => {
    stubApi();
    mount();
    const table = await screen.findByRole('table', { name: T.matrix.tableLabel });
    // en-têtes : 5 colonnes « Impact n » et 5 lignes « Probabilité n » (5 en haut)
    expect(within(table).getAllByRole('columnheader')).toHaveLength(6);
    expect(within(table).getByRole('columnheader', { name: 'Impact 5' })).toBeTruthy();
    const rowheaders = within(table).getAllByRole('rowheader');
    expect(rowheaders).toHaveLength(5);
    expect(rowheaders[0]?.textContent).toContain('Probabilité 5');
    expect(rowheaders[4]?.textContent).toContain('Probabilité 1');
    // 25 cases, chacune avec son score écrit (ligne probabilité 5 : impacts 1 à 5, donc score 25 en dernière)
    const cells = within(table).getAllByRole('cell');
    expect(cells).toHaveLength(25);
    expect(cells[4]?.textContent).toContain('25'); // probabilité 5 × impact 5
    expect(cells[4]?.getAttribute('aria-label')).toBe(T.matrix.cellLabel(5, 5, 25, 'Critique', 1));
    expect(cells[20]?.textContent).toContain('1'); // probabilité 1 × impact 1
    // la case (3,3) porte le score 9, le compte 1 et le palier modéré
    const cell33 = cells.find((c) => c.getAttribute('aria-label')?.includes('score 9'));
    expect(cell33?.textContent).toContain('1');
    expect(cell33?.getAttribute('aria-label')).toBe(T.matrix.cellLabel(3, 3, 9, 'Modéré', 1));
    // légende : les quatre paliers nommés avec leur compte
    const legend = screen.getByRole('list', { name: T.matrix.legendLabel });
    for (const [band, count] of [
      ['Faible', '0'],
      ['Modéré', '1'],
      ['Élevé', '0'],
      ['Critique', '2'],
    ] as const) {
      const item = within(legend).getByText(band).closest('li');
      expect(item?.textContent).toContain(count);
    }
    // résumé de la matrice
    expect(screen.getByText(T.matrix.summary(3))).toBeTruthy();
  });

  it('registre : risques du plus critique au moins, criticité écrite avec le palier, statut en pastille', async () => {
    stubApi();
    mount();
    expect(await screen.findByRole('heading', { level: 2, name: T.list.title })).toBeTruthy();
    // résumé : 3 ouverts (le clos n’est pas compté) : 2 critiques, 1 modéré
    expect(screen.getByText(T.list.summary(3, 2, 0, 1, 0))).toBeTruthy();
    const table = screen.getByRole('table', { name: T.list.tableCaption('ARI') });
    const rows = within(table).getAllByRole('row').slice(1); // sans l’en-tête
    expect(rows).toHaveLength(4);
    expect(rows[0]?.textContent).toContain('ARI-RSK-0001');
    expect(rows[0]?.textContent).toContain('25');
    expect(rows[0]?.textContent).toContain('Critique');
    expect(rows[2]?.textContent).toContain('ARI-RSK-0003');
    expect(rows[2]?.textContent).toContain('9');
    expect(rows[2]?.textContent).toContain('Modéré');
    expect(rows[3]?.textContent).toContain('ARI-RSK-0004'); // clos, rendu aussi
    expect(rows[3]?.textContent).toContain('Clos');
    // clé en lien vers la fiche du ticket
    expect(within(rows[0]!).getByRole('link', { name: 'ARI-RSK-0001' }).getAttribute('href')).toBe(
      '/p/ARI/a/ARI-RSK-0001',
    );
  });

  it('matrice en panne : état d’erreur avec « Réessayer », puis la lecture repart', async () => {
    const user = userEvent.setup();
    const calls = stubApi({ fail: 'risk-matrix' });
    mount();
    expect(await screen.findByText(T.loadError.title)).toBeTruthy();
    expect(calls.filter((u) => u === '/v1/projects/ARI/risk-matrix')).toHaveLength(1);
    // « Réessayer » relit la matrice (la panne est levée ici ; le registre était lisible)
    stubApi();
    await user.click(screen.getByRole('button', { name: T.loadError.retry }));
    expect(await screen.findByRole('table', { name: T.matrix.tableLabel })).toBeTruthy();
  });

  it('registre illisible (500) : état d’erreur dans la section registre, la matrice reste lisible', async () => {
    stubApi({ fail: 'search' });
    mount();
    expect(await screen.findByRole('table', { name: T.matrix.tableLabel })).toBeTruthy();
    expect(screen.getAllByText(T.loadError.title)).toHaveLength(1); // seule la section registre est en erreur
    expect(screen.getByRole('button', { name: T.loadError.retry })).toBeTruthy();
  });

  it('état vide : aucun risque', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session') return session();
        if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
        if (url === '/v1/projects/ARI/risk-matrix')
          return json(200, { cells: [], top: [], total: 0 });
        if (url.startsWith('/v1/projects/ARI/search')) return json(200, { total: 0, hits: [] });
        return json(404, { error: 'inconnu' });
      }),
    );
    mount();
    expect(await screen.findByText(T.matrix.empty, { exact: false })).toBeTruthy();
    await waitFor(() => expect(screen.getByText(T.list.empty, { exact: false })).toBeTruthy());
  });
});
