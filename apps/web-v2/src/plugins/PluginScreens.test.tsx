// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@athena/ui-v2';
import { fr } from '../i18n/fr';
import { ShellContext, type ShellState } from '../shell/shell-context';
import { rolesOf, type Role } from '../shell/roles';
import { toastQueue } from '../shell/toasts';
import { PluginCards } from './PluginCards';
import { PluginActionDialog, PluginConnectorDialog } from './PluginRunDialogs';

const P = fr.plugins;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

/** Deux cartes déclarées (la seconde en panne une fois), une action et un connecteur ; appels consignés. */
function stubPlugins(): Call[] {
  const calls: Call[] = [];
  let failures = 1;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method ?? 'GET');
      const body = init?.body !== undefined ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, ...(body !== undefined ? { body } : {}) });
      if (url === '/v1/widgets')
        return json(200, [
          { plugin: 'com.ex.qualite', name: 'defauts', title: 'Qualité · défauts' },
          { plugin: 'com.ex.qualite', name: 'couverture', title: 'Qualité · couverture' },
        ]);
      if (url.startsWith('/v1/plugins/com.ex.qualite/widgets/defauts'))
        return json(200, {
          model: {
            title: 'Défauts ouverts',
            columns: ['Clé', 'Gravité'],
            rows: [['SAT1-BUG-0001', 'majeure']],
          },
        });
      if (url.startsWith('/v1/plugins/com.ex.qualite/widgets/couverture')) {
        if (failures-- > 0) return json(500, { error: 'panne', message: 'plugin arrêté' });
        return json(200, { model: { taux: 82, cible: '80 %' } });
      }
      if (url === '/v1/plugins/com.ex.qualite/actions/relancer')
        return json(200, { result: { statut: 'relancé' } });
      if (url === '/v1/projects/SAT1/plugins/com.ex.qualite/connectors/import')
        return json(200, { created: ['SAT1-BUG-0002', 'SAT1-BUG-0003'] });
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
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

function mount(node: ReactNode, roles = ['athena-team-member']) {
  return render(
    <ShellContext.Provider value={shell(roles)}>
      <MemoryRouter>
        {node}
        <ToastRegion queue={toastQueue} label={fr.shell.toasts} closeLabel={fr.shell.closeToast} />
      </MemoryRouter>
    </ShellContext.Provider>,
  );
}

beforeEach(() => {
  for (const toast of [...toastQueue.visibleToasts]) toastQueue.close(toast.key);
});
afterEach(() => vi.unstubAllGlobals());

describe('extensions des plugins (L83)', () => {
  it('cartes : une par widget déclaré, modèle rendu (tableau, valeurs), panne avec « Réessayer »', async () => {
    const calls = stubPlugins();
    const user = userEvent.setup();
    mount(<PluginCards project="SAT1" />);
    expect(await screen.findByRole('heading', { level: 2, name: P.cards.title })).toBeTruthy();
    const table = await screen.findByRole('table', { name: 'Défauts ouverts' });
    expect(within(table).getByRole('cell', { name: 'SAT1-BUG-0001' })).toBeTruthy();
    expect(calls.map((c) => c.url)).toContain(
      '/v1/plugins/com.ex.qualite/widgets/defauts?project=SAT1',
    );
    const card = screen.getByRole('article', { name: 'Qualité · couverture' });
    expect(await within(card).findByRole('alert')).toBeTruthy();
    await user.click(within(card).getByRole('button', { name: P.cards.retry }));
    expect(await within(card).findByText('82')).toBeTruthy();
    expect(within(card).getByText('cible')).toBeTruthy();
  });

  it('sans carte déclarée, la section n’existe pas', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(200, [])),
    );
    const view = mount(<PluginCards />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(view.container.querySelector('section')).toBeNull();
  });

  it('finance seul ou hors de la coque : aucune lecture des cartes (refusée par l’API)', async () => {
    const calls = stubPlugins();
    const pm = mount(<PluginCards />, ['athena-finance']);
    const bare = render(<PluginCards />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual([]);
    expect(pm.container.querySelector('section')).toBeNull();
    expect(bare.container.querySelector('section')).toBeNull();
  });

  it('action de plugin : plugin et nom saisis, aperçu, POST { key, version }, résultat rendu', async () => {
    const calls = stubPlugins();
    const user = userEvent.setup();
    mount(
      <PluginActionDialog
        isOpen
        onOpenChange={() => undefined}
        ticketKey="SAT1-REQ-0042"
        version={7}
      />,
    );
    const dialog = await screen.findByRole('dialog', { name: P.run.actionTitle('SAT1-REQ-0042') });
    expect(await within(dialog).findByText(P.run.known('com.ex.qualite'))).toBeTruthy();
    await user.type(within(dialog).getByRole('textbox', { name: P.run.plugin }), 'com.ex.qualite');
    await user.type(within(dialog).getByRole('textbox', { name: P.run.actionName }), 'relancer');
    expect(within(dialog).getByRole('status').textContent).toBe(
      P.run.actionPreview('relancer', 'com.ex.qualite', 'SAT1-REQ-0042', 7),
    );
    await user.click(within(dialog).getByRole('button', { name: P.run.confirm }));
    expect(await within(dialog).findByText('relancé')).toBeTruthy();
    expect(calls.filter((c) => c.method === 'POST')).toEqual([
      {
        method: 'POST',
        url: '/v1/plugins/com.ex.qualite/actions/relancer',
        body: { key: 'SAT1-REQ-0042', version: 7 },
      },
    ]);
    expect(await screen.findByText(P.run.actionDone('relancer', 'SAT1-REQ-0042'))).toBeTruthy();
  });

  it('connecteur : JSON invalide signalé, aperçu, POST { payload }, tickets créés listés avec leur lien', async () => {
    const calls = stubPlugins();
    const user = userEvent.setup();
    mount(<PluginConnectorDialog isOpen onOpenChange={() => undefined} project="SAT1" />);
    const dialog = await screen.findByRole('dialog', { name: P.run.connectorTitle });
    await user.type(within(dialog).getByRole('textbox', { name: P.run.plugin }), 'com.ex.qualite');
    await user.type(within(dialog).getByRole('textbox', { name: P.run.connectorName }), 'import');
    const payload = within(dialog).getByRole('textbox', { name: P.run.payload });
    await user.type(payload, '{{"a":');
    expect(within(dialog).getByText(P.run.payloadInvalid)).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: P.run.confirm }).hasAttribute('disabled'),
    ).toBe(true);
    await user.clear(payload);
    await user.type(payload, '{{"items":[[1,2]}');
    expect(within(dialog).getByRole('status').textContent).toBe(
      P.run.connectorPreview('import', 'com.ex.qualite', 'SAT1'),
    );
    await user.click(within(dialog).getByRole('button', { name: P.run.confirm }));
    const link = await within(dialog).findByRole('link', { name: 'SAT1-BUG-0002' });
    expect(link.getAttribute('href')).toBe('/p/SAT1/a/SAT1-BUG-0002');
    expect(calls.filter((c) => c.method === 'POST')).toEqual([
      {
        method: 'POST',
        url: '/v1/projects/SAT1/plugins/com.ex.qualite/connectors/import',
        body: { payload: { items: [1, 2] } },
      },
    ]);
    expect(await screen.findByText(P.run.connectorDone(2))).toBeTruthy();
  });
});
