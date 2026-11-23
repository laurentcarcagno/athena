// lint-v2 : chaque règle sur de petits extraits, puis les fichiers fautifs et conformes de fixtures/lint-v2.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { resolvedTable } from '../scripts/lib/emit.mjs';
import { collectFiles, contextOf, lintPaths, lintSource } from '../scripts/lib/lint-v2.mjs';
import { compile, loadSources } from '../scripts/lib/model.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const model = compile(loadSources(join(root, 'tokens')));
const ctx = contextOf(model, resolvedTable(model));
const script = join(root, 'scripts/lint-v2.mjs');

/** @param {string} file @param {string} text */
const rules = (file, text) => lintSource(text, file, ctx).map((f) => f.rule);

describe('contexte', () => {
  it('connaît les variables émises et les points de rupture des jetons', () => {
    expect(ctx.tokenNames.has('--ath-color-bg-surface')).toBe(true);
    expect(ctx.tokenNames.has('--ath-core-color-neutral-0')).toBe(false);
    expect([...ctx.breakpoints].sort()).toEqual(['1024px', '820px']);
  });
});

describe('CSS', () => {
  it('refuse une couleur littérale : hexadécimale, fonctionnelle ou nommée', () => {
    expect(rules('a.css', '.a { color: #fff }')).toEqual(['no-color-literal']);
    expect(rules('a.css', '.a { color: #FF000080 }')).toEqual(['no-color-literal']);
    expect(rules('a.css', '.a { color: rgb(0 0 0) }')).toEqual(['no-color-literal']);
    expect(rules('a.css', '.a { background: hsl(10 20% 30%) }')).toEqual(['no-color-literal']);
    expect(rules('a.css', '.a { color: oklch(0.5 0.1 20) }')).toEqual(['no-color-literal']);
    expect(rules('a.css', '.a { border-color: tomato }')).toEqual(['no-color-literal']);
    expect(rules('a.css', '.a { --x: navy }')).toEqual(['no-color-literal']);
  });

  it('accepte les mots-clés et les mélanges de jetons', () => {
    expect(
      rules(
        'a.css',
        '.a { color: currentColor; background: transparent; fill: none; border-color: color-mix(in oklab, var(--ath-color-border-default) 40%, transparent) }',
      ),
    ).toEqual([]);
    expect(
      rules('a.css', '.a { font-family: var(--ath-text-body-family); content: "red #fff" }'),
    ).toEqual([]);
    expect(rules('a.css', '#header .tan > .red { margin: 0 }')).toEqual([]);
  });

  it('refuse une taille littérale, jusque dans une valeur de repli ou un calc', () => {
    expect(rules('a.css', '.a { padding: 12px }')).toEqual(['no-size-literal']);
    expect(rules('a.css', '.a { width: 1.5rem }')).toEqual(['no-size-literal']);
    expect(rules('a.css', '.a { margin: -4px }')).toEqual(['no-size-literal']);
    expect(rules('a.css', '.a { gap: var(--ath-gap-md, 8px) }')).toEqual(['no-size-literal']);
    expect(rules('a.css', '.a { width: calc(100% - 16px) }')).toEqual(['no-size-literal']);
    expect(rules('a.css', '.a { font: 14px/1.5 sans-serif }')).toEqual(['no-size-literal']);
    expect(
      rules('a.css', '.a { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)) }'),
    ).toEqual(['no-size-literal']);
    expect(rules('a.css', '.a { --gap: 12px }')).toEqual(['no-size-literal']);
  });

  it('accepte zéro, les pourcentages, les fractions, la pleine fenêtre et les calculs sur jetons', () => {
    expect(
      rules(
        'a.css',
        '.a { margin: 0; padding: 0px; width: 100%; min-height: 100dvh; grid-template-columns: 1fr 2fr; width: calc(var(--ath-size-rail) * 2); line-height: 1.5; opacity: 0.5; transform: rotate(45deg) }',
      ),
    ).toEqual([]);
  });

  it('refuse une durée littérale, accepte zéro', () => {
    expect(rules('a.css', '.a { transition: opacity 0.2s }')).toEqual(['no-duration-literal']);
    expect(rules('a.css', '.a { animation-duration: 300ms }')).toEqual(['no-duration-literal']);
    expect(rules('a.css', '.a { transition-duration: 0s }')).toEqual([]);
  });

  it('refuse un point de rupture qui n’est pas celui d’un jeton, dans une requête de média', () => {
    expect(rules('a.css', '@media (min-width: 777px) { .a { margin: 0 } }')).toEqual([
      'no-size-literal',
    ]);
    expect(rules('a.css', '@media (min-width: 820px) { .a { margin: 0 } }')).toEqual([]);
    expect(rules('a.css', '@media (820px <= width <= 1024px) { .a { margin: 0 } }')).toEqual([]);
    expect(rules('a.css', '@media (width >= 800px) { .a { margin: 0 } }')).toEqual([
      'no-size-literal',
    ]);
    expect(rules('a.css', '@media (min-width: 51.25em) { .a { margin: 0 } }')).toEqual([
      'no-size-literal',
    ]);
    expect(rules('a.css', '@container (max-width: 1024px) { .a { margin: 0 } }')).toEqual([]);
    expect(rules('a.css', '@media (prefers-reduced-motion: reduce) { .a { margin: 0 } }')).toEqual(
      [],
    );
  });

  it('refuse la lecture d’une primitive et d’un jeton inventé', () => {
    expect(rules('a.css', '.a { color: var(--ath-core-color-neutral-750) }')).toEqual([
      'no-primitive-read',
    ]);
    expect(rules('a.css', '.a { color: var(--ath-color-text-absent) }')).toEqual(['unknown-token']);
    expect(
      rules(
        'a.css',
        '.a { color: var(--ath-color-text-default); height: var(--ath-table-row-height) }',
      ),
    ).toEqual([]);
    expect(
      rules('a.css', '.a { font: var(--ath-text-body-size) var(--ath-text-body-family) }'),
    ).toEqual([]);
  });

  it('donne la ligne et la colonne du constat', () => {
    const [finding] = lintSource('.a {\n  color: red;\n  padding: 4px;\n}\n', 'a.css', ctx);
    expect([finding?.line, finding?.column, finding?.rule]).toEqual([2, 10, 'no-color-literal']);
  });

  it('lit les déclarations imbriquées et sans point-virgule final', () => {
    expect(rules('a.css', '.a { &:hover { color: #000 } padding: 8px }')).toEqual([
      'no-color-literal',
      'no-size-literal',
    ]);
  });

  it('accepte une désactivation motivée, refuse celle qui ne dit pas pourquoi', () => {
    expect(
      rules(
        'a.css',
        '.a {\n  /* lint-v2-disable-next-line no-size-literal : dessin importé */\n  mask-size: 24px;\n}',
      ),
    ).toEqual([]);
    expect(
      rules(
        'a.css',
        '.a {\n  /* lint-v2-disable-next-line no-size-literal */\n  mask-size: 24px;\n}',
      ),
    ).toEqual(['disable-sans-raison', 'no-size-literal']);
    expect(
      rules(
        'a.css',
        '.a {\n  /* lint-v2-disable-next-line no-color-literal : x */\n  mask-size: 24px;\n}',
      ),
    ).toEqual(['no-size-literal']);
  });
});

describe('scripts', () => {
  it('refuse un style qui n’est pas un objet littéral de propriétés personnalisées', () => {
    expect(rules('a.tsx', 'const a = <div style={{ width: 10 }} />;')).toEqual(['no-style-prop']);
    expect(rules('a.tsx', 'const a = <div style={s} />;')).toEqual(['no-style-prop']);
    expect(rules('a.tsx', 'const a = <div style={{ ...s }} />;')).toEqual(['no-style-prop']);
    expect(
      rules('a.tsx', 'const a = <div style="color: var(--ath-color-text-default)" />;'),
    ).toEqual(['no-style-prop']);
    expect(rules('a.tsx', 'const a = <div style={({ x }) => ({ width: x })} />;')).toEqual([
      'no-style-prop',
    ]);
  });

  it('accepte un style fait de propriétés personnalisées', () => {
    expect(
      rules('a.tsx', "const a = <div style={{ '--ratio': r, ['--hue']: h } as CSSProperties} />;"),
    ).toEqual([]);
    expect(rules('a.tsx', 'const a = <div style={{}} />;')).toEqual([]);
  });

  it('refuse l’écriture directe du style, accepte setProperty sur une propriété personnalisée', () => {
    expect(rules('a.ts', "el.style.width = '1rem';")).toContain('no-dom-style');
    expect(rules('a.ts', "el.style['color'] = 'x';")).toEqual(['no-dom-style']);
    expect(rules('a.ts', "el.setAttribute('style', 'x');")).toEqual(['no-dom-style']);
    expect(rules('a.ts', "el.style.setProperty('width', 'x');")).toEqual(['no-dom-style']);
    expect(rules('a.ts', "el.style.setProperty('--ratio', '1');")).toEqual([]);
  });

  it('refuse une couleur, une taille ou une durée littérale dans une chaîne', () => {
    expect(rules('a.ts', "const c = '#123456';")).toEqual(['no-color-literal']);
    expect(rules('a.ts', "const c = 'rgba(0, 0, 0, 0.5)';")).toEqual(['no-color-literal']);
    expect(rules('a.ts', "const s = '1px solid var(--ath-color-border-default)';")).toEqual([
      'no-size-literal',
    ]);
    expect(rules('a.ts', 'const d = `${n}ms`;')).toEqual([]);
    expect(rules('a.ts', "const d = '200ms';")).toEqual(['no-duration-literal']);
    expect(rules('a.tsx', 'const a = <svg fill="red" />;')).toEqual(['no-color-literal']);
    expect(rules('a.tsx', 'const a = <svg fill="currentColor" stroke="none" />;')).toEqual([]);
    expect(rules('a.ts', "const o = { color: 'tomato' };")).toEqual(['no-color-literal']);
  });

  it('refuse la lecture d’une primitive, y compris par gabarit ou par import', () => {
    expect(rules('a.ts', "const v = 'var(--ath-core-color-neutral-0)';")).toEqual([
      'no-primitive-read',
    ]);
    expect(rules('a.ts', 'const v = `var(--ath-core-color-${n})`;')).toEqual(['no-primitive-read']);
    expect(
      rules('a.ts', "import p from '@athena/tokens-v2/tokens/primitives/color.json';"),
    ).toEqual(['no-primitive-read']);
    expect(rules('a.ts', "const v = 'var(--ath-color-inconnu)';")).toEqual(['unknown-token']);
  });

  it('laisse importer les feuilles générées (tokens.css, fonts.css) et refuse les sources', () => {
    expect(rules('a.ts', "import '@athena/tokens-v2/tokens.css';")).toEqual([]);
    expect(rules('a.ts', "import '@athena/tokens-v2/fonts.css';")).toEqual([]);
    expect(
      rules('a.ts', "import x from '@athena/tokens-v2/tokens/themes/encre/base.json';"),
    ).toEqual(['no-primitive-read']);
    expect(rules('a.ts', "import x from '@athena/tokens-v2/scripts/build.mjs';")).toEqual([
      'no-primitive-read',
    ]);
  });

  it('vérifie un nom de variable bâti par gabarit contre la liste des jetons', () => {
    expect(rules('a.ts', 'const v = `var(--ath-color-hue-${h}-bg)`;')).toEqual([]);
    expect(rules('a.ts', 'const v = `var(--ath-color-teinte-${h}-bg)`;')).toEqual([
      'unknown-token',
    ]);
  });

  it('refuse <style> et style="" dans une page HTML', () => {
    expect(rules('a.html', '<p style="color:red">x</p>')).toEqual(['no-style-prop']);
    expect(rules('a.html', '<style>p{}</style>')).toEqual(['no-style-prop']);
    expect(rules('a.html', '<p class="x">x</p>')).toEqual([]);
  });
});

describe('fichiers de fixtures', () => {
  const fixtures = join(root, 'fixtures/lint-v2');

  it('le fichier CSS fautif enfreint chaque règle de couleur, taille, durée, primitive et jeton inconnu', () => {
    const { findings } = lintPaths([join(fixtures, 'bad.css')], ctx, root);
    expect([...new Set(findings.map((f) => f.rule))].sort()).toEqual([
      'no-color-literal',
      'no-duration-literal',
      'no-primitive-read',
      'no-size-literal',
      'unknown-token',
    ]);
    expect(findings.length).toBe(12);
  });

  it('le fichier TSX fautif enfreint les règles de style, de DOM, de primitive, de couleur et de taille', () => {
    const { findings } = lintPaths([join(fixtures, 'bad.tsx')], ctx, root);
    expect([...new Set(findings.map((f) => f.rule))].sort()).toEqual([
      'no-color-literal',
      'no-dom-style',
      'no-primitive-read',
      'no-size-literal',
      'no-style-prop',
    ]);
  });

  it('les fichiers conformes ne donnent aucun constat', () => {
    const { findings, files } = lintPaths(
      [join(fixtures, 'good.css'), join(fixtures, 'good.tsx')],
      ctx,
      root,
    );
    expect(files).toBe(2);
    expect(findings).toEqual([]);
  });

  it('la commande échoue (1) sur un fichier fautif et réussit (0) sur un fichier conforme', () => {
    const bad = spawnSync(process.execPath, [script, join(fixtures, 'bad.css')], {
      encoding: 'utf8',
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/bad\.css:3:15 {2}no-color-literal/);
    const good = spawnSync(process.execPath, [script, join(fixtures, 'good.css')], {
      encoding: 'utf8',
    });
    expect(good.status, good.stderr).toBe(0);
  });

  it('la commande lit un dossier, saute les fichiers de test et les déclarations de types, échoue au moindre constat', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lint-v2-'));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'ok.ts'), "export const a = 'x';\n");
    writeFileSync(join(dir, 'src', 'ok.test.ts'), "export const a = '#fff';\n");
    writeFileSync(join(dir, 'src', 'types.d.ts'), "export type A = '12px';\n");
    expect(collectFiles([join(dir, 'src')]).map((f) => f.split(/[\\/]/).pop())).toEqual(['ok.ts']);
    expect(
      spawnSync(process.execPath, [script, join(dir, 'src')], { encoding: 'utf8' }).status,
    ).toBe(0);
    writeFileSync(join(dir, 'src', 'faute.css'), '.a { color: #000 }\n');
    expect(
      spawnSync(process.execPath, [script, join(dir, 'src')], { encoding: 'utf8' }).status,
    ).toBe(1);
  });

  it('le code de la v2 qui existe déjà est conforme', () => {
    const { findings } = lintPaths([resolve(root, '../../apps/web-v2/src')], ctx, root);
    expect(findings).toEqual([]);
  });
});
