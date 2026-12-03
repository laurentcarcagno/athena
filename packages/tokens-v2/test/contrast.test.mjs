// Contrôle des contrastes : sources réelles (tous les thèmes, tous les modes) et mutations qui doivent le faire échouer.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { run } from '../scripts/check-contrast.mjs';
import { checkContrast, colorTokenPaths, expandPairs } from '../scripts/lib/contrast-check.mjs';
import { resolvedTable } from '../scripts/lib/emit.mjs';
import { compile, loadSources } from '../scripts/lib/model.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const model = compile(loadSources(join(root, 'tokens')));
const table = resolvedTable(model);
/** @type {import('../scripts/lib/contrast-check.mjs').PairsFile} */
const file = JSON.parse(readFileSync(join(root, 'contrast/pairs.json'), 'utf8'));
const paths = colorTokenPaths(model);
const HUES = [
  'gray',
  'slate',
  'blue',
  'sky',
  'teal',
  'green',
  'lime',
  'yellow',
  'orange',
  'red',
  'pink',
  'purple',
];

/**
 * Copie de la table dans laquelle une variable change de valeur.
 * @param {string} theme @param {string} mode @param {string} name @param {string} value
 */
function mutated(theme, mode, name, value) {
  const copy = structuredClone(table);
  for (const density of Object.values(copy[theme]?.[mode] ?? {})) density[name] = value;
  return copy;
}

describe('sources réelles', () => {
  const real = run();

  it('ne laissent aucune paire sous son seuil, aucune erreur, aucun jeton non couvert', () => {
    expect(real.problems).toEqual([]);
    expect(real.uncovered).toEqual([]);
    expect(
      real.failures.map((r) => `${r.theme}/${r.mode} ${r.fg} sur ${r.on} ${r.ratio.toFixed(2)}`),
    ).toEqual([]);
  });

  it('mesurent chaque thème et chaque mode avec les mêmes paires', () => {
    /** @type {Map<string, number>} */
    const contexts = new Map();
    for (const r of real.results)
      contexts.set(`${r.theme}/${r.mode}`, (contexts.get(`${r.theme}/${r.mode}`) ?? 0) + 1);
    expect([...contexts.keys()].sort()).toEqual([
      'encre-contraste/dark',
      'encre-contraste/light',
      'encre/dark',
      'encre/light',
    ]);
    expect(new Set(contexts.values()).size).toBe(1);
    expect([...contexts.values()][0]).toBeGreaterThan(200);
  });

  it('couvrent les 12 teintes de statut, les 5 états et la palette de données', () => {
    for (const context of [
      'encre/light',
      'encre/dark',
      'encre-contraste/light',
      'encre-contraste/dark',
    ]) {
      const [theme, mode] = context.split('/');
      const measured = new Set(
        real.results.filter((r) => r.theme === theme && r.mode === mode).map((r) => r.fg),
      );
      for (const h of HUES)
        for (const role of ['fg', 'solid', 'border'])
          expect(measured.has(`color.hue.${h}.${role}`), `${context} ${h} ${role}`).toBe(true);
      for (const i of [1, 2, 3, 4, 5, 6, 7, 8, 'neutral'])
        expect(measured.has(`color.data.${i}`), `${context} data ${i}`).toBe(true);
      for (const i of [1, 2, 3, 4, 5, 6, 7, 8, 'neutral'])
        expect(
          real.results.some(
            (r) =>
              `${r.theme}/${r.mode}` === context &&
              r.fg === `color.data.${i}` &&
              r.on === 'color.bg.canvas',
          ),
          `${context} data ${i} sur le fond de page`,
        ).toBe(true);
      for (const s of ['validated', 'in-progress', 'at-risk', 'blocking', 'suspect'])
        expect(measured.has(`color.state.${s}.fg`), `${context} ${s}`).toBe(true);
    }
  });

  it('exigent 4,5:1 (texte) et 3:1 (repères) en AA, 7:1 et 4,5:1 en contraste élevé', () => {
    const min = (/** @type {string} */ theme, /** @type {string} */ kind) =>
      new Set(real.results.filter((r) => r.theme === theme && r.kind === kind).map((r) => r.min));
    expect(min('encre', 'text')).toEqual(new Set([4.5]));
    expect(min('encre', 'ui')).toEqual(new Set([3]));
    expect(min('encre', 'edge')).toEqual(new Set([null]));
    expect(min('encre-contraste', 'text')).toEqual(new Set([7]));
    expect(min('encre-contraste', 'ui')).toEqual(new Set([4.5]));
    expect(min('encre-contraste', 'edge')).toEqual(new Set([4.5]));
    expect(min('encre-contraste', 'separator')).toEqual(new Set([3]));
  });

  it('gardent la paire de la bordure de champ sur le survol en sombre au-dessus de 3:1', () => {
    const pair = real.results.find(
      (r) =>
        r.theme === 'encre' &&
        r.mode === 'dark' &&
        r.fg === 'color.border.field' &&
        r.on === 'color.bg.hover',
    );
    expect(pair?.ratio).toBeGreaterThanOrEqual(3);
  });

  it('mesurent le bandeau de citation suspecte : anneau de focus, texte et survol du bouton sur le fond suspect', () => {
    for (const context of [
      'encre/light',
      'encre/dark',
      'encre-contraste/light',
      'encre-contraste/dark',
    ]) {
      const [theme, mode] = context.split('/');
      for (const [fg, on] of [
        ['color.focus.ring', 'color.state.suspect.bg'],
        ['citation.action-bg-hover', 'color.state.suspect.bg'],
        ['citation.action-fg', 'citation.action-bg-hover'],
      ]) {
        const pair = real.results.find(
          (r) => r.theme === theme && r.mode === mode && r.fg === fg && r.on === on,
        );
        expect(pair, `${context} ${fg} sur ${on}`).toBeDefined();
        expect(pair?.ratio).toBeGreaterThanOrEqual(pair?.min ?? 0);
      }
    }
  });

  it('prennent le survol du bouton « Acquitter » dans la teinte suspect, jamais dans le texte fort', () => {
    for (const context of [
      'encre/light',
      'encre/dark',
      'encre-contraste/light',
      'encre-contraste/dark',
    ]) {
      const [theme = '', mode = ''] = context.split('/');
      const css = table[theme]?.[mode]?.['normal'] ?? {};
      const hover = css['--ath-citation-action-bg-hover'];
      const strong = css['--ath-color-text-strong'];
      const base = css['--ath-citation-action-bg'];
      expect(hover, context).toBeDefined();
      expect(hover, context).not.toBe(strong);
      expect(hover, context).not.toBe(base);
    }
  });

  it('ne laissent plus de paire connue sous 3:1 (trait « à risque » sur la piste, valeur « à faire »)', () => {
    for (const mode of ['light', 'dark']) {
      for (const [fg, on] of [
        ['color.state.at-risk.solid', 'color.bg.track'],
        ['color.data.neutral', 'color.bg.surface'],
      ]) {
        const pair = real.results.find(
          (r) => r.theme === 'encre' && r.mode === mode && r.fg === fg && r.on === on,
        );
        expect(pair?.ratio, `${mode} ${fg} sur ${on}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('le thème encre-contraste', () => {
  it('ne change que le filet, l’anneau de focus et les motifs des graphiques par rapport à encre (base et densités)', () => {
    const a = model.themes['encre'];
    const b = model.themes['encre-contraste'];
    expect(b).toBeDefined();
    /** @type {string[]} */
    const different = [];
    for (const [path, token] of a?.base ?? []) {
      if (JSON.stringify(token.value) !== JSON.stringify(b?.base.get(path)?.value))
        different.push(path);
    }
    // `data.decal` : les graphiques portent des motifs d'office en contraste élevé (L15b).
    expect(different.sort()).toEqual(['data.decal', 'size.border', 'size.focus-ring']);
    for (const density of ['normal', 'compact']) {
      expect([...(a?.densities[density] ?? [])].map(([p, t]) => [p, t.value])).toEqual(
        [...(b?.densities[density] ?? [])].map(([p, t]) => [p, t.value]),
      );
    }
    const css = table['encre-contraste']?.['light']?.['normal'];
    expect([css?.['--ath-size-border'], css?.['--ath-size-focus-ring']]).toEqual(['2px', '3px']);
  });

  it('a le même jeu de jetons que encre, en clair et en sombre, et ses propres valeurs', () => {
    for (const mode of ['light', 'dark']) {
      const a = table['encre']?.[mode]?.['normal'] ?? {};
      const b = table['encre-contraste']?.[mode]?.['normal'] ?? {};
      expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
      expect(b['--ath-color-text-muted']).not.toBe(a['--ath-color-text-muted']);
    }
  });

  it('donne une palette de données de 8 teintes distinctes dans chaque mode', () => {
    for (const mode of ['light', 'dark']) {
      const v = table['encre-contraste']?.[mode]?.['normal'] ?? {};
      expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((i) => v[`--ath-color-data-${i}`])).size).toBe(8);
    }
  });
});

describe('mutations : le contrôle doit échouer', () => {
  it('un texte à 5:1 passe en AA et échoue en AAA', () => {
    // #6B6B6B sur blanc : 5,3:1
    const t = mutated('encre-contraste', 'light', '--ath-color-text-muted', '#6B6B6B');
    const out = checkContrast(t, file, paths);
    expect(
      out.failures.some((r) => r.theme === 'encre-contraste' && r.fg === 'color.text.muted'),
    ).toBe(true);
    const aa = mutated('encre', 'light', '--ath-color-text-muted', '#6B6B6B');
    expect(
      checkContrast(aa, file, paths).failures.filter(
        (r) => r.theme === 'encre' && r.fg === 'color.text.muted',
      ),
    ).toEqual([]);
  });

  it('un texte à 3:1 échoue en AA', () => {
    const t = mutated('encre', 'dark', '--ath-color-text-default', '#5A6272');
    expect(checkContrast(t, file, paths).failures.some((r) => r.fg === 'color.text.default')).toBe(
      true,
    );
  });

  it('une teinte de statut trop claire échoue (12 teintes, dont gray)', () => {
    for (const h of ['gray', 'yellow', 'pink']) {
      const t = mutated('encre', 'light', `--ath-color-hue-${h}-fg`, '#C8C8C8');
      expect(
        checkContrast(t, file, paths).failures.some((r) => r.fg === `color.hue.${h}.fg`),
        h,
      ).toBe(true);
    }
  });

  it('une teinte de la palette de données sous 3:1 échoue en AA, sous 4,5:1 en contraste élevé', () => {
    const t = mutated('encre-contraste', 'dark', '--ath-color-data-4', '#44506A');
    expect(checkContrast(t, file, paths).failures.some((r) => r.fg === 'color.data.4')).toBe(true);
    const mid = mutated('encre-contraste', 'light', '--ath-color-data-4', '#B87B00');
    expect(
      checkContrast(mid, file, paths).failures.some(
        (r) => r.theme === 'encre-contraste' && r.fg === 'color.data.4',
      ),
    ).toBe(true);
    expect(checkContrast(mid, file, paths).failures.filter((r) => r.theme === 'encre')).toEqual([]);
  });

  it('l’anneau de focus est mesuré sur le survol et la sélection des options de liste', () => {
    for (const token of ['--ath-listbox-option-bg-hover', '--ath-listbox-option-bg-selected']) {
      const ring = table['encre']?.['light']?.['normal']?.['--ath-focus-color'] ?? '';
      expect(ring, token).toMatch(/^#[0-9a-f]{6}$/i);
      const t = mutated('encre', 'light', token, ring);
      const failing = checkContrast(t, file, paths).failures.filter(
        (r) => r.fg === 'focus.color' && r.theme === 'encre',
      );
      expect(
        failing.map((r) => r.on),
        token,
      ).toContain(token.replace('--ath-', '').replace('listbox-option-', 'listbox.option-'));
    }
  });

  it('le fond d’un champ en lecture seule est mesuré : texte et bordure restent lisibles dessus', () => {
    /** @param {string} theme @param {string} color */
    const failingOn = (theme, color) =>
      checkContrast(mutated(theme, 'light', '--ath-field-bg-readonly', color), file, paths)
        .failures.filter((r) => r.theme === theme && r.on === 'field.bg-readonly')
        .map((r) => r.fg);
    for (const theme of ['encre', 'encre-contraste']) {
      /** @param {string} name */
      const at = (name) => table[theme]?.['light']?.['normal']?.[name] ?? '';
      expect(failingOn(theme, at('--ath-field-fg')), theme).toContain('field.fg');
      expect(failingOn(theme, at('--ath-field-border')), theme).toContain('field.border');
    }
  });

  it('une couleur qui change avec la densité est une erreur (le contrôle ne lit qu’une densité)', () => {
    const copy = structuredClone(table);
    const compact = copy['encre']?.['light']?.['compact'];
    if (compact) compact['--ath-color-text-default'] = '#FFFFFF';
    expect(checkContrast(copy, file, paths).problems.join('\n')).toMatch(
      /encre\/light : --ath-color-text-default change avec la densité compact/,
    );
    expect(checkContrast(table, file, paths).problems).toEqual([]);
  });

  it('une couleur présente dans une seule densité (absente de la première) est aussi une erreur', () => {
    const copy = structuredClone(table);
    const compact = copy['encre']?.['light']?.['compact'];
    if (compact) compact['--ath-color-seulement-compact'] = '#FFFFFF';
    expect(checkContrast(copy, file, paths).problems.join('\n')).toMatch(
      /encre\/light : --ath-color-seulement-compact change avec la densité compact \(absent puis #FFFFFF\)/,
    );
  });

  it('un jeton de couleur sans paire ni exemption est signalé', () => {
    expect(checkContrast(table, file, [...paths, 'color.nouveau.fg']).uncovered).toEqual([
      'color.nouveau.fg',
    ]);
    const sans = { ...file, exempt: file.exempt.filter((e) => !e.tokens.includes('color.scrim')) };
    expect(checkContrast(table, sans, paths).uncovered).toContain('color.scrim');
  });

  it('une paire vers un jeton inconnu, une couleur transparente ou un thème sans niveau est une erreur', () => {
    const inconnu = {
      ...file,
      pairs: [{ kind: 'text', fg: 'color.text.absent', on: ['color.bg.surface'] }],
    };
    expect(checkContrast(table, inconnu, paths).problems.join('\n')).toMatch(/jeton inconnu/);
    const clair = {
      ...file,
      pairs: [{ kind: 'text', fg: 'color.text.default', on: ['color.bg.clear'] }],
    };
    expect(checkContrast(table, clair, paths).problems.join('\n')).toMatch(/opaque/);
    const sansNiveau = { ...file, themes: { encre: 'AA' } };
    expect(checkContrast(table, sansNiveau, paths).problems.join('\n')).toMatch(
      /encre-contraste : aucun niveau/,
    );
  });

  it('une paire exemptée qui est pourtant mesurée est une erreur, et la paire exemptée du fichier ne l’est pas', () => {
    expect(file.exempt.some((e) => e.pairs?.length)).toBe(true);
    expect(checkContrast(table, file, paths).problems).toEqual([]);
    const bad = {
      ...file,
      exempt: [
        ...file.exempt,
        {
          tokens: [],
          pairs: [{ fg: 'color.text.default', on: 'color.bg.canvas' }],
          reason: 'test',
        },
      ],
    };
    expect(checkContrast(table, bad, paths).problems.join('\n')).toMatch(
      /paire exemptée et pourtant mesurée/,
    );
  });

  it('une exemption d’un jeton qui est dans une paire est une erreur', () => {
    const faux = {
      ...file,
      exempt: [...file.exempt, { tokens: ['color.text.default'], reason: 'test' }],
    };
    expect(checkContrast(table, faux, paths).problems.join('\n')).toMatch(
      /exempté et pourtant dans une paire/,
    );
  });

  it('développe {variable} pour chaque valeur', () => {
    const out = expandPairs([
      { kind: 'text', fg: 'color.hue.{h}.fg', on: ['color.hue.{h}.bg'], for: { h: ['a', 'b'] } },
    ]);
    expect(out).toEqual([
      { kind: 'text', fg: 'color.hue.a.fg', on: 'color.hue.a.bg' },
      { kind: 'text', fg: 'color.hue.b.fg', on: 'color.hue.b.bg' },
    ]);
  });
});

describe('script en ligne de commande', () => {
  const dir = mkdtempSync(join(tmpdir(), 'contrast-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const script = join(root, 'scripts/check-contrast.mjs');

  it('sort 0 sur les sources réelles', () => {
    const out = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toMatch(/aucun échec/);
  });

  it('sort 1 sur un fichier de paires impossible à tenir', () => {
    const bad = {
      ...file,
      pairs: [{ kind: 'text', fg: 'color.bg.surface', on: ['color.bg.canvas'] }],
    };
    const path = join(dir, 'pairs.json');
    writeFileSync(path, JSON.stringify(bad));
    const out = spawnSync(process.execPath, [script, '--pairs', path], { encoding: 'utf8' });
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/ÉCHEC encre\/light color\.bg\.surface/);
  });
});
