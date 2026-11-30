// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { TracabiliteView } from './TracabiliteView';
import { tracabiliteResponse } from './reports-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.reports.tracabilite;

/** L'API simulée : session, préférences et lectures/écritures du rapport Traçabilité (L48). */
function stubApi(options: { fail?: 'coverage' | 'matrix' } = {}) {
  const calls: string[] = [];
  const writes: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      if (url === '/auth/session')
        return json(200, {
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
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      const traca = tracabiliteResponse(
        method,
        url,
        init?.body ? JSON.parse(String(init.body)) : undefined,
        { ...options, writes },
      );
      if (traca) return traca;
      return json(404, { error: 'inconnu' });
    }),
  );
  return { calls, writes };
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
      <MemoryRouter initialEntries={['/p/ARI/rapports/tracabilite']}>
        <TracabiliteView project="ARI" />
        <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
      </MemoryRouter>
    </SessionProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('rapport Traçabilité (L48)', () => {
  it('score, règles avec leur taux, matrice et liens suspects rendus depuis les lectures simulées', async () => {
    const { calls } = stubApi();
    mount();

    // lectures du rapport
    await waitFor(() => {
      expect(calls).toContain('GET /v1/projects/ARI/coverage');
      expect(calls).toContain('GET /v1/projects/ARI/trackers');
      expect(calls).toContain('GET /v1/projects/ARI/link-types');
      expect(calls).toContain('GET /v1/projects/ARI/search?q=suspect()&limit=200');
      expect(calls).toContain('GET /v1/projects/ARI/artifacts/ARI-REQ-0002/links');
      expect(
        calls.some(
          (c) =>
            c.startsWith('GET /v1/projects/ARI/matrix?') &&
            c.includes('rows=REQ') &&
            c.includes('cols=TST') &&
            c.includes('type=verifies'),
        ),
      ).toBe(true);
    });

    // score : 13 couverts sur 14 visés = 93 %, anneau nommé
    await expect(screen.findByRole('meter', { name: T.score.title })).resolves.toBeTruthy();
    await waitFor(() => expect(screen.getByText('93 %')).toBeTruthy());
    // règles de l’organisation et du projet, avec leur taux et leur portée
    expect(
      screen.getByText('Toute exigence validée est vérifiée par au moins un test'),
    ).toBeTruthy();
    expect(screen.getByText('Tous les RID sont clos avant la clôture de revue')).toBeTruthy();
    expect(screen.getByText(T.score.scope.organization)).toBeTruthy();
    expect(screen.getByText(T.score.scope.project)).toBeTruthy();
    expect(screen.getByText('90 %')).toBeTruthy();
    expect(screen.getByText('100 %')).toBeTruthy();
    // lien « en défaut » vers la recherche du projet en ATQL
    expect(screen.getByRole('link', { name: '1 en défaut' }).getAttribute('href')).toBe(
      `/p/ARI/recherche?atql=${encodeURIComponent('tracker = REQ AND status = "validated" AND notLinked("verifies")')}`,
    );

    // matrice : en-têtes de colonnes, lignes, cases lien / suspect / vide
    const table = await screen.findByRole('table', {
      name: 'Matrice de traçabilité, lien « vérifie »',
    });
    expect(within(table).getByRole('columnheader', { name: 'ARI-TST-0001' })).toBeTruthy();
    expect(within(table).getByRole('rowheader', { name: /ARI-REQ-0003/ })).toBeTruthy();
    expect(within(table).getByText('✓', { exact: false }).getAttribute('aria-label')).toBe(
      T.matrix.linkedCell('ARI-REQ-0001', 'ARI-TST-0001'),
    );
    expect(within(table).getByText('!').getAttribute('aria-label')).toBe(
      T.matrix.suspectCell('ARI-REQ-0002', 'ARI-TST-0002'),
    );
    // la ligne non couverte est dite en toutes lettres
    expect(within(table).getByText(T.matrix.uncovered)).toBeTruthy();

    // liens suspects : un lien, présélectionné, acquittement groupé
    await waitFor(() => {
      const box = screen.getByRole('checkbox', {
        name: /ARI-REQ-0002 vérifie ARI-TST-0002/,
      }) as HTMLInputElement;
      expect(box.getAttribute('aria-checked') ?? String(box.checked)).toBe('true');
    });
    expect(screen.getByRole('button', { name: T.suspects.acquit(1) })).toBeTruthy();
  });

  it('une cellule vide crée un lien (POST …/artifacts/:key/links), puis relit', async () => {
    const { calls, writes } = stubApi();
    mount();
    const add = await screen.findByRole('button', {
      name: T.matrix.create('ARI-REQ-0003', 'ARI-TST-0001'),
    });
    await userEvent.click(add);
    await waitFor(() =>
      expect(
        writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/artifacts/ARI-REQ-0003/links' &&
            JSON.stringify(w.body) === JSON.stringify({ to: 'ARI-TST-0001', type: 'verifies' }),
        ),
      ).toBe(true),
    );
    // la matrice est relue après création
    await waitFor(() =>
      expect(calls.filter((c) => c.includes('/matrix?')).length).toBeGreaterThanOrEqual(2),
    );
  });

  it('« Acquitter N liens » poste clear-suspect sur chaque lien sélectionné', async () => {
    const { writes } = stubApi();
    mount();
    const button = await screen.findByRole('button', { name: T.suspects.acquit(1) });
    await userEvent.click(button);
    await waitFor(() =>
      expect(
        writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/links/l-suspect/clear-suspect',
        ),
      ).toBe(true),
    );
    // toast d’acquittement
    await waitFor(() => expect(screen.getByText(T.suspects.acquitted(1))).toBeTruthy());
  });

  it('une panne de lecture affiche l’état d’erreur avec « Réessayer » (rechargement de la lecture, pas de la page)', async () => {
    const { calls } = stubApi({ fail: 'coverage' });
    mount();
    await screen.findByRole('alert');
    expect(screen.getByText(T.loadError.title)).toBeTruthy();
    const before = calls.filter((c) => c.endsWith('/coverage')).length;
    await userEvent.click(screen.getByRole('button', { name: T.loadError.retry }));
    await waitFor(() =>
      expect(calls.filter((c) => c.endsWith('/coverage')).length).toBeGreaterThan(before),
    );
  });
});
