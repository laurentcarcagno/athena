import { act, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';
import { MarkingBanner } from './MarkingBanner';
import { Rail, type RailSectionSpec } from './Rail';
import { applyTokens, violationsOf } from './test-utils';

const SECTIONS: RailSectionSpec[] = [
  {
    id: 'global',
    entries: [
      { kind: 'link', id: 'work', label: 'Mon travail', href: '/', icon: 'user', current: true },
      {
        kind: 'link',
        id: 'inbox',
        label: 'Boîte de réception',
        href: '/notifications',
        icon: 'inbox',
        count: 5,
        countTone: 'strong',
        countLabel: '5 non lus',
      },
    ],
  },
  {
    id: 'trackers',
    label: 'Trackers',
    entries: [
      { kind: 'heading', id: 'g1', label: 'Ingénierie' },
      {
        kind: 'link',
        id: 'srs',
        label: 'Exigences logicielles',
        href: '/p/SAT1/t/SRS/tableau',
        icon: 'list',
        nested: true,
      },
    ],
  },
];
const FOOT: RailSectionSpec[] = [
  {
    id: 'admin',
    entries: [
      { kind: 'link', id: 'admin', label: 'Administration', href: '/admin', icon: 'shield' },
    ],
  },
];

const rail = (props: Partial<Parameters<typeof Rail>[0]> = {}) => (
  <Rail
    label="Navigation principale"
    brand={{ name: 'Athena', tagline: 'Hemeria · Spatial', href: '/' }}
    sections={SECTIONS}
    footerSections={FOOT}
    {...props}
  />
);

beforeEach(() => applyTokens('encre', 'light', 'normal'));
afterEach(() => vi.restoreAllMocks());

describe('Rail', () => {
  it('est un repère de navigation nommé, dont chaque groupe est une liste nommée par son titre', () => {
    render(rail());
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByRole('list', { name: 'Trackers' })).toBeTruthy();
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual([
      'AthenaHemeria · Spatial',
      'Mon travail',
      'Boîte de réception55 non lus',
      'Exigences logicielles',
      'Administration',
    ]);
  });

  it('écrit la clé du titre d’un groupe en police à chasse fixe, sans changer son nom', () => {
    const { container } = render(
      rail({
        sections: [
          {
            id: 'project',
            label: 'Projet SAT1',
            identifier: 'SAT1',
            entries: [{ kind: 'link', id: 'o', label: 'Vue', href: '/p/SAT1', icon: 'user' }],
          },
        ],
      }),
    );
    const key = container.querySelector('.ath-rail__title-key');
    expect(key?.textContent).toBe('SAT1');
    expect(key?.getAttribute('translate')).toBe('no');
    expect(container.querySelector('.ath-rail__title')?.textContent).toBe('Projet SAT1');
    expect(screen.getByRole('list', { name: 'Projet SAT1' })).toBeTruthy();
  });

  it('marque la page courante par aria-current, et elle seule', () => {
    render(rail());
    const current = screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current'));
    expect(current.map((l) => l.textContent)).toEqual(['Mon travail']);
    expect(current[0]?.getAttribute('aria-current')).toBe('page');
  });

  it('lit le nombre de non lus par son texte, pas par le seul chiffre', () => {
    render(rail());
    const link = screen.getByRole('link', { name: /Boîte de réception/ });
    expect(link.querySelector('.ath-counter--strong')).not.toBeNull();
    expect(link.querySelector('.ath-visually-hidden')?.textContent).toBe('5 non lus');
  });

  it('écrit la clé d’un projet ou d’un ticket en police à chasse fixe devant le libellé, ou seule si elle est le libellé', () => {
    const { container } = render(
      rail({
        sections: [
          {
            id: 'pins',
            entries: [
              {
                kind: 'link',
                id: 'p',
                label: 'Logiciel de vol',
                href: '/p/SAT1',
                icon: 'folder',
                identifier: 'SAT1',
              },
              {
                kind: 'link',
                id: 'i',
                label: 'SAT1-REQ-0042',
                href: '/p/SAT1/a/SAT1-REQ-0042',
                icon: 'file',
                identifier: 'SAT1-REQ-0042',
              },
            ],
          },
        ],
      }),
    );
    const keys = [...container.querySelectorAll('.ath-rail__key')].map((k) => k.textContent);
    expect(keys).toEqual(['SAT1', 'SAT1-REQ-0042']);
    expect(screen.getByRole('link', { name: 'SAT1 Logiciel de vol' })).toBeTruthy();
    const ticket = screen.getByRole('link', { name: 'SAT1-REQ-0042' });
    expect(ticket.querySelector('.ath-rail__label')).toBeNull();
  });

  it('le lien de la marque annonce sa destination quand on lui donne un nom', () => {
    render(rail({ brand: { name: 'Athena', href: '/', label: 'Athena : Mon travail' } }));
    expect(screen.getByRole('link', { name: 'Athena : Mon travail' }).getAttribute('href')).toBe(
      '/',
    );
  });

  it('range les trackers sous le titre de leur groupe, retrait compris', () => {
    render(rail());
    const link = screen.getByRole('link', { name: 'Exigences logicielles' });
    expect(link.className).toContain('ath-rail__link--nested');
    expect(screen.getByText('Ingénierie').closest('li')?.className).toContain('ath-rail__subhead');
  });

  it('garde l’emplacement des plugins (menuItem), vide, entre le corps et le pied', () => {
    const { container } = render(rail());
    const slot = container.querySelector('[data-slot="menuItem"]');
    expect(slot).not.toBeNull();
    expect(slot?.childNodes).toHaveLength(0);
    const foot = container.querySelector('.ath-rail__foot');
    expect(slot?.compareDocumentPosition(foot!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('montre ce que l’emplacement des plugins reçoit', () => {
    render(rail({ pluginSlot: <a href="/plugin">Mon plugin</a> }));
    expect(
      screen.getByRole('link', { name: 'Mon plugin' }).closest('[data-slot="menuItem"]'),
    ).not.toBeNull();
  });

  it('replié : les noms restent lus, les libellés se cachent, et l’état est posé sur le repère', () => {
    const { container } = render(rail({ collapsed: true }));
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(nav.className).toContain('ath-rail--collapsed');
    expect(nav.hasAttribute('data-collapsed')).toBe(true);
    expect(screen.getByRole('link', { name: 'Mon travail' })).toBeTruthy();
    // Chaque entrée a son pictogramme : le rail replié ne montre que lui (trois liens et l’entrée du bas).
    expect(container.querySelectorAll('.ath-rail__link svg')).toHaveLength(4);
  });

  it('le bouton de repli bascule l’état et change de nom', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const labels = { collapseLabel: 'Replier le menu', expandLabel: 'Déplier le menu' };
    const { rerender } = render(rail({ onCollapsedChange: onChange, ...labels }));
    await user.click(screen.getByRole('button', { name: 'Replier le menu' }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(rail({ collapsed: true, onCollapsedChange: onChange, ...labels }));
    await user.click(screen.getByRole('button', { name: 'Déplier le menu' }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('sans gestionnaire de repli, il n’y a pas de bouton (rail en superposition)', () => {
    render(rail());
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('au clavier : Tab parcourt les liens dans l’ordre du rail', async () => {
    const user = userEvent.setup();
    render(rail());
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      await user.tab();
      order.push(document.activeElement?.textContent ?? '');
    }
    expect(order[1]).toBe('Mon travail');
    expect(order[4]).toBe('Administration');
  });

  it('axe : aucun défaut, déplié et replié', async () => {
    const { container, rerender } = render(rail());
    expect(await violationsOf(container)).toEqual([]);
    rerender(rail({ collapsed: true }));
    expect(await violationsOf(container)).toEqual([]);
  });
});

function shell(props: Partial<Parameters<typeof AppShell>[0]> = {}) {
  return (
    <AppShell
      marking={<MarkingBanner detail="niveau le plus élevé">Diffusion restreinte</MarkingBanner>}
      rail={({ overlay }) =>
        rail({ label: overlay ? 'Navigation en superposition' : 'Navigation principale' })
      }
      bar={<span>Barre haute</span>}
      labels={{ skip: 'Aller au contenu', openMenu: 'Ouvrir le menu', menu: 'Navigation' }}
      {...props}
    >
      {props.children ?? <h1>Mon travail</h1>}
    </AppShell>
  );
}

describe('AppShell', () => {
  it('pose le bandeau, le rail, la barre et la zone de la page dans cet ordre ; la zone porte id="content"', () => {
    const { container } = render(shell());
    const children = [...container.querySelector('.ath-shell')!.children].map((c) => c.className);
    expect(children).toEqual([
      'ath-skip-link',
      'ath-shell__marking',
      'ath-shell__rail',
      'ath-shell__column',
    ]);
    const main = screen.getByRole('main');
    expect(main.id).toBe('content');
    expect(screen.getByRole('link', { name: 'Aller au contenu' }).getAttribute('href')).toBe(
      '#content',
    );
    expect(within(main).getByRole('heading', { name: 'Mon travail' })).toBeTruthy();
  });

  it('le bandeau de marquage est en haut seulement', () => {
    const { container } = render(shell());
    expect(container.querySelectorAll('.ath-marking')).toHaveLength(1);
    expect(container.querySelector('.ath-shell__marking + .ath-shell__rail')).not.toBeNull();
  });

  it('sans marquage, aucun bandeau n’est rendu', () => {
    const { container } = render(shell({ marking: null }));
    expect(container.querySelector('.ath-shell__marking')).toBeNull();
  });

  it('l’état replié est posé sur la coque, qui lit alors la colonne repliée', () => {
    const { container, rerender } = render(shell());
    expect(container.querySelector('.ath-shell')?.getAttribute('data-rail')).toBe('expanded');
    rerender(shell({ railCollapsed: true }));
    expect(container.querySelector('.ath-shell')?.getAttribute('data-rail')).toBe('collapsed');
  });

  it('l’emplacement du tiroir n’existe que s’il a du contenu', () => {
    const { container, rerender } = render(shell());
    expect(container.querySelector('[data-slot="drawer"]')).toBeNull();
    rerender(shell({ drawer: <p>Détail</p>, drawerLabel: 'Détail du ticket' }));
    const aside = screen.getByRole('complementary', { name: 'Détail du ticket' });
    expect(aside.getAttribute('data-slot')).toBe('drawer');
    expect(aside.closest('.ath-shell__body')).not.toBeNull();
  });

  it('le bouton de menu ouvre le rail en superposition : focus piégé, Échap le ferme et rend le focus', async () => {
    const user = userEvent.setup();
    render(shell());
    const open = screen.getByRole('button', { name: 'Ouvrir le menu' });
    open.focus();
    await user.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Navigation' });
    expect(
      within(dialog).getByRole('navigation', { name: 'Navigation en superposition' }),
    ).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /Replier/ })).toBeNull();
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(open));
  });

  it('un clic sur un lien du rail en superposition le referme', async () => {
    const user = userEvent.setup();
    render(shell());
    await user.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    const dialog = screen.getByRole('dialog');
    const link = within(dialog).getByRole('link', { name: 'Administration' });
    link.addEventListener('click', (event) => event.preventDefault());
    await user.click(link);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ferme la superposition quand la fenêtre redevient assez large', async () => {
    const user = userEvent.setup();
    let onChange: (() => void) | undefined;
    const media = {
      matches: true,
      addEventListener: (_: string, handler: () => void) => {
        onChange = handler;
      },
      removeEventListener: () => undefined,
    };
    const queries: string[] = [];
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
      queries.push(query);
      return media as unknown as MediaQueryList;
    });
    render(shell());
    await user.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    expect(queries).toContain('(max-width: 1024px)');
    media.matches = false;
    onChange?.();
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('sous le seuil, le tiroir recouvre la page : la zone est inerte tant qu’il est là ; au-dessus, elle reste utilisable', () => {
    let onChange: (() => void) | undefined;
    const media = {
      matches: true,
      addEventListener: (_: string, handler: () => void) => {
        onChange = handler;
      },
      removeEventListener: () => undefined,
    };
    vi.spyOn(window, 'matchMedia').mockImplementation(() => media as unknown as MediaQueryList);
    const { container, rerender } = render(shell());
    const main = () => container.querySelector('main')!;
    // sans tiroir, rien n'est inerte
    expect(main().hasAttribute('inert')).toBe(false);
    rerender(shell({ drawer: <p>Détail</p>, drawerLabel: 'Détail du ticket' }));
    expect(main().hasAttribute('inert')).toBe(true);
    // la fenêtre s'élargit : le tiroir est à côté de la page, elle redevient utilisable
    media.matches = false;
    act(() => onChange?.());
    expect(main().hasAttribute('inert')).toBe(false);
    media.matches = true;
    act(() => onChange?.());
    expect(main().hasAttribute('inert')).toBe(true);
    // le tiroir se ferme : la page aussi redevient utilisable
    rerender(shell());
    expect(main().hasAttribute('inert')).toBe(false);
  });

  it('sous le seuil : la zone est inerte dès le rendu où le tiroir est là, et cesse de l’être dans celui où il part (avant tout rendu du focus)', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () =>
        ({
          matches: true,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    function Drawer() {
      useEffect(
        () => () => {
          // Le nettoyage du tiroir rend le focus à la page : elle ne doit plus être inerte à ce moment.
          seen.push(document.querySelector('main')!.hasAttribute('inert'));
        },
        [],
      );
      return <p>Détail</p>;
    }
    const seen: boolean[] = [];
    const { container, rerender } = render(shell({ drawer: <Drawer />, drawerLabel: 'Détail' }));
    expect(container.querySelector('main')!.hasAttribute('inert')).toBe(true);
    rerender(shell());
    expect(seen).toEqual([false]);
  });

  it('sous le seuil, le focus qui était dans la zone passe dans le tiroir ; le lien d’évitement mène au tiroir, pas à la zone inerte', () => {
    let onChange: (() => void) | undefined;
    const media = {
      matches: false,
      addEventListener: (_: string, handler: () => void) => {
        onChange = handler;
      },
      removeEventListener: () => undefined,
    };
    vi.spyOn(window, 'matchMedia').mockImplementation(() => media as unknown as MediaQueryList);
    render(
      shell({
        drawer: (
          <div tabIndex={-1} data-testid="panel">
            Détail
          </div>
        ),
        drawerLabel: 'Détail',
        children: <a href="/x">Un lien de la page</a>,
      }),
    );
    const link = screen.getByRole('link', { name: 'Un lien de la page' });
    link.focus();
    expect(screen.getByRole('link', { name: 'Aller au contenu' }).getAttribute('href')).toBe(
      '#content',
    );
    media.matches = true;
    act(() => onChange?.());
    expect(document.activeElement).toBe(screen.getByTestId('panel'));
    expect(screen.getByRole('link', { name: 'Aller au contenu' }).getAttribute('href')).toBe(
      '#detail',
    );
    expect(document.getElementById('detail')?.getAttribute('data-slot')).toBe('drawer');
  });

  it('sans barre basse ni bandeau, aucune de ces zones n’existe ; le bouton de menu de la barre haute reste', () => {
    const { container } = render(shell());
    expect(container.querySelector('.ath-shell__bottom')).toBeNull();
    expect(container.querySelector('.ath-shell__banner')).toBeNull();
    expect(container.querySelector('.ath-shell__section')).toBeNull();
    expect(container.querySelector('.ath-shell')?.hasAttribute('data-bottom-bar')).toBe(false);
  });

  it('la barre basse : ses entrées, puis « Menu » que la coque ajoute en dernier et qui ouvre le rail en superposition', async () => {
    const user = userEvent.setup();
    const { container } = render(
      shell({
        bottomBar: {
          label: 'Navigation mobile',
          items: [
            { id: 'work', label: 'Mon travail', icon: 'user', href: '/', current: true },
            {
              id: 'search',
              label: 'Chercher',
              icon: 'search',
              hasPopup: 'dialog',
              onPress: () => undefined,
            },
          ],
        },
      }),
    );
    expect(container.querySelector('.ath-shell')?.hasAttribute('data-bottom-bar')).toBe(true);
    const bar = screen.getByRole('navigation', { name: 'Navigation mobile' });
    expect(
      within(bar)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Mon travail', 'Chercher', 'Navigation']);
    // « Menu » ouvre la même couche que le bouton de la barre haute.
    const menu = within(bar).getByRole('button', { name: 'Navigation' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    await user.click(menu);
    expect(await screen.findByRole('dialog', { name: 'Navigation' })).toBeTruthy();
  });

  it('le bandeau et le sélecteur de section sont posés sous la barre haute, avant la zone de la page', () => {
    const { container } = render(
      shell({ banner: <p>Hors ligne</p>, sectionBar: <button type="button">Board</button> }),
    );
    const column = [...container.querySelector('.ath-shell__column')!.children].map(
      (c) => c.className,
    );
    expect(column).toEqual([
      'ath-shell__bar',
      'ath-shell__banner',
      'ath-shell__section',
      'ath-shell__body',
    ]);
  });

  it('axe : aucun défaut, fermé et avec la superposition ouverte', async () => {
    const user = userEvent.setup();
    const { container } = render(shell());
    expect(await violationsOf(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Ouvrir le menu' }));
    expect(await violationsOf(document.body)).toEqual([]);
  });
});
