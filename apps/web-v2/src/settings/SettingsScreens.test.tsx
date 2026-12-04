// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { toastQueue } from '../shell/toasts';
import { fr } from '../i18n/fr';
import { SessionProvider } from '../session/session';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { ProjectSettingsScreen } from './SettingsScreen';
import {
  ACCESS_LISTS_RESPONSE,
  EXPORT_CONTROL_RESPONSE,
  MEMBERS_RESPONSE,
  USERS_RESPONSE,
} from './settings-test-stub';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** 204 sans corps (DELETE) : un `Response` à 204 n'a pas de corps. */
const noContent = () => new Response(null, { status: 204 });

const S = fr.settings;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

/** Simule l'API de l'écran Paramètres du projet (membres, utilisateurs, listes d'ayants droit, contrôle export). */
function stubSettingsApi(): Calls {
  const calls: Calls = { urls: [], writes: [] };
  let members = MEMBERS_RESPONSE.map((m) => ({ ...m }));
  let lists: {
    scope: 'project' | 'tracker';
    tracker: string | null;
    members: { subject: string; username: string; displayName: string }[];
  }[] = ACCESS_LISTS_RESPONSE.map((l) => ({
    scope: l.scope as 'project' | 'tracker',
    tracker: l.tracker ?? null,
    members: l.members.map((m) => ({ ...m })),
  }));
  let exportCtl = {
    members: EXPORT_CONTROL_RESPONSE.members.map((m) => ({ ...m })),
    marked: EXPORT_CONTROL_RESPONSE.marked,
  };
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
            roles: ['athena-admin'],
            groups: [],
          },
        });
      if (url === '/v1/me/preferences') return json(200, { locale: 'fr' });
      if (url === '/v1/appearance') return json(200, { defaultTheme: 'encre', allowedThemes: [] });
      if (url === '/v1/features') return json(200, {});
      if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
      if (url === '/v1/projects') return json(200, [{ key: 'ARI', name: 'Ariane' }]);
      if (url === '/v1/users' && method === 'GET') return json(200, USERS_RESPONSE);
      if (url === '/v1/projects/ARI/members' && method === 'GET') return json(200, members);
      const memberWrite = /^\/v1\/projects\/ARI\/members\/([^/]+)$/.exec(url);
      if (memberWrite) {
        calls.writes.push({ method, url, body });
        const subject = decodeURIComponent(memberWrite[1]!);
        if (method === 'PUT') {
          const role = (body as { role: string }).role;
          const known = USERS_RESPONSE.find((u) => u.subject === subject);
          if (!known) return json(422, { error: 'validation', message: 'utilisateur inconnu' });
          members = [
            ...members.filter((m) => m.subject !== subject),
            {
              subject,
              username: known.username,
              displayName: known.displayName,
              email: known.email ?? null,
              role,
              addedBy: 'u1',
            },
          ];
          return json(200, members);
        }
        if (method === 'DELETE') {
          members = members.filter((m) => m.subject !== subject);
          return noContent();
        }
      }
      if (url === '/v1/projects/ARI/access-lists') {
        if (method === 'GET') return json(200, lists);
        if (method === 'PUT') {
          calls.writes.push({ method, url, body });
          const b = body as { tracker: string | null; members: string[] };
          const tracker = b.tracker ?? null;
          const membersOf = b.members.map((s) => {
            const u = USERS_RESPONSE.find((x) => x.subject === s);
            return { subject: s, username: u?.username ?? s, displayName: u?.displayName ?? s };
          });
          lists = [
            ...lists.filter((l) => (l.tracker ?? null) !== tracker),
            { scope: tracker === null ? 'project' : 'tracker', tracker, members: membersOf },
          ];
          return json(200, b);
        }
      }
      if (/^\/v1\/projects\/ARI\/access-lists\?/.test(url) && method === 'DELETE') {
        calls.writes.push({ method, url, body });
        const tracker = new URL(`http://x${url}`).searchParams.get('tracker');
        lists = lists.filter((l) => (l.tracker ?? null) !== tracker);
        return noContent();
      }
      if (url === '/v1/projects/ARI/export-control') {
        if (method === 'GET') return json(200, exportCtl);
        if (method === 'PUT') {
          calls.writes.push({ method, url, body });
          const b = body as { members: string[] };
          if (b.members.length === 0 && exportCtl.marked > 0)
            return json(422, { error: 'validation', message: 'tickets marqués' });
          exportCtl = {
            ...exportCtl,
            members: b.members.map((s) => {
              const u = USERS_RESPONSE.find((x) => x.subject === s);
              return { subject: s, username: u?.username ?? s, displayName: u?.displayName ?? s };
            }),
          };
          return json(200, b);
        }
      }
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

// Le tableau virtualisé lit les hauteurs réelles : jsdom ne les calcule pas.
const ROW = 34;
const HEAD = 32;
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? 600 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? 800 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? 600 : 0;
    },
  });
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const probe = this.dataset['probe'];
    const height =
      probe === 'row'
        ? ROW
        : probe === 'head'
          ? HEAD
          : this.classList.contains('ath-table')
            ? 600
            : 0;
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: height,
      width: 800,
      height,
    } as DOMRect;
  } as typeof HTMLElement.prototype.getBoundingClientRect;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function shell(roles: string[], withProject = true): ShellState {
  return {
    roles: rolesOf(roles as Role[]),
    features: { status: 'ready', features: {} },
    readableFeatures: true,
    project: withProject
      ? {
          status: 'ready',
          value: {
            project: 'ARI',
            modules: new Set(['overview', 'trackers', 'planning', 'activity', 'members']),
            trackers: [{ key: 'BUG', name: 'Bugs', category: null }],
          },
        }
      : null,
    reloadProject: () => undefined,
    reloadFeatures: () => undefined,
    navigate: () => undefined,
  };
}

function mount(entry: string, roles: string[]) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <SessionProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/p/:p/parametres/:s" element={<ProjectSettingsScreen />} />
            <Route path="/p/:p/parametres/:s/:tracker" element={<ProjectSettingsScreen />} />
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

describe('Paramètres du projet, section Membres (L62)', () => {
  it('liste les membres et leur rôle, avec la navigation des sections livrées', async () => {
    stubSettingsApi();
    mount('/p/ARI/parametres/membres', ['athena-admin']);
    const nav = await screen.findByRole('navigation', { name: S.navLabel });
    expect(within(nav).getByRole('link', { name: 'Membres' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Accès' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Trackers' })).toBeTruthy(); // admin ouvre aussi Trackers
    const table = await screen.findByRole('grid', { name: S.membres.table.label });
    // « Ajouté par » nomme la personne (Admin Dev a ajouté User Dev), jamais son identifiant de compte
    await waitFor(() => expect(within(table).getAllByText('Admin Dev')).toHaveLength(2));
    expect(within(table).getByText('User Dev')).toBeTruthy();
    expect(within(table).queryByText('u1')).toBeNull();
    expect(within(table).getByText('Responsable')).toBeTruthy();
    expect(within(table).getByText('Membre')).toBeTruthy();
  });

  it('ajout d’un membre : aperçu d’impact affiché avant validation, puis PUT consigné', async () => {
    const calls = stubSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/membres', ['athena-admin']);
    await user.click(await screen.findByRole('button', { name: S.membres.add }));
    const dialog = await screen.findByRole('dialog');
    // aperçu d'impact présent avant toute validation
    expect(within(dialog).getByText(S.membres.impact.title)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(S.membres.dialogs.add.person) }),
    );
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Chef Projet (pm.dev)' }));
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(S.membres.dialogs.add.role) }),
    );
    const roleBox = await screen.findByRole('listbox');
    await user.click(within(roleBox).getByRole('option', { name: 'Responsable' }));
    expect(
      within(dialog).getByText(/Chef Projet rejoint le projet ARI avec le rôle « Responsable »/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: S.membres.dialogs.add.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PUT' &&
            w.url === '/v1/projects/ARI/members/u3' &&
            (w.body as { role: string }).role === 'manager',
        ),
      ).toBe(true),
    );
  });

  it('changement de rôle et retrait : aperçu d’impact dans la fenêtre, PUT puis DELETE consignés', async () => {
    const calls = stubSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/membres', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: S.membres.table.label });
    const row = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('User Dev'))!;
    await user.click(within(row).getByRole('button', { name: 'Actions de User Dev' }));
    await user.click(await screen.findByRole('menuitem', { name: S.membres.actions.changeRole }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(S.membres.impact.title)).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(S.membres.dialogs.role.role) }),
    );
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Responsable' }));
    expect(
      within(dialog).getByText(/User Dev passe de « Membre » à « Responsable » dans le projet ARI/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: S.membres.dialogs.role.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/projects/ARI/members/u2'),
      ).toBe(true),
    );

    // retrait
    const table2 = await screen.findByRole('grid', { name: S.membres.table.label });
    const row2 = within(table2)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('User Dev'))!;
    await user.click(within(row2).getByRole('button', { name: 'Actions de User Dev' }));
    await user.click(await screen.findByRole('menuitem', { name: S.membres.actions.remove }));
    const alert = await screen.findByRole('alertdialog', {
      name: S.membres.dialogs.remove.title('User Dev'),
    });
    expect(within(alert).getByText(/User Dev n’aura plus aucun accès au projet ARI/)).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: S.membres.dialogs.remove.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'DELETE' && w.url === '/v1/projects/ARI/members/u2'),
      ).toBe(true),
    );
  });

  it('un membre d’équipe voit la section mais sans aucune action d’écriture', async () => {
    stubSettingsApi();
    mount('/p/ARI/parametres/membres', ['athena-team-member']);
    const table = await screen.findByRole('grid', { name: S.membres.table.label });
    // sans l'annuaire de l'organisation, les membres du projet suffisent à nommer « Ajouté par »
    await waitFor(() => expect(within(table).getAllByText('Admin Dev')).toHaveLength(2));
    expect(within(table).queryByText('u1')).toBeNull();
    expect(screen.queryByRole('button', { name: S.membres.add })).toBeNull();
    expect(screen.queryByRole('button', { name: /Actions de/ })).toBeNull();
  });
});

describe('Paramètres du projet, section Accès (L62)', () => {
  it('listes d’ayants droit (projet + tracker BUG) et contrôle export (2 tickets marqués)', async () => {
    stubSettingsApi();
    mount('/p/ARI/parametres/acces', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: S.acces.lists.table.label });
    expect(within(table).getByText('Projet ARI')).toBeTruthy();
    expect(within(table).getByText('BUG')).toBeTruthy();
    expect(within(table).getByText('Admin Dev')).toBeTruthy();
    expect(within(table).getByText(S.acces.lists.projectRights)).toBeTruthy();
    expect(await screen.findByText(S.acces.export.marked(2))).toBeTruthy();
    // l’ayant droit du contrôle export est listé sous le bloc « Contrôle export »
    expect(screen.getAllByText('Admin Dev').length).toBeGreaterThanOrEqual(2);
  });

  it('modifier la liste du tracker BUG : aperçu d’impact (ajoutés/retirés) avant validation, PUT consigné', async () => {
    const calls = stubSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/acces', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: S.acces.lists.table.label });
    const row = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('BUG'))!;
    await user.click(within(row).getByRole('button', { name: 'Actions de BUG' }));
    await user.click(await screen.findByRole('menuitem', { name: S.acces.lists.actions.edit }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(S.acces.impact.title)).toBeTruthy();
    // ajouter Chef Projet à la liste
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(S.acces.dialogs.list.addPerson) }),
    );
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: 'Chef Projet (pm.dev)' }));
    expect(within(dialog).getByText(/Ajoutés : Chef Projet/)).toBeTruthy();
    expect(
      within(dialog).getByText(/Seuls ces ayants droit pourront lire le tracker BUG/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: S.acces.dialogs.list.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) =>
            w.method === 'PUT' &&
            w.url === '/v1/projects/ARI/access-lists' &&
            (w.body as { tracker: string | null }).tracker === 'BUG' &&
            JSON.stringify((w.body as { members: string[] }).members.sort()) ===
              JSON.stringify(['u1', 'u3']),
        ),
      ).toBe(true),
    );
  });

  it('retirer une liste et modifier les ayants droit du contrôle export : DELETE et PUT consignés, règle des tickets marqués dite', async () => {
    const calls = stubSettingsApi();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/acces', ['athena-admin']);
    const table = await screen.findByRole('grid', { name: S.acces.lists.table.label });
    const row = within(table)
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('BUG'))!;
    await user.click(within(row).getByRole('button', { name: 'Actions de BUG' }));
    await user.click(await screen.findByRole('menuitem', { name: S.acces.lists.actions.remove }));
    const alert = await screen.findByRole('alertdialog', {
      name: S.acces.dialogs.remove.trackerTitle('BUG'),
    });
    expect(within(alert).getByText(/La liste du tracker BUG est supprimée/)).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: S.acces.dialogs.remove.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'DELETE' && w.url === '/v1/projects/ARI/access-lists?tracker=BUG',
        ),
      ).toBe(true),
    );

    // contrôle export : ouvrir l'éditeur, vider la liste est refusé tant que des tickets sont marqués
    await user.click(await screen.findByRole('button', { name: S.acces.export.edit }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(S.acces.impact.exportNote(2))).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', {
        name: S.acces.dialogs.export.removePerson('Admin Dev'),
      }),
    );
    expect(within(dialog).getByText(S.acces.impact.exportEmpty(2))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: S.acces.dialogs.export.confirm }));
    // le serveur simulé refuse : 422 dit dans la fenêtre
    await waitFor(() =>
      expect(
        calls.writes.some((w) => w.method === 'PUT' && w.url === '/v1/projects/ARI/export-control'),
      ).toBe(true),
    );
    expect(await within(dialog).findByText(/refusé/)).toBeTruthy();
  });

  it('un membre d’équipe n’a pas l’entrée « Accès » et voit « Section réservée » en direct', async () => {
    stubSettingsApi();
    mount('/p/ARI/parametres/acces', ['athena-team-member']);
    expect(await screen.findByText(S.reserved.title)).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: S.navLabel });
    expect(within(nav).queryByRole('link', { name: 'Accès' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Membres' })).toBeTruthy();
  });
});

describe('Paramètres du projet : coque de l’écran', () => {
  it('une section inconnue mène à « Page introuvable »', async () => {
    stubSettingsApi();
    mount('/p/ARI/parametres/zzz', ['athena-admin']);
    expect(await screen.findByRole('heading', { name: fr.shell.screens.notFound })).toBeTruthy();
  });

  it('une section du contrat non livrée affiche la note de non-livraison', async () => {
    const calls = stubSettingsApi();
    mount('/p/ARI/parametres/code', ['athena-admin']);
    expect(await screen.findByText(S.notDelivered)).toBeTruthy();
    // aucune lecture de membres/accès sur une section non livrée
    expect(calls.urls.some((u) => u.includes('/members') || u.includes('access-lists'))).toBe(
      false,
    );
  });
});
