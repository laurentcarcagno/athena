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
import { ConformiteView } from './ConformiteView';
import { conformiteResponse } from './reports-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const T = fr.reports.conformite;

/** L'API simulée : session (pm, manager du projet), préférences et lectures/écritures du rapport Conformité (L49). */
function stubApi(options: { fail?: 'conformity' | 'template' } = {}) {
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
      if (url === '/v1/projects/ARI/members')
        return json(200, [{ subject: 'u1', username: 'pm.dev', role: 'manager' }]);
      const conf = conformiteResponse(
        method,
        url,
        init?.body ? JSON.parse(String(init.body)) : undefined,
        { ...options, writes },
      );
      if (conf) return conf;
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
      <MemoryRouter initialEntries={['/p/ARI/rapports/conformite']}>
        <ConformiteView project="ARI" />
        <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
      </MemoryRouter>
    </SessionProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:fake'),
    configurable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  // jsdom n’imite pas Blob.text() : lecture du CSV par FileReader
  if (typeof File.prototype.text !== 'function') {
    File.prototype.text = function (this: File) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(this);
      });
    };
  }
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
  resetSharedEventStream();
});

/** Le bouton du i-ème sélecteur (ui-v2 `Select`) dans `scope`. */
const selectButton = (scope: ParentNode, index: number): HTMLElement =>
  scope.querySelectorAll('.ath-select__button')[index] as HTMLElement;

describe('rapport Conformité (L49)', () => {
  it('lectures et rendu : conformité (taux, tableau des clauses), matrice de tailoring, phases et gate', async () => {
    const { calls } = stubApi();
    mount();

    // les lectures du rapport, consignées
    await waitFor(() => {
      expect(calls).toContain('GET /v1/projects/ARI/conformity');
      expect(calls).toContain('GET /v1/projects/ARI/tailoring');
      expect(calls).toContain('GET /v1/projects/ARI/template');
    });

    // conformité : taux 50 %, compte des applicabilités, catégorie choisie
    expect(await screen.findByText('50 %')).toBeTruthy();
    expect(screen.getByText(T.conformity.counts(2, 1, 1, 0))).toBeTruthy();
    // tableau des clauses : référence en lien, applicabilité, preuves, couverture
    const table = screen.getByRole('table', {
      name: T.conformity.tableCaption('ARI', 'C'),
    });
    expect(within(table).getByRole('link', { name: '5.2.1' }).getAttribute('href')).toBe(
      '/p/ARI/a/ARI-NORM-0001',
    );
    expect(within(table).getByText(T.conformity.applicabilities.modified)).toBeTruthy();
    expect(within(table).getByText(T.conformity.applicabilities.not_applicable)).toBeTruthy();
    expect(within(table).getByRole('link', { name: 'ARI-DOC-0007' })).toBeTruthy();
    expect(within(table).getByText(T.conformity.noEvidence)).toBeTruthy();
    expect(within(table).getAllByText(T.conformity.notRequired).length).toBeGreaterThan(0);
    expect(within(table).getByText(T.conformity.yes)).toBeTruthy();
    expect(within(table).getByText(T.conformity.no)).toBeTruthy();

    // matrice de tailoring : en-têtes de catégories, cellules A / M / N nommées
    const matrix = screen.getByRole('table', { name: T.tailoring.tableLabel });
    expect(within(matrix).getByRole('columnheader', { name: 'C' })).toBeTruthy();
    expect(within(matrix).getByRole('columnheader', { name: 'D' })).toBeTruthy();
    expect(
      within(matrix).getByRole('button', {
        name: T.tailoring.edit('5.2.2', 'C'),
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        T.tailoring.cellLabel('5.2.2', 'C', T.conformity.applicabilities.modified, true),
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        T.tailoring.cellLabel('5.2.9', 'D', T.conformity.applicabilities.not_applicable, true),
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        T.tailoring.cellLabel('5.2.1', 'C', T.conformity.applicabilities.applicable, false),
      ),
    ).toBeTruthy();

    // phases et gate : phase en cours, critères (manuel à confirmer), décision
    expect(screen.getByRole('heading', { level: 2, name: T.phases.title })).toBeTruthy();
    expect(screen.getByText(/Gabarit spatial — version 1\.0/)).toBeTruthy();
    expect(screen.getByText(T.phases.gate.phase('Construction', 'gate'))).toBeTruthy();
    expect(screen.getByText('Toutes les exigences sont vérifiées')).toBeTruthy();
    expect(screen.getByText(T.phases.gate.unmet(2))).toBeTruthy();
    expect(screen.getByText(T.phases.gate.toConfirm)).toBeTruthy();
    expect(screen.getByText(T.phases.gate.met)).toBeTruthy();
    expect(screen.getByRole('button', { name: T.phases.gate.confirm })).toBeTruthy();
    expect(screen.getByText(T.phases.current)).toBeTruthy();
    expect(screen.getByText(T.phases.offTemplate)).toBeTruthy();
    expect(screen.getAllByText(T.phases.gate.decisions.go).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: T.phases.gate.advance('acceptance') })).toBeTruthy();
  });

  it('importer des clauses : POST …/clauses/import avec le CSV, rapport ligne par ligne rendu', async () => {
    const { writes } = stubApi();
    const user = userEvent.setup();
    mount();
    await screen.findByText('50 %');
    await user.click(screen.getByRole('button', { name: T.actions.import }));
    const dialog = await screen.findByRole('dialog', { name: T.importDialog.title });
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(
      input,
      new File(['reference;titre\n5.2.10;Nouvelle clause'], 'clauses.csv', { type: 'text/csv' }),
    );
    await user.type(within(dialog).getByLabelText(T.importDialog.standard), 'ECSS-M-ST-10C');
    await user.click(within(dialog).getByRole('button', { name: T.importDialog.run }));
    await waitFor(() =>
      expect(
        writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/clauses/import' &&
            (w.body as { csv?: string }).csv === 'reference;titre\n5.2.10;Nouvelle clause' &&
            (w.body as { standard?: string }).standard === 'ECSS-M-ST-10C',
        ),
      ).toBe(true),
    );
    // le rapport ligne par ligne est rendu dans la modale
    await waitFor(() =>
      expect(within(dialog).getByText(T.importDialog.statuses.created)).toBeTruthy(),
    );
    expect(within(dialog).getByText(T.importDialog.statuses.error)).toBeTruthy();
    expect(within(dialog).getByText('référence manquante')).toBeTruthy();
  });

  it('tailoring : la modale pose un PUT …/tailoring (non applicable + justification), ou un DELETE pour rendre applicable', async () => {
    const { writes } = stubApi();
    const user = userEvent.setup();
    mount();
    const matrix = await screen.findByRole('table', { name: T.tailoring.tableLabel });
    await user.click(within(matrix).getByRole('button', { name: T.tailoring.edit('5.2.1', 'C') }));
    const dialog = await screen.findByRole('dialog', {
      name: T.tailoring.dialog.title('5.2.1'),
    });
    // applicabilité « non applicable » + justification → PUT
    await user.click(selectButton(dialog, 0));
    await user.click(
      await screen.findByRole('option', { name: T.conformity.applicabilities.not_applicable }),
    );
    await user.type(
      within(dialog).getByLabelText(T.tailoring.dialog.justification),
      'hors périmètre interne',
    );
    await user.click(within(dialog).getByRole('button', { name: T.tailoring.dialog.save }));
    await waitFor(() =>
      expect(
        writes.some(
          (w) =>
            w.method === 'PUT' &&
            w.url === '/v1/projects/ARI/tailoring' &&
            JSON.stringify(w.body) ===
              JSON.stringify({
                clause: '5.2.1',
                category: 'C',
                applicability: 'not_applicable',
                justification: 'hors périmètre interne',
              }),
        ),
      ).toBe(true),
    );
    // « applicable » retire le tailoring : DELETE …/tailoring/C/5.2.2
    await user.click(within(matrix).getByRole('button', { name: T.tailoring.edit('5.2.2', 'C') }));
    const dialog2 = await screen.findByRole('dialog', {
      name: T.tailoring.dialog.title('5.2.2'),
    });
    await user.click(selectButton(dialog2, 0));
    await user.click(
      await screen.findByRole('option', { name: T.conformity.applicabilities.applicable }),
    );
    await user.click(within(dialog2).getByRole('button', { name: T.tailoring.dialog.save }));
    await waitFor(() =>
      expect(
        writes.some((w) => w.method === 'DELETE' && w.url === '/v1/projects/ARI/tailoring/C/5.2.2'),
      ).toBe(true),
    );
  });

  it('gate : confirmer un critère manuel (PUT …/phase/criteria), puis no-go avec note (POST …/phase/advance)', async () => {
    const { writes } = stubApi();
    const user = userEvent.setup();
    mount();
    await screen.findByText(T.phases.gate.title);
    // critère manuel « Revue de sécurité tenue » : confirmer
    await user.click(screen.getByRole('button', { name: T.phases.gate.confirm }));
    await waitFor(() =>
      expect(
        writes.some(
          (w) =>
            w.method === 'PUT' &&
            w.url === '/v1/projects/ARI/template/phase/criteria' &&
            JSON.stringify(w.body) ===
              JSON.stringify({
                stage: 'exit',
                label: 'Revue de sécurité tenue',
                checked: true,
              }),
        ),
      ).toBe(true),
    );
    // décision no-go + note → POST …/phase/advance (le bouton est actif même critères non remplis)
    const form = document.querySelector('.ath-reports__conf-gate-form') as HTMLElement;
    await user.click(selectButton(form, 0));
    await user.click(await screen.findByRole('option', { name: T.phases.gate.decisions.no_go }));
    await user.type(screen.getByLabelText(T.phases.gate.note), 'critères non remplis');
    await user.click(screen.getByRole('button', { name: T.phases.gate.recordNoGo }));
    await waitFor(() =>
      expect(
        writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url === '/v1/projects/ARI/template/phase/advance' &&
            JSON.stringify(w.body) ===
              JSON.stringify({ decision: 'no_go', note: 'critères non remplis' }),
        ),
      ).toBe(true),
    );
  });

  it('export : GET …/conformity/export, puis téléchargement du nom rendu par l’API', async () => {
    const { calls } = stubApi();
    const user = userEvent.setup();
    mount();
    await screen.findByText('50 %');
    await user.click(screen.getByRole('button', { name: T.actions.export }));
    await waitFor(() =>
      expect(calls.some((c) => c.startsWith('GET /v1/projects/ARI/conformity/export'))).toBe(true),
    );
    await waitFor(() => expect(vi.mocked(URL.createObjectURL)).toHaveBeenCalled());
  });

  it('une panne de lecture affiche l’état d’erreur avec « Réessayer » (rechargement de la lecture)', async () => {
    const { calls } = stubApi({ fail: 'conformity' });
    const user = userEvent.setup();
    mount();
    await screen.findByRole('alert');
    expect(screen.getByText(T.loadError.title)).toBeTruthy();
    const before = calls.filter((c) => c.endsWith('/conformity')).length;
    await user.click(screen.getByRole('button', { name: T.loadError.retry }));
    await waitFor(() =>
      expect(calls.filter((c) => c.endsWith('/conformity')).length).toBeGreaterThan(before),
    );
  });
});
