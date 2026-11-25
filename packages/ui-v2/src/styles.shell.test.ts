import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved } from '@athena/tokens-v2';

/** Feuille de la coque et du rail, lue comme du texte (comme `styles.test.ts`) ; lint-v2 refuse de son côté toute valeur écrite. */
const shell = readFileSync(join(import.meta.dirname, 'styles', 'shell.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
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

/** Déclarations de la première règle dont le sélecteur est exactement `selector`. */
function rule(text: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()[\]|\\]/g, '\\$&');
  return new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(text)?.[1] ?? '';
}

describe('feuille de la coque', () => {
  it('la colonne du rail est celle du jeton, dépliée puis repliée', () => {
    expect(rule(shell, '.ath-shell')).toContain('--shell-rail: var(--ath-rail-width)');
    expect(rule(shell, ".ath-shell[data-rail='collapsed']")).toContain(
      '--shell-rail: var(--ath-rail-width-collapsed)',
    );
    expect(table['--ath-rail-width']).toBe('232px');
    expect(table['--ath-rail-width-collapsed']).toBe('56px');
  });

  it('le rail passe en superposition à breakpoint.rail-overlay : plus de colonne, bouton de menu visible', () => {
    const overlay = table['--ath-breakpoint-rail-overlay'];
    expect(overlay).toBe('1024px');
    const body = media(shell, `(max-width: ${overlay})`);
    expect(body).toMatch(/\.ath-shell\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(body).toMatch(/\.ath-shell__rail\s*\{[^}]*display:\s*none/);
    expect(body).toMatch(/\.ath-shell__menu\s*\{[^}]*display:\s*inline-flex/);
    expect(rule(shell, '.ath-shell__menu')).toContain('display: none');
  });

  it('seule la zone de la page défile : la coque tient la hauteur de la fenêtre', () => {
    expect(rule(shell, '.ath-shell')).toContain('block-size: 100dvh');
    expect(rule(shell, '.ath-shell__main')).toContain('overflow: auto');
  });

  it('le bandeau de marquage couvre toute la largeur, au-dessus du rail', () => {
    expect(rule(shell, '.ath-shell__marking')).toMatch(/grid-column:\s*1 \/ -1/);
    expect(rule(shell, '.ath-shell__marking')).toMatch(/grid-row:\s*1/);
    expect(rule(shell, '.ath-shell__rail')).toMatch(/grid-row:\s*2/);
  });

  it('lit les jetons du rail, de la barre, de la page et du tiroir', () => {
    for (const name of [
      '--ath-rail-bg',
      '--ath-rail-border',
      '--ath-rail-item-fg',
      '--ath-rail-item-fg-active',
      '--ath-rail-item-bg-hover',
      '--ath-rail-item-bg-active',
      '--ath-rail-item-text-active-weight',
      '--ath-rail-muted-fg',
      '--ath-rail-scrim',
      '--ath-rail-overlay-layer',
      '--ath-rail-icon-button',
      '--ath-topbar-height',
      '--ath-topbar-bg',
      '--ath-topbar-border',
      '--ath-page-bg',
      '--ath-page-padding-x',
      '--ath-page-padding-y',
      '--ath-page-gap',
      '--ath-drawer-width',
      '--ath-drawer-bg',
    ])
      expect(shell, name).toContain(`var(${name})`);
  });

  it('la page courante se voit à son fond et à sa graisse, pas à la teinte seule', () => {
    const current = rule(shell, '.ath-rail__link[data-current]');
    expect(current).toContain('background: var(--ath-rail-item-bg-active)');
    expect(current).toContain('font-weight: var(--ath-rail-item-text-active-weight)');
  });

  it('replié : les libellés sont masqués visuellement et les liens gardent la taille du bouton d’icône', () => {
    const hidden = shell.slice(shell.indexOf('.ath-rail--collapsed .ath-rail__brand-text'));
    expect(hidden).toContain('.ath-rail--collapsed .ath-rail__label');
    expect(hidden).toContain('clip-path: inset(50%)');
    const link = rule(shell, '.ath-rail--collapsed .ath-rail__link');
    expect(link).toContain('inline-size: var(--ath-rail-icon-button)');
    expect(link).toContain('block-size: var(--ath-rail-icon-button)');
  });

  it('au doigt, chaque entrée et le bouton de repli atteignent 44 px, replié compris', () => {
    const coarse = media(shell, '(pointer: coarse)');
    expect(coarse).toContain('min-block-size: var(--ath-size-target-min)');
    expect(coarse).toMatch(
      /\.ath-rail--collapsed \.ath-rail__link\s*\{[^}]*inline-size:\s*var\(--ath-size-target-min\)/,
    );
  });

  it('couleurs forcées : la page courante prend le fond de sélection du système, avec un anneau lisible', () => {
    const forced = media(shell, '(forced-colors: active)');
    expect(forced).toMatch(/\.ath-rail__link\[data-current\]\s*\{[^}]*background:\s*Highlight/);
    expect(forced).toMatch(/data-focus-visible\]\s*\{[^}]*outline-color:\s*CanvasText/);
  });

  it('la clé d’une entrée est en police à chasse fixe, lue sur les jetons de clé du rail', () => {
    const key = rule(shell, '.ath-rail__key');
    for (const part of ['family', 'size', 'weight', 'letter-spacing', 'line-height'])
      expect(key).toContain(`var(--ath-rail-key-text-${part})`);
    expect(table['--ath-rail-key-text-family']).toBe(table['--ath-text-mono-family']);
    expect(shell).toContain('var(--ath-rail-key-gap)');
  });

  it('le lien d’évitement n’est visible qu’au focus clavier', () => {
    expect(shell).toContain('.ath-skip-link:not(:focus)');
    expect(shell).toContain('.ath-skip-link:focus-visible');
  });
});

describe('feuille de la coque, petits écrans', () => {
  const narrow = table['--ath-breakpoint-narrow'];
  const topbar = readFileSync(join(import.meta.dirname, 'styles', 'topbar.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const bottom = readFileSync(
    join(import.meta.dirname, 'styles', 'bottom-bar.css'),
    'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '');

  it('la barre basse et la rangée du sélecteur n’apparaissent que sous breakpoint.narrow', () => {
    expect(narrow).toBe('820px');
    expect(rule(shell, '.ath-shell__bottom')).toContain('display: none');
    expect(rule(shell, '.ath-shell__section')).toContain('display: none');
    const body = media(shell, `(max-width: ${narrow})`);
    expect(body).toMatch(/\.ath-shell__bottom,\s*\.ath-shell__section\s*\{[^}]*display:\s*block/);
  });

  it('la barre basse prend la troisième rangée de la grille, sur toute la largeur', () => {
    expect(rule(shell, '.ath-shell__bottom')).toMatch(/grid-column:\s*1 \/ -1/);
    expect(rule(shell, '.ath-shell__bottom')).toMatch(/grid-row:\s*3/);
    expect(media(shell, `(max-width: ${narrow})`)).toMatch(
      /\.ath-shell\[data-bottom-bar\]\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, 1fr\) auto/,
    );
  });

  it('avec la barre basse, le bouton de menu et le champ de la barre haute disparaissent (ils feraient doublon)', () => {
    expect(media(shell, `(max-width: ${narrow})`)).toMatch(
      /\.ath-shell\[data-bottom-bar\] \.ath-shell__menu\s*\{[^}]*display:\s*none/,
    );
    expect(media(topbar, `(max-width: ${narrow})`)).toMatch(
      /\.ath-shell\[data-bottom-bar\] \.ath-search\s*\{[^}]*display:\s*none/,
    );
  });

  it('les toasts se posent au-dessus de la barre basse, de la hauteur de son jeton', () => {
    expect(media(shell, `(max-width: ${narrow})`)).toMatch(
      /\.ath-toast-region\s*\{[^}]*calc\(var\(--ath-toast-region-inset\) \+ var\(--ath-bottom-bar-height\)\)/,
    );
    expect(table['--ath-bottom-bar-height']).toBe('56px');
  });

  it('chaque entrée de la barre basse atteint 44 px au doigt, et la page courante a un repère en plus de la teinte', () => {
    expect(table['--ath-size-target-min']).toBe('44px');
    expect(rule(bottom, '.ath-bottom-bar__item')).toContain(
      'min-block-size: var(--ath-size-target-min)',
    );
    const current = rule(bottom, ".ath-bottom-bar__item[aria-current='page']");
    expect(current).toContain('border-block-start-color: var(--ath-bottom-bar-indicator)');
    expect(current).toContain('var(--ath-bottom-bar-item-text-active-weight)');
  });

  it('couleurs forcées : la page courante prend le fond de sélection du système', () => {
    expect(media(bottom, '(forced-colors: active)')).toMatch(
      /aria-current='page'\]\s*\{[^}]*background:\s*Highlight/,
    );
  });
});
