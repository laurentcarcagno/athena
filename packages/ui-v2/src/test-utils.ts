import axe from 'axe-core';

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
