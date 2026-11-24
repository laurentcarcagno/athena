import axe from 'axe-core';
import { vi } from 'vitest';
import { resolved } from '@athena/tokens-v2';

/**
 * Défauts d'accessibilité d'un fragment, sans le contraste (jsdom ne calcule pas les couleurs : `@athena/tokens-v2` mesure les
 * paires, voir `pnpm --filter @athena/tokens-v2 contrast`) ni la région (le fragment n'est pas une page).
 */
export async function violationsOf(container: Element): Promise<string[]> {
  const result = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations.map((v) => `${v.id} : ${v.nodes.length}`);
}

/** Taille de police de la racine d'un navigateur, que jsdom ne donne pas : les `rem` des jetons en dépendent. */
const ROOT_FONT_SIZE = `${16}${'px'}`;

/** Pose les variables d'un thème, d'un mode et d'une densité sur la racine, comme `tokens.css` le fait pour `[data-theme]`. */
export function applyTokens(theme: string, mode: string, density: string): void {
  const table = (
    resolved as Record<string, Record<string, Record<string, Record<string, string>>>>
  )[theme]![mode]![density]!;
  const root = document.documentElement;
  // lint-v2-disable-next-line no-dom-style : aide de test, le nom de la propriété vient de la table des jetons
  for (const [name, value] of Object.entries(table)) root.style.setProperty(name, value);
  // lint-v2-disable-next-line no-dom-style : aide de test, la taille de la racine d'un navigateur (16 pixels)
  root.style.fontSize = ROOT_FONT_SIZE;
}

/**
 * jsdom ne fait pas hériter les propriétés personnalisées : un élément n'y voit pas les jetons posés sur la racine, alors qu'un
 * navigateur les lui transmet. Ce remplaçant de `getComputedStyle` les lit sur la racine quand l'élément n'en a pas. À défaire par
 * `vi.restoreAllMocks()`.
 */
export function inheritCustomProperties(): void {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const own = real(element, pseudo);
    return new Proxy(own, {
      get(target, property) {
        if (property === 'getPropertyValue')
          return (name: string) => {
            const value = target.getPropertyValue(name);
            return value !== '' || !name.startsWith('--')
              ? value
              : real(document.documentElement).getPropertyValue(name);
          };
        const value = Reflect.get(target, property) as unknown;
        return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
      },
    });
  });
}
