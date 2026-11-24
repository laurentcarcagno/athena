import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolved, THEMES } from '@athena/tokens-v2';

/** Feuilles du sélecteur de dates et du chronomètre, lues comme du texte (comme `styles.test.ts`). */
const read = (name: string) =>
  readFileSync(join(import.meta.dirname, 'styles', `${name}.css`), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
const date = read('date');
const timer = read('timer');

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

function rule(text: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

describe('sélecteur de dates', () => {
  it('un jour non ouvré est barré en plus d’être atténué, sans survol', () => {
    const unavailable = rule(date, '.ath-calendar__cell[data-unavailable]');
    expect(unavailable).toContain('color: var(--ath-calendar-cell-fg-unavailable)');
    expect(unavailable).toContain('text-decoration: line-through');
    expect(
      rule(
        date,
        '.ath-calendar__cell[data-hovered]:not([data-selected], [data-unavailable], [data-disabled])',
      ),
    ).toContain('background: var(--ath-calendar-cell-bg-hover)');
  });

  it('un jour hors des bornes est grisé sans être barré (ce n’est pas un jour non ouvré)', () => {
    const disabled = rule(date, '.ath-calendar__cell[data-disabled]');
    expect(disabled).toContain('color: var(--ath-calendar-cell-fg-disabled)');
    expect(disabled).not.toContain('line-through');
  });

  it('le jour choisi est un aplat d’encre, aussi sur un jour non ouvré saisi par programme', () => {
    expect(rule(date, '.ath-calendar__cell[data-selected]')).toContain(
      'background: var(--ath-calendar-cell-bg-selected)',
    );
    expect(rule(date, '.ath-calendar__cell[data-selected][data-unavailable]')).toContain(
      'color: var(--ath-calendar-cell-fg-selected)',
    );
  });

  it('aujourd’hui a un contour ; le jour du mois voisin ne montre rien mais garde sa place', () => {
    expect(rule(date, '.ath-calendar__cell--today')).toContain(
      'border-color: var(--ath-calendar-today-border)',
    );
    expect(rule(date, '.ath-calendar__cell[data-outside-month]')).toContain('visibility: hidden');
  });

  it('chaque case focalisée au clavier a l’anneau de focus commun', () => {
    const focus = rule(date, '.ath-calendar__cell[data-focus-visible]');
    expect(focus).toMatch(/outline:\s*var\(--ath-focus-width\)\s+solid\s+var\(--ath-focus-color\)/);
    expect(focus).toContain('outline-offset: var(--ath-focus-offset)');
  });

  it('le segment en cours de saisie est en aplat, le segment vide a la teinte de l’indice', () => {
    expect(rule(date, '.ath-datefield__segment[data-focused]')).toContain(
      'background: var(--ath-datefield-segment-bg-focus)',
    );
    expect(rule(date, '.ath-datefield__segment[data-placeholder]')).toContain(
      'color: var(--ath-datefield-segment-fg-placeholder)',
    );
  });

  it('le champ invalide a la bordure d’erreur du champ texte', () => {
    expect(rule(date, '.ath-datefield[data-invalid]')).toContain(
      'border-color: var(--ath-field-border-invalid)',
    );
  });

  it('couleurs forcées : le jour choisi et le segment actif prennent le fond de sélection du système', () => {
    const forced = block(date, '@media (forced-colors: active)');
    expect(forced).toContain('Highlight');
    expect(forced).toContain('HighlightText');
    expect(forced).toContain('.ath-calendar__cell[data-selected]');
    expect(forced).toContain('.ath-datefield__segment[data-focused]');
    expect(forced).toMatch(/\.ath-calendar__cell\[data-disabled\]\s*\{[^}]*color: GrayText/);
  });

  it('au doigt, le champ et chaque jour mesurent 44 px', () => {
    const coarse = block(date, '@media (pointer: coarse)');
    expect(coarse).toContain('min-block-size: var(--ath-size-target-min)');
    expect(coarse).toMatch(
      /\.ath-calendar__cell\s*\{[^}]*inline-size: var\(--ath-size-target-min\)/,
    );
    expect(coarse).toMatch(
      /\.ath-calendar__cell\s*\{[^}]*block-size: var\(--ath-size-target-min\)/,
    );
  });
});

describe('chronomètre', () => {
  it('la pilule est celle de la planche : hauteur, rayon, remplissage, contour et couleurs de jetons', () => {
    const pill = rule(timer, '.ath-timer');
    for (const token of ['height', 'radius', 'gap', 'padding-x'])
      expect(pill, token).toContain(`var(--ath-timer-${token})`);
    expect(pill).toContain('background: var(--timer-bg)');
    expect(pill).toContain('border: var(--ath-size-border) solid var(--timer-border)');
  });

  it('en pause, la pilule est neutre et le point est creux (le contour reste, le fond disparaît)', () => {
    const paused = rule(timer, '.ath-timer--paused');
    for (const token of ['bg', 'fg', 'border', 'border-hover'])
      expect(paused, token).toContain(`var(--ath-timer-paused-${token})`);
    const dot = rule(timer, '.ath-timer--paused .ath-timer__dot');
    expect(dot).toContain('background: transparent');
    expect(dot).toContain('border-color: var(--ath-timer-paused-dot)');
  });

  it('la clé et la durée sont en chasse fixe ; la durée en chiffres tabulaires, la clé se coupe', () => {
    expect(rule(timer, '.ath-timer__key,\n.ath-timer__time')).toContain(
      'font-family: var(--ath-timer-key-text-family)',
    );
    expect(rule(timer, '.ath-timer__time')).toContain(
      'font-variant-numeric: var(--ath-font-numeric-tabular)',
    );
    expect(rule(timer, '.ath-timer__key')).toContain('text-overflow: ellipsis');
  });

  it('le survol et l’appui changent le contour', () => {
    expect(rule(timer, '.ath-timer[data-hovered],\n.ath-timer[data-pressed]')).toContain(
      'border-color: var(--timer-border-hover)',
    );
  });

  it('couleurs forcées : le point reste plein ou creux ; au doigt, la pilule mesure 44 px', () => {
    const forced = block(timer, '@media (forced-colors: active)');
    expect(forced).toMatch(/\.ath-timer__dot\s*\{[^}]*background: CanvasText/);
    expect(forced).toMatch(/\.ath-timer--paused \.ath-timer__dot\s*\{[^}]*background: transparent/);
    expect(block(timer, '@media (pointer: coarse)')).toContain(
      'min-block-size: var(--ath-size-target-min)',
    );
  });

  it('la pilule a l’anneau de focus commun (base.css)', () => {
    const base = readFileSync(join(import.meta.dirname, 'styles', 'base.css'), 'utf8');
    const list = base.slice(0, base.indexOf(')[data-focus-visible]'));
    expect(list).toContain('.ath-timer');
  });
});

describe('jetons lus', () => {
  it('chaque variable calendar, datefield et timer lue existe, dans les deux thèmes, modes et densités', () => {
    const used = new Set(
      [...(date + timer).matchAll(/var\((--ath-(?:calendar|datefield|timer)-[a-z0-9-]+)/g)].map(
        (m) => m[1]!,
      ),
    );
    expect(used.size).toBeGreaterThan(30);
    const missing: string[] = [];
    for (const theme of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const density of ['normal', 'compact'] as const)
          for (const name of used)
            if (!(name in resolved[theme][mode][density]))
              missing.push(`${theme}/${mode}/${density} ${name}`);
    expect(missing).toEqual([]);
  });
});
