import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved, THEMES } from '@athena/tokens-v2';
import { COLUMN_WIDTHS } from './table-model';

/** Le CSS du tableau est lu comme du texte : une règle retirée ou une valeur écrite à la main fait échouer un test. */
const css = readFileSync(join(import.meta.dirname, 'styles', 'table.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** Corps du premier bloc d'une requête de média. */
function block(text: string, query: string): string {
  const start = text.indexOf(query);
  if (start < 0) return '';
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

/** Écart minimal, en pixels, entre l'anneau de focus d'une cellule et son texte (le texte ne doit pas toucher l'anneau). */
const MIN_RING_GAP = 2;

describe('marge des cellules et anneau de focus', () => {
  it('une cellule a une marge intérieure, la ligne la déduit : le texte ne touche pas l’anneau, la première colonne ne bouge pas', () => {
    expect(css).toMatch(
      /\.ath-table__cell\s*\{[^}]*padding-inline:\s*var\(--ath-table-cell-padding-x\)/,
    );
    expect(css).toMatch(
      /\.ath-table__row\s*\{[^}]*padding-inline:\s*calc\(var\(--ath-table-row-padding-x\) - var\(--ath-table-cell-padding-x\)\)/,
    );
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        const t = resolved[theme][mode].normal;
        // L'anneau est tracé dans la cellule, sur `focus.width` : la marge le dépasse d'au moins 2 px, même quand l'anneau est épais
        // (encre-contraste : 3 px), pour que le texte ne le touche pas.
        expect(
          parseFloat(t['--ath-table-cell-padding-x']) - parseFloat(t['--ath-focus-width']),
          `${theme} ${mode}`,
        ).toBeGreaterThanOrEqual(MIN_RING_GAP);
        expect(parseFloat(t['--ath-table-row-padding-x'])).toBeGreaterThan(
          parseFloat(t['--ath-table-cell-padding-x']),
        );
      }
  });
});

describe('feuille du tableau', () => {
  it('les lignes sont posées par une propriété personnalisée, jamais par une valeur écrite', () => {
    expect(css).toMatch(
      /\.ath-table__body > \.ath-table__row\s*\{[^}]*transform:\s*translateY\(var\(--table-y\)\)/,
    );
    expect(css).toMatch(/\.ath-table__body\s*\{[^}]*block-size:\s*var\(--table-total\)/);
    expect(css).toMatch(/grid-template-columns:\s*var\(--table-cols\)/);
  });

  it('les trois hauteurs (ligne, groupe, en-tête) viennent des jetons, et la variante riche prend la ligne haute', () => {
    expect(css).toMatch(/--table-row-h:\s*var\(--ath-table-row-height\)/);
    expect(css).toMatch(/--table-group-h:\s*var\(--ath-table-group-height\)/);
    expect(css).toMatch(/--table-head-h:\s*var\(--ath-table-header-height\)/);
    expect(css).toMatch(
      /\.ath-table-wrap--rich\s*\{[^}]*--table-row-h:\s*var\(--ath-table-row-height-rich\)/,
    );
  });

  it('au doigt, la ligne, le groupe, l’en-tête et la case mesurent au moins size.target-min', () => {
    const coarse = block(css, '@media (pointer: coarse)');
    for (const name of ['--table-row-h', '--table-group-h', '--table-head-h', '--table-select-w'])
      expect(coarse, name).toMatch(
        new RegExp(
          `${name}:\\s*max\\(var\\(--ath-table-[a-z-]+\\), var\\(--ath-size-target-min\\)\\)`,
        ),
      );
    expect(coarse).toMatch(
      /\.ath-table__handle\s*\{[^}]*inline-size:\s*var\(--ath-size-target-min\)/,
    );
  });

  it('en couleurs forcées, le repère de la ligne ouverte et l’anneau de focus de la cellule reprennent Highlight', () => {
    const forced = block(css, '@media (forced-colors: active)');
    expect(forced).toMatch(
      /\.ath-table__row\[data-active\]::before\s*\{[^}]*background:\s*Highlight/,
    );
    expect(forced).toMatch(/\.ath-table__cell:focus-visible\s*\{[^}]*outline-color:\s*Highlight/);
    expect(forced).toMatch(/\.ath-table__row\[data-selected\]\s*\{[^}]*outline:[^;]*Highlight/);
  });

  it('la bulle de texte entier ne recouvre pas la cellule (l’anneau de focus reste vu), passe au-dessus des lignes voisines et suit les teintes du système en couleurs forcées', () => {
    /** Corps de la première règle qui porte exactement ce sélecteur (sans expression régulière : les sélecteurs ont des crochets). */
    const rule = (selector: string, text = css) => {
      const start = text.indexOf(`${selector} {`);
      if (start < 0) return '';
      const open = text.indexOf('{', start);
      return text.slice(open + 1, text.indexOf('}', open));
    };
    const tip = rule('.ath-table__tip');
    expect(tip).toContain('position: absolute');
    // Aucun placement qui occupe la hauteur de la cellule : elle est sous elle ou au-dessus, jamais dessus.
    expect(tip).not.toContain('inset-block:');
    expect(tip).not.toContain('inset-block-start');
    expect(tip).not.toContain('inset-block-end');
    expect(rule(".ath-table__tip[data-placement='below']")).toContain('inset-block-start: 100%');
    expect(rule(".ath-table__tip[data-placement='above']")).toContain('inset-block-end: 100%');
    expect(rule('.ath-table__body > .ath-table__row[data-tip]')).toContain(
      'z-index: var(--ath-tooltip-layer)',
    );
    expect(tip).not.toContain('forced-color-adjust: none');
    const forced = rule('.ath-table__tip', block(css, '@media (forced-colors: active)'));
    expect(forced).toContain('background: Canvas');
    expect(forced).toContain('color: CanvasText');
    expect(forced).toContain('border-color: CanvasText');
  });

  it('la poignée est un trait de bordure (transparent au repos : en couleurs forcées il reste visible), jamais un aplat', () => {
    expect(css).toMatch(
      /\.ath-table__handle::after\s*\{[^}]*border-inline-start:[^;}]*transparent/,
    );
    expect(css).not.toMatch(/\.ath-table__handle[^{]*\{[^}]*background/);
  });

  it('chaque cran de largeur du composant est un jeton de colonne, présent dans chaque thème, mode et densité', () => {
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const) {
          const table = resolved[theme][mode][density] as Record<string, string>;
          for (const width of COLUMN_WIDTHS)
            expect(table[`--ath-table-col-${width}`], width).toMatch(/^\d+px$/);
          for (const name of ['select', 'min', 'max'])
            expect(table[`--ath-table-col-${name}`], name).toMatch(/^\d+px$/);
        }
  });

  it('la ligne mesure 40 px en densité normale, 32 en compacte, 48 pour la variante riche ; l’en-tête 36 puis 32', () => {
    for (const theme of THEMES) {
      const normal = resolved[theme]['light']['normal'] as Record<string, string>;
      const compact = resolved[theme]['light']['compact'] as Record<string, string>;
      expect(normal['--ath-table-row-height']).toBe('40px');
      expect(compact['--ath-table-row-height']).toBe('32px');
      expect(normal['--ath-table-row-height-rich']).toBe('48px');
      expect(normal['--ath-table-header-height']).toBe('36px');
      expect(compact['--ath-table-header-height']).toBe('32px');
    }
  });
});
