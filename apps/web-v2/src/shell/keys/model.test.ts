import { describe, expect, it } from 'vitest';
import { cells, readDoc, unquote } from '../../docs';
import {
  ariaKeyOf,
  checkKey,
  DEFAULT_SETTINGS,
  displayKey,
  GO_LETTERS,
  keyOf,
  normalizeKey,
  readSettings,
  SHORTCUT_IDS,
  SHORTCUTS,
  shortcutOf,
  withKey,
  type KeyLike,
  type ShortcutSettings,
} from './model';

const press = (key: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  isComposing: false,
  defaultPrevented: false,
  ...extra,
});

describe('déclaration des raccourcis', () => {
  it('chaque raccourci a une touche d’origine unique, d’un seul caractère', () => {
    expect(SHORTCUTS.map((s) => s.id).sort()).toEqual([...SHORTCUT_IDS].sort());
    const keys = SHORTCUTS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(normalizeKey(key), key).toBe(key);
  });

  it('les touches d’origine sont celles du tableau « Raccourcis » de parcours.md (H ajoutée, Ctrl K fixe)', () => {
    const doc = readDoc('parcours.md').split(/^## Raccourcis$/m)[1]!;
    const declared = doc
      .split('\n')
      .filter((line) => line.startsWith('| `'))
      .map((line) => unquote(cells(line)[0]!))
      // Les touches de ce tableau jusqu'aux touches du système (elles ont un autre tableau).
      .slice(0, 15);
    expect([...declared].sort()).toEqual(
      [...SHORTCUTS.map((s) => displayKey(s.key)), 'Ctrl+K'].sort(),
    );
  });

  it('les lettres de « G puis une lettre » sont distinctes', () => {
    const letters = Object.values(GO_LETTERS);
    expect(new Set(letters).size).toBe(letters.length);
  });
});

describe('touche choisie par la personne', () => {
  it('aria-keyshortcuts : le nom standard de la touche, avec Shift+ pour le point d’interrogation', () => {
    expect(ariaKeyOf('n')).toBe('N');
    expect(ariaKeyOf('?')).toBe('Shift+?');
    expect(ariaKeyOf('/')).toBe('/');
  });

  it('une capitale vaut sa minuscule, un seul caractère qui s’écrit', () => {
    expect(normalizeKey('N')).toBe('n');
    expect(normalizeKey('é')).toBe('é');
    expect(normalizeKey('?')).toBe('?');
    expect(normalizeKey('5')).toBe('5');
    for (const bad of ['', ' ', 'ab', 'Enter', 'Escape', 'Tab', 'Shift', '\n'])
      expect(normalizeKey(bad), JSON.stringify(bad)).toBeNull();
  });

  it('refuse une touche prise par un autre raccourci, dit lequel, et accepte la sienne', () => {
    expect(checkKey(DEFAULT_SETTINGS, 'create', 'e')).toEqual({
      ok: false,
      reason: 'taken',
      by: 'edit',
    });
    expect(checkKey(DEFAULT_SETTINGS, 'create', 'n')).toEqual({ ok: true, key: 'n' });
    expect(checkKey(DEFAULT_SETTINGS, 'create', 'q')).toEqual({ ok: true, key: 'q' });
    expect(checkKey(DEFAULT_SETTINGS, 'create', 'Tab')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('une touche libérée par un remappage peut être reprise', () => {
    const moved = withKey(DEFAULT_SETTINGS, 'create', 'q');
    expect(keyOf(moved, 'create')).toBe('q');
    expect(checkKey(moved, 'edit', 'n')).toEqual({ ok: true, key: 'n' });
    expect(checkKey(moved, 'edit', 'q')).toEqual({ ok: false, reason: 'taken', by: 'create' });
  });

  it('rendre sa touche d’origine à un raccourci n’écrit rien', () => {
    const moved = withKey(DEFAULT_SETTINGS, 'create', 'q');
    expect(withKey(moved, 'create', 'n').keys).toEqual({});
  });

  it('un réglage lu du stockage ne garde que ce qui est valide : doublons, caractères multiples, types faux', () => {
    const read = readSettings({
      enabled: false,
      keys: { create: 'q', edit: 'q', comment: 'Tab', link: 12, transition: 'z', inconnu: 'w' },
    });
    expect(read.enabled).toBe(false);
    expect(read.keys).toEqual({ create: 'q', transition: 'z' });
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ keys: 3 })).toEqual(DEFAULT_SETTINGS);
  });
});

describe('quelle frappe est un raccourci', () => {
  it('la touche d’origine, ou celle que la personne a choisie, et plus l’ancienne', () => {
    expect(shortcutOf(press('n'), DEFAULT_SETTINGS)).toBe('create');
    expect(shortcutOf(press('N'), DEFAULT_SETTINGS)).toBe('create');
    expect(shortcutOf(press('?'), DEFAULT_SETTINGS)).toBe('help');
    expect(shortcutOf(press('/'), DEFAULT_SETTINGS)).toBe('filter');
    const moved: ShortcutSettings = withKey(DEFAULT_SETTINGS, 'create', 'q');
    expect(shortcutOf(press('q'), moved)).toBe('create');
    expect(shortcutOf(press('n'), moved)).toBeNull();
  });

  it('Maj + lettre n’est pas la lettre ; les signes qui s’écrivent avec Maj (? et /) passent, Maj ou non', () => {
    expect(shortcutOf(press('N', { shiftKey: true }), DEFAULT_SETTINGS)).toBeNull();
    expect(shortcutOf(press('n', { shiftKey: true }), DEFAULT_SETTINGS)).toBeNull();
    expect(shortcutOf(press('é', { shiftKey: true }), DEFAULT_SETTINGS)).toBeNull();
    expect(shortcutOf(press('?', { shiftKey: true }), DEFAULT_SETTINGS)).toBe('help');
    expect(shortcutOf(press('/', { shiftKey: true }), DEFAULT_SETTINGS)).toBe('filter');
    // Sans Maj : la lettre tapée sans Maj est la lettre, même en capitale
    expect(shortcutOf(press('N', { shiftKey: false }), DEFAULT_SETTINGS)).toBe('create');
  });

  it('éteints, aucune frappe n’en est un', () => {
    expect(shortcutOf(press('n'), { ...DEFAULT_SETTINGS, enabled: false })).toBeNull();
  });

  it('avec Ctrl, Cmd ou Alt, en composition ou déjà traitée : aucun (AltGr du clavier français compris)', () => {
    for (const extra of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { ctrlKey: true, altKey: true },
      { isComposing: true },
      { defaultPrevented: true },
    ])
      expect(shortcutOf(press('n', extra), DEFAULT_SETTINGS), JSON.stringify(extra)).toBeNull();
  });

  it('les touches nommées (Entrée, flèches, Maj) ne sont pas des raccourcis à un caractère', () => {
    for (const key of ['Enter', 'ArrowDown', 'Shift', 'Escape', ' '])
      expect(shortcutOf(press(key), DEFAULT_SETTINGS), key).toBeNull();
  });
});
