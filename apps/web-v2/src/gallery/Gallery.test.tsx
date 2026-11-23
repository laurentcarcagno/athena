// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolved, THEMES } from '@athena/tokens-v2';
import { Providers } from '../App';
import { readContext } from '../preferences/apply';
import { STORAGE_KEY } from '../preferences/storage';
import Gallery from './Gallery';
import { GALLERY_MESSAGES } from './messages';

const root = document.documentElement;
const anonymous = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ authenticated: false }), { status: 200 })),
  );
const mount = () =>
  render(
    <Providers>
      <Gallery />
    </Providers>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  anonymous();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('galerie des jetons', () => {
  it('montre ses onze sections, chacune nommée par son titre', () => {
    mount();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(GALLERY_MESSAGES.fr.title);
    const titles = Object.values(GALLERY_MESSAGES.fr.sections);
    expect(titles).toHaveLength(11);
    for (const title of titles)
      expect(screen.getByRole('region', { name: title }), title).toBeTruthy();
  });

  for (const theme of THEMES)
    for (const mode of ['light', 'dark'] as const)
      it(`affiche les valeurs du générateur pour ${theme}, ${mode}`, () => {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ family: theme, mode, density: 'normal', locale: 'fr' }),
        );
        mount();
        expect(readContext(root)).toEqual({ theme, mode, density: 'normal' });
        const table = resolved[theme][mode].normal;
        const surfaces = screen.getByRole('region', {
          name: GALLERY_MESSAGES.fr.sections.surfaces,
        });
        const row = within(surfaces).getByText('color-bg-surface').closest('li') as HTMLElement;
        expect(within(row).getByText(table['--ath-color-bg-surface'])).toBeTruthy();
        const states = screen.getByRole('region', { name: GALLERY_MESSAGES.fr.sections.states });
        expect(
          within(states).getByText(
            `${table['--ath-color-state-blocking-bg']} / ${table['--ath-color-state-blocking-fg']}`,
          ),
        ).toBeTruthy();
      });

  it('change de thème, de mode, de densité et de langue sans rechargement, sans toucher au réglage gardé', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('radio', { name: 'Encre, contraste élevé' }));
    await user.click(screen.getByRole('radio', { name: 'Sombre' }));
    await user.click(screen.getByRole('radio', { name: 'Compacte' }));
    expect(readContext(root)).toEqual({
      theme: 'encre-contraste',
      mode: 'dark',
      density: 'compact',
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('status').textContent).toContain(
      'Appliqué : Encre, contraste élevé, Sombre',
    );
    await user.click(screen.getByRole('radio', { name: 'English' }));
    expect(root.getAttribute('lang')).toBe('en');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(GALLERY_MESSAGES.en.title);
    await user.click(screen.getByRole('button', { name: GALLERY_MESSAGES.en.reset }));
    await waitFor(() => expect(root.getAttribute('data-theme')).toBe('encre'));
    expect(root.getAttribute('lang')).toBe('fr');
  });

  it('montre les deux densités sur des éléments qui portent leurs trois attributs', () => {
    mount();
    const densities = screen.getByRole('region', { name: GALLERY_MESSAGES.fr.sections.densities });
    const tables = [...densities.querySelectorAll('[data-density]')];
    expect(tables.map((t) => t.getAttribute('data-density'))).toEqual(['normal', 'compact']);
    for (const t of tables) {
      expect(t.getAttribute('data-theme')).toBe(root.getAttribute('data-theme'));
      expect(t.getAttribute('data-mode')).toBe(root.getAttribute('data-mode'));
    }
  });

  it('n’a aucun défaut d’accessibilité détectable hors contraste (le contraste est mesuré par le script de contrôle)', async () => {
    const { container } = mount();
    const result = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    expect(result.violations.map((v) => `${v.id} : ${v.nodes.length}`)).toEqual([]);
  });

  it('n’écrit aucun style en ligne autre qu’une propriété personnalisée', () => {
    const { container } = mount();
    for (const el of container.querySelectorAll('[style]')) {
      const style = (el as HTMLElement).style;
      for (let i = 0; i < style.length; i++) expect(style.item(i), el.outerHTML).toMatch(/^--/);
    }
  });
});
