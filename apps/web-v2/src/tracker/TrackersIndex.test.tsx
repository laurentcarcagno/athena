// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { TrackersIndex } from './TrackersIndex';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubApi(overview: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-team-member'],
            groups: [],
          },
        });
      if (/^\/v1\/projects\/SAT1\/overview$/.test(url)) return json(status, overview);
      return json(404, { error: 'inconnu' });
    }),
  );
}

function mount(path: string) {
  return render(
    <SessionProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/p/:p/trackers" element={<TrackersIndex />} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('index des trackers (L29)', () => {
  it('liste les trackers du projet groupés par catégorie, chacun menant à sa vue', async () => {
    stubApi({
      trackers: [
        {
          key: 'SRS',
          name: 'Exigences logicielles',
          typeKey: 'requirement',
          category: 'engineering',
          artifacts: 12,
          mine: 3,
          lastActivity: null,
          statuses: [],
        },
        {
          key: 'BUG',
          name: 'Anomalies',
          typeKey: 'bug',
          category: 'development',
          artifacts: 2,
          mine: 0,
          lastActivity: null,
          statuses: [],
        },
      ],
    });
    mount('/p/SAT1/trackers');
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.shell.screens.trackers }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: fr.shell.rail.categories.engineering }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: fr.shell.rail.categories.development }),
    ).toBeTruthy();
    const link = screen.getByRole('link', { name: /Exigences logicielles/ });
    expect(link.getAttribute('href')).toBe('/p/SAT1/t/SRS/tableau');
    expect(link.textContent).toContain(fr.tracker.index.count(12));
    expect(screen.getByRole('link', { name: /Anomalies/ }).getAttribute('href')).toBe(
      '/p/SAT1/t/BUG/tableau',
    );
  });

  it('panne de lecture : « Réessayer » relit la vue d’ensemble', async () => {
    let up = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/auth/session')
          return json(200, {
            authenticated: true,
            csrf: 'x',
            user: {
              id: 'u1',
              username: 'ada',
              name: 'Ada',
              email: null,
              roles: ['athena-team-member'],
              groups: [],
            },
          });
        if (/\/overview$/.test(url))
          return up ? json(200, { trackers: [] }) : json(500, { error: 'panne' });
        return json(404, {});
      }),
    );
    mount('/p/SAT1/trackers');
    const retry = await screen.findByRole('button', { name: fr.tracker.loadError.retry });
    up = true;
    await userEvent.setup().click(retry);
    await waitFor(() => expect(screen.getByText(fr.tracker.index.empty)).toBeTruthy());
  });
});
