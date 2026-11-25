import { defineConfig } from '@playwright/test';
import { apiEnv } from './support/api-env';

/**
 * Bascule entre l'ancienne et la nouvelle interface (lot L22, B-01) : les deux sont servies sur la même origine, comme par nginx
 * (`support/dual-server.mjs` : v1 sur `/`, v2 sur `/v2/`, API relayée), devant l'API, Keycloak et la base de développement.
 * Même port 3000 que les autres suites (le BFF ne connaît qu'une origine) : elles ne tournent jamais en même temps.
 *
 * Les deux `dist/` doivent exister : `pnpm --filter @athena/web build` et `pnpm --filter "@athena/web-v2..." build` (le script
 * `test:bascule` s'en charge).
 */
export default defineConfig({
  testDir: './tests-bascule',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  globalTeardown: './global-teardown.mjs',
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    locale: 'fr-FR',
    // Navigateur imposé (poste où le Chromium attendu par Playwright n'est pas installé) : CHROMIUM_PATH, comme pour les captures.
    ...(process.env['CHROMIUM_PATH'] ? { launchOptions: { executablePath: process.env['CHROMIUM_PATH'] } } : {}),
  },
  webServer: [
    { command: 'node ../apps/api/dist/main.js', url: 'http://127.0.0.1:3001/healthz', env: apiEnv(), reuseExistingServer: false, timeout: 60_000 },
    { command: 'node support/dual-server.mjs 3000 http://127.0.0.1:3001', url: 'http://localhost:3000/v2/', reuseExistingServer: false, timeout: 30_000 },
  ],
});
