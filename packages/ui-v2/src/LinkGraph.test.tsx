import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LinkGraph, type GraphLink, type LinkGraphMessages } from './LinkGraph';
import { violationsOf } from './test-utils';

const messages: LinkGraphMessages = {
  label: 'Liens de SAT1-REQ-0042',
  upstream: 'En amont',
  downstream: 'En aval',
  suspect: 'Suspect',
  current: 'Ticket affiché',
  more: (count) => `+ ${count} autres liens`,
};

const center = {
  key: 'SAT1-REQ-0042',
  title: 'Délai de reprise après reset watchdog',
  status: { label: 'En revue', tone: 'orange' as const },
};

const links: GraphLink[] = [
  {
    id: 'l1',
    key: 'SAT1-SYS-0012',
    title: 'Disponibilité du service',
    href: '/p/SAT1/a/SAT1-SYS-0012',
    side: 'upstream',
    relation: 'raffine',
    suspect: true,
  },
  {
    id: 'l2',
    key: 'SAT1-TC-0118',
    title: 'Reset watchdog à chaud',
    href: '/p/SAT1/a/SAT1-TC-0118',
    side: 'downstream',
    relation: 'vérifiée par',
    status: { label: 'Réussi', tone: 'green' },
  },
  {
    id: 'l3',
    key: 'SAT1-TC-0119',
    title: 'Reset watchdog à froid',
    href: '/p/SAT1/a/SAT1-TC-0119',
    side: 'downstream',
    relation: 'vérifiée par',
    status: { label: 'Échec', tone: 'red' },
  },
];

const original = Element.prototype.getBoundingClientRect;
afterEach(() => {
  Element.prototype.getBoundingClientRect = original;
});

/** Une mise en page à trois colonnes de 100 px dans 500 px, 60 px de haut par nœud. */
function stubLayout() {
  const rects: Record<string, [number, number, number, number]> = {
    root: [0, 0, 500, 200],
    center: [200, 70, 100, 60],
    l1: [0, 70, 100, 60],
    l2: [400, 20, 100, 60],
    l3: [400, 120, 100, 60],
  };
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const id = this.hasAttribute('data-graph-center')
      ? 'center'
      : (this.getAttribute('data-graph-node') ??
        (this.classList.contains('ath-graph') ? 'root' : null));
    const [left, top, width, height] = (id && rects[id]) || [0, 0, 0, 0];
    return {
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  };
}

describe('LinkGraph', () => {
  it('est un groupe nommé : amont, ticket affiché, aval, dans l’ordre de lecture', () => {
    render(<LinkGraph center={center} links={links} messages={messages} />);
    const graph = screen.getByRole('group', { name: 'Liens de SAT1-REQ-0042' });
    const groups = within(graph).getAllByRole('group');
    expect(groups.map((g) => g.querySelector('.ath-graph__heading')?.textContent)).toEqual([
      'En amont',
      'En aval',
    ]);
    expect(graph.textContent?.indexOf('En amont')).toBeLessThan(
      graph.textContent?.indexOf('SAT1-REQ-0042') ?? 0,
    );
    expect(graph.textContent?.indexOf('SAT1-REQ-0042')).toBeLessThan(
      graph.textContent?.indexOf('En aval') ?? 0,
    );
  });

  it('chaque voisin est un lien vers sa fiche, dont le nom dit la relation, la clé, le titre et le statut', () => {
    render(<LinkGraph center={center} links={links} messages={messages} />);
    const link = screen.getByRole('link', { name: /SAT1-TC-0118/ });
    expect(link.getAttribute('href')).toBe('/p/SAT1/a/SAT1-TC-0118');
    expect(link.textContent).toContain('vérifiée par');
    expect(link.textContent).toContain('Reset watchdog à chaud');
    expect(link.textContent).toContain('Réussi');
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });

  it('le ticket central n’est pas un lien : il est le ticket affiché, avec son statut', () => {
    const { container } = render(<LinkGraph center={center} links={links} messages={messages} />);
    const node = container.querySelector('[data-graph-center]')!;
    expect(node.tagName).toBe('DIV');
    expect(node.getAttribute('aria-current')).toBe('true');
    expect(node.textContent).toContain('Ticket affiché');
    expect(node.textContent).toContain('SAT1-REQ-0042');
    expect(node.textContent).toContain('En revue');
  });

  it('un lien suspect porte la pastille « Suspect » et son nœud en pointillés (classe)', () => {
    render(<LinkGraph center={center} links={links} messages={messages} />);
    const suspect = screen.getByRole('link', { name: /SAT1-SYS-0012/ });
    expect(suspect.className).toContain('ath-graph__node--suspect');
    expect(suspect.textContent).toContain('Suspect');
    expect(screen.getByRole('link', { name: /SAT1-TC-0118/ }).className).not.toContain('suspect');
  });

  it('un côté sans lien n’a ni titre ni groupe', () => {
    render(
      <LinkGraph
        center={center}
        links={links.filter((l) => l.side === 'downstream')}
        messages={messages}
      />,
    );
    expect(screen.queryByText('En amont')).toBeNull();
    expect(screen.getByText('En aval')).toBeTruthy();
  });

  it('sans aucun lien, le ticket central reste affiché', () => {
    const { container } = render(<LinkGraph center={center} links={[]} messages={messages} />);
    expect(container.querySelector('[data-graph-center]')).not.toBeNull();
    expect(container.querySelectorAll('.ath-graph__side')).toHaveLength(0);
  });

  it('au-delà de maxPerSide, un nœud résume les autres liens, avec un lien vers la liste quand il y en a un', () => {
    const many: GraphLink[] = Array.from({ length: 4 }, (_, i) => ({
      id: `m${i}`,
      key: `SAT1-TC-01${i}0`,
      title: `Test ${i}`,
      href: `/a/${i}`,
      side: 'downstream',
      relation: 'vérifiée par',
    }));
    const { rerender } = render(
      <LinkGraph center={center} links={many} messages={messages} maxPerSide={2} />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByText('+ 2 autres liens').closest('a')).toBeNull();
    rerender(
      <LinkGraph
        center={center}
        links={many}
        messages={messages}
        maxPerSide={2}
        moreHref="/liens"
      />,
    );
    expect(screen.getByRole('link', { name: '+ 2 autres liens' }).getAttribute('href')).toBe(
      '/liens',
    );
  });

  it('trace une liaison par voisin visible quand les colonnes sont séparées : le sens, les tirets du suspect', () => {
    stubLayout();
    const { container } = render(<LinkGraph center={center} links={links} messages={messages} />);
    const svg = container.querySelector('svg.ath-graph__edges')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('viewBox')).toBe('0 0 500 200');
    const paths = [...svg.querySelectorAll('path.ath-graph__edge')];
    expect(paths).toHaveLength(3);
    expect(paths.filter((p) => p.classList.contains('ath-graph__edge--suspect'))).toHaveLength(1);
    // La flèche arrive sur le marqueur de sa famille : suspect ou non.
    const marked = paths.map((p) => p.getAttribute('marker-end'));
    expect(new Set(marked).size).toBe(2);
    const ids = [...svg.querySelectorAll('marker')].map((m) => m.id);
    for (const mark of marked) expect(ids.some((id) => mark?.includes(`#${id})`))).toBe(true);
  });

  it('ne trace aucune liaison quand rien n’est mesuré ou que les groupes sont l’un sous l’autre', () => {
    const { container } = render(<LinkGraph center={center} links={links} messages={messages} />);
    expect(container.querySelectorAll('path.ath-graph__edge')).toHaveLength(0);

    Element.prototype.getBoundingClientRect = function (this: Element) {
      // Tout dans la même colonne : pile de 300 px de large.
      const top = this.hasAttribute('data-graph-center') ? 100 : 0;
      return {
        left: 0,
        top,
        width: 300,
        height: 50,
        right: 300,
        bottom: top + 50,
        x: 0,
        y: top,
        toJSON: () => ({}),
      } as DOMRect;
    };
    const stacked = render(<LinkGraph center={center} links={links} messages={messages} />);
    expect(stacked.container.querySelectorAll('path.ath-graph__edge')).toHaveLength(0);
  });

  it('observe les nœuds pour retracer les liaisons quand la mise en page change', () => {
    const observed: Element[] = [];
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(public callback: () => void) {}
      observe(target: Element) {
        observed.push(target);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const { container, unmount } = render(
        <LinkGraph center={center} links={links} messages={messages} />,
      );
      expect(observed).toContain(container.querySelector('.ath-graph'));
      expect(observed).toContain(container.querySelector('[data-graph-center]'));
      expect(observed.filter((e) => e.hasAttribute('data-graph-node'))).toHaveLength(3);
      unmount();
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  it('n’écrit ni couleur, ni taille, ni style dans le HTML : tout vient de la feuille', () => {
    stubLayout();
    const { container } = render(<LinkGraph center={center} links={links} messages={messages} />);
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });

  it('n’a aucun défaut d’accessibilité, avec ou sans liaisons tracées', async () => {
    const plain = render(<LinkGraph center={center} links={links} messages={messages} />);
    expect(await violationsOf(plain.container)).toEqual([]);
    plain.unmount();
    stubLayout();
    const drawn = render(<LinkGraph center={center} links={links} messages={messages} />);
    expect(await violationsOf(drawn.container)).toEqual([]);
  });
});
