// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHiddenCrumbs } from './fit';

/**
 * L'observateur de taille et la remesure des polices s'exécutent entre deux rendus : le DOM montre alors le fil raccourci. La table des
 * largeurs ne doit pas y être mesurée (un fil d'un seul segment, jugé « tout tient » dans 105 px : racine coupée, vu dans Chromium).
 * jsdom n'a pas de mise en page : les largeurs viennent de `data-w`, la place du conteneur de `data-room`.
 */
const NAMES = ['Projets', 'SAT1', 'Exigences logicielles', 'Board'];
const WIDTHS = [40, 80, 166, 54];
const ROOM = 105;

function Crumbs() {
  const box = useRef<HTMLDivElement>(null);
  const hidden = useHiddenCrumbs(box, 'fil', true);
  return (
    <div data-testid="crumbs" data-room={ROOM}>
      <div ref={box}>
        <ol>
          {NAMES.map((name, i) =>
            i < hidden ? null : (
              <li key={name} data-w={WIDTHS[i]}>
                <span className="ath-breadcrumbs__text">{name}</span>
              </li>
            ),
          )}
        </ol>
      </div>
    </div>
  );
}

describe('fil d’Ariane : mesure de la table des largeurs', () => {
  const observers: Array<() => void> = [];
  const fontListeners: Array<() => void> = [];
  const original = Element.prototype.getBoundingClientRect;

  beforeEach(() => {
    observers.length = 0;
    fontListeners.length = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: () => void) {}
        observe(): void {
          observers.push(this.callback);
        }
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: {
        ready: new Promise(() => undefined),
        addEventListener: (_: string, listener: () => void) => fontListeners.push(listener),
        removeEventListener: () => undefined,
      },
    });
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const own = this.getAttribute('data-w') ?? this.getAttribute('data-room');
      const width = own ? Number(own) : 0;
      return { width, height: 0, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0 } as DOMRect;
    };
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = original;
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'fonts');
  });

  it('un observateur qui se déclenche avant le rendu d’une remesure ne mesure pas le fil raccourci', () => {
    const { container } = render(<Crumbs />);
    // 340 px de segments dans 105 px : seul « Board » reste
    expect(container.querySelectorAll('li')).toHaveLength(1);

    act(() => {
      // la police se charge : remesure (table vidée, tout affiché au prochain rendu) ; l'observateur se déclenche avant ce rendu
      for (const listener of fontListeners) listener();
      for (const callback of observers) callback();
    });
    // la table est refaite sur le DOM complet : le fil reste raccourci (avant la correction : 4 segments à leur plancher dans 105 px)
    expect(container.querySelectorAll('li')).toHaveLength(1);
    expect(container.querySelector('li')?.textContent).toBe('Board');
  });
});
