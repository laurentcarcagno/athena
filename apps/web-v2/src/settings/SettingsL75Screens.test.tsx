// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { ProjectSettingsScreen } from './SettingsScreen';
import { USERS_RESPONSE } from './settings-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const G = fr.settings.general;
const P = fr.settings.gabarit;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

const META = {
  plannedStart: '2026-01-05',
  plannedEnd: '2026-12-18',
  sponsorSubject: 'u3',
  sponsorName: 'Chef Projet',
  description: 'Refonte du portail.',
  capacityGranularity: 'week',
  updatedAt: '2026-11-02T10:00:00.000Z',
};

const TEMPLATE = {
  templateKey: 'cycle-v',
  version: '2.1.0',
  phase: 'conception',
  phases: [
    {
      key: 'cadrage',
      name: 'Cadrage',
      review: 'revue-cadrage',
      offTemplate: false,
      record: {
        plannedStart: '2026-01-05',
        plannedEnd: '2026-02-27',
        reviewPlannedOn: '2026-02-26',
        reviewHeldOn: '2026-02-26',
        decision: 'go',
      },
    },
    {
      key: 'conception',
      name: 'Conception',
      review: '',
      offTemplate: false,
      record: { plannedStart: '2026-03-02', plannedEnd: null },
    },
  ],
};

/** L'API simulée du lot L75 : méta du projet, comptes, gabarit et ses phases (écritures appliquées). */
function stubL75Api(options: { roles?: string[]; unpinned?: boolean } = {}): Calls {
  const calls: Calls = { urls: [], writes: [] };
  let meta: Record<string, unknown> = { ...META };
  const template: Omit<typeof TEMPLATE, 'version'> & { version: string | null } =
    structuredClone(TEMPLATE);
  if (options.unpinned) template.version = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.urls.push(`${method} ${url}`);
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      if (url === '/auth/session')
        return json(200, {
          authenticated: true,
          csrf: 'x',
          user: {
            id: 'u1',
            username: 'admin.dev',
            name: 'Admin Dev',
            email: null,
            roles: options.roles ?? ['athena-admin'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/users') return json(200, USERS_RESPONSE);
      if (url === '/v1/projects/ARI/meta') {
        if (method === 'PATCH') {
          calls.writes.push({ method, url, body });
          meta = { ...meta, ...(body as object) };
        }
        return json(200, meta);
      }
      if (url === '/v1/projects/ARI/template') return json(200, template);
      const phase = /^\/v1\/projects\/ARI\/template\/phases\/([^/]+)$/.exec(url);
      if (phase && method === 'PUT') {
        calls.writes.push({ method, url, body });
        const row = template.phases.find((p) => p.key === phase[1]);
        if (row) row.record = { ...row.record, ...(body as object) };
        return json(200, template);
      }
      return json(404, { error: 'inconnu', message: url });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});

function shell(roles: string[]): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
    readableFeatures: true,
    project: {
      status: 'ready',
      value: {
        project: 'ARI',
        modules: new Set(['overview', 'trackers', 'planning', 'activity', 'members']),
        trackers: [{ key: 'BUG', name: 'Bugs', category: null }],
      },
    },
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function mount(entry: string, roles: string[] = ['athena-admin']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/p/:p/parametres/:s" element={<ProjectSettingsScreen />} />
          </Routes>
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

describe('Paramètres du projet — Général (L75)', () => {
  it('le chef de projet modifie description et granularité : aperçu, PATCH des seuls champs changés, toast', async () => {
    const calls = stubL75Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/general');
    const description = await screen.findByRole('textbox', { name: G.fields.description });
    expect((description as HTMLTextAreaElement).value).toBe('Refonte du portail.');
    const save = screen.getByRole('button', { name: G.save });
    expect(save.hasAttribute('disabled') || save.getAttribute('aria-disabled') === 'true').toBe(
      true,
    );
    await user.clear(description);
    await user.type(description, 'Portail client.');
    await user.click(screen.getByRole('button', { name: new RegExp(G.fields.granularity) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: G.granularity.month }),
    );
    await user.click(screen.getByRole('button', { name: G.save }));
    const dialog = await screen.findByRole('dialog', { name: G.confirmTitle });
    expect(
      within(dialog).getByText(
        G.impact.change(G.impact.fields.description, 'Refonte du portail.', 'Portail client.'),
      ),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(
        G.impact.change(
          G.impact.fields.capacityGranularity,
          G.granularity.week,
          G.granularity.month,
        ),
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText(G.impact.granularityNote)).toBeTruthy();
    expect(calls.writes).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: G.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        {
          method: 'PATCH',
          url: '/v1/projects/ARI/meta',
          body: { description: 'Portail client.', capacityGranularity: 'month' },
        },
      ]),
    );
    expect(await screen.findByText(G.saved)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('le sponsor se retire : null envoyé ; un membre d’équipe lit les valeurs sans formulaire', async () => {
    const calls = stubL75Api();
    const user = userEvent.setup();
    const view = mount('/p/ARI/parametres/general');
    await user.click(await screen.findByRole('button', { name: new RegExp(G.fields.sponsor) }));
    await user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: G.noSponsor }),
    );
    await user.click(screen.getByRole('button', { name: G.save }));
    const dialog = await screen.findByRole('dialog', { name: G.confirmTitle });
    expect(
      within(dialog).getByText(
        G.impact.change(G.impact.fields.sponsorSubject, 'Chef Projet', G.empty),
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: G.confirm }));
    await waitFor(() => expect(calls.writes[0]?.body).toEqual({ sponsorSubject: null }));
    view.unmount();

    stubL75Api({ roles: ['athena-team-member'] });
    mount('/p/ARI/parametres/general', ['athena-team-member']);
    expect(await screen.findByText('Refonte du portail.')).toBeTruthy();
    expect(screen.getByText('Chef Projet')).toBeTruthy();
    expect(screen.getByText(G.granularity.week)).toBeTruthy();
    expect(screen.queryByRole('button', { name: G.save })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('Paramètres du projet — Gabarit (L75)', () => {
  it('liste les phases et leurs dates ; modifier la fin prévue : aperçu historisé, PUT de la seule date changée', async () => {
    const calls = stubL75Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/gabarit');
    const table = await screen.findByRole('table', { name: P.table.caption('ARI') });
    expect(screen.getByText(P.intro('cycle-v', '2.1.0'), { exact: false })).toBeTruthy();
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText('Cadrage')).toBeTruthy();
    expect(within(rows[1]!).getByText(P.decisions.go)).toBeTruthy();
    expect(within(rows[2]!).getByText(P.current)).toBeTruthy();
    await user.click(within(table).getByRole('button', { name: P.editOf('Cadrage') }));
    const dialog = await screen.findByRole('dialog', { name: P.dialogTitle('Cadrage') });
    const confirm = within(dialog).getByRole('button', { name: P.confirm });
    expect(
      confirm.hasAttribute('disabled') || confirm.getAttribute('aria-disabled') === 'true',
    ).toBe(true);
    expect(within(dialog).getByText(P.impact.pending)).toBeTruthy();
    const endGroup = within(dialog).getByRole('group', { name: P.table.end });
    const [endDay] = within(endGroup).getAllByRole('spinbutton');
    await user.click(endDay!);
    await user.keyboard('06032026');
    expect(await within(dialog).findByText(P.impact.history)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: P.confirm }));
    await waitFor(() =>
      expect(calls.writes).toEqual([
        {
          method: 'PUT',
          url: '/v1/projects/ARI/template/phases/cadrage',
          body: { plannedEnd: '2026-03-06' },
        },
      ]),
    );
    expect(await screen.findByText(P.saved('Cadrage'))).toBeTruthy();
  });

  it('sans version épinglée, les dates se lisent sans « Modifier les dates » ; un membre d’équipe lit le tableau', async () => {
    stubL75Api({ unpinned: true });
    const view = mount('/p/ARI/parametres/gabarit');
    expect(await screen.findByText(P.noVersion, { exact: false })).toBeTruthy();
    expect(screen.queryByRole('button', { name: P.editOf('Cadrage') })).toBeNull();
    view.unmount();

    stubL75Api({ roles: ['athena-team-member'] });
    mount('/p/ARI/parametres/gabarit', ['athena-team-member']);
    expect(await screen.findByRole('table', { name: P.table.caption('ARI') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: P.editOf('Cadrage') })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: P.table.actions })).toBeNull();
  });
});
