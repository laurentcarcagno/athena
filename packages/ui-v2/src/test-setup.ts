import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom n'a ni `ResizeObserver` ni `matchMedia` : React Aria les lit pour placer une liste déroulante.
class NoopObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver;
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  addListener: () => undefined,
  removeListener: () => undefined,
  onchange: null,
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;

// jsdom n'a pas `CSS.escape`, que React Aria lit pour retrouver un élément par son identifiant.
if (typeof globalThis.CSS === 'undefined')
  Object.defineProperty(globalThis, 'CSS', {
    value: {
      escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`),
      supports: () => false,
    },
  });

afterEach(() => cleanup());
