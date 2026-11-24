// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { DENSITIES, MODES, THEMES, resolved } from '@athena/tokens-v2';
import { CHART_VARIABLES, cssPx, readChartTheme } from './chart-theme';
import { applyTokens } from './test-utils';

afterEach(() => {
  document.documentElement.removeAttribute('style');
});

describe('cssPx', () => {
  it('lit les pixels, et ramène rem et em à la taille de la racine', () => {
    expect(cssPx('24px', 16)).toBe(24);
    expect(cssPx('0.6875rem', 16)).toBe(11);
    expect(cssPx(' 2 px ', 16)).toBe(2);
    expect(cssPx('1.5em', 10)).toBe(15);
    expect(cssPx('8', 16)).toBe(8);
  });

  it('une valeur illisible vaut 0, jamais NaN', () => {
    for (const v of ['', 'auto', 'calc(1px + 2px)', '10%', 'var(--x)'])
      expect(cssPx(v, 16)).toBe(0);
  });
});

describe('variables lues', () => {
  it('chacune existe dans chaque thème, mode et densité', () => {
    for (const theme of THEMES)
      for (const mode of MODES)
        for (const density of DENSITIES) {
          const table = (
            resolved as Record<string, Record<string, Record<string, Record<string, string>>>>
          )[theme]![mode]![density]!;
          for (const name of CHART_VARIABLES)
            expect(name in table, `${theme}/${mode}/${density} : ${name}`).toBe(true);
        }
  });
});

describe('readChartTheme', () => {
  it('lit les jetons du thème en vigueur : huit teintes distinctes, mesures en pixels', () => {
    applyTokens('encre', 'light', 'normal');
    const theme = readChartTheme(document.documentElement);
    expect(theme.series).toHaveLength(8);
    expect(new Set(theme.series).size).toBe(8);
    for (const colour of [
      theme.surface,
      theme.axisLine,
      theme.gridLine,
      theme.labelFg,
      theme.tipBg,
    ])
      expect(colour).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(theme.barMax).toBe(24);
    expect(theme.barRadius).toBe(4);
    expect(theme.gap).toBe(2);
    expect(theme.lineWidth).toBe(2);
    expect(theme.symbolSize).toBeGreaterThanOrEqual(8);
    expect(theme.plotInset).toBe(8);
    expect(theme.glyphRatio).toBe(0.6);
    expect(theme.labelSize).toBe(11);
    expect(theme.areaOpacity).toBeCloseTo(0.1);
    expect(theme.decal).toBe(0);
    expect(theme.fontFamily).toContain('Inter');
  });

  it('suit le mode : le fond et les teintes changent avec lui', () => {
    applyTokens('encre', 'light', 'normal');
    const light = readChartTheme(document.documentElement);
    applyTokens('encre', 'dark', 'normal');
    const dark = readChartTheme(document.documentElement);
    expect(dark.surface).not.toBe(light.surface);
    expect(dark.labelFg).not.toBe(light.labelFg);
  });

  it('le contraste élevé demande des motifs et des filets plus épais', () => {
    applyTokens('encre-contraste', 'light', 'normal');
    const high = readChartTheme(document.documentElement);
    expect(high.decal).toBe(1);
    expect(high.lineThin).toBeGreaterThan(1);
  });

  it('la densité compacte réduit le texte, pas les marques', () => {
    applyTokens('encre', 'light', 'normal');
    const normal = readChartTheme(document.documentElement);
    applyTokens('encre', 'light', 'compact');
    const compact = readChartTheme(document.documentElement);
    expect(compact.barMax).toBe(normal.barMax);
    expect(compact.symbolSize).toBe(normal.symbolSize);
    expect(compact.plotInset).toBe(normal.plotInset);
  });

  it('sans jetons, rien ne casse : chaînes vides et zéros', () => {
    const theme = readChartTheme(document.documentElement);
    expect(theme.series.every((c) => c === '')).toBe(true);
    expect(theme.barMax).toBe(0);
    expect(theme.areaOpacity).toBe(0);
  });
});
