import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import {
  CommandPalette,
  CommandPanel,
  type CommandGroup,
  type CommandItem,
  type CommandOpenHow,
  type CommandPaletteMessages,
} from './CommandPalette';
import { violationsOf } from './test-utils';

beforeAll(() => {
  // jsdom n'a pas `scrollIntoView`, que cmdk appelle pour garder la ligne choisie à l'écran.
  Element.prototype.scrollIntoView ??= () => undefined;
});

const MESSAGES: CommandPaletteMessages = {
  label: 'Palette de commandes',
  inputLabel: 'Rechercher ou exécuter une commande',
  placeholder: 'Un ticket, une vue, une action',
  listLabel: 'Résultats',
  commandsMode: 'Commandes seules',
  empty: (query) => `Aucun résultat pour « ${query} ». Essayez une clé ou retirez un mot.`,
  searching: 'Recherche en cours…',
  results: (count) => (count === 1 ? '1 résultat' : `${count} résultats`),
  open: 'Ouvrir',
  run: 'Exécuter',
  shortcut: (keys) => `Raccourci : ${keys.join(' puis ')}`,
  footer: {
    navigate: 'parcourir',
    open: 'ouvrir',
    drawer: 'ouvrir dans le tiroir',
    commands: 'commandes seules',
    close: 'fermer',
  },
  keys: { ctrl: 'Ctrl', escape: 'Échap' },
};

const GROUPS: CommandGroup[] = [
  {
    id: 'tickets',
    heading: 'Tickets',
    items: [
      {
        id: 'req',
        label: 'Délai de reprise après reset watchdog',
        ticketKey: 'SAT1-REQ-0042',
        type: { letter: 'R', label: 'Exigence' },
      },
      {
        id: 'tc',
        label: 'Reset watchdog à froid',
        ticketKey: 'SAT1-TC-0119',
        type: { letter: 'T', label: 'Cas de test', tone: 'blue' },
        meta: 'Échec',
        metaState: 'blocking',
      },
      {
        id: 'spr',
        label: 'Watchdog non réarmé en mode survie',
        ticketKey: 'SAT1-SPR-0049',
        type: { letter: 'A', label: 'Anomalie', tone: 'red' },
      },
    ],
  },
  {
    id: 'actions',
    heading: 'Actions',
    items: [
      {
        id: 'create',
        label: 'Créer une anomalie dans SAT1 liée à « watchdog »',
        kind: 'run',
        icon: 'plus',
        chord: ['C', 'A'],
      },
      {
        id: 'transition',
        label: 'Passer SAT1-REQ-0042 à « Validée »',
        kind: 'run',
        icon: 'arrow-right',
        chord: ['T'],
      },
      {
        id: 'impact',
        label: 'Analyser l’impact d’une modification de SAT1-REQ-0042',
        kind: 'run',
        icon: 'link',
        alwaysShown: true,
      },
    ],
  },
  {
    id: 'views',
    heading: 'Vues et documents',
    items: [
      {
        id: 'matrix',
        label: 'Matrice Exigences × Cas de test',
        icon: 'layout-grid',
        meta: 'SAT1 · Traçabilité',
      },
      { id: 'doc', label: 'URD §5.3 — Gestion des resets', icon: 'file', meta: 'StrictDoc' },
    ],
  },
];

interface HarnessProps {
  groups?: CommandGroup[];
  startOpen?: boolean;
  initialQuery?: string;
  filter?: 'local' | 'none';
  /** Sans portée : pas de puce. */
  noScope?: boolean;
  onSelect?: (item: CommandItem, how: CommandOpenHow) => void;
  onOpenChange?: (open: boolean) => void;
  busy?: boolean;
  notice?: string;
  marking?: { text: string; detail?: string };
  drawerShortcut?: boolean;
}

/** Une page avec son bouton, hors de la palette : l'état d'ouverture et le texte sont tenus ici, comme le fait l'appelant. */
function Harness({
  groups = GROUPS,
  startOpen = true,
  initialQuery = '',
  filter,
  noScope = false,
  onSelect = () => undefined,
  onOpenChange,
  busy,
  notice,
  marking,
  drawerShortcut,
}: HarnessProps) {
  const [open, setOpen] = useState(startOpen);
  const [query, setQuery] = useState(initialQuery);
  return (
    <>
      <main>
        <Button onPress={() => setOpen(true)}>Rechercher</Button>
      </main>
      <CommandPalette
        isOpen={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery('');
          onOpenChange?.(next);
        }}
        query={query}
        onQueryChange={setQuery}
        groups={groups}
        {...(noScope ? {} : { scope: 'Dans SAT1' })}
        {...(filter ? { filter } : {})}
        {...(busy ? { busy } : {})}
        {...(notice ? { notice } : {})}
        {...(marking ? { marking } : {})}
        {...(drawerShortcut === undefined ? {} : { drawerShortcut })}
        messages={MESSAGES}
        onSelect={onSelect}
      />
    </>
  );
}

const input = () => screen.getByRole('combobox', { name: MESSAGES.inputLabel });
const options = () => screen.getAllByRole('option');
const selectedOption = () => options().find((o) => o.getAttribute('aria-selected') === 'true');
const optionNamed = (re: RegExp) => screen.getByRole('option', { name: re });

describe('CommandPalette : ouverture et structure', () => {
  it('fermée, elle ne rend rien', () => {
    render(<Harness startOpen={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('s’ouvre en boîte de dialogue nommée, et le focus entre dans le champ', async () => {
    render(<Harness />);
    const dialog = await screen.findByRole('dialog', { name: MESSAGES.label });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(input()));
    expect(input().getAttribute('placeholder')).toBe(MESSAGES.placeholder);
  });

  it('range les lignes en groupes nommés par leur titre, dans l’ordre donné', () => {
    render(<Harness />);
    const groups = screen.getAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-labelledby'))).toHaveLength(3);
    expect(
      screen.getByRole('group', { name: 'Tickets' }).querySelectorAll('[role="option"]'),
    ).toHaveLength(3);
    expect(
      screen.getByRole('group', { name: 'Actions' }).querySelectorAll('[role="option"]'),
    ).toHaveLength(3);
    expect(
      screen.getByRole('group', { name: 'Vues et documents' }).querySelectorAll('[role="option"]'),
    ).toHaveLength(2);
    expect(screen.getByRole('listbox', { name: MESSAGES.listLabel })).toBeTruthy();
  });

  it('la première ligne est choisie, et le champ la désigne par aria-activedescendant', async () => {
    render(<Harness />);
    await waitFor(() => expect(selectedOption()).toBeTruthy());
    expect(selectedOption()).toBe(options()[0]);
    await waitFor(() =>
      expect(input().getAttribute('aria-activedescendant')).toBe(options()[0]!.id),
    );
    expect(input().getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
  });

  it('aria-activedescendant suit la ligne choisie : à l’ouverture, après une saisie qui change la première ligne, après une flèche', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const described = () => [
      input().getAttribute('aria-activedescendant'),
      screen.getByRole('listbox').getAttribute('aria-activedescendant'),
    ];
    const check = async () =>
      waitFor(() => {
        const row = selectedOption();
        expect(row).toBeTruthy();
        expect(described()).toEqual([row!.id, row!.id]);
      });
    await check();
    // La première ligne devient « Analyser l'impact » : l'ancienne n'est plus dans la liste.
    await user.type(input(), 'matrice');
    await check();
    expect(selectedOption()?.getAttribute('data-value')).toBe('impact');
    await user.keyboard('{ArrowDown}');
    await check();
    expect(selectedOption()?.getAttribute('data-value')).toBe('matrix');
    await user.clear(input());
    await check();
  });

  it('une ligne de ticket se lit : type, clé, libellé, puis le texte à droite', () => {
    render(<Harness />);
    const name = optionNamed(/SAT1-TC-0119/).textContent ?? '';
    expect(name).toMatch(/Cas de test\s+SAT1-TC-0119\s+Reset watchdog à froid\s+Échec/);
    // La lettre de la puce est décorative : seul le nom du type est lu.
    const badge = optionNamed(/SAT1-TC-0119/).querySelector('.ath-command__type')!;
    expect(badge.querySelector('[aria-hidden="true"]')?.textContent).toBe('T');
    expect(badge.className).toContain('ath-pill--blue');
    expect(
      optionNamed(/SAT1-REQ-0042 Délai/).querySelector('.ath-command__type')?.className,
    ).toContain('ath-pill--gray');
    expect(
      optionNamed(/SAT1-TC-0119/)
        .querySelector('.ath-command__key')
        ?.getAttribute('translate'),
    ).toBe('no');
  });

  it('un accord de touches est affiché et lu : « Raccourci : C puis A »', () => {
    render(<Harness />);
    const row = optionNamed(/Créer une anomalie/);
    const visible = row.querySelector('.ath-command__chord')!;
    expect(visible.getAttribute('aria-hidden')).toBe('true');
    expect([...visible.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual(['C', 'A']);
    expect(row.textContent).toContain('Raccourci : C puis A');
    expect(optionNamed(/Passer SAT1-REQ-0042/).textContent).toContain('Raccourci : T');
    expect(optionNamed(/Matrice/).querySelector('.ath-command__chord')).toBeNull();
  });

  it('l’indice « Ouvrir ↵ » ou « Exécuter ↵ » est décoratif : il n’entre pas dans le nom de la ligne', () => {
    render(<Harness />);
    const ticket = optionNamed(/Délai de reprise/);
    const hint = ticket.querySelector('.ath-command__hint')!;
    expect(hint.getAttribute('aria-hidden')).toBe('true');
    expect(hint.textContent).toContain('Ouvrir');
    expect(
      optionNamed(/Créer une anomalie/).querySelector('.ath-command__hint')?.textContent,
    ).toContain('Exécuter');
  });

  it('la légende des touches est dans la fenêtre, avec les noms de touche donnés par l’appelant', () => {
    render(<Harness />);
    const legend = screen.getByRole('dialog').querySelector('.ath-command__footer')!;
    expect(legend.textContent).toContain('↑↓');
    expect(legend.textContent).toContain('Ctrl ↵');
    expect(legend.textContent).toContain('ouvrir dans le tiroir');
    expect(legend.textContent).toContain('commandes seules');
    expect(legend.textContent).toContain('Échap');
  });

  it('n’ajoute aucune balise <style> au document (CSP de production)', async () => {
    const user = userEvent.setup();
    const before = document.querySelectorAll('style').length;
    render(<Harness />);
    await user.type(input(), 'watchdog');
    await user.keyboard('{ArrowDown}{ArrowDown}{Control>}{Enter}{/Control}');
    expect(document.querySelectorAll('style').length).toBe(before);
    expect(document.querySelectorAll('[style*="<"]')).toHaveLength(0);
  });

  it('n’a aucune violation d’accessibilité (axe, hors contraste)', async () => {
    render(<Harness />);
    await screen.findByRole('dialog');
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('n’a aucune violation d’accessibilité sans résultat', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'zzzz');
    expect(await violationsOf(document.body)).toEqual([]);
  });
});

describe('CommandPalette : accessibilité des états du serveur et du marquage', () => {
  it('en attente des résultats (busy), sans résultat : aucune violation (axe)', async () => {
    const user = userEvent.setup();
    render(<Harness busy groups={[GROUPS[0]!]} />);
    await user.type(input(), 'zzzz');
    expect(screen.getByRole('status').textContent).toBe('Recherche en cours…');
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('en attente avec des lignes déjà là : aucune violation (axe)', async () => {
    render(<Harness busy />);
    await screen.findByRole('dialog');
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('avec un avis de panne sous la liste : aucune violation (axe)', async () => {
    render(<Harness notice="La recherche de tickets a échoué." />);
    await screen.findByRole('dialog');
    expect(screen.getByText('La recherche de tickets a échoué.')).toBeTruthy();
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('avec le marquage de l’instance en tête : aucune violation (axe)', async () => {
    render(<Harness marking={{ text: 'Diffusion restreinte', detail: 'niveau le plus élevé' }} />);
    await screen.findByRole('dialog');
    expect(screen.getByRole('note').textContent).toContain('Diffusion restreinte');
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('avec les trois ensemble : aucune violation (axe)', async () => {
    render(<Harness busy notice="Panne." marking={{ text: 'Diffusion restreinte' }} />);
    await screen.findByRole('dialog');
    expect(await violationsOf(document.body)).toEqual([]);
  });

  it('sans raccourci du tiroir, la légende ne l’annonce pas (la combinaison ouvre la page)', async () => {
    const { unmount } = render(<Harness />);
    await screen.findByRole('dialog');
    expect(screen.getByText(MESSAGES.footer.drawer)).toBeTruthy();
    unmount();
    render(<Harness drawerShortcut={false} />);
    await screen.findByRole('dialog');
    expect(screen.queryByText(MESSAGES.footer.drawer)).toBeNull();
    expect(screen.getByText(MESSAGES.footer.navigate)).toBeTruthy();
  });
});

describe('CommandPalette : saisie, surlignage et mode >', () => {
  it('ne garde que les lignes qui contiennent tous les mots saisis, sans tenir compte des accents', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'tracabilite');
    // Dans l'ordre des groupes : l'action (toujours affichée), puis la vue dont le texte à droite contient « Traçabilité ».
    expect(options().map((o) => o.textContent)).toEqual([
      expect.stringContaining('Analyser l’impact'),
      expect.stringContaining('Matrice Exigences'),
    ]);
    await user.clear(input());
    await user.type(input(), 'reset watchdog');
    expect(
      screen
        .getAllByRole('option')
        .map((o) => o.getAttribute('data-value'))
        .slice(0, 2),
    ).toEqual(['req', 'tc']);
  });

  it('surligne les mots cherchés dans le libellé et dans la clé, casse d’origine conservée', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'watchdog req');
    const marks = (re: RegExp) =>
      [...optionNamed(re).querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks(/Délai de reprise/)).toEqual(['REQ', 'watchdog']);
    await user.clear(input());
    await user.type(input(), 'watchdog');
    expect(marks(/non réarmé/)).toEqual(['Watchdog']);
    expect(marks(/Reset watchdog à froid/)).toEqual(['watchdog']);
  });

  it('le texte reste entier une fois surligné (le nom de la ligne ne se coupe pas)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'watchdog');
    expect(optionNamed(/non réarmé/).querySelector('.ath-command__label')?.textContent).toBe(
      'Watchdog non réarmé en mode survie',
    );
  });

  it('une action qui porte sur le résultat reste affichée quelle que soit la saisie', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'matrice');
    expect(options().map((o) => o.getAttribute('data-value'))).toEqual(['impact', 'matrix']);
  });

  it('la première ligne est de nouveau choisie après chaque saisie', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    await waitFor(() => expect(selectedOption()).toBe(options()[2]));
    await user.type(input(), 'reset');
    await waitFor(() => expect(selectedOption()).toBe(options()[0]));
  });

  it('la puce de portée dit « Dans SAT1 » et décrit le champ ; sans portée, pas de puce', () => {
    const { unmount } = render(<Harness />);
    const chip = screen.getByText('Dans SAT1');
    expect(input().getAttribute('aria-describedby')).toBe(chip.id);
    unmount();
    render(<Harness noScope />);
    expect(screen.queryByText('Dans SAT1')).toBeNull();
    expect(input().hasAttribute('aria-describedby')).toBe(false);
  });

  it('un > en tête passe en « commandes seules » : seules les actions restent, et la puce le dit', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), '>');
    expect(options().map((o) => o.getAttribute('data-value'))).toEqual([
      'create',
      'transition',
      'impact',
    ]);
    expect(screen.queryByRole('group', { name: 'Tickets' })).toBeNull();
    const chip = screen.getByText(MESSAGES.commandsMode);
    expect(input().getAttribute('aria-describedby')).toBe(chip.id);
    expect(screen.queryByText('Dans SAT1')).toBeNull();
    await user.type(input(), ' anomalie');
    expect(options().map((o) => o.getAttribute('data-value'))).toEqual(['create', 'impact']);
    // Le > n'est pas cherché : il ne surligne rien.
    expect(document.querySelectorAll('mark').length).toBe(1);
  });

  it('en retirant le >, les tickets reviennent', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), '>x{Backspace}{Backspace}');
    expect(screen.getByRole('group', { name: 'Tickets' })).toBeTruthy();
    expect(screen.getByText('Dans SAT1')).toBeTruthy();
  });

  it('avec filter="none", les lignes du serveur restent même si elles ne contiennent pas le texte', async () => {
    const user = userEvent.setup();
    render(<Harness filter="none" />);
    await user.type(input(), 'zzzz');
    expect(options()).toHaveLength(8);
    // Rien n'est surligné qui ne soit pas dans le texte.
    expect(document.querySelectorAll('mark')).toHaveLength(0);
  });
});

describe('CommandPalette : aucun résultat', () => {
  it('dit ce qui a été cherché et que faire, dans une région de statut', async () => {
    const user = userEvent.setup();
    render(<Harness groups={[GROUPS[0]!]} />);
    await user.type(input(), 'zzzz');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toBe(
      'Aucun résultat pour « zzzz ». Essayez une clé ou retirez un mot.',
    );
    expect(screen.getByRole('status').className).toBe('ath-command__empty');
    expect(input().getAttribute('aria-activedescendant') ?? '').toBe('');
  });

  it('le mode > n’entre pas dans le texte cité', async () => {
    const user = userEvent.setup();
    render(<Harness groups={[GROUPS[0]!]} />);
    await user.type(input(), '> zzzz');
    expect(screen.getByRole('status').textContent).toContain('« zzzz »');
  });

  it('avec des résultats, la même région annonce leur nombre sans rien montrer', async () => {
    const user = userEvent.setup();
    render(<Harness groups={[GROUPS[0]!, GROUPS[2]!]} />);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('5 résultats');
    expect(status.className).toBe('ath-visually-hidden');
    await user.type(input(), 'urd');
    expect(screen.getByRole('status').textContent).toBe('1 résultat');
    await user.type(input(), 'zz');
    expect(screen.getByRole('status').className).toBe('ath-command__empty');
  });
});

describe('CommandPalette : résultats du serveur attendus, avis et marquage', () => {
  const panel = (extra: Partial<Parameters<typeof CommandPanel>[0]>) =>
    render(
      <CommandPanel
        query="zzzz"
        onQueryChange={() => undefined}
        groups={[GROUPS[0]!]}
        messages={MESSAGES}
        onSelect={() => undefined}
        autoFocus={false}
        {...extra}
      />,
    );

  it('en attente, elle dit « Recherche en cours » au lieu de « Aucun résultat », dans la seule région de statut', () => {
    panel({ busy: true });
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Recherche en cours…');
    expect(status.className).toBe('ath-command__empty');
    expect(screen.queryByText(/Aucun résultat/)).toBeNull();
    expect(screen.getByRole('listbox').getAttribute('aria-busy')).toBe('true');
  });

  it('en attente, les lignes déjà là restent, filtrées sur la saisie du moment ; la réponse rend « aucun résultat » à qui le mérite', () => {
    const { rerender } = panel({ busy: true, query: 'reset' });
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    expect(screen.getByRole('status').textContent).toBe('Recherche en cours…');
    rerender(
      <CommandPanel
        query="zzzz"
        onQueryChange={() => undefined}
        groups={[GROUPS[0]!]}
        messages={MESSAGES}
        onSelect={() => undefined}
        autoFocus={false}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Aucun résultat pour « zzzz »');
    expect(screen.getByRole('listbox').getAttribute('aria-busy')).toBe('false');
  });

  it('un avis est dit sous la liste sans retirer les lignes', () => {
    panel({ query: 'reset', notice: 'La recherche de tickets a échoué.' });
    expect(screen.getByText('La recherche de tickets a échoué.')).toBeTruthy();
    expect(screen.getAllByRole('status')).toHaveLength(2);
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
  });

  it('sans aucune ligne, l’avis de panne remplace « aucun résultat » : la recherche n’a pas conclu à rien', () => {
    panel({ notice: 'La recherche de tickets a échoué.' });
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('La recherche de tickets a échoué.');
    expect(screen.queryByText(/Aucun résultat/)).toBeNull();
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('le marquage de l’instance est rappelé en tête, avec sa précision ; sans marquage, rien', () => {
    const { unmount } = panel({
      query: '',
      marking: { text: 'Diffusion restreinte', detail: 'niveau le plus élevé' },
    });
    const note = screen.getByRole('note');
    expect(note.textContent).toContain('Diffusion restreinte');
    expect(note.textContent).toContain('niveau le plus élevé');
    unmount();
    panel({ query: '' });
    expect(screen.queryByRole('note')).toBeNull();
  });
});

describe('CommandPalette : choix d’une ligne', () => {
  it('Entrée ouvre la ligne choisie : la palette se ferme, puis onSelect reçoit la ligne', async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    const onSelect = vi.fn((item: CommandItem, how: CommandOpenHow) =>
      calls.push(`select ${item.id} ${how}`),
    );
    render(<Harness onSelect={onSelect} onOpenChange={(open) => calls.push(`open ${open}`)} />);
    await waitFor(() => expect(selectedOption()).toBeTruthy());
    await user.keyboard('{Enter}');
    expect(calls).toEqual(['open false', 'select req default']);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('les flèches changent la ligne choisie, en boucle, Début et Fin vont aux bords', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await waitFor(() => expect(selectedOption()).toBe(options()[0]));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(selectedOption()).toBe(options()[1]));
    await user.keyboard('{ArrowUp}{ArrowUp}');
    await waitFor(() => expect(selectedOption()).toBe(options()[options().length - 1]));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(selectedOption()).toBe(options()[0]));
    await user.keyboard('{End}');
    await waitFor(() => expect(selectedOption()).toBe(options()[options().length - 1]));
    await user.keyboard('{Home}');
    await waitFor(() => expect(selectedOption()).toBe(options()[0]));
  });

  it('Entrée choisit la ligne atteinte aux flèches', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    await waitFor(() => expect(selectedOption()?.getAttribute('data-value')).toBe('create'));
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]![0].id).toBe('create');
    expect(onSelect.mock.calls[0]![1]).toBe('default');
  });

  it('Ctrl Entrée ouvre dans le tiroir, une seule fois, et Cmd Entrée de même', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { unmount } = render(<Harness onSelect={onSelect} />);
    await waitFor(() => expect(selectedOption()).toBeTruthy());
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'req' }), 'drawer');
    unmount();
    onSelect.mockClear();
    render(<Harness onSelect={onSelect} />);
    await waitFor(() => expect(selectedOption()).toBeTruthy());
    await user.keyboard('{Meta>}{Enter}{/Meta}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'req' }), 'drawer');
  });

  it('une action n’a pas de tiroir : Ctrl Entrée la lance comme Entrée', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await user.type(input(), '>');
    await waitFor(() => expect(selectedOption()?.getAttribute('data-value')).toBe('create'));
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'create' }), 'default');
  });

  it('Ctrl Entrée sans résultat ne fait rien', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness groups={[GROUPS[0]!]} onSelect={onSelect} />);
    await user.type(input(), 'zzzz{Control>}{Enter}{/Control}');
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('un clic choisit la ligne cliquée et ferme la palette', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await user.click(optionNamed(/Matrice/));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'matrix' }), 'default');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Ctrl K ne déplace pas la ligne choisie (les raccourcis à la vim de cmdk sont coupés)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await waitFor(() => expect(selectedOption()).toBe(options()[0]));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(selectedOption()).toBe(options()[1]));
    for (const key of ['k', 'j', 'n', 'p']) await user.keyboard(`{Control>}${key}{/Control}`);
    expect(selectedOption()).toBe(options()[1]);
  });

  it('Échap ferme et rend le focus au bouton qui l’avait ouverte', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness startOpen={false} onOpenChange={onOpenChange} />);
    const opener = screen.getByRole('button', { name: 'Rechercher' });
    opener.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await waitFor(() => expect(document.activeElement).toBe(input()));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('Tab ne sort pas de la palette', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(document.activeElement).toBe(input()));
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement), `Tab ${i + 1}`).toBe(true);
    }
  });

  it('au pointeur, la ligne sous le curseur est choisie ; au clavier, l’anneau suit', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const root = screen.getByRole('dialog').querySelector('[cmdk-root]')!;
    expect(root.getAttribute('data-modality')).toBe('keyboard');
    fireEvent.pointerMove(optionNamed(/Matrice/));
    expect(root.getAttribute('data-modality')).toBe('pointer');
    await waitFor(() => expect(selectedOption()?.getAttribute('data-value')).toBe('matrix'));
    await user.keyboard('{ArrowUp}');
    expect(root.getAttribute('data-modality')).toBe('keyboard');
  });
});

describe('CommandPalette : l’anneau à l’ouverture', () => {
  it('ouverte au clic, la première ligne n’a pas d’anneau ; ouverte au clavier, elle a le sien', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness startOpen={false} />);
    await user.click(screen.getByRole('button', { name: 'Rechercher' }));
    let root = (await screen.findByRole('dialog')).querySelector('[cmdk-root]')!;
    expect(root.getAttribute('data-modality')).toBe('pointer');
    unmount();
    render(<Harness startOpen={false} />);
    await user.tab();
    await user.keyboard('{Enter}');
    root = (await screen.findByRole('dialog')).querySelector('[cmdk-root]')!;
    expect(root.getAttribute('data-modality')).toBe('keyboard');
  });
});

describe('CommandPanel seul', () => {
  it('se pose dans une page sans fenêtre, et ne prend pas le focus si on le lui demande', () => {
    render(
      <CommandPanel
        query="reset"
        onQueryChange={() => undefined}
        groups={GROUPS}
        scope="Dans SAT1"
        messages={MESSAGES}
        onSelect={() => undefined}
        autoFocus={false}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(input());
    expect(within(screen.getByRole('listbox')).getAllByRole('option').length).toBeGreaterThan(0);
  });

  it('posée dans une page, la modalité suit le clavier et le pointeur en continu : survol, puis Tab depuis l’extérieur', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Avant</button>
        <CommandPanel
          query=""
          onQueryChange={() => undefined}
          groups={GROUPS}
          messages={MESSAGES}
          onSelect={() => undefined}
          autoFocus={false}
        />
      </>,
    );
    const root = document.querySelector('[cmdk-root]')!;
    // Un appui à la souris hors de la palette : modalité du pointeur.
    await user.click(screen.getByRole('button', { name: 'Avant' }));
    expect(root.getAttribute('data-modality')).toBe('pointer');
    fireEvent.pointerMove(within(screen.getByRole('listbox')).getAllByRole('option')[0]!);
    expect(root.getAttribute('data-modality')).toBe('pointer');
    // Tab depuis le bouton : la touche part de l'extérieur de la palette, qui doit pourtant passer au clavier.
    await user.keyboard('{Tab}');
    expect(root.getAttribute('data-modality')).toBe('keyboard');
    // Le pointeur reprend la main au premier mouvement dans la palette, puis au prochain appui n'importe où.
    fireEvent.pointerMove(within(screen.getByRole('listbox')).getAllByRole('option')[0]!);
    expect(root.getAttribute('data-modality')).toBe('pointer');
    await user.keyboard('{Shift}');
    expect(root.getAttribute('data-modality')).toBe('pointer');
    await user.keyboard('{Tab}');
    expect(root.getAttribute('data-modality')).toBe('keyboard');
    await user.click(screen.getByRole('button', { name: 'Avant' }));
    expect(root.getAttribute('data-modality')).toBe('pointer');
  });

  it('le texte saisi est celui de l’appelant : le champ ne garde aucune copie', async () => {
    const user = userEvent.setup();
    const onQueryChange = vi.fn();
    render(
      <CommandPanel
        query="abc"
        onQueryChange={onQueryChange}
        groups={GROUPS}
        messages={MESSAGES}
        onSelect={() => undefined}
      />,
    );
    expect((input() as HTMLInputElement).value).toBe('abc');
    await user.type(input(), 'd');
    expect(onQueryChange).toHaveBeenLastCalledWith('abcd');
    expect((input() as HTMLInputElement).value).toBe('abc');
  });
});
