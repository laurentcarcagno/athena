// Tests du générateur sur de petites sources fictives : règles des 3 niveaux, résolution, sortie CSS.
import { describe, expect, it } from 'vitest';
import {
  emitCss,
  emitModule,
  emitTiming,
  resolvedTable,
  timingTable,
} from '../scripts/lib/emit.mjs';
import { compile } from '../scripts/lib/model.mjs';

/** @typedef {import('../scripts/lib/model.mjs').Sources} Sources */

/** Sources minimales valides ; chaque test en dégrade une partie. @returns {Sources} */
function valid() {
  return {
    primitives: [
      {
        file: 'primitives.json',
        tree: {
          core: {
            color: {
              $type: 'color',
              ink: { $value: '#141824' },
              paper: { $value: '#F4F6FA' },
              shade: { $value: '#14182440' },
            },
            size: {
              $type: 'dimension',
              4: { $value: '4px' },
              30: { $value: '30px' },
              0: { $value: '0px' },
            },
            font: {
              size: {
                $type: 'dimension',
                $extensions: { athena: { emit: 'rem' } },
                13: { $value: '13px' },
              },
              family: {
                $type: 'fontFamily',
                sans: { $value: ['Inter', 'JetBrains Mono', 'sans-serif'] },
              },
              weight: { $type: 'fontWeight', 400: { $value: 400 } },
              line: { $type: 'number', normal: { $value: 1.45 } },
              tracking: { $type: 'dimension', none: { $value: '0em' } },
            },
            duration: { $type: 'duration', 0: { $value: '0ms' }, 160: { $value: '160ms' } },
            easing: { $type: 'cubicBezier', standard: { $value: [0.2, 0, 0, 1] } },
          },
        },
      },
    ],
    components: [
      {
        file: 'components.json',
        tree: {
          button: {
            bg: { $type: 'color', $value: '{color.action}' },
            height: { $type: 'dimension', $value: '{size.control}' },
            text: { $type: 'typography', $value: '{text.body}' },
            speed: { $type: 'duration', $value: '{motion.fast}' },
            lift: { $type: 'shadow', $value: '{elevation.raised}' },
          },
        },
      },
    ],
    themes: {
      t: {
        base: {
          size: { $type: 'dimension', control: { $value: '{core.size.30}' } },
          font: { family: { $type: 'fontFamily', sans: { $value: '{core.font.family.sans}' } } },
          text: {
            $type: 'typography',
            body: {
              $value: {
                fontFamily: '{font.family.sans}',
                fontSize: '{core.font.size.13}',
                fontWeight: '{core.font.weight.400}',
                letterSpacing: '{core.font.tracking.none}',
                lineHeight: '{core.font.line.normal}',
              },
            },
          },
          motion: {
            $type: 'duration',
            fast: {
              $value: '{core.duration.160}',
              $extensions: { athena: { reduced: '{core.duration.0}' } },
            },
          },
        },
        modes: {
          light: {
            color: {
              $type: 'color',
              action: { $value: '{core.color.ink}' },
              edge: { $value: '{color.action}' },
            },
            elevation: {
              $type: 'shadow',
              raised: {
                $value: {
                  color: '{core.color.shade}',
                  offsetX: '{core.size.0}',
                  offsetY: '{core.size.4}',
                  blur: '{core.size.30}',
                  spread: '{core.size.0}',
                },
              },
            },
          },
          dark: {
            color: {
              $type: 'color',
              action: { $value: '{core.color.paper}' },
              edge: { $value: '{color.action}' },
            },
            elevation: {
              $type: 'shadow',
              raised: {
                $value: {
                  color: '{core.color.shade}',
                  offsetX: '{core.size.0}',
                  offsetY: '{core.size.4}',
                  blur: '{core.size.30}',
                  spread: '{core.size.0}',
                },
              },
            },
          },
        },
        densities: { normal: {}, compact: {} },
      },
    },
  };
}

/** @param {(s: Sources) => void} change @param {RegExp | string} message */
function rejects(change, message) {
  const sources = valid();
  change(sources);
  expect(() => compile(sources)).toThrow(message);
}

/** Raccourci pour atteindre les sources typées d'un thème de test. @param {Sources} s */
const theme = (s) => /** @type {NonNullable<Sources['themes']['t']>} */ (s.themes['t']);

describe('sources valides', () => {
  it('se compilent', () => {
    expect(() => compile(valid())).not.toThrow();
  });
});

describe('règles des trois niveaux', () => {
  it('refuse une valeur littérale dans un jeton sémantique', () => {
    rejects((s) => {
      /** @type {any} */ (theme(s).base).size.control = { $value: '30px' };
    }, /sémantique est un alias/);
  });

  it('refuse une valeur littérale dans un jeton de composant', () => {
    rejects((s) => {
      /** @type {any} */ (s.components[0]?.tree).button.height = {
        $type: 'dimension',
        $value: '30px',
      };
    }, /de composant est un alias/);
  });

  it('refuse un alias dans une primitive', () => {
    rejects((s) => {
      /** @type {any} */ (s.primitives[0]?.tree).core.color.paper = { $value: '{core.color.ink}' };
    }, /primitive est une valeur littérale/);
  });

  it('refuse qu’un composant lise une primitive', () => {
    rejects((s) => {
      /** @type {any} */ (s.components[0]?.tree).button.bg = {
        $type: 'color',
        $value: '{core.color.ink}',
      };
    }, /ne vise pas un jeton de niveau primitive/);
  });

  it('refuse un alias vers un jeton inexistant', () => {
    rejects((s) => {
      /** @type {any} */ (s.components[0]?.tree).button.bg = {
        $type: 'color',
        $value: '{color.nope}',
      };
    }, /color\.nope, qui n'existe pas/);
  });

  it('refuse un alias de type différent', () => {
    rejects((s) => {
      /** @type {any} */ (s.components[0]?.tree).button.bg = {
        $type: 'color',
        $value: '{size.control}',
      };
    }, /de type dimension, color attendu/);
  });

  it('refuse un cycle d’alias', () => {
    rejects((s) => {
      const colors = /** @type {any} */ (theme(s).modes['light']).color;
      colors.edge = { $value: '{color.loop}' };
      colors.loop = { $value: '{color.edge}' };
      /** @type {any} */ (theme(s).modes['dark']).color.loop = { $value: '{color.edge}' };
    }, /cycle d'alias/);
  });

  it('refuse un jeton défini dans une primitive et dans un composant', () => {
    rejects((s) => {
      /** @type {any} */ (s.components[0]?.tree).core = {
        color: { ink: { $type: 'color', $value: '{color.action}' } },
      };
    }, /défini en primitive et en composant/);
  });

  it('refuse un jeton sans type', () => {
    rejects((s) => {
      /** @type {any} */ (s.components[0]?.tree).orphan = { $value: '{color.action}' };
    }, /type absent ou inconnu/);
  });
});

describe('forme des valeurs et des noms', () => {
  it('refuse une couleur mal formée', () => {
    rejects((s) => {
      /** @type {any} */ (s.primitives[0]?.tree).core.color.ink = { $value: 'rgb(1,2,3)' };
    }, /couleur #RRGGBB/);
  });

  it('refuse une dimension sans unité', () => {
    rejects((s) => {
      /** @type {any} */ (s.primitives[0]?.tree).core.size['4'] = { $value: '4' };
    }, /dimension en px/);
  });

  it('refuse un nom de clé avec majuscule ou point', () => {
    rejects((s) => {
      /** @type {any} */ (s.primitives[0]?.tree).core.color.Ink2 = { $value: '#000000' };
    }, /nom de clé invalide/);
  });

  it('refuse un membre manquant dans un composite', () => {
    rejects((s) => {
      delete (/** @type {any} */ (theme(s).base).text.body.$value.fontWeight);
    }, /membre fontWeight absent/);
  });
});

describe('parité', () => {
  it('refuse un jeton présent dans un mode seulement', () => {
    rejects((s) => {
      /** @type {any} */ (theme(s).modes['dark']).color.extra = { $value: '{core.color.ink}' };
    }, /extra absent du mode light/);
  });

  it('refuse un jeton défini à la fois en base et en mode', () => {
    rejects((s) => {
      /** @type {any} */ (theme(s).base).color = {
        $type: 'color',
        action: { $value: '{core.color.ink}' },
      };
    }, /défini à la fois en base et en mode/);
  });

  it('refuse un thème dont le jeu de jetons diffère', () => {
    rejects((s) => {
      const copy = structuredClone(theme(s));
      /** @type {any} */ (copy.modes['light']).color.only = { $value: '{core.color.ink}' };
      /** @type {any} */ (copy.modes['dark']).color.only = { $value: '{core.color.ink}' };
      s.themes['u'] = copy;
    }, /le jeu de jetons diffère/);
  });

  it('exige les modes light et dark', () => {
    rejects((s) => {
      delete theme(s).modes['dark'];
    }, /les modes attendus/);
  });
});

describe('sortie CSS', () => {
  const css = emitCss(compile(valid()));

  it('sépare statique, modes et densités avec les trois attributs', () => {
    expect(css).toContain('[data-theme="t"] {');
    expect(css).toContain('[data-theme="t"][data-mode="light"] {');
    expect(css).toContain('[data-theme="t"][data-mode="dark"] {');
    expect(css).toContain('[data-theme="t"][data-density="normal"] {');
    expect(css).toContain('[data-theme="t"][data-density="compact"] {');
    expect(css).toContain('color-scheme: dark;');
  });

  it('résout une primitive en littéral et un jeton émis en renvoi var()', () => {
    expect(css).toMatch(
      /\[data-theme="t"\]\[data-mode="light"\] \{[^}]*--ath-color-action: #141824;/,
    );
    expect(css).toMatch(
      /\[data-theme="t"\]\[data-mode="dark"\] \{[^}]*--ath-color-action: #F4F6FA;/,
    );
    expect(css).toContain('--ath-color-edge: var(--ath-color-action);');
    expect(css).toContain('--ath-button-bg: var(--ath-color-action);');
    expect(css).toContain('--ath-button-height: var(--ath-size-control);');
  });

  it('n’émet aucune primitive', () => {
    expect(css).not.toContain('--ath-core-');
  });

  it('convertit les tailles de police en rem et cite les noms de police à espaces', () => {
    expect(css).toContain('--ath-text-body-size: 0.8125rem;');
    expect(css).toContain('--ath-font-family-sans: Inter, "JetBrains Mono", sans-serif;');
  });

  it('développe une typographie en une variable par membre, y compris pour un composant', () => {
    for (const member of ['family', 'size', 'weight', 'letter-spacing', 'line-height']) {
      expect(css).toContain(`--ath-text-body-${member}:`);
      expect(css).toContain(`--ath-button-text-${member}: var(--ath-text-body-${member});`);
    }
  });

  it('compose une ombre en une seule variable', () => {
    expect(css).toContain('--ath-elevation-raised: 0px 4px 30px 0px #14182440;');
    expect(css).toContain('--ath-button-lift: var(--ath-elevation-raised);');
  });

  it('annule les durées sous prefers-reduced-motion', () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\[data-theme="t"\] \{\s*--ath-motion-fast: 0ms;/,
    );
  });
});

describe('module JS et types', () => {
  const model = compile(valid());

  it('donne les valeurs finales de chaque contexte, composants compris', () => {
    const table = resolvedTable(model);
    expect(table['t']?.['light']?.['normal']?.['--ath-button-bg']).toBe('#141824');
    expect(table['t']?.['dark']?.['normal']?.['--ath-button-bg']).toBe('#F4F6FA');
    expect(table['t']?.['dark']?.['compact']?.['--ath-button-text-size']).toBe('0.8125rem');
  });

  it('déclare les thèmes, modes, densités et noms de jetons', () => {
    const { js, dts } = emitModule(model);
    expect(js).toContain('export const THEMES = ["t"]');
    expect(js).toContain('"--ath-button-bg"');
    expect(dts).toContain('export type TokenName =');
    expect(dts).toContain("| '--ath-button-bg'");
    expect(dts).toContain("export type Mode = 'light' | 'dark'");
  });
});

describe('module timing : les temps de lecture lus en JavaScript', () => {
  /** Sources valides où `motion.delay.notice` (6000 ms) et un jeton de composant qui le vise existent. @returns {Sources} */
  function withDelay() {
    const s = valid();
    /** @type {any} */ (theme(s).base).motion.delay = {
      $type: 'duration',
      notice: { $value: '{core.duration.6000}' },
    };
    /** @type {any} */ (s.primitives[0]?.tree).core.duration[6000] = { $value: '6000ms' };
    /** @type {any} */ (s.components[0]?.tree).toast = {
      timeout: { $type: 'duration', $value: '{motion.delay.notice}' },
    };
    return s;
  }

  it('donne chaque délai et chaque alias de composant en millisecondes, sans table `resolved`', () => {
    const { js, dts } = emitTiming(compile(withDelay()));
    expect(js).toContain('"motion.delay.notice":6000');
    expect(js).toContain('"toast.timeout":6000');
    expect(js).not.toContain('resolved');
    expect(dts).toContain("| 'toast.timeout'");
    expect(dts).not.toContain('--ath-');
    expect(js.length).toBeLessThan(1024);
  });

  it('exprime les secondes en millisecondes', () => {
    const s = withDelay();
    /** @type {any} */ (s.primitives[0]?.tree).core.duration[6000] = { $value: '6s' };
    expect(timingTable(compile(s))['toast.timeout']).toBe(6000);
  });

  it('refuse une durée nulle', () => {
    const s = withDelay();
    /** @type {any} */ (s.primitives[0]?.tree).core.duration[6000] = { $value: '0ms' };
    expect(() => timingTable(compile(s))).toThrow(/durée illisible ou nulle/);
  });

  it('refuse un délai qui diffère selon le thème', () => {
    const s = withDelay();
    s.themes['u'] = structuredClone(theme(s));
    /** @type {any} */ (s.primitives[0]?.tree).core.duration[8000] = { $value: '8000ms' };
    /** @type {any} */ (s.themes['u']?.base).motion.delay.notice = {
      $value: '{core.duration.8000}',
    };
    expect(() => timingTable(compile(s))).toThrow(/diffère selon le contexte/);
  });

  it('refuse un délai qui suit le mouvement réduit', () => {
    const s = withDelay();
    /** @type {any} */ (theme(s).base).motion.delay.notice.$extensions = {
      athena: { reduced: '{core.duration.0}' },
    };
    expect(() => timingTable(compile(s))).toThrow(/variante de mouvement réduit/);
  });

  it('refuse des sources sans aucun délai', () => {
    expect(() => timingTable(compile(valid()))).toThrow(/Aucun jeton motion\.delay/);
  });
});
