// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedEventStream } from '@athena/web-core';
import { fr } from '../../i18n/fr';
import { SessionProvider } from '../../session/session';
import { ShortcutsProvider } from '../keys/registry';
import { reloadSettings } from '../keys/settings';
import { TicketSequenceProvider } from './sequence';
import { TicketDrawer, type TicketDrawerProps } from './TicketDrawer';

/**
 * Le verrou d'édition et le tiroir (L24c, D-40) : le tiroir qui se ferme, comme celui qui passe à un autre ticket, rend le verrou de la fiche
 * qu'il portait ; une personne qui n'a rien modifié ne rend ni ne prend rien.
 */
const t = fr.ticket;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const DEFINITION = {
  key: 'SRS',
  name: 'Exigences logicielles',
  fields: [
    {
      id: '1',
      key: 'title',
      label: 'Titre',
      type: 'text',
      config: {},
      required: true,
      semanticRole: 'title',
    },
    {
      id: '2',
      key: 'points',
      label: 'Points',
      type: 'number',
      config: {},
      required: false,
      semanticRole: null,
    },
  ],
  layout: { sections: [{ title: 'Suivi', fields: [{ key: 'points', span: 1 }] }] },
  statuses: [{ id: 's1', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' }],
  transitions: [],
};

const artifact = (key: string) => ({
  id: `id-${key}`,
  key,
  trackerKey: 'SRS',
  status: 'review',
  version: 4,
  values: { title: `Titre de ${key}`, points: 3 },
  userNames: {},
});

let calls: { method: string; url: string }[];

function stubApi() {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u-ada',
            username: 'ada',
            name: 'Ada',
            email: null,
            roles: ['athena-admin'],
            groups: [],
          },
        });
      calls.push({ method, url });
      if (/\/lock$/.test(url)) {
        if (method === 'GET') return json(200, { lock: null });
        if (method === 'DELETE') return new Response(null, { status: 204 });
        return json(200, {
          lock: {
            holder: 'u-ada',
            holderName: 'Ada',
            since: '2026-11-26T10:00:00.000Z',
            expiresAt: '2026-11-26T10:05:00.000Z',
            mine: true,
          },
        });
      }
      const art = /\/artifacts\/([^/]+)$/.exec(url);
      if (art && method === 'GET') return json(200, artifact(decodeURIComponent(art[1]!)));
      if (/\/trackers\/SRS$/.test(url)) return json(200, DEFINITION);
      if (url.endsWith('/history')) return json(200, []);
      if (url === '/v1/tracker-types') return json(200, []);
      return json(404, { error: 'inconnu' });
    }),
  );
}

const lockCalls = (method: string, key: string) =>
  calls.filter((c) => c.method === method && c.url.endsWith(`/artifacts/${key}/lock`));

function tree(key: string) {
  return (
    <SessionProvider>
      <TicketSequenceProvider>
        <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
          <TicketDrawer
            {...({
              ticket: key,
              onShow: () => undefined,
              onOpenPage: () => undefined,
              onClose: () => undefined,
            } as TicketDrawerProps)}
          />
        </ShortcutsProvider>
      </TicketSequenceProvider>
    </SessionProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  Element.prototype.scrollIntoView ??= () => undefined;
  stubApi();
});
afterEach(() => {
  resetSharedEventStream();
  vi.unstubAllGlobals();
});

const openPoints = async () => {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', { name: new RegExp(`${t.fields.edit('Points')}$`) }),
  );
  return user;
};

describe('tiroir et verrou d’édition', () => {
  it('le tiroir se ferme : le verrou de la fiche est rendu', async () => {
    const view = render(tree('SAT1-REQ-0001'));
    await openPoints();
    await waitFor(() => expect(lockCalls('PUT', 'SAT1-REQ-0001')).toHaveLength(1));
    view.unmount();
    await waitFor(() => expect(lockCalls('DELETE', 'SAT1-REQ-0001')).toHaveLength(1));
  });

  it('le tiroir passe à un autre ticket (J, K) : le verrou du premier est rendu, rien n’est pris sur le second', async () => {
    const view = render(tree('SAT1-REQ-0001'));
    await openPoints();
    await waitFor(() => expect(lockCalls('PUT', 'SAT1-REQ-0001')).toHaveLength(1));
    view.rerender(tree('SAT1-REQ-0002'));
    await waitFor(() => expect(lockCalls('DELETE', 'SAT1-REQ-0001')).toHaveLength(1));
    await screen.findByRole('heading', { level: 2, name: 'Titre de SAT1-REQ-0002' });
    expect(lockCalls('PUT', 'SAT1-REQ-0002')).toHaveLength(0);
  });

  it('un tiroir où rien n’a été modifié ne rend rien à sa fermeture', async () => {
    const view = render(tree('SAT1-REQ-0001'));
    await screen.findByRole('heading', { level: 2, name: 'Titre de SAT1-REQ-0001' });
    view.unmount();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });
});
