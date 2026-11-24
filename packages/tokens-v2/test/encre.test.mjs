// Tests des sources réelles : thème encre. Les valeurs cibles viennent des planches (design/).
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { build } from '../scripts/build.mjs';
import {
  emitCss,
  emitModule,
  emitTiming,
  resolvedTable,
  timingTable,
} from '../scripts/lib/emit.mjs';
import { aliasOf, compile, loadSources } from '../scripts/lib/model.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sources = loadSources(join(root, 'tokens'));
const model = compile(sources);
const table = resolvedTable(model);
const MODES = /** @type {const} */ (['light', 'dark']);
const DENSITIES = /** @type {const} */ (['normal', 'compact']);

/** @param {'light' | 'dark'} mode @param {'normal' | 'compact'} [density] */
const values = (mode, density = 'normal') =>
  /** @type {Record<string, string>} */ (table['encre']?.[mode]?.[density]);
/** @param {'light' | 'dark'} mode @param {string} name jeton de couleur sans préfixe */
const color = (mode, name) => {
  const value = values(mode)[`--ath-color-${name}`];
  if (!value) throw new Error(`Jeton absent : ${name}`);
  return value;
};

describe('sources', () => {
  it('se compilent : 3 niveaux, alias valides, parité des modes et des densités', () => {
    expect(Object.keys(model.themes).sort()).toEqual(['encre', 'encre-contraste']);
    expect(Object.keys(model.themes['encre']?.modes ?? {}).sort()).toEqual(['dark', 'light']);
    expect(Object.keys(model.themes['encre']?.densities ?? {}).sort()).toEqual([
      'compact',
      'normal',
    ]);
  });

  it('ne met de valeur littérale que dans les primitives', () => {
    const literal = [
      ...model.components.values(),
      ...Object.values(model.themes).flatMap((t) =>
        [t.base, ...Object.values(t.modes), ...Object.values(t.densities)].flatMap((m) => [
          ...m.values(),
        ]),
      ),
    ].filter((token) => !aliasOf(token.value) && typeof token.value !== 'object');
    expect(literal.map((t) => t.path)).toEqual([]);
  });

  it('range chaque fichier de composant sous des racines qui ne collent pas à un jeton sémantique', () => {
    const semanticRoots = new Set(
      [...(model.themes['encre']?.base.keys() ?? [])].map((p) => p.split('.')[0]),
    );
    const componentRoots = new Set([...model.components.keys()].map((p) => p.split('.')[0]));
    expect([...componentRoots].filter((r) => semanticRoots.has(r))).toEqual([]);
  });

  it('donne un nom CSS unique à chaque variable', () => {
    const names = Object.keys(values('light'));
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => n.startsWith('--ath-'))).toBe(true);
  });

  it('expose les mêmes jetons dans les deux modes et les deux densités', () => {
    const reference = Object.keys(values('light')).sort();
    for (const mode of MODES)
      for (const density of DENSITIES)
        expect(Object.keys(values(mode, density)).sort()).toEqual(reference);
  });
});

describe('valeurs des planches', () => {
  it('neutres : fond, rail, surface, bordure, texte secondaire et texte (Fondations)', () => {
    expect([
      color('dark', 'bg-canvas'),
      color('dark', 'bg-rail'),
      color('dark', 'bg-surface'),
      color('dark', 'border-default'),
      color('dark', 'text-muted'),
      color('dark', 'text-default'),
    ]).toEqual(['#0E1118', '#11151D', '#151A24', '#222937', '#8D96A8', '#E6E9F0']);
    expect([
      color('light', 'bg-canvas'),
      color('light', 'bg-rail'),
      color('light', 'bg-surface'),
      color('light', 'border-default'),
      color('light', 'text-muted'),
      color('light', 'text-default'),
    ]).toEqual(['#F5F6F8', '#FBFBFC', '#FFFFFF', '#E3E6EC', '#586174', '#141824']);
  });

  it('marque monochrome : l’action est en encre en clair, en papier en sombre', () => {
    expect([color('light', 'action-bg'), color('light', 'action-fg')]).toEqual([
      '#141824',
      '#FFFFFF',
    ]);
    expect([color('dark', 'action-bg'), color('dark', 'action-fg')]).toEqual([
      '#F4F6FA',
      '#0E1118',
    ]);
  });

  it('états sémantiques : fond et texte, clair et sombre (Fondations)', () => {
    const expected = {
      validated: { light: ['#E3F4EA', '#1B7A43'], dark: ['#13281D', '#6FD69C'] },
      'in-progress': { light: ['#E6EEFC', '#2152B8'], dark: ['#17263F', '#8DB8FF'] },
      'at-risk': { light: ['#FCF0DD', '#9A5A06'], dark: ['#2A2312', '#F0B95B'] },
      blocking: { light: ['#FBE5E4', '#B42F2A'], dark: ['#331A1C', '#F58B8B'] },
      suspect: { light: ['#EFE7FB', '#6D3FC0'], dark: ['#1D1730', '#C4A5F8'] },
    };
    for (const [state, modes] of Object.entries(expected)) {
      for (const mode of MODES) {
        expect([color(mode, `state-${state}-bg`), color(mode, `state-${state}-fg`)]).toEqual(
          modes[mode],
        );
      }
    }
  });

  it('« à risque » se distingue des teintes de statut', () => {
    for (const mode of MODES) {
      const risk = color(mode, 'state-at-risk-bg');
      const hues = ['yellow', 'orange'].map((h) => color(mode, `hue-${h}-bg`));
      expect(hues).not.toContain(risk);
    }
  });

  it('échelle typographique : 28, 22, 18, 15, 14, 13, 12, 11, 10 (corps en rem)', () => {
    const v = values('light');
    const px = (/** @type {string} */ name) =>
      Number.parseFloat(v[`--ath-text-${name}-size`] ?? '') * 16;
    expect(
      [
        'kpi',
        'page-title',
        'view-title',
        'section-title',
        'card-title',
        'body',
        'secondary',
        'label',
        'micro',
      ].map(px),
    ).toEqual([28, 22, 18, 15, 14, 13, 12, 11, 10]);
    expect(v['--ath-text-mono-family']).toContain('JetBrains Mono');
    expect(v['--ath-text-body-family']).toContain('Inter');
  });

  it('densités : ligne de 40 et 32 px (Fondations), en-tête de 36 et 32', () => {
    expect([
      values('light', 'normal')['--ath-size-row'],
      values('light', 'compact')['--ath-size-row'],
    ]).toEqual(['40px', '32px']);
    expect([
      values('light', 'normal')['--ath-size-row-head'],
      values('light', 'compact')['--ath-size-row-head'],
    ]).toEqual(['36px', '32px']);
    expect([
      values('light', 'normal')['--ath-text-cell-size'],
      values('light', 'compact')['--ath-text-cell-size'],
    ]).toEqual(['0.8125rem', '0.75rem']);
    expect(values('light', 'normal')['--ath-table-row-height']).toBe('40px');
  });

  it('coque : rail 232 et 56, barre 48, recherche 280, palette 640, tiroir 480 à 720, volet 340', () => {
    const v = values('light');
    expect([
      v['--ath-size-rail'],
      v['--ath-size-rail-collapsed'],
      v['--ath-size-topbar'],
      v['--ath-size-search'],
      v['--ath-size-palette'],
      v['--ath-size-drawer'],
      v['--ath-size-drawer-max'],
      v['--ath-size-aside'],
    ]).toEqual(['232px', '56px', '48px', '280px', '640px', '480px', '720px', '340px']);
    expect(v['--ath-size-target-min']).toBe('44px');
  });

  it('rayons : 2, 4, 6, 8, 10, 12 et pilule', () => {
    const v = values('light');
    expect(
      ['xs', 'sm', 'md', 'lg', 'xl', 'xxl', 'full'].map((r) => v[`--ath-radius-${r}`]),
    ).toEqual(['2px', '4px', '6px', '8px', '10px', '12px', '9999px']);
  });

  it('élévations : palette et barre de masse (Palette, Board)', () => {
    expect(values('dark')['--ath-elevation-palette']).toBe('0px 24px 60px 0px #00000080');
    expect(values('light')['--ath-elevation-bulk-bar']).toBe('0px 12px 30px 0px #14182440');
    expect(values('dark')['--ath-color-scrim']).toBe('#06080D9E');
  });

  it('espacements : grille de 4 px et demi-pas 2, 6, 10, 14', () => {
    const steps = [...model.primitives.keys()]
      .filter((p) => p.startsWith('core.space.'))
      .map((p) => Number.parseInt(p.slice('core.space.'.length), 10));
    expect(steps.filter((n) => n % 4 !== 0 && ![2, 6, 10, 14, 18].includes(n))).toEqual([]);
  });
});

describe('teintes de statut et palette de données', () => {
  it('couvrent exactement les 12 noms de teinte de l’API', () => {
    const hues = readFileSync(resolve(root, '../../apps/api/src/core/hues.ts'), 'utf8');
    const listed = /HUES = \[([^\]]+)\]/
      .exec(hues)?.[1]
      ?.match(/'([a-z]+)'/g)
      ?.map((s) => s.replaceAll("'", ''));
    expect(listed).toHaveLength(12);
    const defined = new Set(
      Object.keys(values('light')).flatMap(
        (n) => /^--ath-color-hue-([a-z]+)-bg$/.exec(n)?.[1] ?? [],
      ),
    );
    expect([...defined].sort()).toEqual([...(listed ?? [])].sort());
    for (const h of listed ?? []) {
      for (const role of ['bg', 'fg', 'border', 'solid'])
        for (const mode of MODES) expect(color(mode, `hue-${h}-${role}`)).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('donnent 12 fonds distincts dans chaque mode', () => {
    for (const mode of MODES) {
      const backgrounds = Object.entries(values(mode))
        .filter(([n]) => /^--ath-color-hue-[a-z]+-bg$/.test(n))
        .map(([, v]) => v);
      expect(new Set(backgrounds).size).toBe(12);
    }
  });

  it('donnent une palette de données de 8 teintes distinctes par mode', () => {
    for (const mode of MODES) {
      const palette = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => color(mode, `data-${i}`));
      expect(new Set(palette).size).toBe(8);
    }
  });
});

describe('focus sur surface inversée', () => {
  it('toast et barre de masse lisent l’anneau inversé, sur le fond inversé', () => {
    const css = emitCss(model);
    for (const component of ['toast', 'bulk-bar']) {
      expect(css).toContain(`--ath-${component}-focus: var(--ath-color-focus-ring-inverse);`);
      for (const mode of MODES) {
        expect(values(mode)[`--ath-${component}-focus`]).toBe(color(mode, 'focus-ring-inverse'));
        expect(values(mode)[`--ath-${component}-bg`]).toBe(color(mode, 'inverse-bg'));
      }
    }
  });
});

describe('mouvement réduit et polices', () => {
  it('ramène les durées à 1 ms (transitionend reste émis), pas à 0', () => {
    const css = emitCss(model);
    const block = /@media \(prefers-reduced-motion: reduce\) \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(block).toMatch(/--ath-motion-duration-fast: 1ms;/);
    expect(block).not.toMatch(/: 0ms;/);
    expect(block).toMatch(/--ath-motion-duration-pulse: 1ms;/);
    expect((block.match(/1ms/g) ?? []).length).toBe(4);
  });
});

describe('sortie construite', () => {
  const out = mkdtempSync(join(tmpdir(), 'tokens-v2-'));
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it('produit tokens.css, fonts.css, les polices locales, index.js et index.d.ts', () => {
    build(out);
    for (const file of [
      'tokens.css',
      'fonts.css',
      'index.js',
      'index.d.ts',
      'fonts/inter-latin-400-normal.woff2',
      'fonts/jetbrains-mono-latin-500-normal.woff2',
      'fonts/LICENSE-inter.txt',
    ]) {
      expect(existsSync(join(out, file)), file).toBe(true);
    }
    const fonts = readFileSync(join(out, 'fonts.css'), 'utf8');
    expect(fonts).not.toMatch(/https?:/);
    expect((fonts.match(/@font-face/g) ?? []).length).toBe(6);
    expect((fonts.match(/unicode-range: U\+0000-00FF,/g) ?? []).length).toBe(6);
    expect(readFileSync(join(out, 'tokens.css'), 'utf8')).toBe(emitCss(model));
  });

  it('n’émet ni primitive ni adresse externe', () => {
    const css = emitCss(model);
    expect(css).not.toContain('--ath-core-');
    expect(css).not.toMatch(/https?:|url\(/);
  });

  it('déclare les types : un nom par variable, thème, mode et densité', () => {
    const { dts } = emitModule(model);
    expect(dts).toContain("export type ThemeId = 'encre' | 'encre-contraste'");
    expect(dts).toContain("export type Mode = 'light' | 'dark'");
    expect(dts).toContain("export type Density = 'normal' | 'compact'");
    expect(dts).toContain("| '--ath-color-bg-surface'");
    expect(dts).toContain("| '--ath-button-primary-text-size'");
  });
});

describe('module timing des sources réelles', () => {
  it('donne les délais du toast : 6 s sans action, 10 s avec, jamais moins', () => {
    const timing = timingTable(model);
    expect(timing['toast.timeout']).toBe(6000);
    expect(timing['toast.timeout-action']).toBe(10000);
    expect(timing['motion.delay.notice']).toBe(timing['toast.timeout']);
    expect(timing['motion.delay.notice-action']).toBe(timing['toast.timeout-action']);
  });

  it('est écrit dans dist/ avec ses types, en quelques centaines d’octets', () => {
    const out = mkdtempSync(join(tmpdir(), 'tokens-v2-timing-'));
    try {
      build(out);
      const js = readFileSync(join(out, 'timing.js'), 'utf8');
      expect(js).toBe(emitTiming(model).js);
      expect(js.length).toBeLessThan(1024);
      expect(js).not.toMatch(/--ath-|resolved/);
      expect(readFileSync(join(out, 'timing.d.ts'), 'utf8')).toContain("| 'toast.timeout-action'");
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it('est une table gelée : un appelant ne peut pas raccourcir un délai', () => {
    const js = emitTiming(model).js;
    expect(js).toContain('Object.freeze(');
    const frozen = new Function(`${js.replace('export const', 'const')}; return TIMING;`)();
    expect(Object.isFrozen(frozen)).toBe(true);
    expect(() => {
      'use strict';
      frozen['toast.timeout'] = 0;
    }).toThrow(TypeError);
    expect(frozen['toast.timeout']).toBe(6000);
  });

  it('est exporté par le paquet sous `./timing`', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.exports['./timing']).toEqual({
      types: './dist/timing.d.ts',
      default: './dist/timing.js',
    });
  });
});
