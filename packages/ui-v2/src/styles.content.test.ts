import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved, THEMES } from '@athena/tokens-v2';

/** Feuilles du contenu Markdown, de l'éditeur et du mini-graphe de liens, lues comme du texte (comme `styles.datetime.test.ts`). */
const read = (name: string) =>
  readFileSync(join(import.meta.dirname, 'styles', `${name}.css`), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
const editor = read('editor');
const graph = read('graph');

function rule(text: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

/** Le contenu d'un bloc `@media (…) { … }` : accolades équilibrées. */
function media(text: string, query: string): string {
  const start = text.indexOf(`@media (${query})`);
  if (start < 0) return '';
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

describe('feuilles : jetons seulement', () => {
  it('chaque variable lue existe dans chaque thème, mode et densité', () => {
    const names = new Set<string>();
    for (const sheet of [editor, graph])
      for (const [, name] of sheet.matchAll(/var\((--ath-[a-z0-9-]+)/g)) names.add(name as string);
    expect(names.size).toBeGreaterThan(60);
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const) {
          const table = resolved[theme][mode][density] as Record<string, string>;
          for (const name of names)
            expect(name in table, `${theme}/${mode}/${density} : ${name}`).toBe(true);
        }
  });

  it('aucune couleur, taille ni durée écrite en dur', () => {
    for (const sheet of [editor, graph]) {
      expect(sheet).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
      expect(sheet).not.toMatch(/:\s*-?\d*\.?\d+(px|rem|em|ms|s)\b/);
      expect(sheet).not.toMatch(/gradient|backdrop-filter|box-shadow:\s*(?!var\()\S/);
    }
  });
});

describe('contenu Markdown', () => {
  it('un lien est souligné : le soulignement est le signal, pas la teinte', () => {
    expect(rule(editor, '.ath-prose__link')).toContain('text-decoration: underline');
  });

  it('le gras et les titres prennent le texte fort', () => {
    expect(rule(editor, '.ath-prose strong')).toContain('color: var(--ath-prose-fg-strong)');
    expect(rule(editor, '.ath-prose__heading')).toContain('color: var(--ath-prose-fg-strong)');
  });

  it('une clé de ticket et le code gardent la chasse fixe', () => {
    expect(rule(editor, '.ath-prose__code')).toContain(
      'font-family: var(--ath-prose-code-text-family)',
    );
    expect(rule(editor, '.ath-prose__pre')).toContain('white-space: pre-wrap');
  });

  it('la citation a une barre dont l’épaisseur et la couleur sont des jetons', () => {
    const quote = rule(editor, '.ath-prose__quote');
    expect(quote).toContain('var(--ath-prose-quote-width)');
    expect(quote).toContain('var(--ath-prose-quote-border)');
  });

  it('une mention garde un contour en couleurs forcées (le fond disparaît)', () => {
    expect(rule(media(editor, 'forced-colors: active'), '.ath-prose__mention')).toContain(
      'outline',
    );
  });
});

describe('éditeur', () => {
  it('l’anneau de focus de la zone est tracé dedans, avec les jetons de focus', () => {
    const focus = rule(editor, '.ath-editor__input[data-focus-visible]');
    expect(focus).toMatch(/outline:\s*var\(--ath-focus-width\)\s+solid\s+var\(--ath-focus-color\)/);
    expect(focus).toContain('outline-offset: calc(-1 * var(--ath-focus-width))');
  });

  it('la liste de suggestions passe au-dessus de la zone par `data-placement="top"`, avec le même décalage en jeton', () => {
    const top = rule(editor, ".ath-editor__list[data-placement='top']");
    expect(top).toContain('inset-block-start: auto');
    expect(top).toContain('inset-block-end: calc(100% + var(--ath-editor-list-offset))');
  });

  it('une zone masquée par `hidden` ne reprend pas un `display` qui annulerait l’attribut', () => {
    expect(rule(editor, '.ath-editor__input[hidden]')).toContain('display: none');
  });

  it('l’option active porte le fond ET l’anneau de focus (le fond seul ne passe pas 3:1)', () => {
    const active = rule(editor, ".ath-editor__option[aria-selected='true']");
    expect(active).toContain('background: var(--ath-listbox-option-bg-selected)');
    expect(active).toMatch(
      /outline:\s*var\(--ath-focus-width\)\s+solid\s+var\(--ath-focus-color\)/,
    );
  });

  it('la liste se pose sous la zone et au-dessus de la page, avec les jetons de liste', () => {
    const list = rule(editor, '.ath-editor__list');
    expect(list).toContain('position: absolute');
    expect(list).toContain('z-index: var(--ath-listbox-layer)');
    expect(list).toContain('max-block-size: var(--ath-editor-list-max-height)');
    expect(list).toContain('background: var(--ath-listbox-bg)');
  });

  it('une erreur et l’inactivité changent la bordure du cadre', () => {
    expect(rule(editor, '.ath-field[data-invalid] .ath-editor')).toContain(
      'border-color: var(--ath-editor-border-invalid)',
    );
    expect(rule(editor, '.ath-field[data-disabled] .ath-editor')).toContain(
      'border-color: var(--ath-editor-border-disabled)',
    );
  });

  it('au doigt, une suggestion fait 44 px ; en couleurs forcées, l’option active est en Highlight', () => {
    expect(rule(media(editor, 'pointer: coarse'), '.ath-editor__option')).toContain(
      'min-block-size: var(--ath-size-target-min)',
    );
    const forced = rule(
      media(editor, 'forced-colors: active'),
      ".ath-editor__option[aria-selected='true']",
    );
    expect(forced).toContain('background: Highlight');
    expect(forced).toContain('color: HighlightText');
  });
});

describe('mini-graphe', () => {
  it('les groupes passent l’un sous l’autre quand trois nœuds ne tiennent pas : retour à la ligne et base minimale en jeton', () => {
    expect(rule(graph, '.ath-graph')).toContain('flex-wrap: wrap');
    expect(rule(graph, '.ath-graph__side,\n.ath-graph__core')).toContain(
      'flex: 1 1 var(--ath-graph-node-min-width)',
    );
  });

  it('le SVG des liaisons est sous les nœuds, sans prendre le pointeur', () => {
    const svg = rule(graph, '.ath-graph__edges');
    expect(svg).toContain('position: absolute');
    expect(svg).toContain('pointer-events: none');
  });

  it('une liaison suspecte est en tirets : la teinte n’est pas seule', () => {
    const suspect = rule(graph, '.ath-graph__edge--suspect');
    expect(suspect).toContain(
      'stroke-dasharray: var(--ath-graph-edge-dash) var(--ath-graph-edge-dash-gap)',
    );
    expect(suspect).toContain('stroke: var(--ath-graph-edge-suspect-stroke)');
  });

  it('un nœud suspect a un cadre en pointillés ; le ticket central un cadre plus épais', () => {
    expect(rule(graph, '.ath-graph__node--suspect')).toContain('border-style: dashed');
    expect(rule(graph, '.ath-graph__node--center')).toContain(
      'border: var(--ath-size-marker) solid var(--ath-graph-center-border)',
    );
  });

  it('le nœud lien a un survol et un anneau de focus', () => {
    expect(rule(graph, 'a.ath-graph__node[data-hovered]')).toContain(
      'background: var(--ath-graph-node-bg-hover)',
    );
    expect(rule(graph, 'a.ath-graph__node[data-focus-visible]')).toMatch(
      /outline:\s*var\(--ath-focus-width\)\s+solid\s+var\(--ath-focus-color\)/,
    );
  });

  it('en couleurs forcées, les liaisons et les flèches prennent la couleur du texte', () => {
    const forced = media(graph, 'forced-colors: active');
    expect(rule(forced, '.ath-graph__edge')).toContain('stroke: CanvasText');
    expect(rule(forced, '.ath-graph__arrow')).toContain('fill: CanvasText');
  });
});
