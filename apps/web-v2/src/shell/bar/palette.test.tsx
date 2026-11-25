// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { isPaletteKey, otherModalOpen } from './palette';

const key = (init: Record<string, unknown> & { key: string }) => ({
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  isComposing: false,
  defaultPrevented: false,
  ...init,
});

describe('isPaletteKey', () => {
  it('Ctrl K et ⌘ K, pas la lettre seule ni une autre combinaison', () => {
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true }))).toBe(true);
    expect(isPaletteKey(key({ key: 'K', metaKey: true }))).toBe(true);
    expect(isPaletteKey(key({ key: 'k' }))).toBe(false);
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true, altKey: true }))).toBe(false);
    expect(isPaletteKey(key({ key: 'j', ctrlKey: true }))).toBe(false);
  });

  it('une touche maintenue, une composition de saisie et un événement déjà traité ne l’ouvrent pas', () => {
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true, repeat: true }))).toBe(false);
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true, isComposing: true }))).toBe(false);
    expect(isPaletteKey(key({ key: 'k', ctrlKey: true, defaultPrevented: true }))).toBe(false);
  });
});

describe('otherModalOpen', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });
  it('voit une fenêtre modale ouverte, pas un panneau non modal', () => {
    expect(otherModalOpen()).toBe(false);
    document.body.innerHTML = '<div role="dialog" aria-label="Panneau"></div>';
    expect(otherModalOpen()).toBe(false);
    document.body.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Fenêtre"></div>';
    expect(otherModalOpen()).toBe(true);
  });

  it('le rail en superposition est une couche modale de navigation : il ne bloque pas la recherche', () => {
    document.body.innerHTML =
      '<div role="dialog" aria-modal="true" class="ath-shell__overlay" aria-label="Menu"></div>';
    expect(otherModalOpen()).toBe(false);
  });
});
