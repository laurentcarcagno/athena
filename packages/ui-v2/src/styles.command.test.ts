import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved } from '@athena/tokens-v2';
import { SEMANTIC_STATES } from './Pill';

/** Feuille de la palette de commandes, lue comme du texte (comme `styles.card.test.ts`) ; lint-v2 refuse de son côté toute valeur écrite. */
const read = (name: string) =>
  readFileSync(join(import.meta.dirname, 'styles', `${name}.css`), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
const command = read('command');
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

/** Les déclarations de toutes les règles (hors couleurs forcées) dont un des sélecteurs est exactement celui-ci. */
const rule = (selector: string): string => {
  const outside = command.replace(media(command, '(forced-colors: active)'), '');
  const found: string[] = [];
  for (const m of outside.matchAll(/([^{}@]+)\{([^{}]*)\}/g))
    if (
      m[1]!
        .split(',')
        .map((x) => x.trim())
        .includes(selector)
    )
      found.push(m[2]!);
  return found.join(' ');
};

describe('palette de commandes : feuille de style', () => {
  it('l’invite du champ finit par des points de suspension quand la puce de portée lui prend la place', () => {
    const rule = /\.ath-command__input\s*\{([^}]*)\}/.exec(
      command.replace(/\.ath-command__input:focus-visible[^}]*\}/, ''),
    );
    expect(rule?.[1]).toMatch(/text-overflow:\s*ellipsis/);
    expect(rule?.[1]).toMatch(/min-inline-size:\s*0/);
  });

  it('la ligne choisie prend le fond du jeton, et l’anneau de focus ne paraît qu’au clavier', () => {
    expect(rule(".ath-command__item[data-selected='true']")).toContain(
      'background: var(--ath-command-item-bg-selected)',
    );
    const ring = rule(
      ".ath-command:focus-within[data-modality='keyboard'] .ath-command__item[data-selected='true']",
    );
    expect(ring).toMatch(/outline:\s*var\(--ath-focus-width\) solid var\(--ath-focus-color\)/);
    expect(ring).toContain('outline-offset: calc(-1 * var(--ath-focus-width))');
    // Au pointeur, aucun anneau : aucune autre règle n'en trace sur la ligne choisie.
    expect(command.match(/outline:\s*var\(--ath-focus-width\)/g)).toHaveLength(1);
  });

  it('l’anneau de la ligne choisie suit le focus : sans focus dans la palette, il n’y en a pas', () => {
    // `data-modality` vaut `keyboard` par défaut : seule la règle conditionnée à `:focus-within` trace l'anneau (cadre de galerie sans
    // focus, deux palettes dans la page).
    const ringRules = [
      ...command.matchAll(/([^{}@]+)\{([^{}]*outline:\s*var\(--ath-focus-width\)[^{}]*)\}/g),
    ];
    expect(ringRules).toHaveLength(1);
    const selector = ringRules[0]![1]!.trim();
    expect(selector).toContain('.ath-command:focus-within');
    expect(selector).toContain("[data-modality='keyboard']");
  });

  it('le surlignage de la ligne choisie a ses propres jetons, à l’inverse du texte, mesurés contre le fond de la ligne', () => {
    const mark = rule(".ath-command__item[data-selected='true'] .ath-command__mark");
    expect(mark).toContain('background: var(--ath-command-mark-bg-selected)');
    expect(mark).toContain('color: var(--ath-command-mark-fg-selected)');
    // Sans ces jetons, le surlignage (neutral.200) se confondait avec la ligne (neutral.150) en clair.
    const bg = (name: string) => table[`--ath-command-${name}`];
    expect(bg('mark-bg-selected')).not.toBe(bg('item-bg-selected'));
    expect(bg('mark-bg-selected')).not.toBe(bg('mark-bg'));
  });

  it('la puce de type grise garde sa forme sur la ligne choisie : un contour dans la couleur du texte de la ligne', () => {
    expect(rule(".ath-command__item[data-selected='true'] .ath-command__type")).toContain(
      'outline-color: var(--ath-command-item-fg-selected)',
    );
  });

  it('en couleurs forcées, la règle de la puce de type sur la ligne choisie n’est écrite qu’une fois', () => {
    const forced = media(command, '(forced-colors: active)');
    const selector = ".ath-command__item[data-selected='true'] .ath-command__type";
    expect(forced.split(selector).length - 1).toBe(1);
    expect(forced).toMatch(/\.ath-command__type\s*\{[^}]*outline-color:\s*HighlightText/);
  });

  it('le surlignage de la ligne choisie lit la surface inversée, pas un jeton de texte', () => {
    const tokens = readFileSync(
      join(import.meta.dirname, '..', '..', 'tokens-v2', 'tokens', 'components', 'surfaces.json'),
      'utf8',
    );
    const group = JSON.parse(tokens).command as Record<
      string,
      { $value: string; $description?: string }
    >;
    expect(group['mark-bg-selected']?.$value).toBe('{color.inverse.bg}');
    expect(group['mark-fg-selected']?.$value).toBe('{color.inverse.fg}');
    expect(group['mark-bg-selected']?.$description).toBeTruthy();
    expect(group['mark-fg-selected']?.$description).toBeTruthy();
  });

  it('le champ n’est pas encadré par l’anneau de l’application : un seul anneau, sous l’en-tête', () => {
    // `:where(input):focus-visible` d'`apps/web-v2/src/base.css` pèse comme `.ath-command__input` et passe après : la règle le coupe.
    expect(rule('.ath-command__input:focus-visible')).toMatch(/outline:\s*none/);
  });

  it('le champ prend l’anneau de focus sous l’en-tête, sans changer la hauteur de l’en-tête', () => {
    const underline = rule('.ath-command__header:focus-within::after');
    expect(underline).toContain('background: var(--ath-focus-color)');
    expect(underline).toContain('block-size: var(--ath-focus-width)');
    expect(underline).toContain('position: absolute');
  });

  it('l’indice « Ouvrir ↵ » est caché sauf sur la ligne choisie', () => {
    expect(rule('.ath-command__hint')).toContain('display: none');
    expect(rule(".ath-command__item[data-selected='true'] .ath-command__hint")).toContain(
      'display: inline-flex',
    );
  });

  it('chaque état sémantique a sa teinte de texte, et la ligne choisie reprend la couleur de la ligne', () => {
    for (const state of SEMANTIC_STATES)
      expect(rule(`.ath-command__meta[data-state='${state}']`), state).toContain(
        `color: var(--ath-color-state-${state}-fg)`,
      );
    expect(rule(".ath-command__item[data-selected='true'] .ath-command__meta")).toContain(
      'color: var(--ath-command-item-fg-selected)',
    );
  });

  it('un libellé long passe à la ligne : il n’est jamais coupé par des points de suspension', () => {
    expect(rule('.ath-command__label')).toContain('overflow-wrap: anywhere');
    // seule l'invite du champ (une ligne, une seule) finit par des points de suspension : jamais un libellé de ligne
    expect(rule('.ath-command__label')).not.toContain('ellipsis');
    expect(command.match(/text-overflow:\s*ellipsis/g)).toHaveLength(1);
  });

  it('la liste a une hauteur maximale en jeton et défile, l’en-tête et la légende restent en place', () => {
    const list = rule('.ath-command__list');
    expect(list).toContain('max-block-size: var(--ath-command-list-max-height)');
    expect(list).toContain('overflow-y: auto');
    expect(rule('.ath-command__header')).toContain('flex: none');
    expect(rule('.ath-command__footer')).toContain('flex: none');
    expect(table['--ath-command-list-max-height']).toBe('520px');
  });

  it('le champ fait 16 px : iOS ne zoome pas à la saisie', () => {
    expect(table['--ath-command-input-text-size']).toBe('1rem');
    expect(rule('.ath-command__input')).toContain('font-size: var(--ath-command-input-text-size)');
  });

  it('la puce de type lit la teinte de `.ath-pill--<teinte>` et garde un contour pour les couleurs forcées', () => {
    const type = rule('.ath-command__type');
    expect(type).toContain('background: var(--pill-bg)');
    expect(type).toContain('color: var(--pill-fg)');
    expect(type).toContain('outline: var(--ath-size-border) solid transparent');
  });

  describe('au doigt (pointeur grossier)', () => {
    const block = media(command, '(pointer: coarse)');

    it('les lignes font au moins size.target-min', () => {
      expect(block.slice(0, block.indexOf('{'))).toContain('.ath-command__item');
      expect(block).toMatch(/min-block-size:\s*var\(--ath-size-target-min\)/);
    });

    it('l’indice « ↵ » et la légende du clavier disparaissent', () => {
      expect(block).toMatch(/\.ath-command__hint,\s*\.ath-command__footer\s*\{\s*display:\s*none/);
    });
  });

  describe('couleurs forcées (forced-colors: active)', () => {
    const block = media(command, '(forced-colors: active)');

    it('la ligne choisie prend les couleurs d’un élément choisi du système, et ses textes les suivent', () => {
      expect(block).toMatch(
        /\.ath-command__item\[data-selected='true'\]\s*\{[^}]*background:\s*Highlight;[^}]*color:\s*HighlightText;[^}]*forced-color-adjust:\s*none/,
      );
      for (const part of ['key', 'meta', 'chord', 'hint', 'icon'])
        expect(block, part).toContain(
          `.ath-command__item[data-selected='true'] .ath-command__${part}`,
        );
    });

    it('le surlignage est souligné : le fond seul ne dit rien', () => {
      expect(block).toMatch(/\.ath-command__mark\s*\{[^}]*text-decoration:\s*underline/);
    });

    it('le soulignement de focus du champ est peint avec Highlight', () => {
      expect(block).toMatch(
        /\.ath-command__header:focus-within::after\s*\{[^}]*background:\s*Highlight;[^}]*forced-color-adjust:\s*none/,
      );
    });
  });
});
