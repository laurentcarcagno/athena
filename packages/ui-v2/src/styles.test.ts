import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved, THEMES, type TokenName } from '@athena/tokens-v2';
import { SEMANTIC_STATES, STATUS_TONES } from './Pill';

/**
 * Le CSS est lu comme du texte : un jeton remplacé par une valeur, un bloc retiré ou une classe oubliée fait échouer un test.
 * lint-v2 (branché sur `pnpm lint`) refuse de son côté toute valeur écrite et tout jeton inconnu.
 */
const SRC = import.meta.dirname;
const read = (name: string) =>
  readFileSync(join(SRC, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const FILES = [
  'base',
  'button',
  'field',
  'choice',
  'tooltip',
  'status',
  'avatar',
  'chip',
  'gauge',
  'toast',
  'marking',
  'popover',
  'menu',
  'tabs',
  'toggle',
  'section-nav',
  'breadcrumbs',
  'modal',
  'drawer',
  'table',
  'card',
  'state',
  'command',
  'date',
  'timer',
  'editor',
  'graph',
  'chart',
  'shell',
  'topbar',
  'bottom-bar',
];
const css = Object.fromEntries(FILES.map((f) => [f, read(`styles/${f}.css`)]));
const allCss = Object.values(css).join('\n');

function* tsx(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) yield* tsx(join(dir, e.name));
    else if (/\.tsx$/.test(e.name) && !/\.test\./.test(e.name)) yield join(dir, e.name);
  }
}

/** Corps du premier bloc `@media (pointer: coarse)`. */
function coarse(text: string): string {
  const start = text.indexOf('@media (pointer: coarse)');
  if (start < 0) return '';
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

describe('feuille de style', () => {
  it('les feuilles sont toutes importées par styles.css, dans l’ordre des dépendances', () => {
    const entry = readFileSync(join(SRC, 'styles.css'), 'utf8');
    const imports = [...entry.matchAll(/@import '\.\/styles\/([a-z-]+)\.css';/g)].map((m) => m[1]);
    expect(imports).toEqual(FILES);
  });

  it('chaque classe ath-* écrite dans un composant existe dans la feuille de style', () => {
    const known = new Set([...allCss.matchAll(/\.(ath-[a-z0-9_-]+)/g)].map((m) => m[1]));
    const missing: string[] = [];
    for (const file of tsx(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/['"`]((?:ath-[a-z0-9_-]+)(?:\s+ath-[a-z0-9_-]+)*)['"`]/g))
        for (const name of m[1]!.split(/\s+/))
          if (!known.has(name)) missing.push(`${file} : ${name}`);
    }
    expect(missing).toEqual([]);
  });

  it('chaque variante de bouton et chaque variante dynamique (ath-btn--*, ath-icon--*) a sa règle', () => {
    for (const v of ['primary', 'secondary', 'ghost', 'danger', 'sm', 'icon'])
      expect(css['button'], v).toContain(`.ath-btn--${v}`);
    for (const v of ['sm', 'lg']) expect(css['base'], v).toContain(`.ath-icon--${v}`);
  });

  it('chaque état de React Aria est stylé par un attribut data-* : survol, pression, inactif, coché, invalide', () => {
    for (const state of ['hovered', 'pressed', 'disabled'])
      expect(css['button'], state).toContain(`[data-${state}]`);
    for (const state of ['selected', 'disabled', 'invalid'])
      expect(css['choice'], state).toContain(`[data-${state}]`);
    for (const state of ['invalid', 'disabled', 'focused'])
      expect(css['field'], state).toContain(`[data-${state}]`);
    expect(css['field']).toContain('[data-selected]');
    expect(css['base']).toContain('[data-focus-visible]');
  });

  it('l’anneau de focus est tracé avec les jetons de focus, sur chaque composant focalisable', () => {
    const focus = css['base']!;
    expect(focus).toMatch(/outline:\s*var\(--ath-focus-width\)\s+solid\s+var\(--ath-focus-color\)/);
    expect(focus).toMatch(/outline-offset:\s*var\(--ath-focus-offset\)/);
    for (const target of [
      '.ath-btn',
      '.ath-input',
      '.ath-choice',
      '.ath-switch',
      '.ath-listbox__option',
    ])
      expect(focus.slice(0, focus.indexOf('outline:')), target).toContain(target);
  });

  it('un composant de la liste ne lit jamais une primitive : toute variable est un jeton sémantique ou de composant', () => {
    expect(allCss).not.toMatch(/--ath-core-/);
  });

  it('toute variable --ath-* lue existe pour chaque thème, mode et densité', () => {
    const used = new Set([...allCss.matchAll(/var\((--ath-[a-z0-9-]+)/g)].map((m) => m[1]!));
    // Les variables locales (`--switch-inset`) n'ont pas le préfixe ; `--trigger-width` vient de React Aria.
    expect(used.size).toBeGreaterThan(80);
    const missing: string[] = [];
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const) {
          const table = resolved[theme][mode][density] as Record<string, string>;
          for (const name of used)
            if (!(name in table)) missing.push(`${theme}/${mode}/${density} ${name}`);
        }
    expect(missing).toEqual([]);
  });

  it('couleurs : rien d’écrit à la main (aucun littéral hors jetons, couleur courante ou transparente)', () => {
    expect(allCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });
});

describe('jetons exemptés du contraste', () => {
  /**
   * `contrast/pairs.json` exempte les jetons d'un contrôle inactif (WCAG 1.4.3, 1.4.6, 1.4.11) : le contrôle ne les mesure pas.
   * Un état actif (lecture seule, survol, erreur, focus) qui les emploierait échapperait donc à toute mesure.
   */
  const pairs = JSON.parse(
    readFileSync(join(SRC, '..', '..', 'tokens-v2', 'contrast', 'pairs.json'), 'utf8'),
  ) as { exempt: { tokens: string[]; reason: string }[] };
  const exempt = pairs.exempt
    .filter((e) => /inactif/i.test(e.reason))
    .flatMap((e) => e.tokens.map((t) => `--ath-${t.replaceAll('.', '-')}`));
  const disabledSelector = /\[data-disabled\]|\[disabled\]|:disabled|\[aria-disabled/;

  it('les jetons d’inactif exemptés sont bien relevés dans pairs.json', () => {
    expect(exempt).toEqual(
      expect.arrayContaining(['--ath-field-border-disabled', '--ath-field-bg-disabled']),
    );
  });

  it('aucun jeton exempté (inactif) ne style un état actif', () => {
    const misused: string[] = [];
    for (const [file, text] of Object.entries(css))
      for (const m of text.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
        const active = m[1]!
          .split(',')
          .map((x) => x.trim())
          .filter((x) => x && !disabledSelector.test(x));
        for (const token of exempt)
          if (active.length > 0 && m[2]!.includes(`var(${token})`))
            misused.push(`${file} : ${active.join(', ')} emploie ${token}`);
      }
    expect(misused).toEqual([]);
  });
});

describe('cibles au doigt (pointeur grossier)', () => {
  const roots: Record<string, string[]> = {
    button: ['.ath-btn'],
    field: ['.ath-input', '.ath-listbox__option'],
    choice: ['.ath-choice', '.ath-switch'],
    chip: ['.ath-chip', '.ath-chip__body', '.ath-chip__remove'],
    menu: ['.ath-menu__item'],
    tabs: ['.ath-tab', '.ath-tabs--sm .ath-tab'],
    'section-nav': ['.ath-section-nav__link'],
    breadcrumbs: ['.ath-breadcrumbs__link', '.ath-breadcrumbs__trigger'],
  };
  for (const [file, selectors] of Object.entries(roots))
    it(`${file}.css impose size.target-min à ${selectors.join(', ')}`, () => {
      const block = coarse(css[file]!);
      expect(block).toContain('--ath-size-target-min');
      for (const selector of selectors)
        expect(block.slice(0, block.indexOf('{')), selector).toContain(selector);
      expect(block).toMatch(/min-block-size:\s*var\(--ath-size-target-min\)/);
    });

  it('la poignée du tiroir a une zone d’appui d’au moins size.target-min au doigt, centrée sur le bord', () => {
    const block = coarse(css['drawer']!);
    expect(block.slice(0, block.indexOf('{'))).toContain('.ath-drawer__handle');
    expect(block).toMatch(/inline-size:\s*var\(--ath-size-target-min\)/);
    expect(block).toMatch(/inset-inline-start:\s*calc\(-0\.5 \* var\(--ath-size-target-min\)\)/);
  });

  it('la valeur de size.target-min est 44 px dans chaque thème, mode et densité', () => {
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const)
          expect(resolved[theme][mode][density]['--ath-size-target-min']).toBe('44px');
  });

  it('une case sans libellé visible garde aussi la largeur minimale au doigt', () => {
    expect(coarse(css['choice']!)).toMatch(
      /\.ath-choice\s*\{[^}]*min-inline-size:\s*var\(--ath-size-target-min\)/,
    );
  });

  it('un bouton carré (icône seule) est aussi large que haut, y compris au doigt', () => {
    expect(css['button']).toMatch(
      /\.ath-btn--icon\s*\{[^}]*inline-size:\s*var\(--ath-button-height\)/,
    );
    expect(coarse(css['button']!)).toMatch(/min-inline-size:\s*var\(--ath-size-target-min\)/);
  });
});

describe('couleurs forcées (forced-colors: active)', () => {
  /** Corps du bloc `@media (forced-colors: active)` d'un fichier. */
  const forced = (text: string): string => {
    const start = text.indexOf('@media (forced-colors: active)');
    if (start < 0) return '';
    const open = text.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < text.length; i++) {
      if (text[i] === '{') depth++;
      if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
    }
    return '';
  };

  it('le point du bouton radio et la pastille de l’interrupteur sont redessinés avec les couleurs du système', () => {
    const block = forced(css['choice']!);
    for (const selector of [
      '.ath-choice[data-selected] .ath-choice__box--radio::after',
      '.ath-switch__thumb',
      '.ath-switch[data-selected] .ath-switch__thumb',
      '.ath-switch__track',
    ])
      expect(block, selector).toContain(selector);
    expect(block).toMatch(/background:\s*CanvasText/);
    expect(block).toMatch(/background:\s*HighlightText/);
    expect(block).toMatch(/forced-color-adjust:\s*none/);
  });

  it('tout élément dessiné en aplat (pseudo-élément, pastille, piste) a sa règle en couleurs forcées', () => {
    // Un fond est remplacé par celui du système : un point ou une pastille peints par `background` ou `background-color` disparaîtraient.
    const painted = /::(after|before)|__thumb|__track|__dot/;
    const filled: string[] = [];
    for (const [file, text] of Object.entries(css)) {
      const withoutForced = text.replace(forced(text), '');
      for (const m of withoutForced.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
        if (!/(^|[\s;])background(-color)?:/.test(m[2]!)) continue;
        for (const selector of m[1]!.split(',').map((x) => x.trim()))
          if (painted.test(selector) && !forced(text).includes(selector))
            filled.push(`${file} : ${selector}`);
      }
    }
    expect(filled).toEqual([]);
  });

  it('le point du bouton radio coché et inactif, et la pastille inactive, passent en GrayText comme l’interrupteur', () => {
    const block = forced(css['choice']!);
    expect(block).toMatch(
      /\.ath-choice\[data-selected\]\[data-disabled\] \.ath-choice__box--radio::after\s*\{[^}]*background:\s*GrayText/,
    );
    expect(block).toMatch(
      /\.ath-switch\[data-disabled\] \.ath-switch__thumb\s*\{[^}]*background:\s*GrayText/,
    );
  });

  it('l’anneau de focus de la piste de l’interrupteur reprend Highlight (forced-color-adjust: none)', () => {
    expect(forced(css['choice']!)).toMatch(
      /\.ath-switch\[data-focus-visible\] \.ath-switch__track\s*\{[^}]*outline-color:\s*Highlight/,
    );
  });

  it('l’onglet actif, la bascule enfoncée, la page courante et l’entrée de menu au focus gardent un repère en couleurs forcées', () => {
    const tabs = forced(css['tabs']!);
    // Le texte de l'onglet actif reprend aussi la couleur du système : sa couleur d'encre disparaîtrait sur le fond noir du mode sombre.
    expect(tabs).toMatch(
      /\.ath-tab\[data-selected\]\s*\{[^}]*border-block-end-color:\s*Highlight[^}]*color:\s*ButtonText/,
    );
    // Au repos, le trait reprendrait la couleur du texte : il est peint comme le fond.
    expect(tabs).toMatch(/\.ath-tab\s*\{[^}]*border-block-end-color:\s*Canvas/);
    expect(forced(css['toggle']!)).toMatch(
      /\.ath-toggle\[data-selected\]:not\(\[data-disabled\]\)\s*\{[^}]*background:\s*Highlight/,
    );
    expect(forced(css['section-nav']!)).toMatch(
      /\.ath-section-nav__link\[data-current\]\s*\{[^}]*background:\s*Highlight[^}]*color:\s*HighlightText/,
    );
    // L'anneau de la page courante est tracé à l'extérieur, en `CanvasText` : `HighlightText` à l'intérieur se confond avec le fond.
    expect(forced(css['section-nav']!)).toMatch(
      /\.ath-section-nav__link\[data-current\]\[data-focus-visible\]\s*\{[^}]*outline-color:\s*CanvasText[^}]*outline-offset:\s*0/,
    );
    // `forced-color-adjust: none` laisse le fond de survol et l'anneau de focus aux couleurs du thème : le système les reprend.
    expect(tabs).toMatch(/\.ath-tab\[data-hovered\]\s*\{[^}]*background:\s*Canvas/);
    expect(tabs).toMatch(/\.ath-tab\[data-focus-visible\]\s*\{[^}]*outline-color:\s*Highlight/);
    expect(forced(css['toggle']!)).toMatch(
      /\.ath-toggle\[data-selected\]\[data-focus-visible\]\s*\{[^}]*outline-color:\s*Highlight/,
    );
    const menu = forced(css['menu']!);
    expect(menu).toMatch(/\.ath-menu__separator\s*\{[^}]*background:\s*CanvasText/);
    expect(menu).toMatch(/\.ath-menu__item\[data-focused\][^{]*\{[^}]*background:\s*Highlight/);
  });
});

describe('onglets : compteur et mention de plugin', () => {
  const rule = (selector: string): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return css['tabs']!.match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  };

  it('le compteur et la mention « plugin » lisent la police du libellé (planche Ticket), le compteur au poids du libellé', () => {
    for (const [selector, group] of [
      ['.ath-tab .ath-counter', 'count-text'],
      ['.ath-tabs--sm .ath-tab .ath-counter', 'count-text-sm'],
      ['.ath-tab__plugin', 'plugin-text'],
      ['.ath-tabs--sm .ath-tab__plugin', 'plugin-text-sm'],
    ] as const)
      for (const part of ['family', 'size', 'weight', 'letter-spacing', 'line-height'])
        expect(rule(selector), `${selector} ${part}`).toContain(`var(--ath-tabs-${group}-${part})`);
  });

  it('« + Vue » prend le ton et la police des onglets au repos, et se renforce au survol (planche Tracker)', () => {
    const add = rule('.ath-tabs__trailing .ath-viewbar__add');
    expect(add).toContain('color: var(--ath-viewbar-add-fg)');
    for (const part of ['family', 'size', 'weight', 'letter-spacing', 'line-height'])
      expect(add, part).toContain(`var(--ath-viewbar-add-text-${part})`);
    expect(css['tabs']).toMatch(
      /\.ath-viewbar__add\[data-pressed\]\s*\{[^}]*color:\s*var\(--ath-viewbar-add-fg-hover\)/,
    );
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        const t = resolved[theme][mode].normal;
        expect(t['--ath-viewbar-add-fg']).toBe(t['--ath-tabs-fg']);
        expect(t['--ath-viewbar-add-text-weight']).toBe(t['--ath-tabs-text-weight']);
      }
  });

  it('ces jetons valent ceux du libellé dans chaque thème, mode et densité', () => {
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const) {
          const t = resolved[theme][mode][density];
          for (const part of ['family', 'size', 'weight', 'letter-spacing', 'line-height']) {
            for (const group of ['count-text', 'plugin-text'])
              expect(t[`--ath-tabs-${group}-${part}` as TokenName]).toBe(
                t[`--ath-tabs-text-${part}` as TokenName],
              );
            for (const group of ['count-text-sm', 'plugin-text-sm'])
              expect(t[`--ath-tabs-${group}-${part}` as TokenName]).toBe(
                t[`--ath-tabs-text-sm-${part}` as TokenName],
              );
          }
        }
  });
});

describe('modale, tiroir et fil d’Ariane', () => {
  const forcedOf = (text: string): string => {
    const start = text.indexOf('@media (forced-colors: active)');
    if (start < 0) return '';
    const open = text.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < text.length; i++) {
      if (text[i] === '{') depth++;
      if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
    }
    return '';
  };

  it('la page est bloquée par un attribut de la racine, que Layer.tsx pose : aucun style n’est écrit en JavaScript', () => {
    expect(css['modal']).toMatch(/:root\[data-ath-scroll-locked\]\s*\{[^}]*overflow:\s*hidden/);
    const layer = readFileSync(join(SRC, 'Layer.tsx'), 'utf8');
    expect(layer).toContain('data-ath-scroll-locked');
    expect(layer).not.toMatch(/\.style\.|style=\{|createElement\(\s*['"]style/);
  });

  it('le voile, le panneau et le tiroir ne lisent que les jetons de leur composant : couche, voile, bordure, durée', () => {
    for (const name of [
      '--ath-dialog-layer',
      '--ath-dialog-scrim',
      '--ath-dialog-border',
      '--ath-dialog-duration',
    ])
      expect(css['modal'], name).toContain(`var(${name})`);
    for (const name of [
      '--ath-drawer-layer',
      '--ath-drawer-scrim',
      '--ath-drawer-border',
      '--ath-drawer-width',
      '--ath-drawer-width-max',
    ])
      expect(css['drawer'], name).toContain(`var(${name})`);
  });

  it('le panneau et le tiroir sont posés sur le même empilement que leur voile : aucune couche à part', () => {
    expect(css['modal']).not.toMatch(/\.ath-modal\s*\{[^}]*z-index/);
    expect(css['drawer']).not.toMatch(/\.ath-drawer\s*\{[^}]*z-index/);
  });

  it('le tiroir fixé suit la hauteur de l’emplacement de la coque, sans bordure propre ni glissement, et vient après `.ath-drawer`', () => {
    const drawer = css['drawer']!;
    const docked = /\.ath-drawer--docked\s*\{([^}]*)\}/.exec(drawer)?.[1] ?? '';
    expect(docked).toContain('border-inline-start: 0');
    expect(docked).toContain('animation: none');
    expect(drawer).toMatch(/\.ath-drawer--docked:focus-visible\s*\{\s*outline:\s*none/);
    expect(drawer.indexOf('.ath-drawer--docked')).toBeGreaterThan(drawer.indexOf('.ath-drawer {'));
    // l'emplacement de la coque porte la bordure et laisse la poignée dépasser du bord
    const slot = /\.ath-shell__drawer\s*\{([^}]*)\}/.exec(css['shell']!)?.[1] ?? '';
    expect(slot).toContain('border-inline-start');
    expect(slot).toContain('fit-content');
    expect(slot).toContain('min(var(--ath-drawer-width), 100%)');
    expect(slot).not.toMatch(/overflow:\s*(auto|hidden)/);
  });

  it('un bouton discret désactivé reste sans fond (un aplat le ferait lire comme sélectionné)', () => {
    const button = css['button']!;
    const generic = button.indexOf('.ath-btn[data-disabled] {');
    const ghost = button.indexOf('.ath-btn--ghost[data-disabled] {');
    expect(ghost).toBeGreaterThan(generic);
    expect(/\.ath-btn--ghost\[data-disabled\]\s*\{([^}]*)\}/.exec(button)?.[1]).toContain(
      'background: var(--ath-button-ghost-bg)',
    );
  });

  it('la largeur du tiroir est bornée par les jetons : `clamp` entre drawer.width et drawer.width-max', () => {
    expect(css['drawer']).toMatch(
      /inline-size:\s*clamp\(\s*var\(--ath-drawer-width\),\s*var\(--drawer-live-width, var\(--ath-drawer-width\)\),\s*var\(--ath-drawer-width-max\)\s*\)/,
    );
  });

  it('la poignée reprend l’anneau de focus du paquet et se redessine en couleurs forcées', () => {
    expect(css['drawer']).toMatch(
      /\.ath-drawer__handle:focus-visible\s*\{[^}]*outline:\s*var\(--ath-focus-width\) solid var\(--ath-focus-color\)/,
    );
    expect(forcedOf(css['drawer']!)).toMatch(
      /\.ath-drawer__grip\s*\{[^}]*background:\s*ButtonText/,
    );
  });

  it('en couleurs forcées, la page courante du fil d’Ariane se lit à sa graisse, et ses liens ont l’anneau de focus du paquet', () => {
    expect(forcedOf(css['breadcrumbs']!)).toMatch(
      /\.ath-breadcrumbs__current\s*\{[^}]*font-weight:/,
    );
    const focus = css['base']!;
    const targets = focus.slice(0, focus.indexOf('outline:'));
    expect(targets).toContain('.ath-breadcrumbs__link');
    expect(targets).toContain('.ath-breadcrumbs__trigger');
  });

  it('le sélecteur de frères du fil d’Ariane fait au moins 24 px au pointeur fin (WCAG 2.5.8) et 44 px au doigt', () => {
    const trigger =
      css['breadcrumbs']!.match(/\n\.ath-breadcrumbs__trigger\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(trigger).toContain('min-block-size: var(--ath-breadcrumb-trigger-min-size)');
    expect(trigger).toContain('min-inline-size: var(--ath-breadcrumb-trigger-min-size)');
    expect(css['breadcrumbs']).toMatch(
      /@media \(pointer: coarse\)[\s\S]*min-block-size:\s*var\(--ath-size-target-min\)/,
    );
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        const t = resolved[theme][mode].normal;
        expect(t['--ath-breadcrumb-trigger-min-size']).toBe('24px');
        expect(t['--ath-size-target-fine']).toBe('24px');
      }
  });

  it('la rangée des onglets porte le filet, et en couleurs forcées seul le trait de l’onglet actif reste', () => {
    expect(css['tabs']).toMatch(/\.ath-tabs__bar\s*\{[^}]*border-block-end:/);
    expect(forcedOf(css['tabs']!)).toMatch(
      /\.ath-tabs__bar\s*\{[^}]*border-block-end-color:\s*Canvas/,
    );
  });
});

describe('deux densités', () => {
  /**
   * La planche Fondations ne fait varier que la ligne de tableau (40 et 32) : les contrôles gardent leurs mesures, les composants
   * de ce lot sont donc identiques dans les deux densités. Ce test le fige : si une densité change la hauteur d'un contrôle, il
   * faut le décider (D-17) et styler les deux cas.
   */
  const controls = [
    '--ath-button-height',
    '--ath-button-height-sm',
    '--ath-field-height',
    '--ath-choice-size',
    '--ath-switch-width',
    '--ath-switch-height',
    '--ath-icon-size',
    '--ath-tooltip-padding-y',
    '--ath-chip-height',
    '--ath-avatar-size',
    '--ath-badge-counter-min-size',
  ] as const;
  for (const theme of THEMES)
    for (const mode of ['light', 'dark'] as const)
      it(`les mesures des contrôles sont les mêmes en densité normale et compacte (${theme}, ${mode})`, () => {
        const normal = resolved[theme][mode]['normal'] as Record<string, string>;
        const compact = resolved[theme][mode]['compact'] as Record<string, string>;
        for (const name of controls) expect(compact[name], name).toBe(normal[name]);
      });

  it('la ligne de tableau, elle, change : 40 px en normale, 32 px en compacte', () => {
    const table = resolved['encre']['light'];
    expect(table['normal']['--ath-size-row']).toBe('40px');
    expect(table['compact']['--ath-size-row']).toBe('32px');
  });
});
