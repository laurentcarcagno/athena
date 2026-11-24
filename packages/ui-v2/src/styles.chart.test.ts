import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved, THEMES } from '@athena/tokens-v2';

/** Feuille du graphique, lue comme du texte (comme `styles.content.test.ts`). */
const sheet = readFileSync(join(import.meta.dirname, 'styles', 'chart.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return sheet.match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

function media(query: string): string {
  const start = sheet.indexOf(`@media (${query})`);
  if (start < 0) return '';
  const open = sheet.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < sheet.length; i++) {
    if (sheet[i] === '{') depth++;
    if (sheet[i] === '}' && --depth === 0) return sheet.slice(open + 1, i);
  }
  return '';
}

describe('feuille du graphique : jetons seulement', () => {
  it('chaque variable lue existe dans chaque thème, mode et densité', () => {
    const names = new Set<string>();
    for (const [, name] of sheet.matchAll(/var\((--ath-[a-z0-9-]+)/g)) names.add(name as string);
    expect(names.size).toBeGreaterThan(40);
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const) {
          const table = resolved[theme][mode][density] as Record<string, string>;
          for (const name of names)
            expect(name in table, `${theme}/${mode}/${density} : ${name}`).toBe(true);
        }
  });

  it('aucune couleur, taille ni durée écrite en dur, ni dégradé, ni ombre, ni verre dépoli', () => {
    expect(sheet).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(sheet).not.toMatch(/:\s*-?\d*\.?\d+(px|rem|em|ms|s)\b/);
    expect(sheet).not.toMatch(/gradient|backdrop-filter|box-shadow|filter:/);
  });
});

describe('légende et infobulle', () => {
  it('la teinte d’une série est un rang : huit règles, chacune sur le jeton de son rang', () => {
    for (let slot = 1; slot <= 8; slot++)
      expect(rule(`.ath-chart [data-slot='${slot}']`)).toContain(
        `--series: var(--ath-chart-series-${slot})`,
      );
  });

  it('la pastille de légende et celle de l’infobulle lisent la teinte du rang', () => {
    expect(rule('.ath-chart__swatch-fill')).toContain('fill: var(--series)');
    expect(rule('.ath-chart__swatch-line')).toContain('stroke: var(--series)');
    expect(rule('.ath-chart-tip__swatch')).toContain('background: var(--series)');
  });

  it('le texte de la légende reste dans l’encre, pas dans la teinte de la série', () => {
    expect(rule('.ath-chart__legend')).toContain('color: var(--ath-chart-legend-fg)');
    expect(rule('.ath-chart__legend-item')).not.toContain('--series');
  });

  it('la trame de la légende est dans la couleur du fond, comme celle du tracé', () => {
    expect(rule('.ath-chart__ink')).toContain('fill: var(--ath-chart-decal-color)');
  });
});

describe('vue tableau', () => {
  it('un lien de valeur est souligné, et son focus a l’anneau', () => {
    expect(rule('.ath-chart__link')).toContain('text-decoration: underline');
    expect(rule('.ath-chart__link[data-focus-visible]')).toContain(
      'outline: var(--ath-size-focus-ring)',
    );
    expect(rule('.ath-chart__table-wrap:focus-visible')).toContain('outline');
  });

  it('les nombres sont alignés à droite, en chiffres de même largeur', () => {
    const cell = rule('.ath-chart__table .ath-chart__num');
    expect(cell).toContain('text-align: end');
    expect(cell).toContain('font-variant-numeric: var(--ath-font-numeric-tabular)');
  });

  it('la zone défile dans la hauteur du tracé, l’en-tête reste en place', () => {
    expect(rule('.ath-chart__table-wrap')).toContain('max-block-size: var(--ath-chart-height)');
    expect(rule('.ath-chart__table thead th')).toContain('position: sticky');
  });
});

describe('tracé', () => {
  it('le tracé a la hauteur du jeton, le squelette aussi : rien ne saute au chargement', () => {
    expect(rule('.ath-chart__plot')).toContain('block-size: var(--ath-chart-height)');
    expect(rule('.ath-chart__busy')).toContain('block-size: var(--ath-chart-height)');
  });

  it('le tracé et son squelette occupent la même cellule', () => {
    expect(rule('.ath-chart__stage')).toContain('display: grid');
    expect(rule('.ath-chart__stage > *')).toContain('grid-area: 1 / 1');
  });
});

describe('couleurs forcées', () => {
  const forced = media('forced-colors: active');

  it('le tracé garde ses teintes (motifs d’office), la légende aussi, le texte prend le système', () => {
    expect(forced).toContain('.ath-chart__swatch');
    expect(forced).toContain('forced-color-adjust: none');
    expect(forced).toMatch(/\.ath-chart__plot text\s*\{[^}]*fill: CanvasText/);
  });
});
