import { build, type Plugin } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config';

/**
 * Palette de commandes et CSP (plan L14a) : cmdk importe `@radix-ui/react-dialog` pour `Command.Dialog`, que la palette n'emploie
 * pas. Sans le remplacement de `vite.config.ts`, le paquet embarque ce `Dialog` et sa pile (`react-remove-scroll-bar` et
 * `react-style-singleton`, qui créent une balise `<style>` à l'exécution). Le test construit l'entrée du paquet des composants avec la configuration de l'application, comme la production.
 */
const PROBE = 'virtual:cmdk-probe';
const probe: Plugin = {
  name: 'cmdk-probe',
  resolveId: (id) => (id === PROBE ? `\0${PROBE}` : null),
  load: (id) =>
    id === `\0${PROBE}`
      ? "import { CommandPalette } from '@athena/ui-v2'; globalThis.probe = CommandPalette;"
      : null,
};

async function bundle(withStub: boolean): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [probe],
    ...(withStub && viteConfig.resolve ? { resolve: viteConfig.resolve } : {}),
    build: {
      write: false,
      minify: 'esbuild',
      rollupOptions: {
        input: PROBE,
        external: ['react', 'react-dom', 'react/jsx-runtime'],
        output: { format: 'es' },
      },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  const chunk = outputs
    .flatMap((o) => ('output' in o ? o.output : []))
    .find((c) => c.type === 'chunk');
  if (!chunk || chunk.type !== 'chunk') throw new Error('Aucun paquet produit');
  return chunk.code;
}

describe('cmdk dans le paquet de production', () => {
  it('sans le remplacement du Dialog, le paquet embarque la pile qui crée une balise <style>', async () => {
    const code = await bundle(false);
    expect(code).toContain('__webpack_nonce__');
    expect(code).toContain('data-radix');
  }, 60_000);

  it('avec le remplacement, ni le Dialog de Radix ni sa pile de styles ne sont dans le paquet', async () => {
    const code = await bundle(true);
    expect(code).not.toContain('__webpack_nonce__');
    expect(code).not.toContain('data-radix');
    expect(code).not.toMatch(/createElement\(["']style["']\)/);
  }, 60_000);
});
