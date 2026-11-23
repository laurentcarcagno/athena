import type { Locale } from '@athena/web-core';
import type { Context } from './model';

/** Pose le contexte et la langue sur la racine du document. Les trois attributs vont sur le même élément (CSS des jetons). */
export function applyContext(root: HTMLElement, context: Context, locale: Locale): void {
  root.setAttribute('data-theme', context.theme);
  root.setAttribute('data-mode', context.mode);
  root.setAttribute('data-density', context.density);
  root.setAttribute('lang', locale);
}

/** Contexte lu sur la racine, ou `null` si un attribut manque : sert aux tests et aux captures. */
export function readContext(root: HTMLElement): Context | null {
  const theme = root.getAttribute('data-theme');
  const mode = root.getAttribute('data-mode');
  const density = root.getAttribute('data-density');
  if (!theme || !mode || !density) return null;
  return { theme, mode, density } as Context;
}
