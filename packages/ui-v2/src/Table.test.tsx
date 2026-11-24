import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';
import { Table, type TableColumn, type TableMessages, type TableProps } from './Table';
import { violationsOf } from './test-utils';

/**
 * jsdom ne calcule aucune mise en page : la fenêtre du tableau (200 px), les hauteurs des sondes (ligne 40, groupe 36, en-tête 36) et la
 * largeur d'une cellule d'en-tête (100) sont posées ici, comme la feuille de style les donnerait. Les jetons que le tableau lit
 * (bornes de la largeur, pas) sont posés dans une feuille, comme le thème.
 */
const VIEWPORT = 200;
const ROW = 40;
const GROUP = 36;
const HEAD = 36;
let cellWidth = 100;
let textBox = 0;
let tokens: HTMLStyleElement;
const scrolled = vi.fn();

beforeEach(() => {
  tokens = document.createElement('style');
  tokens.textContent =
    '*{--ath-table-col-min:64px;--ath-table-col-max:640px;--ath-table-resize-step:16px}';
  document.head.append(tokens);
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? VIEWPORT : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? 800 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ath-table') ? VIEWPORT : 0;
    },
  });
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const probe = this.dataset['probe'];
    const height = probe === 'row' ? ROW : probe === 'group' ? GROUP : probe === 'head' ? HEAD : 0;
    const width = this.classList.contains('ath-table__cell--head')
      ? cellWidth
      : this.classList.contains('ath-table__text')
        ? textBox
        : 0;
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON() {},
    };
  };
  Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    const top = typeof options === 'object' ? (options.top ?? 0) : 0;
    this.scrollTop = top;
    scrolled(top);
    this.dispatchEvent(new Event('scroll'));
  } as Element['scrollTo'];
});
afterEach(() => {
  cellWidth = 100;
  textBox = 0;
  tokens.remove();
  scrolled.mockReset();
});

interface Req {
  id: string;
  key: string;
  title: string;
  state: string;
  module: string;
  links: number;
}

const MODULES = ['3.2 Modes et reprise', '4.1 Interfaces bord et sol', '5.0 Sécurité'];
function makeRows(count: number): Req[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `r${i}`,
    key: `SAT1-REQ-${String(i).padStart(4, '0')}`,
    title: `Exigence numéro ${count - i}`,
    state: i % 3 === 0 ? 'En revue' : 'Validée',
    module: MODULES[i % MODULES.length]!,
    links: (i * 7) % 11,
  }));
}

const messages: TableMessages = {
  selectAll: 'Sélectionner toutes les lignes',
  selectRow: (label) => `Sélectionner ${label}`,
  resizeColumn: (header) => `Largeur de la colonne ${header}`,
  group: (label, count) => `${label}, ${count} lignes`,
  selectedCount: (count) =>
    count === 0 ? 'Aucune ligne sélectionnée' : `${count} lignes sélectionnées`,
  hint: 'Flèches pour naviguer, X pour sélectionner, F2 pour modifier.',
};

const columns: TableColumn<Req>[] = [
  { id: 'key', header: 'Clé', accessor: (r) => r.key, width: 'lg', kind: 'key' },
  {
    id: 'title',
    header: 'Titre',
    accessor: (r) => r.title,
    width: 'grow',
    edit: {
      label: (r) => `Titre de ${r.key}`,
      validate: (v) => (v.trim() === '' ? 'Le titre ne peut pas être vide.' : null),
      onCommit: () => undefined,
    },
  },
  { id: 'state', header: 'État', accessor: (r) => r.state, width: 'sm' },
  { id: 'links', header: 'Liens', accessor: (r) => r.links, width: 'xs', kind: 'number' },
];

type Props = Partial<TableProps<Req>>;
function Example(props: Props & { count?: number }) {
  const { count = 12, ...rest } = props;
  return (
    <Table<Req>
      label="Exigences"
      columns={columns}
      rows={makeRows(count)}
      getRowId={(r) => r.id}
      getRowLabel={(r) => r.key}
      messages={messages}
      {...rest}
    />
  );
}

const grid = () => screen.getByLabelText('Exigences', { selector: '.ath-table' });
const bodyRows = () => within(grid()).getAllByRole('row').slice(1);
const rowOf = (key: string) =>
  within(grid())
    .getAllByRole('row')
    .find((r) => r.textContent?.includes(key))!;
const cellOf = (key: string, header: string) => {
  const index = ['Sélectionner', 'Clé', 'Titre', 'État', 'Liens'].indexOf(header);
  const cells = within(rowOf(key)).getAllByRole('gridcell');
  return cells[Math.max(0, index - (columns.length + 1 - cells.length) - 0)]!;
};
const headerOf = (name: string) => within(grid()).getByRole('columnheader', { name });
const keysShown = () => bodyRows().map((r) => /SAT1-REQ-\d{4}/.exec(r.textContent ?? '')?.[0]);
const tabStops = () => grid().querySelectorAll('[data-ath-pos][tabindex="0"]');

describe('Table : structure', () => {
  it('est une grille nommée qui annonce ses lignes et ses colonnes, et se décrit par ses touches', () => {
    render(<Example selectable />);
    const g = grid();
    expect(g.getAttribute('aria-rowcount')).toBe('13');
    expect(g.getAttribute('aria-colcount')).toBe('5');
    expect(g.getAttribute('aria-multiselectable')).toBe('true');
    const hint = document.getElementById(g.getAttribute('aria-describedby')!);
    expect(hint?.textContent).toBe(messages.hint);
    expect(
      within(g)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['', 'Clé', 'Titre', 'État', 'Liens']);
  });

  it('n’a aucune violation d’accessibilité, avec cases, groupes, ligne ouverte et en-tête trié', async () => {
    const { container } = render(
      <Example
        selectable
        groupBy={{ id: 'module', key: (r) => r.module }}
        activeRowId="r3"
        defaultSort={{ id: 'title', direction: 'asc' }}
      />,
    );
    expect(await violationsOf(container)).toEqual([]);
  });

  it('ne pose aucune balise <style> (CSP)', () => {
    const before = document.querySelectorAll('style').length;
    render(<Example selectable />);
    expect(document.querySelectorAll('style').length).toBe(before);
  });

  it('écrit les lignes dans leur colonne : la clé en police à chasse fixe sans traduction, les nombres alignés', () => {
    render(<Example />);
    const row = rowOf('SAT1-REQ-0001');
    const cells = within(row).getAllByRole('gridcell');
    expect(cells[0]!.classList.contains('ath-table__cell--key')).toBe(true);
    expect(cells[0]!.querySelector('[translate="no"]')).not.toBeNull();
    expect(cells[3]!.classList.contains('ath-table__cell--number')).toBe(true);
  });

  it('sans ligne, le tableau n’a que son en-tête et l’état vide s’écrit dessous', () => {
    render(<Example count={0} empty={<p>Aucune exigence ne correspond.</p>} />);
    expect(grid().getAttribute('aria-rowcount')).toBe('1');
    expect(screen.getByText('Aucune exigence ne correspond.')).toBeTruthy();
  });

  it('la variante riche et le pied de tableau sont rendus', () => {
    const { container } = render(<Example variant="rich" footer={<span>12 exigences</span>} />);
    expect(container.querySelector('.ath-table-wrap--rich')).not.toBeNull();
    expect(screen.getByText('12 exigences')).toBeTruthy();
  });
});

describe('Table : virtualisation', () => {
  it('10 000 lignes : seules celles de la fenêtre et leur marge existent dans la page', () => {
    render(<Example count={10_000} />);
    const rows = bodyRows();
    expect(grid().getAttribute('aria-rowcount')).toBe('10001');
    // Fenêtre de 200 px à 40 px la ligne : 5 lignes, plus 8 de marge au-dessous.
    expect(rows.length).toBeLessThanOrEqual(5 + 8 + 1);
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows[0]!.getAttribute('aria-rowindex')).toBe('2');
    expect(grid().querySelectorAll('.ath-table__body > .ath-table__row').length).toBe(rows.length);
  });

  it('chaque ligne est posée par une propriété personnalisée, la liste entière a sa hauteur', () => {
    render(<Example count={10_000} />);
    const body = grid().querySelector<HTMLElement>('.ath-table__body')!;
    expect(body.style.getPropertyValue('--table-total')).toBe(`${10_000 * ROW}px`);
    const second = bodyRows()[1]!;
    expect(second.style.getPropertyValue('--table-y')).toBe(`${ROW}px`);
    expect(second.getAttribute('style')).not.toMatch(/height|top|transform/);
  });

  it('Ctrl+Fin va à la dernière ligne : elle est montée, le focus y est', async () => {
    const user = userEvent.setup();
    render(<Example count={10_000} />);
    await user.tab();
    await user.keyboard('{Control>}{End}{/Control}');
    expect(screen.getByText('SAT1-REQ-9999')).toBeTruthy();
    const active = document.activeElement as HTMLElement;
    expect(active.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-9999');
    expect(scrolled).toHaveBeenCalled();
  });

  it('une ligne qui garde le focus reste montée quand on fait défiler au loin', async () => {
    const user = userEvent.setup();
    render(<Example count={10_000} />);
    await user.tab();
    const first = document.activeElement as HTMLElement;
    expect(first.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-0000');
    act(() => {
      grid().scrollTop = 4000;
      grid().dispatchEvent(new Event('scroll'));
    });
    expect(screen.getByText('SAT1-REQ-0000')).toBeTruthy();
    expect(screen.getByText('SAT1-REQ-0100')).toBeTruthy();
  });
});

describe('Table : tri', () => {
  it('un clic trie en croissant, un deuxième en décroissant, un troisième rend l’ordre des données ; aria-sort le dit', async () => {
    const user = userEvent.setup();
    render(<Example count={5} />);
    const original = keysShown();
    await user.click(headerOf('Titre'));
    expect(headerOf('Titre').getAttribute('aria-sort')).toBe('ascending');
    expect(keysShown()).toEqual([...original].reverse());
    await user.click(headerOf('Titre'));
    expect(headerOf('Titre').getAttribute('aria-sort')).toBe('descending');
    expect(keysShown()).toEqual(original);
    await user.click(headerOf('Titre'));
    expect(headerOf('Titre').hasAttribute('aria-sort')).toBe(false);
    expect(keysShown()).toEqual(original);
  });

  it('les nombres se trient comme des nombres, une seule colonne porte aria-sort', async () => {
    const user = userEvent.setup();
    render(<Example count={12} />);
    await user.click(headerOf('Liens'));
    const links = bodyRows().map((r) => Number(within(r).getAllByRole('gridcell')[3]!.textContent));
    expect(links).toEqual([...links].sort((a, b) => a - b));
    await user.click(headerOf('Clé'));
    expect(headerOf('Liens').hasAttribute('aria-sort')).toBe(false);
    expect(headerOf('Clé').getAttribute('aria-sort')).toBe('ascending');
  });

  it('Entrée et Espace sur un en-tête trient aussi', async () => {
    const user = userEvent.setup();
    render(<Example count={5} />);
    headerOf('Titre').focus();
    await user.keyboard('{Enter}');
    expect(headerOf('Titre').getAttribute('aria-sort')).toBe('ascending');
    await user.keyboard(' ');
    expect(headerOf('Titre').getAttribute('aria-sort')).toBe('descending');
  });

  it('un tri contrôlé se lit de l’appelant et le prévient', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(
      <Example count={5} sort={{ id: 'key', direction: 'desc' }} onSortChange={onSortChange} />,
    );
    expect(headerOf('Clé').getAttribute('aria-sort')).toBe('descending');
    await user.click(headerOf('Titre'));
    expect(onSortChange).toHaveBeenCalledWith({ id: 'title', direction: 'asc' });
    expect(headerOf('Clé').getAttribute('aria-sort')).toBe('descending');
  });

  it('une colonne non triable ne trie pas', async () => {
    const user = userEvent.setup();
    const fixed: TableColumn<Req>[] = columns.map((c) =>
      c.id === 'state' ? { ...c, sortable: false } : c,
    );
    render(<Example count={5} columns={fixed} />);
    await user.click(headerOf('État'));
    expect(headerOf('État').hasAttribute('aria-sort')).toBe(false);
  });
});

describe('Table : groupes', () => {
  const grouped = { id: 'module', key: (r: Req) => r.module };

  it('un en-tête de groupe nomme le groupe et son nombre de lignes, et dit s’il est ouvert', () => {
    render(<Example count={9} groupBy={grouped} />);
    const group = screen.getByRole('row', { name: '3.2 Modes et reprise, 3 lignes' });
    expect(group.getAttribute('aria-expanded')).toBe('true');
    expect(within(group).getByRole('gridcell').getAttribute('aria-colspan')).toBe('4');
  });

  it('un clic replie le groupe et retire ses lignes, un second clic le rouvre', async () => {
    const user = userEvent.setup();
    render(<Example count={9} groupBy={grouped} />);
    const group = () => screen.getByRole('row', { name: '3.2 Modes et reprise, 3 lignes' });
    expect(screen.queryByText('SAT1-REQ-0003')).toBeTruthy();
    await user.click(group());
    expect(group().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('SAT1-REQ-0003')).toBeNull();
    expect(screen.queryByText('SAT1-REQ-0000')).toBeNull();
    await user.click(group());
    expect(screen.queryByText('SAT1-REQ-0003')).toBeTruthy();
  });

  it('← replie, → déplie, Entrée bascule', async () => {
    const user = userEvent.setup();
    render(<Example count={9} groupBy={grouped} />);
    const group = () => screen.getByRole('row', { name: '3.2 Modes et reprise, 3 lignes' });
    within(group()).getByRole('gridcell').focus();
    await user.keyboard('{ArrowLeft}');
    expect(group().getAttribute('aria-expanded')).toBe('false');
    await user.keyboard('{ArrowRight}');
    expect(group().getAttribute('aria-expanded')).toBe('true');
    await user.keyboard('{Enter}');
    expect(group().getAttribute('aria-expanded')).toBe('false');
  });

  it('les groupes repliés viennent de l’appelant quand il les tient, et il est prévenu', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Example
        count={9}
        groupBy={grouped}
        collapsedGroups={new Set(['5.0 Sécurité'])}
        onCollapsedGroupsChange={onChange}
      />,
    );
    expect(
      screen.getByRole('row', { name: '5.0 Sécurité, 3 lignes' }).getAttribute('aria-expanded'),
    ).toBe('false');
    await user.click(screen.getByRole('row', { name: '3.2 Modes et reprise, 3 lignes' }));
    expect([...onChange.mock.calls[0]![0]].sort()).toEqual([
      '3.2 Modes et reprise',
      '5.0 Sécurité',
    ]);
  });

  it('le libellé d’un groupe peut être réécrit par l’appelant', () => {
    render(<Example count={6} groupBy={{ ...grouped, label: (key) => key.toUpperCase() }} />);
    expect(screen.getByText('5.0 SÉCURITÉ')).toBeTruthy();
  });
});

describe('Table : clavier', () => {
  it('un seul arrêt de Tab : la première cellule ; les autres ne sont pas dans l’ordre de Tab', async () => {
    const user = userEvent.setup();
    render(<Example selectable />);
    expect(tabStops().length).toBe(1);
    await user.tab();
    expect(document.activeElement).toBe(tabStops()[0]);
    expect(document.activeElement?.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-0000');
  });

  it('les flèches déplacent le focus de cellule en cellule, J et K aussi, et le seul arrêt de Tab suit', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.tab();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement?.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-0001');
    await user.keyboard('j');
    expect(document.activeElement?.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-0002');
    await user.keyboard('k{ArrowUp}');
    expect(document.activeElement?.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-0000');
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement?.textContent).toBe('Exigence numéro 12');
    expect(tabStops().length).toBe(1);
    expect(tabStops()[0]).toBe(document.activeElement);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toBe('Exigence numéro 11');
  });

  it('Début et Fin vont aux bords de la ligne, Ctrl+Début à l’en-tête, la flèche haute depuis la première ligne à l’en-tête', async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.tab();
    await user.keyboard('{End}');
    expect(document.activeElement?.textContent).toBe('0');
    await user.keyboard('{Home}');
    expect(document.activeElement?.textContent).toBe('SAT1-REQ-0000');
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement?.getAttribute('role')).toBe('columnheader');
    expect(document.activeElement?.textContent).toBe('Clé');
    await user.keyboard('{Control>}{End}{/Control}');
    expect(document.activeElement?.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-0011');
    await user.keyboard('{Control>}{Home}{/Control}');
    expect(document.activeElement?.getAttribute('role')).toBe('columnheader');
  });

  it('PageBas descend d’une fenêtre', async () => {
    const user = userEvent.setup();
    render(<Example count={100} />);
    await user.tab();
    await user.keyboard('{PageDown}');
    // 200 px de fenêtre moins 36 d’en-tête, ligne de 40 : 4 lignes.
    expect(document.activeElement?.closest('[role="row"]')?.textContent).toContain('SAT1-REQ-0004');
  });

  it('les touches J, K et X restent au champ de saisie quand on écrit dedans', async () => {
    const user = userEvent.setup();
    render(<Example selectable />);
    await user.tab();
    await user.keyboard('{ArrowRight}{ArrowRight}{F2}');
    const input = screen.getByRole('textbox', { name: 'Titre de SAT1-REQ-0000' });
    await user.clear(input);
    await user.keyboard('jkx');
    expect((input as HTMLInputElement).value).toBe('jkx');
    expect(rowOf('SAT1-REQ-0000').getAttribute('aria-selected')).toBe('false');
  });
});

describe('Table : sélection', () => {
  const selectedKeys = () =>
    bodyRows()
      .filter((r) => r.getAttribute('aria-selected') === 'true')
      .map((r) => /SAT1-REQ-\d{4}/.exec(r.textContent ?? '')![0]);

  it('chaque ligne a sa case nommée par sa clé, l’en-tête a la sienne', () => {
    render(<Example selectable />);
    expect(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0003' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: messages.selectAll })).toBeTruthy();
    expect(bodyRows()[0]!.getAttribute('aria-selected')).toBe('false');
  });

  it('un tableau non sélectionnable n’a ni case ni aria-selected', () => {
    render(<Example />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(bodyRows()[0]!.hasAttribute('aria-selected')).toBe(false);
    expect(grid().hasAttribute('aria-multiselectable')).toBe(false);
  });

  it('X bascule la ligne focalisée, Espace aussi, et le nombre est annoncé', async () => {
    const user = userEvent.setup();
    render(<Example selectable />);
    const status = () => screen.getByRole('status').textContent;
    expect(status()).toBe('Aucune ligne sélectionnée');
    await user.tab();
    await user.keyboard('x');
    expect(selectedKeys()).toEqual(['SAT1-REQ-0000']);
    expect(status()).toBe('1 lignes sélectionnées');
    await user.keyboard('{ArrowDown}x{ArrowDown}');
    await user.keyboard(' ');
    expect(selectedKeys()).toEqual(['SAT1-REQ-0000', 'SAT1-REQ-0001', 'SAT1-REQ-0002']);
    await user.keyboard('x');
    expect(selectedKeys()).toEqual(['SAT1-REQ-0000', 'SAT1-REQ-0001']);
  });

  it('un clic sur la case bascule la ligne sans ouvrir la ligne', async () => {
    const user = userEvent.setup();
    const onRowOpen = vi.fn();
    render(<Example selectable onRowOpen={onRowOpen} />);
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0002' }));
    expect(selectedKeys()).toEqual(['SAT1-REQ-0002']);
    expect(onRowOpen).not.toHaveBeenCalled();
  });

  it('Maj+↓ étend la plage depuis la ligne de départ, Maj+↑ la raccourcit', async () => {
    const user = userEvent.setup();
    render(<Example selectable />);
    await user.tab();
    await user.keyboard('{ArrowDown}{Shift>}{ArrowDown}{ArrowDown}{/Shift}');
    expect(selectedKeys()).toEqual(['SAT1-REQ-0001', 'SAT1-REQ-0002', 'SAT1-REQ-0003']);
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(selectedKeys()).toEqual(['SAT1-REQ-0001', 'SAT1-REQ-0002']);
  });

  it('Maj+clic sélectionne la plage depuis la dernière ligne basculée, Ctrl+clic ajoute une ligne', async () => {
    const user = userEvent.setup();
    render(<Example selectable />);
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0001' }));
    await user.keyboard('{Shift>}');
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0004' }));
    await user.keyboard('{/Shift}');
    expect(selectedKeys()).toEqual([
      'SAT1-REQ-0001',
      'SAT1-REQ-0002',
      'SAT1-REQ-0003',
      'SAT1-REQ-0004',
    ]);
    await user.keyboard('{Control>}');
    await user.click(within(rowOf('SAT1-REQ-0007')).getAllByRole('gridcell')[1]!);
    await user.keyboard('{/Control}');
    expect(selectedKeys()).toContain('SAT1-REQ-0007');
  });

  it('Ctrl+A prend toutes les lignes, Échap les relâche, la case d’en-tête est mixte entre les deux', async () => {
    const user = userEvent.setup();
    render(<Example selectable count={6} />);
    const all = () =>
      screen.getByRole('checkbox', { name: messages.selectAll }) as HTMLInputElement;
    await user.tab();
    await user.keyboard('x');
    expect(all().indeterminate).toBe(true);
    await user.keyboard('{Control>}a{/Control}');
    expect(selectedKeys().length).toBe(6);
    expect(all().checked).toBe(true);
    await user.keyboard('{Escape}');
    expect(selectedKeys()).toEqual([]);
    await user.click(all());
    expect(selectedKeys().length).toBe(6);
    await user.click(all());
    expect(selectedKeys()).toEqual([]);
  });

  it('une plage ne traverse pas un groupe replié', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Example
        selectable
        count={9}
        groupBy={{ id: 'module', key: (r) => r.module }}
        defaultCollapsedGroups={new Set(['4.1 Interfaces bord et sol'])}
        onSelectedIdsChange={onChange}
      />,
    );
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0000' }));
    await user.keyboard('{Shift>}');
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0002' }));
    await user.keyboard('{/Shift}');
    // Affichage : 0, 3, 6 (3.2), puis le groupe replié (1, 4, 7), puis 2 (5.0) : la plage s'arrête avant les lignes cachées.
    const last = [...onChange.mock.calls.at(-1)![0]].sort();
    expect(last).toEqual(['r0', 'r2', 'r3', 'r6']);
  });

  it('la sélection de l’appelant l’emporte, et il est prévenu de chaque changement', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function Held() {
      const [ids, setIds] = useState<ReadonlySet<string>>(new Set(['r1']));
      return (
        <Example
          selectable
          selectedIds={ids}
          onSelectedIdsChange={(next) => {
            onChange(next);
            setIds(next);
          }}
        />
      );
    }
    render(<Held />);
    expect(selectedKeys()).toEqual(['SAT1-REQ-0001']);
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner SAT1-REQ-0003' }));
    expect([...onChange.mock.calls[0]![0]].sort()).toEqual(['r1', 'r3']);
  });
});

describe('Table : ouverture et ligne active', () => {
  it('Entrée et un clic ouvrent la ligne ; la ligne active est signalée sans être cochée', async () => {
    const user = userEvent.setup();
    const onRowOpen = vi.fn();
    render(<Example selectable onRowOpen={onRowOpen} activeRowId="r2" />);
    expect(rowOf('SAT1-REQ-0002').getAttribute('aria-current')).toBe('true');
    expect(rowOf('SAT1-REQ-0002').getAttribute('aria-selected')).toBe('false');
    expect(rowOf('SAT1-REQ-0001').hasAttribute('aria-current')).toBe(false);
    await user.click(within(rowOf('SAT1-REQ-0005')).getAllByRole('gridcell')[1]!);
    expect(onRowOpen).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'r5' }));
    await user.keyboard('{Enter}');
    expect(onRowOpen).toHaveBeenCalledTimes(2);
  });

  it('un clic avec Maj ou Ctrl sélectionne au lieu d’ouvrir', async () => {
    const user = userEvent.setup();
    const onRowOpen = vi.fn();
    render(<Example selectable onRowOpen={onRowOpen} />);
    await user.keyboard('{Control>}');
    await user.click(within(rowOf('SAT1-REQ-0005')).getAllByRole('gridcell')[1]!);
    await user.keyboard('{/Control}');
    expect(onRowOpen).not.toHaveBeenCalled();
    expect(rowOf('SAT1-REQ-0005').getAttribute('aria-selected')).toBe('true');
  });
});

describe('Table : édition en cellule', () => {
  function Editable(props: { onCommit: (row: Req, value: string) => void }) {
    const edited: TableColumn<Req>[] = columns.map((c) =>
      c.id === 'title' && c.edit ? { ...c, edit: { ...c.edit, onCommit: props.onCommit } } : c,
    );
    return <Example count={4} columns={edited} />;
  }
  const titleCell = (key: string) => within(rowOf(key)).getAllByRole('gridcell')[1]!;

  it('F2 ouvre un champ nommé, Entrée valide la valeur changée, le focus revient à la cellule', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<Editable onCommit={onCommit} />);
    titleCell('SAT1-REQ-0001').focus();
    await user.keyboard('{F2}');
    const input = screen.getByRole('textbox', { name: 'Titre de SAT1-REQ-0001' });
    expect(document.activeElement).toBe(input);
    expect((input as HTMLInputElement).value).toBe('Exigence numéro 3');
    await user.clear(input);
    await user.type(input, 'Reprise sous 2 s{Enter}');
    expect(onCommit).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r1' }),
      'Reprise sous 2 s',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(titleCell('SAT1-REQ-0001'));
  });

  it('le double clic ouvre le champ, Échap l’annule sans rien écrire', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<Editable onCommit={onCommit} />);
    await user.dblClick(titleCell('SAT1-REQ-0002'));
    const input = screen.getByRole('textbox', { name: 'Titre de SAT1-REQ-0002' });
    await user.type(input, 'abc{Escape}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(titleCell('SAT1-REQ-0002'));
  });

  it('une valeur inchangée n’appelle rien, une valeur refusée garde le champ ouvert et dit pourquoi', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<Editable onCommit={onCommit} />);
    titleCell('SAT1-REQ-0000').focus();
    await user.keyboard('{F2}{Enter}');
    expect(onCommit).not.toHaveBeenCalled();
    titleCell('SAT1-REQ-0000').focus();
    await user.keyboard('{F2}');
    const input = screen.getByRole('textbox', { name: 'Titre de SAT1-REQ-0000' });
    await user.clear(input);
    await user.keyboard('{Enter}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Le titre ne peut pas être vide.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
    await user.type(input, 'Titre{Enter}');
    expect(onCommit).toHaveBeenCalledWith(expect.anything(), 'Titre');
  });

  it('sortir du champ valide la valeur ; une valeur refusée est abandonnée', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<Editable onCommit={onCommit} />);
    titleCell('SAT1-REQ-0001').focus();
    await user.keyboard('{F2}');
    await user.type(screen.getByRole('textbox'), ' bis');
    fireEvent.blur(screen.getByRole('textbox'));
    expect(onCommit).toHaveBeenCalledWith(expect.anything(), 'Exigence numéro 3 bis');
    titleCell('SAT1-REQ-0002').focus();
    await user.keyboard('{F2}');
    await user.clear(screen.getByRole('textbox'));
    fireEvent.blur(screen.getByRole('textbox'));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('une cellule sans édition ignore F2 et le double clic', async () => {
    const user = userEvent.setup();
    render(<Editable onCommit={vi.fn()} />);
    await user.dblClick(within(rowOf('SAT1-REQ-0001')).getAllByRole('gridcell')[0]!);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('Table : largeur des colonnes', () => {
  const template = () => grid().style.getPropertyValue('--table-cols');
  const handle = (name: string) =>
    screen.getByRole('separator', { name: `Largeur de la colonne ${name}` });

  it('le gabarit lit les jetons de largeur ; chaque colonne redimensionnable a sa poignée nommée', () => {
    render(<Example selectable />);
    expect(template()).toBe(
      'var(--table-select-w) var(--ath-table-col-lg) minmax(var(--ath-table-col-grow), 1fr) var(--ath-table-col-sm) var(--ath-table-col-xs)',
    );
    expect(screen.getAllByRole('separator').length).toBe(4);
    expect(handle('Titre').getAttribute('aria-valuemin')).toBe('64');
    expect(handle('Titre').getAttribute('aria-valuemax')).toBe('640');
    expect(handle('Titre').getAttribute('aria-valuenow')).toBe(String(cellWidth));
  });

  it('au clavier sur la poignée : → élargit d’un pas, ← rétrécit, Début et Fin vont aux bornes', async () => {
    const user = userEvent.setup();
    const onColumnSizesChange = vi.fn();
    render(<Example onColumnSizesChange={onColumnSizesChange} />);
    handle('Titre').focus();
    await user.keyboard('{ArrowRight}');
    expect(template()).toContain('116px');
    expect(handle('Titre').getAttribute('aria-valuenow')).toBe('116');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(template()).toContain('84px');
    await user.keyboard('{End}');
    expect(template()).toContain('640px');
    await user.keyboard('{Home}');
    expect(template()).toContain('64px');
    expect(onColumnSizesChange).toHaveBeenLastCalledWith({ title: 64 });
  });

  it('Alt+→ et Alt+← sur l’en-tête font de même, sans dépasser les bornes', async () => {
    const user = userEvent.setup();
    render(<Example />);
    headerOf('Titre').focus();
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    expect(template()).toContain('116px');
    cellWidth = 66;
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(template()).toContain('64px');
    cellWidth = 630;
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    expect(template()).toContain('640px');
  });

  it('la largeur choisie au départ est reprise et une colonne non redimensionnable n’a pas de poignée', () => {
    const fixed: TableColumn<Req>[] = columns.map((c) =>
      c.id === 'state' ? { ...c, resizable: false } : c,
    );
    render(<Example columns={fixed} defaultColumnSizes={{ title: 280 }} />);
    expect(template()).toContain('280px');
    expect(screen.queryByRole('separator', { name: 'Largeur de la colonne État' })).toBeNull();
    expect(screen.getAllByRole('separator').length).toBe(3);
  });
});

describe('Table : la poignée de largeur ne trie pas', () => {
  const handle = (name: string) =>
    within(headerOf(name)).getByRole('separator', { name: `Largeur de la colonne ${name}` });

  it('un clic sur l’en-tête trie, un clic puis un glisser sur la poignée laissent aria-sort inchangé', async () => {
    const user = userEvent.setup();
    render(<Example />);
    expect(headerOf('Titre').getAttribute('aria-sort')).toBeNull();
    await user.pointer([
      { keys: '[MouseLeft>]', target: handle('Titre') },
      { coords: { x: 30, y: 0 } },
      { keys: '[/MouseLeft]' },
    ]);
    await user.click(handle('Titre'));
    expect(headerOf('Titre').getAttribute('aria-sort')).toBeNull();
    await user.click(within(headerOf('Titre')).getByText('Titre'));
    expect(headerOf('Titre').getAttribute('aria-sort')).toBe('ascending');
    // Même état trié : la poignée ne le change pas non plus.
    await user.click(handle('Titre'));
    expect(headerOf('Titre').getAttribute('aria-sort')).toBe('ascending');
  });
});

describe('Table : texte entier d’une cellule coupée', () => {
  let cut = true;
  beforeEach(() => {
    cut = true;
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('ath-table__text') && cut ? 300 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.classList.contains('ath-table')) return 800;
        return this.classList.contains('ath-table__text') ? 100 : 0;
      },
    });
  });
  afterEach(() => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['scrollWidth'];
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['clientWidth'];
  });

  const composed: TableColumn<Req>[] = [
    ...columns.slice(0, 1),
    {
      id: 'title',
      header: 'Titre',
      accessor: (r) => r.title,
      width: 'grow',
      cell: (r) => <b>{r.title.toUpperCase()}</b>,
      fullText: (r) => `${r.key} ${r.title}`,
    },
    {
      id: 'state',
      header: 'État',
      accessor: (r) => r.state,
      width: 'sm',
      cell: (r) => <i>{r.state}</i>,
    },
  ];
  const cellAt = (key: string, header: string) =>
    within(rowOf(key)).getAllByRole('gridcell')[header === 'Titre' ? 1 : 2]!;
  const tip = () => grid().querySelector('.ath-table__tip');

  it('une cellule composée coupée montre son texte entier au focus, au survol, et Échap le ferme', async () => {
    const user = userEvent.setup();
    render(<Example columns={composed} />);
    expect(tip()).toBeNull();
    act(() => cellAt('SAT1-REQ-0001', 'Titre').focus());
    expect(tip()?.textContent).toBe('SAT1-REQ-0001 Exigence numéro 11');
    expect(tip()?.closest('[role="gridcell"]')).toBe(cellAt('SAT1-REQ-0001', 'Titre'));
    await user.keyboard('{Escape}');
    expect(tip()).toBeNull();
    // Le pointeur le montre aussi, et sa sortie le retire.
    await user.hover(cellAt('SAT1-REQ-0002', 'Titre'));
    expect(tip()?.textContent).toBe('SAT1-REQ-0002 Exigence numéro 10');
    await user.unhover(cellAt('SAT1-REQ-0002', 'Titre'));
    expect(tip()).toBeNull();
  });

  it('une cellule composée sans texte entier, ou une cellule non coupée, n’a pas de bulle ; une cellule simple montre sa valeur', async () => {
    const user = userEvent.setup();
    render(<Example columns={composed} />);
    await user.hover(cellAt('SAT1-REQ-0001', 'État'));
    expect(tip()).toBeNull();
    await user.unhover(cellAt('SAT1-REQ-0001', 'État'));
    cut = false;
    await user.hover(cellAt('SAT1-REQ-0001', 'Titre'));
    expect(tip()).toBeNull();
    await user.unhover(cellAt('SAT1-REQ-0001', 'Titre'));
    cut = true;
    cleanup();
    render(<Example />);
    await user.hover(cellAt('SAT1-REQ-0001', 'Titre'));
    expect(tip()?.textContent).toBe('Exigence numéro 11');
    expect(grid().querySelector('[title]')).toBeNull();
  });

  it('une colonne élargie qui ne coupe plus le texte retire la bulle', async () => {
    const user = userEvent.setup();
    render(<Example columns={composed} />);
    await user.hover(cellAt('SAT1-REQ-0001', 'Titre'));
    expect(tip()).not.toBeNull();
    cut = false;
    const separator = within(headerOf('Titre')).getByRole('separator');
    separator.focus();
    await user.keyboard('{ArrowRight}');
    expect(tip()).toBeNull();
  });

  it('un texte coupé de moins d’un pixel (168,4 contre 168, que le défilement arrondit) montre la bulle ; à largeur égale, non', async () => {
    const user = userEvent.setup();
    cut = false;
    let textWidth = 168.4;
    textBox = 168;
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        width: textWidth,
        height: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON() {},
      }),
    });
    try {
      render(<Example />);
      const cell = within(rowOf('SAT1-REQ-0001')).getAllByRole('gridcell')[1]!;
      await user.hover(cell);
      expect(tip()?.textContent).toBe('Exigence numéro 11');
      await user.unhover(cell);
      textWidth = 168;
      await user.hover(cell);
      expect(tip()).toBeNull();
    } finally {
      delete (Range.prototype as unknown as Record<string, unknown>)['getBoundingClientRect'];
    }
  });

  it('Échap ferme une bulle ouverte au survol, même quand le focus est ailleurs', async () => {
    const user = userEvent.setup();
    render(<Example columns={composed} />);
    await user.hover(cellAt('SAT1-REQ-0001', 'Titre'));
    expect(tip()).not.toBeNull();
    expect(grid().contains(document.activeElement)).toBe(false);
    await user.keyboard('{Escape}');
    expect(tip()).toBeNull();
  });

  it('Échap ferme la bulle sans fermer la modale qui contient le tableau', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<InModal onOpenChange={onOpenChange} columns={composed} />);
    await user.hover(cellAt('SAT1-REQ-0001', 'Titre'));
    expect(grid().querySelector('.ath-table__tip')).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(grid().querySelector('.ath-table__tip')).toBeNull();
    expect(closed(onOpenChange)).toBe(0);
  });

  it('la bulle se place sous la cellule, ou au-dessus quand la place manque en bas, jamais sur elle', () => {
    render(<Example columns={composed} />);
    act(() => cellAt('SAT1-REQ-0001', 'Titre').focus());
    expect(tip()?.getAttribute('data-placement')).toMatch(/^(below|above)$/);
    expect(rowOf('SAT1-REQ-0001').hasAttribute('data-tip')).toBe(true);
  });

  it('n’a aucune violation d’accessibilité avec la bulle ouverte', async () => {
    const { container } = render(<Example columns={composed} />);
    act(() => cellAt('SAT1-REQ-0001', 'Titre').focus());
    expect(tip()).not.toBeNull();
    expect(await violationsOf(container)).toEqual([]);
  });
});

/** Un tableau dans une modale ouverte : `Échap` y est à la fois celui du tableau et celui de la couche. */
function InModal({ onOpenChange, ...rest }: Props & { onOpenChange: (open: boolean) => void }) {
  return (
    <Modal title="Choisir des exigences" closeLabel="Fermer" isOpen onOpenChange={onOpenChange}>
      <Example count={4} selectable {...rest} />
    </Modal>
  );
}
const closed = (fn: ReturnType<typeof vi.fn>) =>
  fn.mock.calls.filter(([open]) => open === false).length;

describe('Table dans une modale : Échap ne ferme que ce que le tableau tient', () => {
  const edited: TableColumn<Req>[] = columns.map((c) =>
    c.id === 'title' && c.edit ? { ...c, edit: { ...c.edit, onCommit: () => undefined } } : c,
  );
  const selectedKeys = () =>
    bodyRows()
      .filter((r) => r.getAttribute('aria-selected') === 'true')
      .map((r) => /SAT1-REQ-\d{4}/.exec(r.textContent ?? '')![0]);

  it('Échap relâche la sélection sans fermer la modale ; un second Échap la ferme', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<InModal onOpenChange={onOpenChange} columns={edited} />);
    await user.click(within(rowOf('SAT1-REQ-0001')).getAllByRole('gridcell')[1]!);
    await user.keyboard('x');
    expect(selectedKeys()).toEqual(['SAT1-REQ-0001']);
    await user.keyboard('{Escape}');
    expect(selectedKeys()).toEqual([]);
    expect(closed(onOpenChange)).toBe(0);
    await user.keyboard('{Escape}');
    expect(closed(onOpenChange)).toBe(1);
  });

  it('Échap annule l’édition en cellule sans fermer la modale', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<InModal onOpenChange={onOpenChange} columns={edited} />);
    await user.dblClick(within(rowOf('SAT1-REQ-0002')).getAllByRole('gridcell')[2]!);
    const input = screen.getByRole('textbox', { name: 'Titre de SAT1-REQ-0002' });
    await user.type(input, 'abc{Escape}');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(closed(onOpenChange)).toBe(0);
  });
});
