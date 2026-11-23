import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Icon } from './icons/Icon';
import { ICON_NAMES, ICON_PATHS } from './icons/paths';
import { Kbd } from './Kbd';
import { Logo } from './Logo';
import { LOGO_PATH, LOGO_VIEW_BOX } from './logo-path';
import { violationsOf } from './test-utils';

describe('Icon', () => {
  it('a au moins trente icônes, aux noms en minuscules et tirets', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(30);
    for (const name of ICON_NAMES) expect(name).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it('chaque tracé n’emploie que des commandes de chemin SVG, sur la grille de 24', () => {
    for (const [name, d] of Object.entries(ICON_PATHS)) {
      expect(d, name).toMatch(/^M[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/);
      const numbers = d.match(/-?\d+(\.\d+)?/g) ?? [];
      expect(numbers.length, name).toBeGreaterThan(1);
      for (const n of numbers) expect(Math.abs(Number(n)), `${name} ${n}`).toBeLessThanOrEqual(24);
    }
  });

  it('est décorative par défaut (aria-hidden, sans nom) et ne prend pas le focus', () => {
    const { container } = render(<Icon name="search" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('role')).toBeNull();
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
  });

  it('avec label, c’est une image nommée', () => {
    const { getByRole } = render(<Icon name="alert-triangle" label="Attention" />);
    expect(getByRole('img', { name: 'Attention' })).toBeTruthy();
  });

  it('prend sa taille de la classe, qui lit un jeton : sm, md, lg', () => {
    const { container } = render(
      <div>
        <Icon name="plus" size="sm" />
        <Icon name="plus" />
        <Icon name="plus" size="lg" />
      </div>,
    );
    const classes = [...container.querySelectorAll('svg')].map((s) => s.getAttribute('class'));
    expect(classes[0]).toContain('ath-icon--sm');
    expect(classes[1]).not.toMatch(/ath-icon--/);
    expect(classes[2]).toContain('ath-icon--lg');
  });

  it('n’écrit ni couleur, ni trait, ni taille dans le SVG : tout vient de la feuille de style', () => {
    const { container } = render(<Icon name="check" />);
    const svg = container.querySelector('svg')!;
    for (const attribute of ['width', 'height', 'stroke', 'stroke-width', 'fill', 'style'])
      expect(svg.getAttribute(attribute), attribute).toBeNull();
  });
});

describe('Logo', () => {
  it('reprend le tracé de logo-athena.svg, la seule marque valide', () => {
    const svg = readFileSync(
      join(import.meta.dirname, '..', '..', '..', 'logo-athena.svg'),
      'utf8',
    );
    expect(svg.match(/ d="([^"]+)"/)?.[1]).toBe(LOGO_PATH);
    expect(svg.match(/viewBox="([^"]+)"/)?.[1]).toBe(LOGO_VIEW_BOX);
  });

  it('se remplit avec la couleur du texte : aucune couleur écrite dans le SVG', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg')!;
    expect(svg.outerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|fill="(?!none)/i);
    expect(svg.getAttribute('class')).toContain('ath-logo');
  });

  it('est décoratif par défaut, nommé avec label', () => {
    const { container, rerender, getByRole } = render(<Logo />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    rerender(<Logo label="Athena" />);
    expect(getByRole('img', { name: 'Athena' })).toBeTruthy();
  });
});

describe('Kbd', () => {
  it('est un élément kbd', () => {
    const { container } = render(<Kbd>Ctrl K</Kbd>);
    expect(container.querySelector('kbd')?.textContent).toBe('Ctrl K');
  });

  it('icônes, logo et touches n’ont aucun défaut d’accessibilité détectable', async () => {
    const { container } = render(
      <div>
        <Icon name="bell" label="Notifications" />
        <Icon name="bell" />
        <Logo label="Athena" />
        <Kbd>N</Kbd>
      </div>,
    );
    expect(await violationsOf(container)).toEqual([]);
  });
});
