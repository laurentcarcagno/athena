// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { TicketSequenceProvider, useTicketSequence } from '../shell/drawer/sequence';
import { ShortcutsProvider } from '../shell/keys/registry';
import { reloadSettings } from '../shell/keys/settings';
import { TicketPage } from './TicketPage';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const TRACKER = {
  key: 'SRS',
  name: 'Exigences',
  fields: [
    {
      id: '1',
      key: 'title',
      label: 'Titre',
      type: 'text',
      config: {},
      required: true,
      semanticRole: null,
    },
  ],
  statuses: [{ id: 's1', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' }],
  transitions: [],
};

const artifact = (key: string) => ({
  id: key,
  key,
  trackerKey: 'SRS',
  status: 'review',
  version: 2,
  values: { title: `Titre de ${key}` },
});

function stub(read: (key: string) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-team-member'],
            groups: [],
          },
        });
      const found = /\/artifacts\/([^/]+)$/.exec(url);
      if (found) return read(decodeURIComponent(found[1]!));
      if (/\/trackers\/SRS$/.test(url)) return json(200, TRACKER);
      return json(404, { error: 'inconnu' });
    }),
  );
}

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}
function Sequence({ keys }: { keys: readonly string[] }) {
  useTicketSequence(keys);
  return null;
}

function mount(path: string, keys: readonly string[] = []) {
  return render(
    <SessionProvider>
      <TicketSequenceProvider>
        <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
          <MemoryRouter initialEntries={[path]}>
            <Sequence keys={keys} />
            <Routes>
              <Route path="/p/:p/a/:cle" element={<TicketPage />} />
            </Routes>
            <Where />
          </MemoryRouter>
        </ShortcutsProvider>
      </TicketSequenceProvider>
    </SessionProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});
afterEach(() => vi.unstubAllGlobals());

describe('fiche ticket en page complète', () => {
  it('lit le ticket de l’adresse : le titre est le titre de niveau 1', async () => {
    stub((key) => json(200, artifact(key)));
    mount('/p/SAT1/a/SAT1-REQ-0042');
    expect(screen.getByText(fr.ticket.loading)).toBeTruthy();
    // en attendant la lecture, le titre de niveau 1 est le nom de l'écran
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Titre de SAT1-REQ-0042' }),
    ).toBeTruthy();
  });

  it('introuvable : le dit avec un titre de niveau 1 (le nom de l’écran) et une sortie', async () => {
    stub(() => json(404, { error: 'absent' }));
    mount('/p/SAT1/a/SAT1-REQ-0042');
    expect(await screen.findByText(fr.ticket.page.missing.title)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(fr.shell.screens.ticket);
    expect(screen.getByRole('link', { name: fr.ticket.page.missing.back })).toBeTruthy();
  });

  it('un ticket d’un autre projet que celui de l’adresse est introuvable, sans lecture', async () => {
    stub((key) => json(200, artifact(key)));
    mount('/p/ARI/a/SAT1-REQ-0042');
    expect(await screen.findByText(fr.ticket.page.missing.title)).toBeTruthy();
  });

  it('interdit : le dit et nomme qui peut agir', async () => {
    stub(() => json(403, { error: 'interdit' }));
    mount('/p/SAT1/a/SAT1-REQ-0042');
    expect(await screen.findByText(fr.shell.ticketDrawer.forbidden.title)).toBeTruthy();
    expect(screen.getByText(fr.shell.refused.who).parentElement?.textContent).toContain(
      'Administrateur',
    );
  });

  it('panne : « Réessayer » relit le ticket', async () => {
    let up = false;
    stub((key) => (up ? json(200, artifact(key)) : json(500, { error: 'panne' })));
    mount('/p/SAT1/a/SAT1-REQ-0042');
    const retry = await screen.findByRole('button', {
      name: fr.shell.ticketDrawer.readError.retry,
    });
    up = true;
    await userEvent.setup().click(retry);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Titre de SAT1-REQ-0042' }),
    ).toBeTruthy();
  });

  it('« précédent » et « suivant » suivent l’ordre de la dernière liste et remplacent l’adresse', async () => {
    stub((key) => json(200, artifact(key)));
    mount('/p/SAT1/a/SAT1-REQ-0002', ['SAT1-REQ-0001', 'SAT1-REQ-0002', 'SAT1-REQ-0003']);
    await screen.findByRole('heading', { level: 1 });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: fr.ticket.actions.next }));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/p/SAT1/a/SAT1-REQ-0003'),
    );
    expect(
      (await screen.findByRole('heading', { level: 1, name: 'Titre de SAT1-REQ-0003' }))
        .textContent,
    ).toBe('Titre de SAT1-REQ-0003');
    expect(
      (screen.getByRole('button', { name: fr.ticket.actions.next }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('sans liste ouverte, pas de « précédent » ni de « suivant »', async () => {
    stub((key) => json(200, artifact(key)));
    mount('/p/SAT1/a/SAT1-REQ-0002');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: fr.ticket.actions.next })).toBeNull();
  });
});
