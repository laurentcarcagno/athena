// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr } from '../../i18n/fr';
import { DEFAULT_SETTINGS, GO_TIMEOUT_MS, withKey } from './model';
import { ShortcutsProvider, useShortcut, type GoTarget } from './registry';
import { reloadSettings, saveSettings, SHORTCUTS_KEY } from './settings';

const t = fr.shell.keys;

const TARGETS: GoTarget[] = [
  { letter: 'm', label: 'Mon travail', href: '/' },
  { letter: 'p', label: 'Projets', href: '/projets' },
];

function Probe({
  id = 'create',
  run,
  enabled = true,
}: {
  id?: Parameters<typeof useShortcut>[0];
  run: () => void;
  enabled?: boolean;
}) {
  useShortcut(id, run, enabled);
  return null;
}

function setup(
  children: React.ReactNode,
  {
    goTargets = TARGETS,
    onGo = vi.fn(),
  }: { goTargets?: GoTarget[]; onGo?: (href: string) => void } = {},
) {
  const view = render(
    <ShortcutsProvider goTargets={goTargets} onGo={onGo}>
      <input aria-label="Titre" />
      <button type="button">Un bouton</button>
      {children}
    </ShortcutsProvider>,
  );
  return { onGo, ...view };
}

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  reloadSettings();
});

describe('registre des raccourcis', () => {
  it('une touche déclarée agit, et la frappe est prise (le navigateur ne la voit plus)', () => {
    const run = vi.fn();
    setup(<Probe run={run} />);
    const event = new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('Maj + lettre ne déclenche rien, ni N ni la lettre qui suit G', () => {
    const run = vi.fn();
    const { onGo } = setup(<Probe run={run} />);
    fireEvent.keyDown(document.body, { key: 'N', shiftKey: true });
    expect(run).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'g' });
    fireEvent.keyDown(document.body, { key: 'P', shiftKey: true });
    expect(onGo).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('une touche que personne n’a déclarée n’est pas prise', () => {
    setup(null);
    const event = new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('ne fait rien dans un champ de saisie : taper « n » dans un titre n’ouvre rien', async () => {
    const run = vi.fn();
    setup(<Probe run={run} />);
    await userEvent.setup().type(screen.getByRole('textbox', { name: 'Titre' }), 'nnn');
    expect(run).not.toHaveBeenCalled();
  });

  it('agit quand le focus est sur un bouton', async () => {
    const run = vi.fn();
    setup(<Probe run={run} />);
    const user = userEvent.setup();
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Un bouton' }));
    await user.keyboard('n');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('le dernier écran qui déclare la touche l’emporte ; le retirer rend la touche au précédent', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = setup(
      <>
        <Probe run={first} />
        <Probe run={second} />
      </>,
    );
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    rerender(
      <ShortcutsProvider goTargets={TARGETS} onGo={() => undefined}>
        <Probe run={first} />
      </ShortcutsProvider>,
    );
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('`enabled` faux : rien n’est déclaré', () => {
    const run = vi.fn();
    setup(<Probe run={run} enabled={false} />);
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(run).not.toHaveBeenCalled();
  });

  it('avec Ctrl, ou touche tenue enfoncée : rien ; J et K se répètent', () => {
    const create = vi.fn();
    const next = vi.fn();
    setup(
      <>
        <Probe run={create} />
        <Probe id="next" run={next} />
      </>,
    );
    fireEvent.keyDown(document.body, { key: 'n', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'n', repeat: true });
    expect(create).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'j', repeat: true });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('une fenêtre modale ouverte garde ses touches', () => {
    const run = vi.fn();
    setup(<Probe run={run} />);
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.append(modal);
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(run).not.toHaveBeenCalled();
    modal.remove();
  });

  it('un autre écouteur qui a déjà pris la frappe (la grille d’un tableau) la garde', () => {
    const run = vi.fn();
    setup(<Probe id="next" run={run} />);
    const event = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true });
    document.body.addEventListener('keydown', (e) => e.preventDefault(), { once: true });
    document.body.dispatchEvent(event);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('réglages : désactiver ou remapper (WCAG 2.1.4)', () => {
  it('désactivés, aucune touche à un caractère n’agit ; Ctrl K, Entrée et Échap restent', () => {
    const create = vi.fn();
    const open = vi.fn();
    const close = vi.fn();
    setup(
      <>
        <Probe run={create} />
        <Probe id="open" run={open} />
        <Probe id="close" run={close} />
      </>,
    );
    act(() => saveSettings({ ...DEFAULT_SETTINGS, enabled: false }));
    fireEvent.keyDown(document.body, { key: 'n' });
    fireEvent.keyDown(document.body, { key: '?' });
    expect(create).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(open).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('remappé, la nouvelle touche agit et l’ancienne non', () => {
    const run = vi.fn();
    setup(<Probe run={run} />);
    act(() => saveSettings(withKey(DEFAULT_SETTINGS, 'create', 'q')));
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(run).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'q' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('le réglage est gardé dans le navigateur, et un stockage illisible laisse les touches d’origine', () => {
    act(() => saveSettings(withKey(DEFAULT_SETTINGS, 'create', 'q')));
    expect(JSON.parse(localStorage.getItem(SHORTCUTS_KEY)!)).toEqual({
      enabled: true,
      keys: { create: 'q' },
    });
    localStorage.setItem(SHORTCUTS_KEY, '{pas du json');
    reloadSettings();
    const run = vi.fn();
    setup(<Probe run={run} />);
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('Entrée et Échap', () => {
  it('Entrée sur la page nue ouvre la page complète ; sur un bouton, elle reste au bouton', () => {
    const open = vi.fn();
    setup(<Probe id="open" run={open} />);
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Un bouton' }), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Titre' }), { key: 'Enter' });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('Échap ferme, sauf dans un champ de saisie (le texte tapé n’est pas perdu)', () => {
    const close = vi.fn();
    setup(<Probe id="close" run={close} />);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Titre' }), { key: 'Escape' });
    expect(close).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('G puis une lettre', () => {
  it('mène à la destination du rail', () => {
    const { onGo } = setup(null);
    fireEvent.keyDown(document.body, { key: 'g' });
    expect(screen.getByRole('status').textContent).toBe(t.goPending);
    fireEvent.keyDown(document.body, { key: 'p' });
    expect(onGo).toHaveBeenCalledWith('/projets');
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('une lettre sans destination annule l’attente, et la frappe d’après est ordinaire', () => {
    const run = vi.fn();
    const { onGo } = setup(<Probe run={run} />);
    fireEvent.keyDown(document.body, { key: 'g' });
    fireEvent.keyDown(document.body, { key: 'z' });
    expect(onGo).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('Échap annule l’attente ; passé le délai, la lettre est ordinaire', () => {
    vi.useFakeTimers();
    const { onGo } = setup(null);
    fireEvent.keyDown(document.body, { key: 'g' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'p' });
    expect(onGo).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'g' });
    act(() => {
      vi.advanceTimersByTime(GO_TIMEOUT_MS + 1);
    });
    expect(screen.getByRole('status').textContent).toBe('');
    fireEvent.keyDown(document.body, { key: 'p' });
    expect(onGo).not.toHaveBeenCalled();
  });

  it('sans destination (aucun écran livré), G ne fait rien et n’est pas pris', () => {
    setup(null, { goTargets: [] });
    const event = new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('dans un champ de saisie, G n’attend rien', () => {
    const { onGo } = setup(null);
    const field = screen.getByRole('textbox', { name: 'Titre' });
    fireEvent.keyDown(field, { key: 'g' });
    fireEvent.keyDown(field, { key: 'p' });
    expect(onGo).not.toHaveBeenCalled();
  });
});

describe('aide-mémoire', () => {
  it('« ? » l’ouvre et dit ce qui est possible ici ; l’autre rend « indisponible ici »', () => {
    setup(<Probe run={() => undefined} />);
    fireEvent.keyDown(document.body, { key: '?' });
    const dialog = screen.getByRole('dialog', { name: t.title });
    expect(dialog).toBeTruthy();
    const create = screen.getByText(t.names.create).closest('li')!;
    expect(create.textContent).not.toContain(t.unavailable);
    const edit = screen.getByText(t.names.edit).closest('li')!;
    expect(edit.textContent).toContain(t.unavailable);
  });
});
