import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved } from '@athena/tokens-v2';

/** Feuille de la barre haute, lue comme du texte (comme `styles.shell.test.ts`) ; lint-v2 refuse de son côté toute valeur écrite. */
const bar = readFileSync(join(import.meta.dirname, 'styles', 'topbar.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const table = resolved['encre']['light']['normal'] as Record<string, string>;

/** Corps du bloc `@media <prélude> { … }`. */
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

describe('feuille de la barre haute', () => {
  it('le fil d’Ariane prend la place restante et ne passe jamais à la ligne (la barre a une hauteur fixe)', () => {
    expect(rule(bar, '.ath-topbar__crumbs')).toMatch(/flex:\s*1 1 auto/);
    expect(rule(bar, '.ath-topbar__crumbs')).toMatch(/min-inline-size:\s*0/);
    expect(rule(bar, '.ath-topbar__crumbs .ath-breadcrumbs__list')).toMatch(/flex-wrap:\s*nowrap/);
  });

  it('un segment parent se raccourcit, le segment courant reste entier', () => {
    expect(rule(bar, '.ath-topbar__crumbs .ath-breadcrumbs__item:last-child')).toMatch(
      /flex:\s*none/,
    );
    expect(
      rule(
        bar,
        '.ath-topbar__crumbs .ath-breadcrumbs__item:not(:last-child) .ath-breadcrumbs__text',
      ),
    ).toMatch(/text-overflow:\s*ellipsis/);
  });

  it('une clé ne se raccourcit jamais ; la mesure du fil rend aux segments leur largeur naturelle', () => {
    expect(
      rule(bar, '.ath-topbar__crumbs .ath-breadcrumbs__item:has(.ath-breadcrumbs__text--mono)'),
    ).toMatch(/flex:\s*none/);
    expect(rule(bar, '.ath-topbar__crumbs[data-measure]')).toMatch(/flex:\s*none/);
    expect(rule(bar, '.ath-topbar__crumbs[data-measure] .ath-breadcrumbs__item')).toMatch(
      /flex:\s*none/,
    );
    expect(bar).not.toMatch(/flex-shrink:\s*8/);
  });

  it('un segment parent a un plancher : son contenu minimal, texte à topbar.crumb-min-width', () => {
    expect(rule(bar, '.ath-topbar__crumbs .ath-breadcrumbs__item')).toMatch(
      /min-inline-size:\s*var\(--crumb-fit-min, 0\)/,
    );
    expect(
      rule(
        bar,
        '.ath-topbar__crumbs .ath-breadcrumbs__item:not(:last-child) .ath-breadcrumbs__text',
      ),
    ).toContain('min-inline-size: var(--ath-topbar-crumb-min-width)');
    expect(table['--ath-topbar-crumb-min-width']).toBe('30px');
  });

  it('l’enveloppe du fil est un élément flex qui peut se rétrécir : sans cela la liste déborde sur le champ', () => {
    const fit = rule(bar, '.ath-topbar__fit');
    expect(fit).toMatch(/display:\s*flex/);
    expect(fit).toMatch(/min-inline-size:\s*0/);
  });

  it('une clé de la cloche est en police à chasse fixe et ne se coupe pas', () => {
    const key = rule(bar, '.ath-bell__key');
    expect(key).toContain('font-family: var(--ath-bell-key-text-family)');
    expect(key).toMatch(/white-space:\s*nowrap/);
    expect(rule(bar, '.ath-bell__text')).not.toMatch(/anywhere/);
  });

  it('le champ cède sa place avant le fil : son facteur de rétrécissement rend la part du fil négligeable', () => {
    // un manque de place se répartit au prorata de (facteur × base) : à 100 le fil perdait 0,1 à 0,5 px et se coupait (revue L18)
    const shrink = /flex:\s*0\s+(\d+)\s+var\(--ath-topbar-search-width\)/.exec(
      rule(bar, '.ath-search'),
    );
    expect(shrink, 'le champ a un facteur de rétrécissement').not.toBeNull();
    expect(Number(shrink![1])).toBeGreaterThanOrEqual(1_000_000);
    // le fil garde un facteur de 1 au moins : une fois le champ à sa largeur minimale, il absorbe seul le reste
    expect(rule(bar, '.ath-topbar__crumbs')).toMatch(/flex:\s*1 1 auto/);
  });

  it('le champ de recherche a la largeur et la hauteur des jetons', () => {
    const search = rule(bar, '.ath-search');
    expect(search).toContain('inline-size: var(--ath-topbar-search-width)');
    expect(search).toContain('block-size: var(--ath-topbar-search-height)');
    expect(table['--ath-topbar-search-width']).toBe('280px');
    expect(table['--ath-topbar-search-height']).toBe('30px');
  });

  it('sous breakpoint.rail-overlay le champ n’est plus qu’une loupe, son libellé reste dans l’arbre d’accessibilité', () => {
    const body = media(bar, `(max-width: ${table['--ath-breakpoint-rail-overlay']})`);
    expect(table['--ath-breakpoint-rail-overlay']).toBe('1024px');
    expect(body).toMatch(/\.ath-search\s*\{[^}]*inline-size:\s*var\(--ath-topbar-search-height\)/);
    expect(body).toMatch(/\.ath-search__label[^{]*\{[^}]*clip-path:\s*inset\(50%\)/);
    expect(body).not.toMatch(/display:\s*none/);
  });

  it('sous breakpoint.narrow Créer n’est qu’un « + » (libellé masqué à l’œil, pas retiré) et le fil garde deux segments', () => {
    const body = media(bar, `(max-width: ${table['--ath-breakpoint-narrow']})`);
    expect(table['--ath-breakpoint-narrow']).toBe('820px');
    expect(body).toMatch(/\.ath-topbar__create-label[^{]*\{[^}]*clip-path:\s*inset\(50%\)/);
    expect(body).toMatch(
      /\.ath-breadcrumbs__item:not\(:nth-last-child\(-n \+ 2\)\)\s*\{[^}]*display:\s*none/,
    );
    // le fil passe sur sa propre rangée : la page courante se lit toujours, même avec un chronomètre
    expect(body).toMatch(/\.ath-topbar__crumbs\s*\{[^}]*flex:\s*1 0 100%/);
    expect(body).toMatch(/\.ath-shell__bar\s*\{[^}]*flex-wrap:\s*wrap/);
  });

  it('la pastille des non lus est au coin de la cloche, sans capter le pointeur', () => {
    const count = rule(bar, '.ath-bell__count');
    expect(count).toContain('position: absolute');
    expect(count).toContain('pointer-events: none');
    expect(count).toContain('var(--ath-topbar-badge-offset)');
  });

  it('une non lue se lit à sa graisse en plus du point', () => {
    expect(bar).toMatch(
      /\.ath-bell__dot\[data-unread\] \+ \.ath-bell__body \.ath-bell__text\s*\{[^}]*font-weight:\s*var\(--ath-bell-row-text-unread-weight\)/,
    );
    expect(table['--ath-bell-row-text-unread-weight']).toBe('600');
  });

  it('lit les jetons de la barre et de la cloche', () => {
    for (const name of [
      '--ath-topbar-search-min-width',
      '--ath-topbar-search-bg',
      '--ath-topbar-search-bg-hover',
      '--ath-topbar-search-fg',
      '--ath-topbar-search-border',
      '--ath-topbar-badge-offset',
      '--ath-bell-row-fg',
      '--ath-bell-meta-fg',
      '--ath-bell-unread-dot',
      '--ath-bell-divider',
    ]) {
      expect(bar, name).toContain(`var(${name})`);
      expect(table[name], name).toBeTruthy();
    }
  });

  it('le champ a un cadre en couleurs forcées', () => {
    expect(media(bar, '(forced-colors: active)')).toMatch(
      /\.ath-search\s*\{[^}]*border-color:\s*ButtonText/,
    );
  });
});
