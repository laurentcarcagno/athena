import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env['ATHENA_API_URL'] ?? 'http://localhost:3001';
// 3000 par défaut ; `ATHENA_WEB_PORT` quand ce port est tenu par un autre programme (voir deploy/dev/README.md).
const port = Number(process.env['ATHENA_WEB_PORT'] ?? 3000);

// Les routes de l'API passent par le même hôte : le cookie de session reste de même origine.
export default defineConfig({
  plugins: [react()],
  server: { port, proxy: { '/v1': api, '/auth': api, '/healthz': api } },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], globals: true, testTimeout: 20000, include: ['src/**/*.test.{ts,tsx}'] },
});
