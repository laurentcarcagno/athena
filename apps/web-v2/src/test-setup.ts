import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Dates affichées dans le fuseau du navigateur : les tests fixent l'UTC pour rester déterministes.
process.env['TZ'] = 'UTC';

// Vitest ne reprend pas la `base` de Vite (`/v2/`, voir `vite.config.ts`) : le préfixe de la refonte est posé ici, avant l'import
// des modules qui le lisent (`router.ts` le calcule à son chargement).
vi.stubEnv('BASE_URL', '/v2/');

// jsdom n'a ni `ResizeObserver` ni `CSS.escape`, que React Aria lit pour placer et retrouver un menu ou un popover (comme
// `packages/ui-v2/src/test-setup.ts`). Sans effet dans l'environnement Node des tests de documents.
if (typeof window !== 'undefined') {
  class NoopObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver;
  // `scrollIntoView` : cmdk (palette de commandes) l'appelle pour garder la ligne choisie à l'écran.
  Element.prototype.scrollIntoView ??= () => undefined;
  if (typeof globalThis.CSS === 'undefined')
    Object.defineProperty(globalThis, 'CSS', {
      value: {
        escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`),
        supports: () => false,
      },
    });
}

afterEach(() => cleanup());
