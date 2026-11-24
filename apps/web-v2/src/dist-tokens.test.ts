import react from '@vitejs/plugin-react';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config';

/**
 * Poids de l'entrée de production (reprise L11c, remarque de revue) : la table `resolved` de `@athena/tokens-v2` (les valeurs de
 * chaque jeton, par thème, mode et densité) pèse plus de 500 Ko ; elle ne sert qu'à la galerie et aux tests. Une entrée qui importe
 * la racine du paquet n'en garde que ce qu'elle emploie (`DEFAULTS`, `THEMES`) tant que Rollup peut retirer le reste : le test
 * construit l'entrée réelle de l'application et refuse tout paquet JS qui embarque les noms de jetons, c'est-à-dire la table ou la
 * liste `TOKEN_NAMES`. Les durées passent par `@athena/tokens-v2/timing`, qui n'en contient aucun.
 */
const TOKEN_NAME = /--ath-[a-z0-9-]+/g;

/** Plus de noms que cela dans un paquet : la table ou la liste des noms y est (la feuille de style les porte, pas le JS). */
const MAX_TOKEN_NAMES_IN_JS = 20;

describe('entrée de production', () => {
  it('n’embarque ni la table des valeurs de jetons ni la liste de leurs noms', async () => {
    const result = await build({
      configFile: false,
      logLevel: 'silent',
      mode: 'production',
      plugins: [react()],
      // Vitest met NODE_ENV à `test` : Vite en déduit `DEV`, qui monterait la galerie. La production le fige à `false`.
      define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
      ...(viteConfig.resolve ? { resolve: viteConfig.resolve } : {}),
      build: {
        write: false,
        minify: 'esbuild',
        rollupOptions: { input: 'src/main.tsx' },
      },
    });
    const outputs = Array.isArray(result) ? result : [result];
    const chunks = outputs
      .flatMap((o) => ('output' in o ? o.output : []))
      .flatMap((c) => (c.type === 'chunk' ? [{ name: c.fileName, code: c.code }] : []));
    expect(chunks.length).toBeGreaterThan(0);
    for (const { name, code } of chunks) {
      const names = new Set(code.match(TOKEN_NAME) ?? []);
      expect(names.size, `${name} : noms de jetons dans le JS`).toBeLessThanOrEqual(
        MAX_TOKEN_NAMES_IN_JS,
      );
      expect(code, name).not.toContain('"--ath-font-family-sans"');
    }
  }, 180_000);
});
