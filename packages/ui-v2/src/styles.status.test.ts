import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved } from '@athena/tokens-v2';
import { SEMANTIC_STATES, STATUS_TONES } from './Pill';

/** Feuilles des pastilles, du compteur, de la clé, de l'avatar et des puces, lues comme du texte (comme `styles.test.ts`). */
const read = (name: string) =>
  readFileSync(join(import.meta.dirname, 'styles', `${name}.css`), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
const status = read('status');
const avatar = read('avatar');
const chip = read('chip');
const base = read('base');

/** Corps de la règle `.ath-pill--<nom> { … }`. */
function pillRule(name: string): string {
  const match = status.match(new RegExp(`\\.ath-pill--${name}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

/** Les jetons `--ath-color-*` lus par une règle. */
const colorsRead = (rule: string) =>
  [...rule.matchAll(/var\((--ath-color-[a-z-]+)\)/g)].map((m) => m[1]);

describe('pastilles de statut : douze teintes', () => {
  for (const tone of STATUS_TONES)
    it(`${tone} lit color.hue.${tone} (fond, texte, point) et aucun autre jeton de couleur`, () => {
      expect(colorsRead(pillRule(tone))).toEqual([
        `--ath-color-hue-${tone}-bg`,
        `--ath-color-hue-${tone}-fg`,
        `--ath-color-hue-${tone}-solid`,
      ]);
    });

  it('les douze teintes sont distinctes les unes des autres dans chaque thème et chaque mode', () => {
    for (const theme of ['encre', 'encre-contraste'] as const)
      for (const mode of ['light', 'dark'] as const) {
        const table = resolved[theme][mode]['normal'] as Record<string, string>;
        const backgrounds = STATUS_TONES.map((t) => table[`--ath-color-hue-${t}-bg`]);
        expect(new Set(backgrounds).size, `${theme} ${mode}`).toBe(12);
      }
  });
});

describe('pastilles d’état : cinq états', () => {
  for (const state of SEMANTIC_STATES)
    it(`${state} lit color.state.${state} (fond, texte, point)`, () => {
      expect(colorsRead(pillRule(state))).toEqual([
        `--ath-color-state-${state}-bg`,
        `--ath-color-state-${state}-fg`,
        `--ath-color-state-${state}-solid`,
      ]);
    });
});

describe('pastille, compteur, clé, avatar, puce', () => {
  const outline =
    /outline:\s*var\(--ath-size-border\)\s+solid\s+transparent;\s*outline-offset:\s*calc\(-1 \* var\(--ath-size-border\)\)/;

  it('la pastille, le compteur plein et l’avatar gardent un contour transparent : la forme survit aux couleurs forcées', () => {
    expect(status).toMatch(new RegExp(`\\.ath-pill\\s*\\{[^}]*${outline.source}`));
    expect(status).toMatch(new RegExp(`\\.ath-counter--strong\\s*\\{[^}]*${outline.source}`));
    expect(avatar).toMatch(new RegExp(`\\.ath-avatar\\s*\\{[^}]*${outline.source}`));
  });

  it('le point d’une pastille est redessiné en couleurs forcées', () => {
    const block = status.slice(status.indexOf('@media (forced-colors: active)'));
    expect(block).toMatch(
      /\.ath-pill__dot\s*\{[^}]*forced-color-adjust:\s*none[^}]*background:\s*CanvasText/,
    );
  });

  it('en point, la pastille n’a ni fond ni contour : le point et le libellé suffisent', () => {
    expect(status).toMatch(
      /\.ath-pill--dot\s*\{[^}]*outline:\s*none[^}]*background:\s*transparent/,
    );
  });

  it('les nombres sont en chiffres tabulaires', () => {
    for (const selector of ['.ath-pill__count', '.ath-counter'])
      expect(status).toMatch(
        new RegExp(
          `\\${selector}\\s*\\{[^}]*font-variant-numeric:\\s*var\\(--ath-font-numeric-tabular\\)`,
        ),
      );
  });

  it('la clé est en police à chasse fixe (jeton mono) et ne se coupe pas', () => {
    expect(status).toMatch(/\.ath-key\s*\{[^}]*white-space:\s*nowrap/);
    for (const theme of ['encre', 'encre-contraste'] as const) {
      const table = resolved[theme]['light']['normal'] as Record<string, string>;
      expect(table['--ath-key-text-family'], theme).toMatch(/mono/i);
      expect(table['--ath-key-text-sm-family'], theme).toMatch(/mono/i);
    }
  });

  it('l’avatar prend ses trois tailles dans size.avatar.* : 22, 28 et 34 px', () => {
    const table = resolved['encre']['light']['normal'] as Record<string, string>;
    const names = ['--ath-avatar-size-sm', '--ath-avatar-size', '--ath-avatar-size-lg'] as const;
    expect(names.map((n) => table[n])).toEqual(['22px', '28px', '34px']);
    for (const name of names) expect(avatar, name).toContain(`var(${name})`);
  });

  it('la puce « + Filtre » a une bordure en tirets, la puce active une bordure pleine', () => {
    expect(chip).toMatch(/\.ath-chip--add\s*\{[^}]*border-style:\s*dashed/);
    expect(chip).toMatch(
      /\.ath-chip\s*\{[^}]*border:\s*var\(--ath-size-border\)\s+solid\s+var\(--ath-chip-border\)/,
    );
  });

  it('les boutons d’une puce ont l’anneau de focus tracé à l’intérieur, « + Filtre » à l’extérieur', () => {
    expect(base).toMatch(
      /\.ath-chip__body\[data-focus-visible\],\s*\.ath-chip__remove\[data-focus-visible\](,\s*[^{}]+)?\{[^}]*outline-offset:\s*calc\(-1 \* var\(--ath-focus-width\)\)/,
    );
    expect(base.slice(0, base.indexOf('outline:'))).toContain('.ath-chip--add');
  });
});
