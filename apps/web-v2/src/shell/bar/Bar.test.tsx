// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetSharedEventStream, setFeatures } from '@athena/web-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { fr } from '../../i18n/fr';
import { leaveTo } from '../../session/navigate';
import { DEFAULT_SETTINGS, withKey } from '../keys/model';
import { reloadSettings, saveSettings } from '../keys/settings';
import { DELIVERED_SCREENS, type ScreenId } from '../routes';
import { startTracking, readTimer } from './timer-store';

vi.mock('../../session/navigate', () => ({ leaveTo: vi.fn() }));

const bar = fr.shell.bar;

const deliver = (...screens: ScreenId[]) => {
  const set = DELIVERED_SCREENS as Set<ScreenId>;
  // un écran déjà livré (la fiche ticket, L23) le reste : l'annulation ne retire que ce que cet appel a ajouté
  const added = screens.filter((s) => !set.has(s));
  added.forEach((s) => set.add(s));
  return () => added.forEach((s) => set.delete(s));
};
const undeliver = (...screens: ScreenId[]) => {
  const set = DELIVERED_SCREENS as Set<ScreenId>;
  const removed = screens.filter((s) => set.has(s));
  removed.forEach((s) => set.delete(s));
  return () => removed.forEach((s) => set.add(s));
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Le flux SSE simulé : chaque `EventSource` ouvert est gardé, le test y émet ce que le serveur enverrait. */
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
  emit(type: string, data: unknown) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data: JSON.stringify(data) });
  }
}

const NOTES = {
  unread: 2,
  items: [
    {
      id: 'n1',
      event: 'comment',
      project: 'ARI',
      key: 'ARI-1',
      actor: 'bob',
      actorName: 'Bob',
      read: false,
      createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
    },
    {
      id: 'n2',
      event: 'mention',
      project: 'ARI',
      key: 'ARI-2',
      actor: 'cy',
      actorName: 'Cy',
      read: false,
      createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    },
    {
      id: 'n3',
      event: 'transition',
      project: 'ARI',
      key: 'ARI-3',
      actor: 'di',
      actorName: 'Di',
      read: true,
      createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    },
  ],
};

interface World {
  roles?: string[];
  /** Réponse de `/v1/features` ; `Response` pour simuler une panne. */
  features?: Record<string, boolean> | Response;
  /** Réponse de l'écriture d'un interrupteur (`PUT /v1/admin/features/ui.v2`). */
  featureWrite?: () => Response | Promise<Response>;
  notifications?: Response | typeof NOTES;
  worklog?: (body: unknown) => Response;
}

function stubApi(world: World = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
    calls.push({ method, url, ...(body !== undefined ? { body } : {}) });
    if (url === '/auth/session')
      return json(200, {
        authenticated: true,
        csrf: 'x',
        user: {
          username: 'ada',
          name: 'Ada Lovelace',
          email: null,
          roles: world.roles ?? ['athena-pm', 'athena-team-member'],
          groups: [],
        },
      });
    if (url === '/auth/logout') return json(200, { logoutUrl: '/bye' });
    if (url === '/v1/features') {
      const features = world.features ?? {};
      return features instanceof Response ? features.clone() : json(200, features);
    }
    if (url.startsWith('/v1/admin/features/'))
      return await (world.featureWrite ?? (() => json(200, { 'ui.v2': false })))();
    if (url === '/v1/me/pins') return json(200, { favorites: [], recents: [] });
    if (url.startsWith('/v1/me/notifications/read')) return json(200, { updated: 1 });
    if (url.startsWith('/v1/me/notifications')) {
      const notes = world.notifications ?? NOTES;
      return notes instanceof Response ? notes.clone() : json(200, notes);
    }
    if (url === '/v1/projects')
      return json(200, [
        { key: 'ARI', name: 'Ariane' },
        { key: 'SAT1', name: 'Logiciel de vol' },
      ]);
    if (/\/modules$/.test(url)) return json(200, { modules: ['overview', 'trackers'] });
    if (/\/trackers$/.test(url)) return json(200, []);
    if (/\/worklog$/.test(url)) return (world.worklog ?? (() => json(201, { id: 'w1' })))(body);
    return json(404, {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

const open = (path: string) => window.history.pushState({}, '', `/v2${path}`);
/** La fenêtre de création contextuelle (L30) est-elle ouverte ? */
const createOpen = () => screen.queryByRole('dialog', { name: fr.create.title }) !== null;
const bellButton = () => screen.getByRole('button', { name: /^Notifications/ });

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  setFeatures(null);
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
  open('/profil');
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  resetSharedEventStream();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('barre haute', () => {
  it('est complète : fil d’Ariane, champ de recherche, Créer, cloche et menu du profil', async () => {
    stubApi();
    render(<App />);
    expect(await screen.findByRole('navigation', { name: bar.crumbs })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Rechercher ou agir/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Créer/ })).toBeTruthy();
    expect(await screen.findByRole('button', { name: bar.bell.label(2) })).toBeTruthy();
    expect(screen.getByRole('button', { name: bar.profile.label('Ada Lovelace') })).toBeTruthy();
  });

  it('le champ ouvre la palette, Échap la ferme et le focus revient au champ', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    const field = await screen.findByRole('button', { name: /Rechercher ou agir/ });
    await user.click(field);
    const dialog = await screen.findByRole('dialog', { name: bar.palette.label });
    expect(within(dialog).getByRole('combobox')).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('Ctrl K ouvre la palette depuis la page, et la referme', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('button', { name: /Rechercher ou agir/ });
    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: bar.palette.label })).toBeTruthy();
    await user.keyboard('{Control>}k{/Control}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Créer ouvre la fenêtre de création contextuelle (L30), avec la cible de la page', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Créer/ }));
    expect(await screen.findByRole('dialog', { name: fr.create.title })).toBeTruthy();
    // la cible est déduite de l'adresse : hors d'un projet, le projet est à choisir
    expect(screen.getByText(fr.create.project)).toBeTruthy();
  });

  it('la touche N fait ce que fait Créer, et le bouton écrit sa touche (annoncée, hors du nom)', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    const button = await screen.findByRole('button', { name: 'Créer' });
    expect(button.getAttribute('aria-keyshortcuts')).toBe('N');
    expect(button.querySelector('kbd')?.textContent).toBe('N');
    expect(createOpen()).toBe(false);
    await user.keyboard('n');
    await waitFor(() => expect(createOpen()).toBe(true));
  });

  it('N n’ouvre rien dans un champ de saisie : la palette reçoit la lettre', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Rechercher ou agir/ }));
    await user.keyboard('nnn');
    expect(createOpen()).toBe(false);
    expect(((await screen.findByRole('combobox')) as HTMLInputElement).value).toBe('nnn');
  });

  it('raccourcis désactivés : le bouton n’écrit plus de touche et N ne fait rien ; remappée, il écrit la nouvelle', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('button', { name: 'Créer' });
    act(() => saveSettings({ ...DEFAULT_SETTINGS, enabled: false }));
    const button = screen.getByRole('button', { name: 'Créer' });
    expect(button.hasAttribute('aria-keyshortcuts')).toBe(false);
    expect(button.querySelector('kbd')).toBeNull();
    await user.keyboard('n');
    expect(createOpen()).toBe(false);
    act(() => saveSettings(withKey(DEFAULT_SETTINGS, 'create', 'q')));
    expect(screen.getByRole('button', { name: 'Créer' }).querySelector('kbd')?.textContent).toBe(
      'Q',
    );
    await user.keyboard('q');
    await waitFor(() => expect(createOpen()).toBe(true));
  });

  it('« ? » et l’entrée « Raccourcis clavier » du menu du profil ouvrent l’aide-mémoire ; Échap la ferme', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('button', { name: 'Créer' });
    await user.keyboard('?');
    expect(await screen.findByRole('dialog', { name: fr.shell.keys.title })).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Désactivés, « ? » ne répond plus : le menu du profil reste le chemin.
    act(() => saveSettings({ ...DEFAULT_SETTINGS, enabled: false }));
    await user.keyboard('?');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: bar.profile.label('Ada Lovelace') }));
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.shortcuts }));
    const dialog = await screen.findByRole('dialog', { name: fr.shell.keys.title });
    expect(within(dialog).getByRole('switch', { name: fr.shell.keys.enable })).toBeTruthy();
  });

  it('le menu du profil déconnecte et quitte vers l’adresse du serveur', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      await screen.findByRole('button', { name: bar.profile.label('Ada Lovelace') }),
    );
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.logout }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/bye'));
  });

  it('le menu du profil n’offre de lien que vers un écran livré', async () => {
    const undo = deliver('profile');
    try {
      stubApi();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        await screen.findByRole('button', { name: bar.profile.label('Ada Lovelace') }),
      );
      expect(await screen.findByRole('menuitem', { name: bar.profile.profile })).toBeTruthy();
      expect(screen.queryByRole('menuitem', { name: bar.profile.help })).toBeNull();
    } finally {
      undo();
    }
  });
});

describe('« Revenir à l’ancienne interface » (L22)', () => {
  beforeEach(() => vi.mocked(leaveTo).mockClear());
  const entry = () => screen.queryByRole('menuitem', { name: bar.profile.legacy });
  const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole('button', { name: bar.profile.label('Ada Lovelace') }),
    );
    await screen.findByRole('menuitem', { name: bar.profile.logout });
  };

  it('organisation sur l’ancienne interface (v2 ouverte par son adresse) : l’entrée ouvre l’ancienne interface, sans rien écrire', async () => {
    const { calls } = stubApi({ features: { 'ppm.portfolios': true, 'ui.v2': false } });
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(calls.some((c) => c.url === '/v1/features')).toBe(true));
    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.legacy }));
    expect(leaveTo).toHaveBeenCalledWith('/profil');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('le retour direct garde le chemin équivalent de la page courante (requête et fragment compris, sans le tiroir de ticket)', async () => {
    open('/p/ARI/t/BUG/tableau?filtre=ouvert&ticket=ARI-BUG-0001#liste');
    const { calls } = stubApi({ features: { 'ui.v2': false } });
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(calls.some((c) => c.url === '/v1/features')).toBe(true));
    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.legacy }));
    expect(leaveTo).toHaveBeenCalledWith('/p/ARI/t/BUG/tableau?filtre=ouvert#liste');
  });

  it('clé absente (API plus ancienne) : l’ancienne interface reste offerte, la v2 n’est jamais supposée active', async () => {
    stubApi({ features: { 'ppm.portfolios': true } });
    const user = userEvent.setup();
    render(<App />);
    await openMenu(user);
    expect(await screen.findByRole('menuitem', { name: bar.profile.legacy })).toBeTruthy();
  });

  it('v2 active pour l’organisation, hors administration : pas d’entrée (elle ramènerait ici)', async () => {
    const { calls } = stubApi({
      features: { 'ui.v2': true },
      roles: ['athena-pm', 'athena-team-member'],
    });
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(calls.some((c) => c.url === '/v1/features')).toBe(true));
    await openMenu(user);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(entry()).toBeNull();
  });

  it('interrupteurs en panne : pas d’entrée', async () => {
    const { calls } = stubApi({ features: json(500, {}) });
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(calls.some((c) => c.url === '/v1/features')).toBe(true));
    await openMenu(user);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(entry()).toBeNull();
  });

  it('v2 active, administration : la fenêtre dit que le retour est celui de toute l’organisation ; « Rester ici » n’écrit rien', async () => {
    const { calls } = stubApi({ features: { 'ui.v2': true }, roles: ['athena-admin'] });
    const user = userEvent.setup();
    render(<App />);
    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.legacy }));
    const dialog = await screen.findByRole('dialog', { name: bar.legacy.title });
    expect(dialog.textContent).toContain('toute l’organisation');
    await user.click(within(dialog).getByRole('button', { name: bar.legacy.stay }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: bar.legacy.title })).toBeNull(),
    );
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it('v2 active, administration : confirmer rend l’ancienne interface à l’organisation (ui.v2 = false) puis l’ouvre', async () => {
    const { calls } = stubApi({ features: { 'ui.v2': true }, roles: ['athena-admin'] });
    const user = userEvent.setup();
    render(<App />);
    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.legacy }));
    const dialog = await screen.findByRole('dialog', { name: bar.legacy.title });
    await user.click(within(dialog).getByRole('button', { name: bar.legacy.confirm }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/profil'));
    const writes = calls.filter((c) => c.method === 'PUT');
    expect(writes).toEqual([
      { method: 'PUT', url: '/v1/admin/features/ui.v2', body: { enabled: false } },
    ]);
  });

  it('administration : après la clé rendue, l’ancienne interface s’ouvre sur le chemin équivalent', async () => {
    open('/p/ARI/t/BUG/board?tri=cle');
    const { calls } = stubApi({ features: { 'ui.v2': true }, roles: ['athena-admin'] });
    const user = userEvent.setup();
    render(<App />);
    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.legacy }));
    const dialog = await screen.findByRole('dialog', { name: bar.legacy.title });
    await user.click(within(dialog).getByRole('button', { name: bar.legacy.confirm }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/p/ARI/t/BUG/board?tri=cle'));
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
  });

  it('pendant l’envoi : le bouton garde le focus (aria-disabled, pas disabled), dit ce qui se passe, et un second appui n’écrit pas deux fois', async () => {
    let release: (r: Response) => void = () => undefined;
    const { calls } = stubApi({
      features: { 'ui.v2': true },
      roles: ['athena-admin'],
      featureWrite: () => new Promise<Response>((resolve) => (release = resolve)),
    });
    const user = userEvent.setup();
    render(<App />);
    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.legacy }));
    const dialog = await screen.findByRole('dialog', { name: bar.legacy.title });
    await user.click(within(dialog).getByRole('button', { name: bar.legacy.confirm }));
    const pending = await within(dialog).findByRole('button', { name: bar.legacy.pending });
    expect(pending.hasAttribute('disabled')).toBe(false);
    expect(pending.getAttribute('aria-disabled')).toBe('true');
    pending.focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(pending);
    expect(screen.queryByRole('dialog', { name: bar.legacy.title })).not.toBeNull();
    release(json(200, { 'ui.v2': false }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/profil'));
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
  });

  it('l’écriture est refusée : la fenêtre reste, dit pourquoi, ne quitte pas la v2 et permet de réessayer', async () => {
    stubApi({
      features: { 'ui.v2': true },
      roles: ['athena-admin'],
      featureWrite: () => json(403, { message: 'Rôle insuffisant' }),
    });
    const user = userEvent.setup();
    render(<App />);
    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: bar.profile.legacy }));
    const dialog = await screen.findByRole('dialog', { name: bar.legacy.title });
    await user.click(within(dialog).getByRole('button', { name: bar.legacy.confirm }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain(bar.legacy.failed);
    expect(leaveTo).not.toHaveBeenCalled();
    expect(
      (within(dialog).getByRole('button', { name: bar.legacy.confirm }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});

describe('fil d’Ariane dans la coque', () => {
  it('rien de livré : la page du projet s’écrit en texte, sans lien ni sélecteur, et ne lit pas la liste des projets', async () => {
    const undo = undeliver('overview');
    try {
      open('/p/ARI');
      const { calls } = stubApi();
      render(<App />);
      const crumbs = await screen.findByRole('navigation', { name: bar.crumbs });
      expect(crumbs.textContent).toContain('ARI');
      expect(within(crumbs).queryAllByRole('link')).toHaveLength(0);
      expect(within(crumbs).queryByRole('button')).toBeNull();
      expect(calls.some((c) => c.url === '/v1/projects')).toBe(false);
    } finally {
      undo();
    }
  });

  it('la vue d’ensemble livrée : la clé du projet est un lien et offre les autres projets', async () => {
    const undo = deliver('overview');
    try {
      open('/p/ARI/backlog');
      stubApi();
      const user = userEvent.setup();
      render(<App />);
      const crumbs = await screen.findByRole('navigation', { name: bar.crumbs });
      await waitFor(() => expect(within(crumbs).getAllByRole('link')).toHaveLength(1));
      await user.click(within(crumbs).getByRole('button', { name: bar.projectSiblings }));
      const other = await screen.findByRole('menuitemradio', { name: 'SAT1 · Logiciel de vol' });
      expect(other.getAttribute('href')).toContain('/p/SAT1');
    } finally {
      undo();
    }
  });
});

describe('cloche en direct', () => {
  it('lit les non lues, les montre dans le nom du bouton et dans le panneau', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.bell.label(2) }));
    const panel = await screen.findByRole('dialog', { name: bar.bell.panel });
    // la clé est dans son propre élément (police à chasse fixe) : la phrase se lit sur la ligne entière
    const sentence = bar.bell.events.comment('Bob', 'ARI-1');
    expect(
      within(panel).getByText(
        (_, element) =>
          element?.classList.contains('ath-bell__text') === true &&
          element.textContent?.includes(sentence) === true,
      ),
    ).toBeTruthy();
    expect(within(panel).getByText('il y a 12 min')).toBeTruthy();
    expect(within(panel).getByText('il y a 3 h')).toBeTruthy();
    expect(within(panel).getByText('il y a 2 jours')).toBeTruthy();
    // La fiche ticket est livrée (L23) : une ligne qui nomme un ticket est un lien.
    expect(within(panel).queryAllByRole('link').length).toBeGreaterThan(0);
  });

  it('sans fiche livrée, les lignes ne sont pas des liens', async () => {
    const undoTicket = undeliver('ticket');
    const undoInbox = undeliver('inbox');
    try {
      stubApi();
      const user = userEvent.setup();
      render(<App />);
      await user.click(await screen.findByRole('button', { name: bar.bell.label(2) }));
      const panel = await screen.findByRole('dialog', { name: bar.bell.panel });
      // sans la boîte de réception livrée (L39), le pied « Ouvrir la boîte de réception » non plus n'est pas un lien
      expect(within(panel).queryAllByRole('link')).toHaveLength(0);
    } finally {
      undoInbox();
      undoTicket();
    }
  });

  it('une ligne mène au ticket seulement si la fiche est livrée', async () => {
    const undo = deliver('ticket');
    try {
      stubApi();
      const user = userEvent.setup();
      render(<App />);
      await user.click(await screen.findByRole('button', { name: bar.bell.label(2) }));
      const link = await screen.findByRole('link', { name: /Bob a commenté ARI-1/ });
      expect(link.getAttribute('href')).toBe('/v2/p/ARI/a/ARI-1');
    } finally {
      undo();
    }
  });

  it('suit le flux : `unread` met à jour le nombre, `notification` relit la liste et s’annonce', async () => {
    const { calls } = stubApi();
    render(<App />);
    await screen.findByRole('button', { name: bar.bell.label(2) });
    await waitFor(() => expect(FakeSource.all).toHaveLength(1));
    expect(FakeSource.all[0]!.url).toBe('/v1/me/events');
    const before = calls.filter((c) => c.url.startsWith('/v1/me/notifications?')).length;
    act(() => {
      FakeSource.all[0]!.emit('notification', { id: 'n9', event: 'comment', createdAt: '' });
      FakeSource.all[0]!.emit('unread', { count: 3 });
    });
    expect(await screen.findByRole('button', { name: bar.bell.label(3) })).toBeTruthy();
    await waitFor(() =>
      expect(calls.filter((c) => c.url.startsWith('/v1/me/notifications?')).length).toBe(
        before + 1,
      ),
    );
    expect(screen.getByText(/^Nouvelle notification\./)).toBeTruthy();
  });

  it('le compteur de la boîte de réception suit les non lues dès que l’écran est livré', async () => {
    const undo = deliver('inbox');
    try {
      stubApi();
      render(<App />);
      const nav = await screen.findByRole('navigation', { name: fr.shell.rail.label });
      const entry = await within(nav).findByRole('link', { name: /Boîte de réception/ });
      expect(entry.textContent).toContain(bar.bell.unreadCount(2));
    } finally {
      undo();
    }
  });

  it('« Tout marquer comme lu » écrit sur l’API et vide la pastille', async () => {
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.bell.label(2) }));
    await user.click(await screen.findByRole('button', { name: bar.bell.markAll }));
    expect(await screen.findByRole('button', { name: bar.bell.label(0) })).toBeTruthy();
    const post = calls.find((c) => c.method === 'POST' && c.url === '/v1/me/notifications/read');
    expect(post?.body).toEqual({ all: true, read: true });
  });

  it('une non lue sans lien (fiche non livrée) se marque lue d’un appui', async () => {
    const undo = undeliver('ticket');
    try {
      const { calls } = stubApi();
      const user = userEvent.setup();
      render(<App />);
      await user.click(await screen.findByRole('button', { name: bar.bell.label(2) }));
      await user.click(await screen.findByRole('button', { name: /Bob a commenté ARI-1/ }));
      expect(await screen.findByRole('button', { name: bar.bell.label(1) })).toBeTruthy();
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ ids: ['n1'], read: true });
    } finally {
      undo();
    }
  });

  it('un refus (404 ou 403) retire la cloche : pas de pastille ni de panneau', async () => {
    stubApi({ notifications: json(403, { error: 'refusé' }) });
    render(<App />);
    await screen.findByRole('button', { name: /Rechercher ou agir/ });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Notifications/ })).toBeNull(),
    );
  });

  it('une panne laisse la cloche, avec « Réessayer » dans le panneau', async () => {
    stubApi({ notifications: json(500, { error: 'panne' }) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /^Notifications/ }));
    expect(await screen.findByText(bar.bell.error)).toBeTruthy();
    expect(screen.getByRole('button', { name: bar.bell.retry })).toBeTruthy();
  });

  it('un compte finance seul (B-04) : aucune lecture, aucun flux, pas de cloche', async () => {
    const { calls } = stubApi({ roles: ['athena-finance'] });
    render(<App />);
    await screen.findByRole('button', { name: /Rechercher ou agir/ });
    expect(calls.some((c) => c.url.startsWith('/v1/me/notifications'))).toBe(false);
    expect(FakeSource.all).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Notifications/ })).toBeNull();
  });
});

describe('chronomètre', () => {
  const seed = (elapsedMs = 90_000) => {
    startTracking('ada', { project: 'ARI', ticket: 'ARI-1' }, Date.now() - elapsedMs);
  };

  it('sans chronomètre démarré, la barre n’en montre pas', async () => {
    stubApi();
    render(<App />);
    await screen.findByRole('button', { name: /Rechercher ou agir/ });
    expect(screen.queryByRole('button', { name: /Chronomètre/ })).toBeNull();
  });

  it('montre le chronomètre de la personne, se met en pause et reprend, et l’état est gardé', async () => {
    seed();
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    const pill = await screen.findByRole('button', { name: bar.timer.running('ARI-1') });
    await user.click(pill);
    expect(await screen.findByRole('button', { name: bar.timer.paused('ARI-1') })).toBeTruthy();
    expect(readTimer('ada')?.state.startedAt).toBeNull();
  });

  it('le chronomètre d’une autre personne du même navigateur n’apparaît pas', async () => {
    startTracking('bob', { project: 'ARI', ticket: 'ARI-1' });
    stubApi();
    render(<App />);
    await screen.findByRole('button', { name: /Rechercher ou agir/ });
    expect(screen.queryByRole('button', { name: /Chronomètre/ })).toBeNull();
  });

  it('« Terminer » enregistre le temps (minutes entières, jour du départ), retire le chronomètre et le dit', async () => {
    seed(90_000);
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    const duration = within(dialog).getByRole('textbox', {
      name: bar.timer.dialog.duration,
    }) as HTMLInputElement;
    expect(duration.value).toBe('0 h 02');
    await user.clear(duration);
    await user.type(duration, '1 h 30');
    await user.type(
      within(dialog).getByRole('textbox', { name: bar.timer.dialog.comment }),
      ' Relecture ',
    );
    await user.click(within(dialog).getByRole('button', { name: bar.timer.dialog.save }));
    await waitFor(() => expect(readTimer('ada')).toBeNull());
    const post = calls.find(
      (c) => c.method === 'POST' && c.url === '/v1/projects/ARI/artifacts/ARI-1/worklog',
    );
    expect(post?.body).toMatchObject({ minutes: 90, comment: 'Relecture' });
    expect((post?.body as { day: string }).day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await screen.findByText(bar.timer.saved('1 h 30', 'ARI-1'))).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: bar.timer.dialog.title })).toBeNull();
  });

  it('une durée illisible n’écrit rien et dit quoi corriger', async () => {
    seed();
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    const duration = within(dialog).getByRole('textbox', { name: bar.timer.dialog.duration });
    await user.clear(duration);
    await user.type(duration, 'bientôt');
    await user.click(within(dialog).getByRole('button', { name: bar.timer.dialog.save }));
    expect(await within(dialog).findByText(bar.timer.dialog.durationInvalid)).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/worklog'))).toBe(false);
    expect(readTimer('ada')).not.toBeNull();
  });

  it('un échec de l’enregistrement garde le chronomètre et le dit', async () => {
    seed();
    stubApi({ worklog: () => json(500, { error: 'panne' }) });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    await user.click(within(dialog).getByRole('button', { name: bar.timer.dialog.save }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(bar.timer.failed);
    expect(readTimer('ada')).not.toBeNull();
  });

  it('fermer la fenêtre garde le chronomètre ; « Abandonner » le retire sans rien enregistrer', async () => {
    seed();
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(readTimer('ada')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: bar.timer.finish }));
    await user.click(await screen.findByRole('button', { name: bar.timer.dialog.abandon }));
    await waitFor(() => expect(readTimer('ada')).toBeNull());
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/worklog'))).toBe(false);
    expect(await screen.findByText(bar.timer.abandoned)).toBeTruthy();
  });
});

describe('corrections de revue (L18)', () => {
  const seed = () =>
    void startTracking('ada', { project: 'ARI', ticket: 'ARI-1' }, Date.now() - 90_000);
  const otherTab = (value: string | null) => {
    const key = 'athena.v2.timer.ada';
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key }));
    });
  };

  it('Créer : le nom du bouton est « Créer », la touche N est décorative', async () => {
    stubApi();
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Créer' })).toBeTruthy();
  });

  it('un même nombre de non lues est réannoncé à chaque arrivée, avec le nombre exact envoyé par le serveur', async () => {
    stubApi();
    render(<App />);
    await screen.findByRole('button', { name: bar.bell.label(2) });
    await waitFor(() => expect(FakeSource.all).toHaveLength(1));
    const source = FakeSource.all[0]!;
    // `notification` seul n'annonce rien : le nombre exact n'est pas encore connu
    act(() => source.emit('notification', { id: 'a', event: 'comment', createdAt: '' }));
    expect(screen.queryByText(/^Nouvelle notification\./)).toBeNull();
    act(() => source.emit('unread', { count: 3 }));
    const first = await screen.findByText(bar.bell.arrived(3));
    act(() => source.emit('notification', { id: 'b', event: 'comment', createdAt: '' }));
    act(() => source.emit('unread', { count: 3 }));
    const second = await screen.findByText(bar.bell.arrived(3));
    // un nouveau nœud dans la région : le lecteur d'écran le lit de nouveau
    expect(second).not.toBe(first);
    // un `unread` qui n'est pas une arrivée (lecture ailleurs) n'annonce rien
    act(() => source.emit('unread', { count: 1 }));
    expect(screen.getByText(bar.bell.arrived(3))).toBe(second);
  });

  it('une liste refusée (403) ferme le flux et ne le rouvre pas', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    try {
      stubApi({ notifications: json(403, { error: 'refusé' }) });
      render(<App />);
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: /^Notifications/ })).toBeNull(),
      );
      await waitFor(() => expect(FakeSource.all.every((s) => s.readyState === 2)).toBe(true));
      const opened = FakeSource.all.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(FakeSource.all).toHaveLength(opened);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Ctrl K n’ouvre pas la palette par-dessus la fenêtre « Terminer le chronomètre »', async () => {
    seed();
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.queryByRole('dialog', { name: bar.palette.label })).toBeNull();
    expect(screen.getByRole('dialog', { name: bar.timer.dialog.title })).toBeTruthy();
  });

  it('Ctrl K maintenu n’ouvre puis ne referme pas la palette en boucle', async () => {
    stubApi();
    render(<App />);
    await screen.findByRole('button', { name: /Rechercher ou agir/ });
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }),
      );
    });
    await screen.findByRole('dialog', { name: bar.palette.label });
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, repeat: true, bubbles: true }),
      );
    });
    expect(screen.getByRole('dialog', { name: bar.palette.label })).toBeTruthy();
  });

  it('un autre onglet retire le chronomètre pendant que la fenêtre est ouverte : elle se ferme et ne se rouvre pas au suivant', async () => {
    seed();
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    otherTab(null);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('button', { name: bar.timer.finish })).toBeNull();
    act(() => void startTracking('ada', { project: 'ARI', ticket: 'ARI-2' }));
    expect(await screen.findByRole('button', { name: bar.timer.running('ARI-2') })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('le chronomètre retiré ailleurs avant l’envoi : rien n’est écrit', async () => {
    seed();
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    const save = within(dialog).getByRole('button', { name: bar.timer.dialog.save });
    // le stockage change sans événement : l'onglet voisin écrit à l'instant de l'appui
    localStorage.removeItem('athena.v2.timer.ada');
    await user.click(save);
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/worklog'))).toBe(false);
  });

  it('terminé ailleurs avant l’envoi : un message le dit, la fenêtre se ferme, rien n’est écrit', async () => {
    seed();
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    localStorage.removeItem('athena.v2.timer.ada');
    await user.click(within(dialog).getByRole('button', { name: bar.timer.dialog.save }));
    expect((await screen.findAllByText(bar.timer.gone)).length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: bar.timer.dialog.title })).toBeNull(),
    );
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/worklog'))).toBe(false);
  });

  it('le même ticket mais un autre départ (repris ailleurs) : l’envoi est refusé avec une explication', async () => {
    seed();
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    localStorage.setItem(
      'athena.v2.timer.ada',
      JSON.stringify({
        project: 'ARI',
        ticket: 'ARI-1',
        day: '2026-11-24',
        elapsedMs: 0,
        startedAt: Date.now(),
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: bar.timer.dialog.save }));
    expect(await within(dialog).findByText(bar.timer.changed)).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/worklog'))).toBe(false);
  });

  it('Ctrl K ouvre la palette même quand le rail en superposition est ouvert', async () => {
    stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: fr.shell.openMenu }));
    await screen.findByRole('dialog', { name: fr.shell.menu });
    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: bar.palette.label })).toBeTruthy();
  });

  it('un chronomètre remplacé ailleurs par un autre ticket : l’envoi est refusé avec une explication', async () => {
    seed();
    const { calls } = stubApi();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    localStorage.setItem(
      'athena.v2.timer.ada',
      JSON.stringify({
        project: 'ARI',
        ticket: 'ARI-9',
        day: '2026-11-24',
        elapsedMs: 0,
        startedAt: null,
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: bar.timer.dialog.save }));
    expect(await within(dialog).findByText(bar.timer.changed)).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/worklog'))).toBe(false);
  });

  it('pendant l’envoi, Enregistrer et Abandonner sont désactivés et un second envoi n’est pas lancé', async () => {
    seed();
    let release: (response: Response) => void = () => undefined;
    let posts = 0;
    const { calls } = stubApi({
      worklog: () => {
        posts += 1;
        return new Promise<Response>((resolve) => (release = resolve)) as unknown as Response;
      },
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: bar.timer.finish }));
    const dialog = await screen.findByRole('dialog', { name: bar.timer.dialog.title });
    await user.click(within(dialog).getByRole('button', { name: bar.timer.dialog.save }));
    await waitFor(() => expect(posts).toBe(1));
    const disabled = (name: string) =>
      (within(dialog).getByRole('button', { name }) as HTMLButtonElement).disabled;
    expect(disabled(bar.timer.dialog.save)).toBe(true);
    expect(disabled(bar.timer.dialog.abandon)).toBe(true);
    // `Entrée` dans un champ ne relance pas l'envoi
    await user.type(
      within(dialog).getByRole('textbox', { name: bar.timer.dialog.comment }),
      '{Enter}',
    );
    expect(posts).toBe(1);
    expect(calls.filter((c) => c.url.endsWith('/worklog'))).toHaveLength(1);
    release(json(201, { id: 'w1' }));
    await waitFor(() => expect(readTimer('ada')).toBeNull());
  });
});
