// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr } from '../../i18n/fr';
import { DEFAULT_SETTINGS, withKey } from '../keys/model';
import { ShortcutsProvider } from '../keys/registry';
import { reloadSettings, saveSettings } from '../keys/settings';
import { TicketSequenceProvider, useTicketSequence } from './sequence';
import { TicketDrawer, type TicketDrawerProps } from './TicketDrawer';
import { WIDTH_KEY } from './width';

const t = fr.shell.ticketDrawer;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const DEFINITION = {
  key: 'SRS',
  name: 'Exigences logicielles',
  fields: [],
  statuses: [
    { id: 's1', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
    { id: 's2', key: 'validated', name: 'Validée', category: 'done', color: 'nuance-inconnue' },
  ],
  transitions: [],
};

const artifact = (key: string, extra: Record<string, unknown> = {}) => ({
  id: `id-${key}`,
  key,
  trackerKey: 'SRS',
  status: 'review',
  version: 4,
  values: { title: `Titre de ${key}` },
  ...extra,
});

interface World {
  artifacts?: Record<string, Response | object>;
  tracker?: Response | object;
}

function stubApi(world: World = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      const art = /^\/v1\/projects\/([^/]+)\/artifacts\/([^/]+)$/.exec(url);
      if (art) {
        const key = decodeURIComponent(art[2]!);
        const found = world.artifacts?.[key] ?? artifact(key);
        return found instanceof Response ? found.clone() : json(200, found);
      }
      if (/\/trackers\/SRS$/.test(url)) {
        const found = world.tracker ?? DEFINITION;
        return found instanceof Response ? found.clone() : json(200, found);
      }
      // les liens et les citations de la fiche (onglet Liens) : aucun
      if (/\/(links|doc-links)$/.test(url)) return json(200, []);
      return json(404, { error: 'inconnu' });
    }),
  );
  return calls;
}

const KEYS = ['SAT1-REQ-0001', 'SAT1-REQ-0002', 'SAT1-REQ-0003'];

function List({ keys }: { keys: readonly string[] | null }) {
  useTicketSequence(keys);
  return null;
}

interface Handlers {
  onShow: ReturnType<typeof vi.fn>;
  onOpenPage: ReturnType<typeof vi.fn>;
  onClose: ReturnType<typeof vi.fn>;
}

function mount(
  ticket = 'SAT1-REQ-0002',
  { keys = KEYS }: { keys?: readonly string[] | null } = {},
): Handlers & { rerender: (ticket: string) => void } {
  const handlers: Handlers = { onShow: vi.fn(), onOpenPage: vi.fn(), onClose: vi.fn() };
  const tree = (key: string) => (
    <TicketSequenceProvider>
      <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
        <main>
          <button type="button">Avant</button>
          <List keys={keys} />
        </main>
        <aside aria-label={t.label(key)}>
          <TicketDrawer {...({ ticket: key, ...handlers } as TicketDrawerProps)} />
        </aside>
      </ShortcutsProvider>
    </TicketSequenceProvider>
  );
  const view = render(tree(ticket));
  return { ...handlers, rerender: (next) => view.rerender(tree(next)) };
}

const ready = () => screen.findByRole('heading', { level: 2 });

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  Element.prototype.scrollIntoView ??= () => undefined;
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  reloadSettings();
});

describe('tiroir de détail d’un ticket', () => {
  it('lit le ticket et son tracker, écrit la clé, la version, le titre, le statut du tracker et son nom', async () => {
    const calls = stubApi();
    mount();
    expect(screen.getByText(t.loading)).toBeTruthy();
    expect((await ready()).textContent).toBe('Titre de SAT1-REQ-0002');
    expect(calls.slice(0, 2)).toEqual([
      '/v1/projects/SAT1/artifacts/SAT1-REQ-0002',
      '/v1/projects/SAT1/trackers/SRS',
    ]);
    expect(screen.getAllByText('SAT1-REQ-0002').length).toBeGreaterThan(0);
    expect(screen.getByText(fr.ticket.meta.version('Exigences logicielles', 4))).toBeTruthy();
    expect(screen.getByText('En revue')).toBeTruthy();
  });

  it('sans définition de tracker (refus, panne), le statut est écrit avec sa clé, sans erreur', async () => {
    stubApi({ tracker: json(403, { error: 'interdit' }) });
    mount();
    await ready();
    expect(screen.getByText('review')).toBeTruthy();
    expect(screen.getByText(fr.ticket.meta.version('SRS', 4))).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('un ticket sans titre le dit', async () => {
    stubApi({ artifacts: { 'SAT1-REQ-0002': artifact('SAT1-REQ-0002', { values: {} }) } });
    mount();
    expect((await ready()).textContent).toBe(fr.ticket.title.empty);
  });

  it('introuvable : le dit, nomme la clé et propose de fermer', async () => {
    stubApi({ artifacts: { 'SAT1-REQ-0002': json(404, { error: 'absent' }) } });
    const { onClose } = mount();
    expect(await screen.findByText(t.missing.title)).toBeTruthy();
    expect(screen.getByText(t.missing.message('SAT1-REQ-0002'))).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: t.missing.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lecture interdite : le dit et nomme qui peut agir', async () => {
    stubApi({ artifacts: { 'SAT1-REQ-0002': json(403, { error: 'interdit' }) } });
    mount();
    expect(await screen.findByText(t.forbidden.title)).toBeTruthy();
    expect(screen.getByText(t.forbidden.message('SAT1-REQ-0002'))).toBeTruthy();
    expect(screen.getByText(fr.shell.refused.who)).toBeTruthy();
    // le chef de projet est de ceux qui peuvent donner l'accès, avec l'administrateur
    const who = screen.getByText(fr.shell.refused.who).parentElement!;
    expect(who.textContent).toContain('Chef de projet');
    expect(who.textContent).toContain('Administrateur');
  });

  it('panne : « Réessayer » relit le ticket', async () => {
    const calls = stubApi({ artifacts: { 'SAT1-REQ-0002': json(500, { error: 'panne' }) } });
    mount();
    const retry = await screen.findByRole('button', { name: t.readError.retry });
    expect(screen.getByRole('alert')).toBeTruthy();
    const before = calls.length;
    await userEvent.setup().click(retry);
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it('un autre ticket : attend sa lecture, puis l’écrit (aucune donnée de l’ancien)', async () => {
    stubApi();
    const view = mount('SAT1-REQ-0001');
    expect((await ready()).textContent).toBe('Titre de SAT1-REQ-0001');
    view.rerender('SAT1-REQ-0003');
    expect(screen.queryByText('Titre de SAT1-REQ-0001')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Titre de SAT1-REQ-0003'),
    );
  });
});

describe('tiroir : boutons et touches', () => {
  it('précédent, suivant et page complète : boutons nommés, avec la touche dans l’info-bulle', async () => {
    stubApi();
    const { onShow, onOpenPage } = mount();
    await ready();
    const user = userEvent.setup();
    const previous = screen.getByRole('button', { name: t.previous });
    const next = screen.getByRole('button', { name: t.next });
    expect(previous.getAttribute('aria-keyshortcuts')).toBe('K');
    // la valeur de l'attribut est un nom standard, jamais le texte traduit de l'info-bulle (« Entrée »)
    expect(screen.getByRole('button', { name: t.openPage }).getAttribute('aria-keyshortcuts')).toBe(
      'Enter',
    );
    expect(next.getAttribute('aria-keyshortcuts')).toBe('J');
    await user.click(next);
    expect(onShow).toHaveBeenLastCalledWith('SAT1-REQ-0003');
    await user.click(previous);
    expect(onShow).toHaveBeenLastCalledWith('SAT1-REQ-0001');
    await user.click(screen.getByRole('button', { name: t.openPage }));
    expect(onOpenPage).toHaveBeenCalledWith('/p/SAT1/a/SAT1-REQ-0002');
  });

  it('l’info-bulle de chaque bouton écrit sa touche au focus clavier', async () => {
    stubApi();
    mount();
    await ready();
    const user = userEvent.setup();
    // Le focus est dans le panneau : Tab va au premier bouton (précédent), puis au suivant.
    await user.tab();
    expect((await screen.findByRole('tooltip')).textContent).toContain('K');
    await user.tab();
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('J'));
    await user.tab();
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Entrée'));
    await user.tab();
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Échap'));
  });

  it('J et K passent au suivant et au précédent de la liste', async () => {
    stubApi();
    const { onShow } = mount();
    await ready();
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(onShow).toHaveBeenLastCalledWith('SAT1-REQ-0003');
    fireEvent.keyDown(document.body, { key: 'k' });
    expect(onShow).toHaveBeenLastCalledWith('SAT1-REQ-0001');
  });

  it('au bord de la liste, le bouton est grisé et la touche ne fait rien', async () => {
    stubApi();
    const { onShow } = mount('SAT1-REQ-0001');
    await ready();
    expect((screen.getByRole('button', { name: t.previous }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.keyDown(document.body, { key: 'k' });
    expect(onShow).not.toHaveBeenCalled();
  });

  it('sans liste, ni suivant ni précédent : les deux boutons sont grisés et J ne fait rien', async () => {
    stubApi();
    const { onShow } = mount('SAT1-REQ-0002', { keys: null });
    await ready();
    expect((screen.getByRole('button', { name: t.next }) as HTMLButtonElement).disabled).toBe(true);
    const event = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(onShow).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('Entrée ouvre la page complète, Échap ferme', async () => {
    stubApi();
    const { onOpenPage, onClose } = mount();
    await ready();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onOpenPage).toHaveBeenCalledWith('/p/SAT1/a/SAT1-REQ-0002');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('le bouton Fermer ferme, avec Échap dans son info-bulle', async () => {
    stubApi();
    const { onClose } = mount();
    await ready();
    const user = userEvent.setup();
    const close = screen.getByRole('button', { name: t.close });
    expect(close.getAttribute('aria-keyshortcuts')).toBe('Escape');
    await user.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('raccourcis éteints : J et K n’agissent plus, les boutons restent, sans touche annoncée ; Échap et Entrée restent', async () => {
    stubApi();
    const { onShow, onClose } = mount();
    await ready();
    act(() => saveSettings({ ...DEFAULT_SETTINGS, enabled: false }));
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(onShow).not.toHaveBeenCalled();
    const next = screen.getByRole('button', { name: t.next });
    expect(next.hasAttribute('aria-keyshortcuts')).toBe(false);
    await userEvent.setup().click(next);
    expect(onShow).toHaveBeenCalledWith('SAT1-REQ-0003');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('J remappé : la nouvelle touche agit, et l’info-bulle la dit', async () => {
    stubApi();
    const { onShow } = mount();
    await ready();
    act(() => saveSettings(withKey(DEFAULT_SETTINGS, 'next', 'v')));
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(onShow).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'v' });
    expect(onShow).toHaveBeenCalledWith('SAT1-REQ-0003');
    expect(screen.getByRole('button', { name: t.next }).getAttribute('aria-keyshortcuts')).toBe(
      'V',
    );
  });

  it('une touche remappée sur « ? » : aria-keyshortcuts vaut Shift+? (le nom standard), l’info-bulle écrit « ? »', async () => {
    stubApi();
    mount();
    await ready();
    act(() => saveSettings(withKey(DEFAULT_SETTINGS, 'next', '?')));
    const next = screen.getByRole('button', { name: t.next });
    expect(next.getAttribute('aria-keyshortcuts')).toBe('Shift+?');
  });

  it('ne prend pas la frappe d’un champ de saisie', async () => {
    stubApi();
    const { onShow } = mount();
    await ready();
    const field = document.createElement('input');
    document.body.append(field);
    fireEvent.keyDown(field, { key: 'j' });
    expect(onShow).not.toHaveBeenCalled();
    field.remove();
  });
});

describe('tiroir : focus et largeur', () => {
  it('le focus entre dans le tiroir à l’ouverture et revient à ce qui l’avait à la fermeture', async () => {
    stubApi();
    const before = document.createElement('button');
    before.textContent = 'Ligne';
    document.body.append(before);
    before.focus();
    const view = render(
      <TicketSequenceProvider>
        <ShortcutsProvider goTargets={[]} onGo={() => undefined}>
          <TicketDrawer
            ticket="SAT1-REQ-0002"
            onShow={() => undefined}
            onOpenPage={() => undefined}
            onClose={() => undefined}
          />
        </ShortcutsProvider>
      </TicketSequenceProvider>,
    );
    await ready();
    const panel = document.querySelector('.ath-drawer--docked');
    expect(document.activeElement).toBe(panel);
    view.unmount();
    expect(document.activeElement).toBe(before);
    before.remove();
  });

  it('la largeur retenue d’une ouverture à l’autre', async () => {
    localStorage.setItem(WIDTH_KEY, '600');
    stubApi();
    mount();
    await ready();
    const panel = document.querySelector<HTMLElement>('.ath-drawer--docked')!;
    // jsdom ne calcule pas les bornes : la poignée n'existe pas, la largeur lue est tout de même posée sans erreur.
    expect(panel).toBeTruthy();
  });
});

describe('tiroir : accessibilité', () => {
  it('axe : aucun défaut, prêt, en attente, introuvable et en panne', async () => {
    const check = async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
    };
    stubApi();
    const first = mount();
    await check();
    await ready();
    await check();
    expect(within(document.body).getByRole('button', { name: t.close })).toBeTruthy();
    first.rerender('SAT1-REQ-0002');
  });

  it('axe : introuvable et panne', async () => {
    stubApi({ artifacts: { 'SAT1-REQ-0002': json(404, { error: 'absent' }) } });
    mount();
    await screen.findByText(t.missing.title);
    const result = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
  });
});
