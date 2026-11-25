import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved } from '@athena/tokens-v2';
import { CARD_WIDTHS } from './Card';

/** Feuilles de la carte et des états, lues comme du texte (comme `styles.test.ts`) ; lint-v2 refuse de son côté toute valeur écrite. */
const read = (name: string) =>
  readFileSync(join(import.meta.dirname, 'styles', `${name}.css`), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
const card = read('card');
const state = read('state');
const base = read('base');
const table = resolved['encre']['light']['normal'] as Record<string, string>;

/** Corps du premier bloc `@media <prélude> { … }`. */
function media(text: string, prelude: string): string {
  const start = text.indexOf(`@media ${prelude}`);
  if (start < 0) return '';
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

describe('grille de cartes', () => {
  it('compte ses colonnes dans le jeton grid.columns, et il vaut douze', () => {
    expect(card).toMatch(
      /\.ath-dashboard\s*\{[^}]*grid-template-columns:\s*repeat\(var\(--ath-dashboard-columns\), minmax\(0, 1fr\)\)/,
    );
    expect(table['--ath-grid-columns']).toBe('12');
    expect(table['--ath-dashboard-columns']).toBe('12');
  });

  it('chaque largeur permise tient dans la grille', () => {
    const columns = Number(table['--ath-grid-columns']);
    for (const width of CARD_WIDTHS) expect(width).toBeLessThanOrEqual(columns);
    expect(CARD_WIDTHS).toContain(columns);
    // Les quatre cartes de chiffre clé d'une rangée (planche Main) et ses deux colonnes de 8 et 4.
    expect(4 * 3).toBe(columns);
    expect(8 + 4).toBe(columns);
  });

  it('la carte lit sa largeur et sa hauteur dans des propriétés locales', () => {
    expect(card).toMatch(/\.ath-card\s*\{[^}]*grid-column:\s*span var\(--card-span/);
    expect(card).toMatch(/\.ath-card\s*\{[^}]*grid-row:\s*span var\(--card-rows/);
  });

  it('passe en une colonne au point de rupture breakpoint.narrow', () => {
    const narrow = table['--ath-breakpoint-narrow'] ?? '820px';
    const body = media(card, `(max-width: ${narrow})`);
    expect(body).toMatch(/\.ath-card\s*\{[^}]*grid-column:\s*1 \/ -1/);
    expect(body).toMatch(/grid-row:\s*auto/);
  });

  it('la carte lit les jetons de carte (fond, bordure, rayon, marge) et aucun fond écrit', () => {
    for (const name of ['bg', 'border', 'radius', 'padding', 'gap'])
      expect(card).toContain(`var(--ath-card-${name})`);
    expect(card).toContain('var(--ath-card-padding-tight)');
    expect(card).toContain('var(--ath-card-kpi-size)');
  });

  it('une carte de chiffre clé a une teinte par état, lue sur le texte de l’état', () => {
    for (const s of ['validated', 'in-progress', 'at-risk', 'blocking', 'suspect'])
      expect(card).toMatch(
        new RegExp(
          `\\.ath-card--tone-${s}\\s*\\{\\s*--kpi-tone:\\s*var\\(--ath-color-state-${s}-fg\\)`,
        ),
      );
  });

  it('le lien source et la carte-lien ont l’anneau de focus commun', () => {
    expect(base).toMatch(/\.ath-card__link,\s*\.ath-card--link\s*\)\[data-focus-visible\]/);
  });

  it('le lien atteint la cible tactile au doigt', () => {
    expect(media(card, '(pointer: coarse)')).toMatch(
      /\.ath-card__link\s*\{[^}]*min-block-size:\s*var\(--ath-size-target-min\)/,
    );
  });
});

describe('états d’une vue', () => {
  it('la respiration du squelette n’existe que si le mouvement est permis', () => {
    const body = media(state, '(prefers-reduced-motion: no-preference)');
    expect(body).toMatch(/\.ath-skeleton__shape\s*\{[^}]*animation:\s*ath-skeleton-pulse/);
    // Hors de ce bloc, aucune animation : une durée de 1 ms en boucle ferait clignoter.
    expect(state.replace(body, '').match(/animation:/g) ?? []).toHaveLength(0);
  });

  it('la respiration lit la durée et la courbe des jetons, et va d’une teinte de jeton à l’autre', () => {
    expect(state).toContain('var(--ath-skeleton-pulse-duration)');
    expect(state).toContain('var(--ath-motion-easing-standard)');
    expect(state).toMatch(/to\s*\{\s*background-color:\s*var\(--ath-skeleton-bg-pulse\)/);
    expect(table['--ath-skeleton-pulse-duration']).toBe('1200ms');
  });

  it('en couleurs forcées le squelette garde un contour', () => {
    expect(media(state, '(forced-colors: active)')).toMatch(
      /\.ath-skeleton__shape\s*\{[^}]*outline:\s*var\(--ath-size-border\) solid GrayText/,
    );
  });

  it('l’erreur teinte son pictogramme, les autres états le gardent neutre', () => {
    expect(state).toMatch(
      /\.ath-state--error \.ath-state__icon\s*\{\s*color:\s*var\(--ath-state-view-icon-fg-error\)/,
    );
    expect(state).toMatch(/\.ath-state__icon\s*\{[^}]*color:\s*var\(--ath-state-view-icon-fg\)/);
  });

  it('l’avis partiel lit les jetons de l’avis (fond, texte, bordure, rayon)', () => {
    for (const name of ['bg', 'fg', 'border', 'radius'])
      expect(state).toContain(`var(--ath-state-view-notice-${name})`);
  });

  it('le pictogramme de l’avis partiel lit son jeton, la dernière ligne du squelette sa fraction', () => {
    expect(state).toMatch(
      /\.ath-notice__line > \.ath-icon\s*\{[^}]*color:\s*var\(--ath-state-view-icon-fg-notice\)/,
    );
    expect(state).toContain('calc(100% * var(--ath-skeleton-last-line-ratio))');
    expect(state).not.toMatch(/inline-size:\s*\d+%/);
  });

  it('le message est borné par le jeton de largeur de lecture', () => {
    expect(state).toContain('max-inline-size: var(--ath-state-view-message-max-width)');
  });
});
