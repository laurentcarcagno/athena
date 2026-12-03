// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { USERS_RESPONSE } from '../settings/settings-test-stub';
import { PortfoliosScreen } from './PortfoliosScreen';
import { PortfolioScreen } from './PortfolioScreen';
import { portfolioResponses } from './portfolio-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const A = fr.portfolioAdmin;

interface Write {
  method: string;
  url: string;
  body?: unknown;
}

/** Les lectures des écrans de portefeuille (`portfolioResponses`), les comptes, les projets, et les écritures du lot L79 (consignées). */
function stubApi(roles: string[]): Write[] {
  const writes: Write[] = [];
  const read = portfolioResponses([], { roles });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      const body = init?.body !== undefined ? JSON.parse(String(init.body)) : undefined;
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: { id: 'u1', username: 'pmo.dev', name: 'Paula', email: null, roles, groups: [] },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/users') return json(200, USERS_RESPONSE);
      if (url === '/v1/projects')
        return json(200, [
          { key: 'SAT1', name: 'Logiciel de vol' },
          { key: 'ARI', name: 'Ariane' },
        ]);
      if (method !== 'GET' && /^\/v1\/portfolios(\/[^/]+(\/projects\/[^/]+)?)?$/.test(url)) {
        writes.push({ method, url, ...(body !== undefined ? { body } : {}) });
        if (method === 'DELETE' && /^\/v1\/portfolios\/[^/]+$/.test(url))
          return new Response(null, { status: 204 });
        return json(method === 'POST' ? 201 : 200, {});
      }
      return read(method, url, body) ?? json(404, { error: 'inconnu' });
    }),
  );
  return writes;
}

class FakeSource {
  readyState = 1;
  addEventListener() {}
  close() {
    this.readyState = 2;
  }
}

function shell(roles: string[]): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
    readableFeatures: true,
    project: { status: 'loading' },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}</output>;
}

function mount(entry: string, roles: string[]) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/portefeuilles" element={<PortfoliosScreen />} />
            <Route path="/portefeuilles/:cle" element={<PortfolioScreen />} />
          </Routes>
          <Where />
          <ToastRegion
            queue={toastQueue}
            label={fr.shell.toasts}
            closeLabel={fr.shell.closeToast}
          />
        </MemoryRouter>
      </SessionProvider>
    </ShellContext.Provider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('EventSource', FakeSource as unknown as typeof EventSource);
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetSharedEventStream();
});

describe('portefeuilles : créer, modifier, supprimer (L79)', () => {
  it('le PMO crée un portefeuille : clé mise en forme, clé prise refusée, aperçu, POST, page ouverte', async () => {
    const writes = stubApi(['athena-pmo']);
    const user = userEvent.setup();
    mount('/portefeuilles', ['athena-pmo']);
    await user.click(await screen.findByRole('button', { name: A.create }));
    const dialog = await screen.findByRole('dialog', { name: A.form.createTitle });
    const key = within(dialog).getByRole('textbox', { name: A.form.key });
    await user.type(key, 'Obs');
    await user.type(within(dialog).getByRole('textbox', { name: A.form.name }), 'Observation 2');
    expect(within(dialog).getByText(A.form.problems.keyTaken('obs'))).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: A.form.confirm }).hasAttribute('disabled'),
    ).toBe(true);
    await user.clear(key);
    await user.type(key, 'Sol Nouveau');
    expect(within(dialog).getByText(A.form.keyNormalized('sol-nouveau'))).toBeTruthy();
    expect(within(dialog).getByRole('status').textContent).toContain(
      A.form.previewCreate('Observation 2', 'sol-nouveau'),
    );
    await user.click(within(dialog).getByRole('button', { name: A.form.confirm }));
    await waitFor(() =>
      expect(writes).toEqual([
        {
          method: 'POST',
          url: '/v1/portfolios',
          body: { key: 'sol-nouveau', name: 'Observation 2', owner: null },
        },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/portefeuilles/sol-nouveau'),
    );
  });

  it('un chef de projet ne voit ni « Créer », ni « Modifier », ni « Supprimer »', async () => {
    stubApi(['athena-pm']);
    mount('/portefeuilles/obs', ['athena-pm']);
    expect(await screen.findByRole('heading', { level: 1, name: 'Observation' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: A.edit })).toBeNull();
    expect(screen.queryByRole('button', { name: A.removeAction })).toBeNull();
  });

  it('modifier : responsable retrouvé parmi les comptes, PATCH des seuls changements ; supprimer : impact, DELETE, retour à la liste', async () => {
    const writes = stubApi(['athena-admin']);
    const user = userEvent.setup();
    mount('/portefeuilles/obs', ['athena-admin']);
    await user.click(await screen.findByRole('button', { name: A.edit }));
    const dialog = await screen.findByRole('dialog', { name: A.form.editTitle('Observation') });
    const name = within(dialog).getByRole('textbox', { name: A.form.name });
    await user.clear(name);
    await user.type(name, 'Observation de la Terre');
    expect(within(dialog).getByRole('status').textContent).toContain(
      A.form.changed(A.form.name, 'Observation', 'Observation de la Terre'),
    );
    await user.click(within(dialog).getByRole('button', { name: A.form.confirm }));
    await waitFor(() =>
      expect(writes).toEqual([
        { method: 'PATCH', url: '/v1/portfolios/obs', body: { name: 'Observation de la Terre' } },
      ]),
    );
    await user.click(screen.getByRole('button', { name: A.removeAction }));
    const confirm = await screen.findByRole('alertdialog', { name: A.remove.title('Observation') });
    expect(within(confirm).getByText(A.remove.projects(5))).toBeTruthy();
    expect(within(confirm).getByText(A.remove.owned)).toBeTruthy();
    await user.click(within(confirm).getByRole('button', { name: A.remove.confirm }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/portefeuilles'));
    expect(writes.at(-1)).toEqual({ method: 'DELETE', url: '/v1/portfolios/obs' });
  });
});

describe('projets du portefeuille (L79)', () => {
  it('un chef de projet rattache un projet, force une santé avec une note, puis retire un projet', async () => {
    const writes = stubApi(['athena-pm']);
    const user = userEvent.setup();
    mount('/portefeuilles/obs', ['athena-pm']);
    await user.click(await screen.findByRole('button', { name: A.manageProjects }));
    const dialog = await screen.findByRole('dialog', { name: A.projects.title('Observation') });
    const table = within(dialog).getByRole('table', { name: A.projects.caption('Observation') });
    expect(within(table).getByText(A.projects.forced)).toBeTruthy();

    // rattacher ARI comme projet de pilotage
    await user.click(within(dialog).getByRole('button', { name: A.projects.add }));
    const attach = await screen.findByRole('dialog', { name: A.projects.attachTitle });
    await user.click(within(attach).getByRole('button', { name: new RegExp(A.projects.project) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: 'ARI · Ariane' }),
    );
    await user.click(within(attach).getByRole('button', { name: new RegExp(A.projects.kind) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: A.projects.kinds.pilot,
      }),
    );
    expect(within(attach).getByRole('status').textContent).toBe(
      A.projects.previewAttach('ARI', A.projects.kinds.pilot),
    );
    await user.click(within(attach).getByRole('button', { name: A.projects.confirm }));
    await waitFor(() =>
      expect(writes).toEqual([
        { method: 'PUT', url: '/v1/portfolios/obs/projects/ARI', body: { kind: 'pilot' } },
      ]),
    );

    // forcer la santé du premier projet calculé : la note est exigée
    const rows = within(table).getAllByRole('row').slice(1);
    const computedRow = rows.find((r) => within(r).queryByText(A.projects.computed) !== null)!;
    const rowKey = within(computedRow).getByRole('rowheader').textContent!.trim().split(' ')[0]!;
    await user.click(
      within(computedRow).getByRole('button', { name: A.projects.overrideLabel(rowKey) }),
    );
    const override = await screen.findByRole('dialog', {
      name: A.projects.overrideTitle(rowKey),
    });
    await user.click(within(override).getByRole('button', { name: new RegExp(A.projects.health) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', {
        name: A.projects.forcedOption(fr.portfolios.healthStates.critical),
      }),
    );
    expect(within(override).getByText(A.projects.noteRequired)).toBeTruthy();
    await user.type(
      within(override).getByRole('textbox', { name: A.projects.note }),
      'Retard fournisseur',
    );
    await user.click(within(override).getByRole('button', { name: A.projects.confirm }));
    await waitFor(() =>
      expect(writes.at(-1)).toEqual({
        method: 'PUT',
        url: `/v1/portfolios/obs/projects/${rowKey}`,
        body: { health: 'critical', note: 'Retard fournisseur' },
      }),
    );

    // retirer SAT1 (confirmation)
    await user.click(within(table).getByRole('button', { name: A.projects.detachLabel('SAT1') }));
    const detach = await screen.findByRole('alertdialog', {
      name: A.projects.detachTitle('SAT1'),
    });
    await user.click(within(detach).getByRole('button', { name: A.projects.detachConfirm }));
    await waitFor(() =>
      expect(writes.at(-1)).toEqual({
        method: 'DELETE',
        url: '/v1/portfolios/obs/projects/SAT1',
      }),
    );
    expect(await screen.findByText(A.projects.detached('SAT1', 'Observation'))).toBeTruthy();
  });
});
