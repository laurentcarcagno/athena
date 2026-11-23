import { defineConfig } from '@playwright/test';
import { API_ENV as API } from './support/api-env';

// Captures visuelles (visuel.spec.ts) : actives seulement quand on les demande (`pnpm visuel`).
if (process.argv.some((a) => /visuel/.test(a))) process.env.VISUEL = '1';

/** Parcours réels : navigateur Chromium, Keycloak de développement, API et web démarrés pour le test. */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  globalTeardown: './global-teardown.mjs',
  reporter: [['list']],
  // Captures de non-régression visuelle (visuel.spec.ts, lot 10) : hors dépôt.
  snapshotPathTemplate: '{testDir}/../visuel/reference/{arg}{ext}',
  use: { baseURL: 'http://localhost:3000', trace: 'retain-on-failure', locale: 'fr-FR' },
  webServer: [
    { command: 'node ../apps/api/dist/main.js', url: 'http://127.0.0.1:3001/healthz', env: API, reuseExistingServer: false, timeout: 60_000 },
    { command: 'pnpm --filter @athena/web exec vite --port 3000 --strictPort', url: 'http://localhost:3000', reuseExistingServer: false, timeout: 60_000 },
  ],
});
