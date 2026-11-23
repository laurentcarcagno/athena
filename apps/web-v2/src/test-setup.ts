import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Dates affichées dans le fuseau du navigateur : les tests fixent l'UTC pour rester déterministes.
process.env['TZ'] = 'UTC';

// Vitest ne reprend pas la `base` de Vite (`/v2/`, voir `vite.config.ts`) : le préfixe de la refonte est posé ici, avant l'import
// des modules qui le lisent (`router.ts` le calcule à son chargement).
vi.stubEnv('BASE_URL', '/v2/');

afterEach(() => cleanup());
