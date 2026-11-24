import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved, THEMES } from '@athena/tokens-v2';
import { FORCED_SLOTS } from './measure';
import { SEMANTIC_STATES, STATUS_TONES } from './Pill';

/** Feuilles des mesures, du toast, du bandeau de marquage et de la puce, lues comme du texte (comme `styles.test.ts`). */
const read = (name: string) =>
  readFileSync(join(import.meta.dirname, 'styles', `${name}.css`), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
const gauge = read('gauge');
const toast = read('toast');
const marking = read('marking');
const chip = read('chip');

/** Corps du bloc d'un at-règle (`@media (forced-colors: active)`). */
function block(text: string, header: string): string {
  const start = text.indexOf(header);
  if (start < 0) return '';
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

/** Corps de la règle dont le sélecteur est exactement `selector`. */
function rule(text: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

describe('teintes des mesures', () => {
  for (const state of SEMANTIC_STATES)
    it(`${state} lit color.state.${state}.solid, la couleur déjà mesurée sur la surface et la piste`, () => {
      expect(rule(gauge, `.ath-tone--${state}`)).toContain(
        `--tone: var(--ath-color-state-${state}-solid)`,
      );
    });

  for (const hue of STATUS_TONES)
    it(`la teinte de statut ${hue} lit color.hue.${hue}.solid`, () => {
      expect(rule(gauge, `.ath-tone--${hue}`)).toContain(
        `--tone: var(--ath-color-hue-${hue}-solid)`,
      );
    });

  it('neutre lit progress.fill-neutral', () => {
    expect(rule(gauge, '.ath-tone--neutral')).toContain('var(--ath-progress-fill-neutral)');
  });

  it('le plein, le fil, la part et le carré de légende lisent la propriété de teinte, jamais une couleur directe', () => {
    for (const selector of [
      '.ath-gauge__fill',
      '.ath-ring__fill',
      '.ath-stack__part',
      '.ath-legend__swatch',
    ])
      expect(rule(gauge, selector), selector).toMatch(/(background|stroke):\s*var\(--tone\)/);
  });

  it('les cinq états et le neutre sont distincts entre eux dans chaque thème et chaque mode', () => {
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        const table = resolved[theme][mode]['normal'] as Record<string, string>;
        const fills = [
          ...SEMANTIC_STATES.map((s) => table[`--ath-color-state-${s}-solid`]),
          table['--ath-progress-fill-neutral'],
        ];
        expect(new Set(fills).size, `${theme} ${mode}`).toBe(6);
      }
  });
});

describe('géométrie des mesures', () => {
  it('la barre empilée sépare ses parts par l’intervalle de surface (progress.segment-gap) et pèse au prorata', () => {
    expect(rule(gauge, '.ath-stack__bar')).toContain('gap: var(--ath-progress-segment-gap)');
    expect(rule(gauge, '.ath-stack__part')).toContain('flex-grow: var(--stack-share)');
  });

  it('l’anneau prend sa taille et son trait aux jetons ring.*, et part du haut', () => {
    expect(rule(gauge, '.ath-ring')).toContain('var(--ath-ring-size)');
    expect(rule(gauge, '.ath-ring__fill')).toContain('rotate(-90deg)');
    expect(gauge).toContain('stroke-width: var(--ath-ring-stroke)');
  });

  it('les jetons de l’anneau valent 104 px de côté et 10 px de trait, dans chaque thème et chaque mode', () => {
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        const table = resolved[theme][mode]['normal'] as Record<string, string>;
        expect(table['--ath-ring-size'], theme).toBe('104px');
        expect(table['--ath-ring-stroke'], theme).toBe('10px');
      }
  });

  it('les trois épaisseurs de jauge valent 4, 6 et 10 px', () => {
    const table = resolved['encre']['light']['normal'] as Record<string, string>;
    expect([
      table['--ath-progress-height-sm'],
      table['--ath-progress-height'],
      table['--ath-progress-height-lg'],
    ]).toEqual(['4px', '6px', '10px']);
  });

  it('la valeur écrite est en chiffres tabulaires', () => {
    expect(rule(gauge, '.ath-gauge__value')).toContain('--ath-font-numeric-tabular');
    expect(rule(gauge, '.ath-ring__value')).toContain('--ath-font-numeric-tabular');
  });
});

describe('couleurs forcées des mesures', () => {
  const forced = block(gauge, '@media (forced-colors: active)');

  it('la piste, le plein, le fil, la part et la légende ont leur règle', () => {
    for (const selector of [
      '.ath-gauge__track',
      '.ath-gauge__fill',
      '.ath-ring__track',
      '.ath-ring__fill',
      '.ath-stack__part',
      '.ath-legend__swatch',
    ])
      expect(forced, selector).toContain(selector);
    expect(forced).toMatch(/forced-color-adjust:\s*none/);
  });

  it('les rangs de la barre empilée prennent autant de couleurs du système différentes, part et légende identiques', () => {
    const colorOf = (selector: string, slot: number) =>
      forced.match(
        new RegExp(String.raw`${selector}\[data-slot='${slot}'\][^{]*\{[^}]*background:\s*(\w+)`),
      )?.[1];
    const ranks = Array.from({ length: FORCED_SLOTS }, (_, i) => i + 1);
    const parts = ranks.map((slot) => colorOf(String.raw`\.ath-stack__part`, slot));
    const swatches = ranks.map((slot) => colorOf(String.raw`\.ath-legend__swatch`, slot));
    expect(parts.every(Boolean)).toBe(true);
    expect(new Set(parts).size).toBe(FORCED_SLOTS);
    // Seules les couleurs que tout thème de contraste donne à la page : `Mark` se confond avec `LinkText` ou avec le fond.
    for (const color of parts)
      expect(['Highlight', 'LinkText', 'GrayText', 'CanvasText']).toContain(color);
    expect(swatches).toEqual(parts);
  });
});

describe('rangs de la barre empilée en couleurs forcées', () => {
  const forced = block(gauge, '@media (forced-colors: active)');

  it('l’intervalle entre les parts subsiste : la barre ne reçoit ni fond ni autre intervalle, et il mesure plus de 0 dans chaque contexte', () => {
    // Les parts ne se distinguent de leurs voisines que par leur couleur du système et cet intervalle, où l'on voit la page (Canvas).
    expect(rule(gauge, '.ath-stack__bar')).not.toMatch(/background/);
    expect(rule(gauge, '.ath-stack__bar')).toContain('gap: var(--ath-progress-segment-gap)');
    expect(forced).not.toMatch(/\.ath-stack__bar[^{]*\{/);
    expect(forced).not.toMatch(/(?:^|[\s;{])gap\s*:/);
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const) {
          const gap = resolved[theme][mode][density]['--ath-progress-segment-gap'];
          expect(parseFloat(gap), `${theme} ${mode} ${density}`).toBeGreaterThan(0);
        }
  });

  it('la feuille écrit autant de rangs que `FORCED_SLOTS`, ni plus ni moins', () => {
    const slots = new Set(
      [...forced.matchAll(/\.ath-stack__part\[data-slot='(\d+)'\]/g)].map((m) => Number(m[1])),
    );
    expect([...slots].sort()).toEqual(Array.from({ length: FORCED_SLOTS }, (_, i) => i + 1));
  });

  it('une part sans rang (jamais produite par le composant) retombe sur une couleur du système, pas sur sa teinte', () => {
    expect(forced).toMatch(
      /\.ath-stack__part,\s*\.ath-legend__swatch\s*\{[^}]*background:\s*GrayText/,
    );
  });
});

describe('toast', () => {
  it('lit les jetons toast.* : surface inversée, rayon, marges, texte, action, couche', () => {
    for (const name of [
      '--ath-toast-bg',
      '--ath-toast-fg',
      '--ath-toast-radius',
      '--ath-toast-padding-x',
      '--ath-toast-padding-y',
      '--ath-toast-gap',
      '--ath-toast-action-bg',
      '--ath-toast-action-fg',
      '--ath-toast-layer',
      '--ath-toast-focus',
      '--ath-toast-max-width',
    ])
      expect(toast, name).toContain(`var(${name})`);
  });

  it('la région ne bloque pas la page : seul le toast reçoit le pointeur', () => {
    expect(rule(toast, '.ath-toast-region')).toContain('pointer-events: none');
    expect(rule(toast, '.ath-toast')).toContain('pointer-events: auto');
  });

  it('aucune animation : la région vive annonce, le mouvement n’est pas nécessaire', () => {
    expect(toast).not.toMatch(/animation|transition/);
  });

  it('l’action et la fermeture atteignent 44 px au pointeur grossier, et ont une marque de survol non colorée', () => {
    const coarse = block(toast, '@media (pointer: coarse)');
    expect(coarse).toContain('.ath-toast__action');
    expect(coarse).toContain('.ath-toast__close');
    expect(coarse).toMatch(/min-block-size:\s*var\(--ath-size-target-min\)/);
    expect(toast).toMatch(/\[data-hovered\][^{]*\{[^}]*text-decoration:\s*underline/);
  });

  it('le focus du toast et de ses boutons se trace avec l’anneau inversé (toast.focus)', () => {
    expect(rule(toast, '.ath-toast[data-focus-visible]')).toContain('var(--ath-toast-focus)');
    expect(toast).toMatch(
      /\.ath-toast__action\[data-focus-visible\][^{]*\{[^}]*var\(--ath-toast-focus\)/,
    );
  });

  it('en couleurs forcées, un contour délimite le toast', () => {
    expect(block(toast, '@media (forced-colors: active)')).toContain('CanvasText');
  });
});

describe('bandeau de marquage', () => {
  it('lit les jetons marking-banner.* (hauteur, fond, texte, interlettrage du marquage)', () => {
    for (const name of [
      '--ath-marking-banner-height',
      '--ath-marking-banner-bg',
      '--ath-marking-banner-fg',
      '--ath-marking-banner-text-letter-spacing',
      '--ath-marking-banner-detail-text-size',
    ])
      expect(marking, name).toContain(`var(${name})`);
  });

  it('garde ses couleurs à l’impression, et la casse du marquage vient du jeton des étiquettes', () => {
    expect(rule(marking, '.ath-marking')).toContain('print-color-adjust: exact');
    expect(rule(marking, '.ath-marking__text')).toContain(
      'text-transform: var(--ath-font-transform-label)',
    );
    expect(rule(marking, '.ath-marking__detail')).not.toContain('text-transform');
  });

  it('le rouge est le même dans les deux modes, et le texte blanc', () => {
    for (const theme of THEMES) {
      const light = resolved[theme]['light']['normal'] as Record<string, string>;
      const dark = resolved[theme]['dark']['normal'] as Record<string, string>;
      expect(light['--ath-marking-banner-bg'], theme).toBe(dark['--ath-marking-banner-bg']);
      expect(light['--ath-marking-banner-fg'], theme).toBe(dark['--ath-marking-banner-fg']);
    }
  });

  it('en couleurs forcées, des filets remplacent le fond', () => {
    expect(block(marking, '@media (forced-colors: active)')).toContain('border-block');
  });
});

describe('puce de filtre : rayons', () => {
  it('chaque bouton n’arrondit que son côté extérieur, les deux se touchent à angle droit', () => {
    expect(rule(chip, '.ath-chip__body')).toMatch(/border-start-start-radius/);
    expect(rule(chip, '.ath-chip__body')).toMatch(/border-end-start-radius/);
    expect(rule(chip, '.ath-chip__body')).not.toMatch(/border-(start|end)-end-radius/);
    expect(rule(chip, '.ath-chip__remove')).toMatch(/border-start-end-radius/);
    expect(rule(chip, '.ath-chip__remove')).toMatch(/border-end-end-radius/);
    expect(rule(chip, '.ath-chip__remove')).not.toMatch(/border-(start|end)-start-radius/);
    expect(chip).toMatch(/border-radius:\s*0/);
  });
});
