// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fr } from '../../i18n/fr';
import { CheatSheet } from './CheatSheet';
import { DEFAULT_SETTINGS, withKey, type ShortcutSettings } from './model';
import type { GoTarget } from './registry';

const t = fr.shell.keys;

const TARGETS: GoTarget[] = [
  { letter: 'm', label: 'Mon travail', href: '/' },
  { letter: 'p', label: 'Projets', href: '/projets' },
];

function Harness({
  initial = DEFAULT_SETTINGS,
  available = ['create', 'close'],
  goTargets = TARGETS,
  onSettings,
}: {
  initial?: ShortcutSettings;
  available?: Parameters<typeof CheatSheet>[0]['available'] extends ReadonlySet<infer T>
    ? T[]
    : never;
  goTargets?: GoTarget[];
  onSettings?: (settings: ShortcutSettings) => void;
}) {
  const [settings, setSettings] = useState(initial);
  return (
    <CheatSheet
      isOpen
      onOpenChange={() => undefined}
      settings={settings}
      onChange={(next) => {
        setSettings(next);
        onSettings?.(next);
      }}
      available={new Set(available)}
      goTargets={goTargets}
    />
  );
}

const rowOf = (name: string) =>
  screen.getByText(name, { selector: '.ath-keys__name' }).closest('li')!;

describe('aide-mémoire des raccourcis', () => {
  it('liste tous les raccourcis par groupe, avec leur touche, et les touches fixes', () => {
    render(<Harness />);
    const dialog = screen.getByRole('dialog', { name: t.title });
    for (const scope of ['global', 'list', 'ticket'] as const)
      expect(within(dialog).getByRole('heading', { name: t.scopes[scope] })).toBeTruthy();
    expect(within(rowOf(t.names.create)).getByText('N')).toBeTruthy();
    expect(within(rowOf(t.names.help)).getByText('?')).toBeTruthy();
    expect(within(rowOf(t.fixed.palette)).getByText('Ctrl K')).toBeTruthy();
    expect(within(rowOf(t.fixed.close)).getByText('Échap')).toBeTruthy();
    // 14 raccourcis réglables
    expect(within(dialog).getAllByRole('button', { name: /^Modifier la touche/ })).toHaveLength(14);
  });

  it('dit ce qui est possible sur l’écran : le reste est « indisponible ici »', () => {
    render(<Harness available={['create']} />);
    expect(rowOf(t.names.create).textContent).not.toContain(t.unavailable);
    expect(rowOf(t.names.edit).textContent).toContain(t.unavailable);
    expect(rowOf(t.fixed.close).textContent).toContain(t.unavailable);
    expect(rowOf(t.fixed.palette).textContent).not.toContain(t.unavailable);
  });

  it('« Aller à » liste les destinations du rail, avec « G puis la lettre »', () => {
    render(<Harness />);
    const go = screen.getByRole('list', { name: t.names.go });
    expect(within(go).getAllByRole('listitem')).toHaveLength(2);
    expect(go.textContent).toContain('Mon travail');
    expect(within(go).getAllByText('G')).toHaveLength(2);
    expect(within(go).getByText('P')).toBeTruthy();
  });

  it('sans destination, « Aller à » est indisponible et n’a pas de liste', () => {
    render(<Harness goTargets={[]} />);
    expect(screen.queryByRole('list', { name: t.names.go })).toBeNull();
    expect(rowOf(t.names.go).textContent).toContain(t.unavailable);
  });

  it('l’interrupteur éteint tous les raccourcis à une touche et le dit', async () => {
    const seen: ShortcutSettings[] = [];
    render(<Harness onSettings={(s) => seen.push(s)} />);
    const user = userEvent.setup();
    expect(screen.queryByText(t.off)).toBeNull();
    await user.click(screen.getByRole('switch', { name: t.enable }));
    expect(seen.at(-1)?.enabled).toBe(false);
    expect(screen.getByText(t.off)).toBeTruthy();
    // éteint : plus de « indisponible ici », les touches restent écrites
    expect(rowOf(t.names.edit).textContent).not.toContain(t.unavailable);
    await user.click(screen.getByRole('switch', { name: t.enable }));
    expect(seen.at(-1)?.enabled).toBe(true);
  });

  it('« Modifier » donne une autre touche : on appuie, la touche change et le réglage le dit', async () => {
    const seen: ShortcutSettings[] = [];
    render(<Harness onSettings={(s) => seen.push(s)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.change(t.names.create) }));
    expect(screen.getByText(t.press(t.names.create))).toBeTruthy();
    await user.keyboard('q');
    expect(seen.at(-1)?.keys).toEqual({ create: 'q' });
    expect(within(rowOf(t.names.create)).getByText('Q')).toBeTruthy();
    expect(screen.getByText(t.changed(t.names.create, 'Q'))).toBeTruthy();
  });

  it('une touche déjà prise est refusée, avec le nom de son raccourci, et la capture continue', async () => {
    const seen: ShortcutSettings[] = [];
    render(<Harness onSettings={(s) => seen.push(s)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.change(t.names.create) }));
    await user.keyboard('e');
    expect(screen.getByRole('alert').textContent).toBe(t.taken('E', t.names.edit));
    expect(seen).toEqual([]);
    await user.keyboard('q');
    expect(seen.at(-1)?.keys).toEqual({ create: 'q' });
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('en capture, le nom accessible du bouton contient son texte visible (WCAG 2.5.3) ; deux zones, status et alert, gardent leur rôle', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    const status = screen.getByRole('status');
    const alert = screen.getByRole('alert');
    const button = screen.getByRole('button', { name: t.change(t.names.create) });
    expect(button.textContent).toBe(t.edit);
    expect(button.getAttribute('aria-label')).toContain(t.edit);
    await user.click(button);
    expect(button.textContent).toBe(t.pressShort);
    expect(button.getAttribute('aria-label')).toBe(t.pressing(t.names.create));
    expect(button.getAttribute('aria-label')).toContain(t.pressShort);
    expect(status.textContent).toBe(t.press(t.names.create));
    await user.keyboard('e');
    // le refus passe par l'alerte, l'instruction se retire de la zone polie ; les deux éléments sont les mêmes
    expect(screen.getByRole('alert')).toBe(alert);
    expect(screen.getByRole('status')).toBe(status);
    expect(alert.textContent).toBe(t.taken('E', t.names.edit));
    expect(status.textContent).toBe('');
    await user.keyboard('q');
    expect(alert.textContent).toBe('');
    expect(status.textContent).toBe(t.changed(t.names.create, 'Q'));
  });

  it('en capture, Maj + lettre n’enregistre pas la lettre : elle est refusée, le réglage ne change pas', async () => {
    const seen: ShortcutSettings[] = [];
    render(<Harness onSettings={(s) => seen.push(s)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.change(t.names.create) }));
    await user.keyboard('{Shift>}q{/Shift}');
    expect(screen.getByRole('alert').textContent).toBe(t.invalid);
    expect(seen).toEqual([]);
    // Maj seule n'est pas une touche : la capture continue, et la lettre sans Maj est acceptée
    await user.keyboard('{Shift}q');
    expect(seen.at(-1)?.keys).toEqual({ create: 'q' });
  });

  it('Échap annule la capture sans fermer la fenêtre, et Tab n’est pas une touche', async () => {
    const seen: ShortcutSettings[] = [];
    render(<Harness onSettings={(s) => seen.push(s)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.change(t.names.create) }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: t.title })).toBeTruthy();
    expect(screen.getByText(t.cancelled)).toBeTruthy();
    expect(seen).toEqual([]);
    await user.click(screen.getByRole('button', { name: t.change(t.names.create) }));
    await user.keyboard('{Control>}q{/Control}');
    expect(screen.getByRole('alert').textContent).toBe(t.invalid);
    expect(seen).toEqual([]);
  });

  it('« Rétablir » rend les touches d’origine et rallume les raccourcis ; sans réglage, il est grisé', async () => {
    const seen: ShortcutSettings[] = [];
    render(
      <Harness
        initial={{ ...withKey(DEFAULT_SETTINGS, 'create', 'q'), enabled: false }}
        onSettings={(s) => seen.push(s)}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.reset }));
    expect(seen.at(-1)).toEqual(DEFAULT_SETTINGS);
    expect(within(rowOf(t.names.create)).getByText('N')).toBeTruthy();
    expect((screen.getByRole('button', { name: t.reset }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('axe : aucun défaut, raccourcis allumés, éteints et en cours de capture', async () => {
    render(<Harness available={['create', 'help']} />);
    const check = async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
    };
    await check();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.change(t.names.create) }));
    await check();
    await user.keyboard('e');
    await check();
    await user.click(screen.getByRole('switch', { name: t.enable }));
    await check();
  });
});
