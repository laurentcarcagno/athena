import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolved } from '@athena/tokens-v2';

/**
 * Favicon (validation de L16, point 40) : le logo d'Athena (`logo-athena.svg`, la seule marque valide) en SVG, servi par l'application
 * elle-même (aucune requête externe, `img-src 'self'` de la CSP). Un favicon ne lit pas les variables CSS de la page : sa couleur est
 * écrite dans le fichier, et ce test la compare au jeton `logo.fg` (`color.text.strong`) du thème par défaut, en clair et en sombre.
 */
const read = (url: string) => readFileSync(new URL(url, import.meta.url), 'utf8');
const favicon = read('../public/favicon.svg');
const logo = read('../../../logo-athena.svg');
const pathOf = (svg: string) => / d="([^"]+)"/.exec(svg)?.[1];
const light = resolved['encre']['light']['normal'] as Record<string, string>;
const dark = resolved['encre']['dark']['normal'] as Record<string, string>;

describe('favicon', () => {
  it('reprend exactement le tracé du logo d’Athena', () => {
    expect(pathOf(favicon)).toBeDefined();
    expect(pathOf(favicon)).toBe(pathOf(logo));
  });

  it('trace en encre en clair et en papier en sombre, les valeurs du jeton du logo', () => {
    const base = /path\{fill:(#[0-9A-Fa-f]{6})\}/.exec(favicon)?.[1];
    const night = /prefers-color-scheme:dark\)\{path\{fill:(#[0-9A-Fa-f]{6})\}/.exec(favicon)?.[1];
    expect(base?.toLowerCase()).toBe(light['--ath-logo-fg']?.toLowerCase());
    expect(night?.toLowerCase()).toBe(dark['--ath-logo-fg']?.toLowerCase());
  });

  it('est déclaré dans index.html, par une adresse locale', () => {
    const html = read('../index.html');
    expect(html).toMatch(/<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg" \/>/);
  });

  it('ne charge rien d’extérieur', () => {
    expect(favicon).not.toMatch(/href=|url\(|<image|<script/);
  });
});
