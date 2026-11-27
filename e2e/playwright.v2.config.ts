import { defineConfig } from '@playwright/test';
import { apiEnv } from './support/api-env';

/**
 * Parcours de la v2, servie comme en production : `vite preview` sert `apps/web-v2/dist` sous `/v2/`, avec les en-têtes de
 * `deploy/docker/headers.inc` (CSP comprise), et relaie `/auth`, `/v1` et `/healthz` vers l'API, comme nginx. Même port 3000 que la v1
 * (le BFF ne connaît qu'une origine) : les deux suites ne tournent jamais en même temps.
 *
 * Deux modes, choisis par `E2E_V2_MODE` :
 *  - `live` (défaut) : API, Keycloak, PostgreSQL et MinIO de développement (`deploy/dev`), base préparée par `global-setup.mjs` ;
 *  - `stub` : aucun service. Le serveur de prévisualisation seul ; les réponses de l'API sont simulées dans le navigateur. Sert à la CI,
 *    qui n'a ni Keycloak ni MinIO. Les specs `live` sont alors ignorées.
 *
 * `dist/` doit exister : `pnpm --filter "@athena/web-v2..." build` (le script `test:v2` s'en charge).
 */
const stub = process.env['E2E_V2_MODE'] === 'stub';
/**
 * Port du serveur de la v2 : 3000 par défaut. `E2E_V2_PORT` le change, en `stub` comme en `live`, quand un autre programme occupe le 3000 :
 * l'API démarrée par Playwright prend alors cette origine pour `WEB_ORIGIN` et `CORS_ORIGIN` (`support/api-env.ts`), et Keycloak doit connaître
 * l'origine pour la déconnexion (`deploy/dev/keycloak/set-web-port.mjs`, voir `deploy/dev/README.md`).
 */
const PORT = process.env['E2E_V2_PORT'] ?? '3000';

export default defineConfig({
  testDir: './tests-v2',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  ...(stub ? {} : { globalTeardown: './global-teardown.mjs' }),
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    locale: 'fr-FR',
    // Navigateur imposé (poste où le Chromium attendu par Playwright n'est pas installé) : CHROMIUM_PATH, comme pour les captures.
    ...(process.env['CHROMIUM_PATH'] ? { launchOptions: { executablePath: process.env['CHROMIUM_PATH'] } } : {}),
  },
  webServer: [
    ...(stub
      ? []
      : [{ command: 'node ../apps/api/dist/main.js', url: 'http://127.0.0.1:3001/healthz', env: apiEnv(), reuseExistingServer: false, timeout: 60_000 }]),
    { command: `pnpm --filter @athena/web-v2 exec vite preview --port ${PORT} --strictPort`, url: `http://localhost:${PORT}/v2/`, reuseExistingServer: false, timeout: 60_000 },
  ],
});
