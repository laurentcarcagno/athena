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

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const I = fr.settings.integrations;
const M = fr.settings.importation;

interface Calls {
  urls: string[];
  writes: { method: string; url: string; body: unknown }[];
}

const MAPPING = JSON.stringify({
  action: 'create',
  tracker: 'BUG',
  values: { title: '{{$.issue.title}}', external: { from: '$.issue.key' } },
  idempotencyKey: '$.id',
});

const CONFIG_JIRA = JSON.stringify({
  trackerByType: { Bug: 'BUG' },
  defaultTracker: 'BUG',
  statusMap: { 'To Do': 'idea' },
  fieldMap: { Summary: 'title' },
});

const CSV = 'Issue key,Issue Type,Status,Summary\nARI-1,Bug,To Do,Premier bug\n';

/** Simule l'API des deux livrables L69 des Paramètres du projet : source entrante et import. */
function stubL69Api(): Calls {
  const calls: Calls = { urls: [], writes: [] };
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
      if (url === '/v1/projects/ARI/code-repos') return json(200, []);

      if (url === '/v1/projects/ARI/inbound-sources' && method === 'POST') {
        calls.writes.push({ method, url, body });
        return json(200, { secret: 'inb_test', path: '/hooks/in/source/org/ARI/github-issues' });
      }
      if (url === '/v1/projects/ARI/import' && method === 'POST') {
        calls.writes.push({ method, url, body });
        const b = body as { dryRun: boolean };
        return json(200, {
          dryRun: b.dryRun,
          total: 1,
          created: b.dryRun ? 0 : 1,
          skipped: 0,
          linked: 0,
          errors: [],
          warnings: [],
          unmappedStatuses: [],
          parseErrors: [],
        });
      }
      return json(404, { error: 'inconnu', message: url });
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

describe('Paramètres du projet — source entrante (L69, section Intégrations)', () => {
  it('crée une source entrante : aperçu d’impact avant Valider, POST consigné, adresse + secret affichés une seule fois', async () => {
    const calls = stubL69Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    await screen.findByRole('heading', { level: 3, name: I.inbound.title });
    await user.click(screen.getByRole('button', { name: I.inbound.add }));
    const dialog = await screen.findByRole('alertdialog', { name: I.inbound.dialog.title });
    expect(within(dialog).getByText(I.inbound.impact.title)).toBeTruthy();
    await user.type(within(dialog).getByLabelText(I.inbound.dialog.name), 'github-issues');
    const mappingField = within(dialog).getByLabelText(I.inbound.dialog.mapping);
    await user.click(mappingField);
    await user.paste(MAPPING);
    expect(
      within(dialog).getByText(I.inbound.impact.path('/hooks/in/source/<org>/ARI/github-issues')),
    ).toBeTruthy();
    expect(within(dialog).getByText(I.inbound.impact.action('create'))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: I.inbound.dialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.some(
          (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/inbound-sources',
        ),
      ).toBe(true),
    );
    const post = calls.writes.find((w) => w.url === '/v1/projects/ARI/inbound-sources');
    expect((post?.body as { name: string }).name).toBe('github-issues');
    expect(within(dialog).getByText(/hooks\/in\/source\/org\/ARI\/github-issues/)).toBeTruthy();
    expect(within(dialog).getByText('inb_test')).toBeTruthy();
    expect(within(dialog).getByText(I.inbound.created.onceNote)).toBeTruthy();
  });

  it('refuse un mappage invalide côté client (pas d’écriture)', async () => {
    const calls = stubL69Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/integrations');
    await user.click(await screen.findByRole('button', { name: I.inbound.add }));
    const dialog = await screen.findByRole('alertdialog', { name: I.inbound.dialog.title });
    await user.type(within(dialog).getByLabelText(I.inbound.dialog.name), 'github-issues');
    const mappingField = within(dialog).getByLabelText(I.inbound.dialog.mapping);
    await user.click(mappingField);
    await user.paste('{"action":"create","tracker":"bug","values":{}}');
    expect(
      within(dialog).getByText(I.inbound.dialog.problems['trackerInvalid'] ?? 'trackerInvalid'),
    ).toBeTruthy();
    expect(
      within(dialog)
        .getByRole('button', { name: I.inbound.dialog.confirm })
        .getAttribute('disabled'),
    ).not.toBeNull();
    expect(calls.writes.some((w) => w.url === '/v1/projects/ARI/inbound-sources')).toBe(false);
  });
});

describe('Paramètres du projet — import Jira/Tuleap (L69, section Import)', () => {
  it('simule (dryRun, aperçu d’impact) puis importe : deux POST consignés, rapport affiché', async () => {
    const calls = stubL69Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/import');
    expect(await screen.findByRole('heading', { level: 2, name: M.title })).toBeTruthy();

    const contentField = screen.getByLabelText(M.form.content.label);
    await user.click(contentField);
    await user.paste(CSV);
    const configField = screen.getByLabelText(M.form.config.label);
    await user.click(configField);
    await user.paste(CONFIG_JIRA);

    // simulation : POST dryRun=true, rapport affiché, rien d'écrit
    await user.click(screen.getByRole('button', { name: M.form.simulate }));
    await waitFor(() =>
      expect(calls.writes.some((w) => w.url === '/v1/projects/ARI/import')).toBe(true),
    );
    const sim = calls.writes.find((w) => w.url === '/v1/projects/ARI/import');
    expect((sim?.body as { dryRun: boolean }).dryRun).toBe(true);
    expect((sim?.body as { source: string }).source).toBe('jira');
    expect(await screen.findByText(M.report.dryRunBadge)).toBeTruthy();
    expect(screen.getByText(M.report.total(1))).toBeTruthy();

    // import appliqué : la fenêtre rappelle la simulation avant « Importer », POST dryRun=false
    await user.click(screen.getByRole('button', { name: M.form.apply }));
    const dialog = await screen.findByRole('alertdialog', { name: M.applyDialog.title });
    expect(within(dialog).getByText(M.applyDialog.body)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: M.applyDialog.confirm }));
    await waitFor(() =>
      expect(
        calls.writes.filter(
          (w) =>
            w.url === '/v1/projects/ARI/import' && (w.body as { dryRun: boolean }).dryRun === false,
        ).length,
      ).toBe(1),
    );
    expect(await screen.findByText(M.report.appliedBadge)).toBeTruthy();
    expect(screen.getByText(M.report.created(1))).toBeTruthy();
  });

  it('bloque la simulation si le formulaire est invalide (pas d’écriture)', async () => {
    const calls = stubL69Api();
    const user = userEvent.setup();
    mount('/p/ARI/parametres/import');
    await screen.findByRole('heading', { level: 2, name: M.title });
    expect(screen.getByText(M.form.problems['contentEmpty'] ?? 'contentEmpty')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: M.form.simulate }).getAttribute('disabled'),
    ).not.toBeNull();
    expect(calls.writes.some((w) => w.url === '/v1/projects/ARI/import')).toBe(false);
  });
});
