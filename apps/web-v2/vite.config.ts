import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { productionHeaders } from './prod-headers';

/**
 * Pendant la refonte, la v2 est servie sous `/v2/` à la même origine que la v1 (plan, constat C2) : le BFF ne connaît qu'une origine.
 * `ATHENA_BASE=/` la sert à la racine, au retrait de la v1. Le routeur lit le même préfixe dans `import.meta.env.BASE_URL`.
 */
const base = process.env['ATHENA_BASE'] ?? '/v2/';
const api = process.env['ATHENA_API'] ?? 'http://127.0.0.1:3001';
const proxy = { '/auth': api, '/v1': api, '/healthz': api };

/**
 * cmdk (palette de commandes) importe le `Dialog` de Radix pour un composant qu'Athena n'emploie pas. Le remplacer par un module qui
 * refuse de se monter retire du paquet 36 Ko de code mort et la seule branche qui pourrait injecter une balise `<style>` (CSP).
 * Voir `packages/ui-v2/src/radix-dialog-stub.ts` et D-25.
 */
export const RADIX_DIALOG_STUB = fileURLToPath(
  new URL('../../packages/ui-v2/src/radix-dialog-stub.ts', import.meta.url),
);

export default defineConfig({
  base,
  plugins: [react()],
  resolve: { alias: { '@radix-ui/react-dialog': RADIX_DIALOG_STUB } },
  build: {
    // CSP de production : `font-src 'self'` et `img-src 'self' data:`. Une police en `data:` serait refusée, donc aucun fichier n'est intégré.
    assetsInlineLimit: 0,
    // Aucune balise `<style>` injectée (CSP `style-src 'self'`) : les feuilles sont des fichiers.
    cssCodeSplit: true,
  },
  server: { port: 3000, strictPort: true, proxy },
  // `vite preview` sert `dist/` sous les en-têtes de production (CSP comprise) : le smoke e2e (e2e/playwright.v2.config.ts) s'y connecte.
  preview: { port: 3000, strictPort: true, proxy, headers: productionHeaders() },
});
