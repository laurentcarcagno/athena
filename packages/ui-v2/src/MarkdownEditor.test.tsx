import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MarkdownEditor,
  type MarkdownEditorMessages,
  type MentionSearch,
  type TicketSuggestion,
} from './MarkdownEditor';
import type { Mentionable } from './MarkdownView';
import { Modal } from './Modal';
import { violationsOf } from './test-utils';

const messages: MarkdownEditorMessages = {
  toolbar: 'Mise en forme',
  bold: 'Gras',
  italic: 'Italique',
  code: 'Code',
  link: 'Lien',
  bulletList: 'Liste à puces',
  numberedList: 'Liste numérotée',
  quote: 'Citation',
  preview: 'Aperçu',
  previewOf: (label) => `Aperçu de ${label}`,
  previewEmpty: 'Rien à afficher : écrivez dans le champ.',
  linkText: 'texte du lien',
  mentionList: 'Personnes à mentionner',
  ticketList: 'Tickets',
  noMention: (query) => `Aucune personne ne correspond à « ${query} ».`,
  suggestions: (count, kind) =>
    kind === 'mention' ? `${count} personnes proposées` : `${count} tickets proposés`,
};

const people: Mentionable[] = [
  { handle: 'chloe.r', name: 'Chloé Rivière' },
  { handle: 'alice.m', name: 'Alice Martin' },
  { handle: 'laurent.c', name: 'Laurent Carcagno' },
];

const tickets: TicketSuggestion[] = [
  { key: 'SAT1-REQ-0040', title: 'Passage en mode survie' },
  { key: 'SAT1-REQ-0042', title: 'Délai de reprise après reset' },
  { key: 'SAT1-TC-0118', title: 'Reset watchdog à chaud' },
];

function Harness({
  initial = '',
  onValue,
  ...props
}: { initial?: string; onValue?: (v: string) => void } & Partial<
  React.ComponentProps<typeof MarkdownEditor>
>) {
  const [value, setValue] = useState(initial);
  return (
    <MarkdownEditor
      label="Description"
      messages={messages}
      mentionables={people}
      tickets={tickets}
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
    />
  );
}

const area = () => screen.getByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement;

/** Pose le texte et la sélection sans passer par la frappe. */
function select(start: number, end = start) {
  const element = area();
  element.focus();
  element.setSelectionRange(start, end);
  fireEvent.select(element);
}

afterEach(() => {
  delete (document as { execCommand?: unknown }).execCommand;
});

describe('MarkdownEditor : zone et barre d’outils', () => {
  it('est une zone de texte nommée par son libellé, avec une barre d’outils et un bouton Aperçu', () => {
    render(<Harness hint="Markdown accepté." />);
    expect(area().tagName).toBe('TEXTAREA');
    const toolbar = screen.getByRole('toolbar', { name: 'Mise en forme' });
    const names = within(toolbar)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(names).toEqual([
      'Gras',
      'Italique',
      'Code',
      'Lien',
      'Liste à puces',
      'Liste numérotée',
      'Citation',
      'Aperçu',
    ]);
    expect(screen.getByText('Markdown accepté.')).toBeTruthy();
  });

  it('annonce Ctrl B et Ctrl I sur les boutons concernés', () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Gras' }).getAttribute('aria-keyshortcuts')).toBe(
      'Control+B Meta+B',
    );
    expect(screen.getByRole('button', { name: 'Italique' }).getAttribute('aria-keyshortcuts')).toBe(
      'Control+I Meta+I',
    );
  });

  it('met la sélection en gras, garde la sélection sur le mot et rend le focus à la zone', async () => {
    const user = userEvent.setup();
    const seen: string[] = [];
    render(<Harness initial="un mot ici" onValue={(v) => seen.push(v)} />);
    select(3, 6);
    await user.click(screen.getByRole('button', { name: 'Gras' }));
    expect(area().value).toBe('un **mot** ici');
    expect(seen.at(-1)).toBe('un **mot** ici');
    expect([area().selectionStart, area().selectionEnd]).toEqual([5, 8]);
    expect(document.activeElement).toBe(area());
  });

  it('le gras se retire quand on recommence', async () => {
    const user = userEvent.setup();
    render(<Harness initial="un **mot** ici" />);
    select(5, 8);
    await user.click(screen.getByRole('button', { name: 'Gras' }));
    expect(area().value).toBe('un mot ici');
  });

  it('insère un lien : l’adresse est sélectionnée pour être remplacée', async () => {
    const user = userEvent.setup();
    render(<Harness initial="la doc" />);
    select(0, 6);
    await user.click(screen.getByRole('button', { name: 'Lien' }));
    expect(area().value).toBe('[la doc](https://)');
    expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe('https://');
  });

  it('un lien sans sélection pose le texte du lien, sélectionné', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Lien' }));
    expect(area().value).toBe('[texte du lien](https://)');
    expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe('texte du lien');
  });

  it('les listes et la citation travaillent sur les lignes touchées', async () => {
    const user = userEvent.setup();
    render(<Harness initial={'a\nb\nc'} />);
    select(0, 3);
    await user.click(screen.getByRole('button', { name: 'Liste à puces' }));
    expect(area().value).toBe('- a\n- b\nc');
    select(0, 8);
    await user.click(screen.getByRole('button', { name: 'Liste numérotée' }));
    expect(area().value).toBe('1. a\n2. b\nc');
    await user.click(screen.getByRole('button', { name: 'Citation' }));
    expect(area().value.startsWith('> 1. a\n> 2. b')).toBe(true);
  });

  it('Ctrl B et Ctrl I agissent dans la zone', async () => {
    const user = userEvent.setup();
    render(<Harness initial="mot" />);
    select(0, 3);
    await user.keyboard('{Control>}b{/Control}');
    expect(area().value).toBe('**mot**');
    select(2, 5);
    await user.keyboard('{Control>}i{/Control}');
    expect(area().value).toBe('***mot***');
  });

  it('passe par le navigateur (insertText) quand il le permet, pour garder l’annulation', async () => {
    const user = userEvent.setup();
    const calls: [string, string][] = [];
    (document as unknown as { execCommand: unknown }).execCommand = (
      command: string,
      _ui: boolean,
      text: string,
    ) => {
      calls.push([command, text]);
      const element = area();
      element.setRangeText(text, element.selectionStart, element.selectionEnd, 'end');
      element.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    };
    render(<Harness initial="un mot" />);
    select(3, 6);
    await user.click(screen.getByRole('button', { name: 'Italique' }));
    expect(calls).toEqual([['insertText', '*mot*']]);
    expect(area().value).toBe('un *mot*');
    expect([area().selectionStart, area().selectionEnd]).toEqual([4, 7]);
  });

  it('si execCommand échoue, le texte est écrit par l’état', async () => {
    const user = userEvent.setup();
    (document as unknown as { execCommand: unknown }).execCommand = () => false;
    render(<Harness initial="un mot" />);
    select(3, 6);
    await user.click(screen.getByRole('button', { name: 'Italique' }));
    expect(area().value).toBe('un *mot*');
  });

  it('les touches non traitées gardent leur chemin : Ctrl K atteint un écouteur du document', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    document.addEventListener('keydown', seen);
    render(<Harness />);
    area().focus();
    await user.keyboard('{Control>}k{/Control}');
    document.removeEventListener('keydown', seen);
    expect(seen.mock.calls.some(([event]) => (event as KeyboardEvent).key === 'k')).toBe(true);
  });

  it('sans contrôle de l’appelant, la zone garde son texte (defaultValue)', async () => {
    const user = userEvent.setup();
    render(<MarkdownEditor label="Description" messages={messages} defaultValue="début" />);
    await user.type(area(), ' fin');
    expect(area().value).toBe('début fin');
  });

  it('inactive : la barre d’outils et les suggestions sont éteintes', async () => {
    const user = userEvent.setup();
    render(<Harness initial="x" isDisabled />);
    for (const name of [
      'Gras',
      'Italique',
      'Code',
      'Lien',
      'Liste à puces',
      'Liste numérotée',
      'Citation',
    ])
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    expect(area().disabled).toBe(true);
    await user.click(area());
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('en lecture seule, on peut sélectionner mais ni mettre en forme ni mentionner', () => {
    render(<Harness initial="@ch" isReadOnly />);
    select(3);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect((screen.getByRole('button', { name: 'Gras' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('une erreur rend la zone invalide et se lit avec elle', () => {
    render(<Harness errorMessage="Écrivez au moins une phrase." />);
    expect(area().getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Écrivez au moins une phrase.')).toBeTruthy();
  });
});

describe('MarkdownEditor : suggestions', () => {
  it('@ ouvre les personnes ; le focus reste dans la zone, la ligne active est annoncée par aria-activedescendant', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(area());
    await user.keyboard('merci @ch');
    const list = screen.getByRole('listbox', { name: 'Personnes à mentionner' });
    const options = within(list).getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]?.textContent).toContain('Chloé Rivière');
    expect(options[0]?.textContent).toContain('@chloe.r');
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(area());
    expect(area().getAttribute('aria-controls')).toBe(list.id);
    expect(area().getAttribute('aria-activedescendant')).toBe(options[0]?.id);
    expect(screen.getByRole('status').textContent).toBe('1 personnes proposées');
  });

  it('les flèches parcourent (avec retour au début), Entrée choisit : @identifiant et une espace', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(area());
    await user.keyboard('@');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(3);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getAllByRole('option')[2]?.getAttribute('aria-selected')).toBe('true');
    expect(area().getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[2]?.id);
    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[0]?.getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{ArrowUp}');
    expect(screen.getAllByRole('option')[2]?.getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{Enter}');
    expect(area().value).toBe('@laurent.c ');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(area().selectionStart).toBe('@laurent.c '.length);
    expect(area().getAttribute('aria-activedescendant')).toBeNull();
  });

  it('Tab choisit aussi, Maj Tab ne choisit pas', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">avant</button>
        <Harness />
      </>,
    );
    await user.click(area());
    await user.keyboard('@al{Tab}');
    expect(area().value).toBe('@alice.m ');
    await user.keyboard('@ch');
    expect(screen.queryByRole('listbox')).not.toBeNull();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(area().value).toBe('@alice.m @ch');
  });

  it('un clic sur une suggestion la choisit sans faire perdre le focus à la zone', async () => {
    const user = userEvent.setup();
    render(<Harness initial="voir " />);
    await user.click(area());
    await user.keyboard('{End}SAT1-REQ-004');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    await user.click(options[1]!);
    expect(area().value).toBe('voir SAT1-REQ-0042 ');
    expect(document.activeElement).toBe(area());
  });

  it('une clé ouvre les tickets : la clé en police à chasse fixe, puis le titre', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(area());
    await user.keyboard('SAT1-');
    const list = screen.getByRole('listbox', { name: 'Tickets' });
    const first = within(list).getAllByRole('option')[0]!;
    expect(first.textContent).toBe('SAT1-REQ-0040Passage en mode survie');
    expect(first.querySelector('.ath-editor__meta')?.textContent).toBe('SAT1-REQ-0040');
    expect(screen.getByRole('status').textContent).toBe('3 tickets proposés');
  });

  it('un mot à tiret qui ne correspond à aucun ticket n’ouvre rien', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(area());
    await user.keyboard('mémoire non-volatile');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('une mention sans résultat le dit, Entrée garde alors son rôle (un retour à la ligne)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(area());
    await user.keyboard('@zzz');
    expect(screen.queryByRole('option')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Aucune personne ne correspond à « zzz ».');
    expect(area().getAttribute('aria-activedescendant')).toBeNull();
    await user.keyboard('{Enter}');
    expect(area().value).toBe('@zzz\n');
  });

  it('sans personne ni ticket à proposer, @ n’ouvre rien', async () => {
    const user = userEvent.setup();
    render(<Harness mentionables={[]} tickets={[]} />);
    await user.click(area());
    await user.keyboard('@a');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(area().getAttribute('aria-autocomplete')).toBeNull();
  });

  it('Échap ferme la liste sans laisser l’événement au parent, et elle ne se rouvre pas pour le même mot', async () => {
    const user = userEvent.setup();
    const parent = vi.fn();
    render(
      <div onKeyDown={parent}>
        <Harness />
      </div>,
    );
    await user.click(area());
    await user.keyboard('@ch');
    parent.mockClear();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(parent).not.toHaveBeenCalled();
    await user.keyboard('l');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard(' @a');
    expect(screen.queryByRole('listbox')).not.toBeNull();
    parent.mockClear();
    await user.keyboard('{Escape}{Escape}');
    expect(parent).toHaveBeenCalledTimes(1);
  });

  it('dans une modale, un premier Échap ferme la liste, le second ferme la modale', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Modal isOpen onOpenChange={onOpenChange} title="Commenter" closeLabel="Fermer">
        <Harness />
      </Modal>,
    );
    await user.click(area());
    await user.keyboard('@ch');
    expect(screen.queryByRole('listbox')).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('dans un parent qui défile, la liste passe au-dessus de la zone quand le bas la rognerait, et revient dessous quand la place y est', async () => {
    const user = userEvent.setup();
    // jsdom ne fait aucune mise en page : les rectangles sont posés ici (zone de 300 à 500, liste de 200 de haut sous elle).
    let scrollerBottom = 600;
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const box = (top: number, bottom: number) =>
        ({
          top,
          bottom,
          height: bottom - top,
          left: 0,
          right: 0,
          width: 0,
          x: 0,
          y: top,
        }) as DOMRect;
      if (this.classList.contains('ath-editor__body')) return box(300, 500);
      if (this.classList.contains('ath-editor__list')) return box(504, 704);
      if (this.getAttribute('data-scroller') !== null) return box(0, scrollerBottom);
      // Les autres parents (jsdom ne sait pas qu'ils ne défilent pas) ne rognent rien.
      return box(0, 2000);
    });
    try {
      render(
        <div data-scroller="" style={{ overflowY: 'auto' }}>
          <Harness />
        </div>,
      );
      await user.click(area());
      await user.keyboard('@ch');
      const list = () => document.querySelector('.ath-editor__list') as HTMLElement;
      expect(list().getAttribute('data-placement')).toBe('top');
      // Plus de place sous la zone : la liste y reste, sans attribut.
      scrollerBottom = 900;
      await user.keyboard('l');
      expect(list().getAttribute('data-placement')).toBeNull();
    } finally {
      rects.mockRestore();
    }
  });

  it('la liste se ferme quand la zone perd le focus', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Harness />
        <button type="button">ailleurs</button>
      </>,
    );
    await user.click(area());
    await user.keyboard('@ch');
    await user.click(screen.getByRole('button', { name: 'ailleurs' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('la liste suit le curseur : déplacé hors du mot, elle se ferme', async () => {
    const user = userEvent.setup();
    render(<Harness initial="début " />);
    await user.click(area());
    await user.keyboard('{End}@ch');
    expect(screen.queryByRole('listbox')).not.toBeNull();
    await user.keyboard('{Home}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('n’intercepte pas une touche pendant une composition (IME)', () => {
    render(<Harness />);
    area().focus();
    fireEvent.change(area(), { target: { value: '@' } });
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    Object.defineProperty(event, 'isComposing', { value: true });
    area().dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(area().value).toBe('@');
  });
});

/** Recherche des personnes par l'appelant : `answer` répond à chaque texte tapé après `@`. */
function RemoteHarness({ answer }: { answer: (query: string) => Promise<Mentionable[]> }) {
  const [found, setFound] = useState<{ results: readonly Mentionable[]; pending: boolean }>({
    results: [],
    pending: false,
  });
  const search: MentionSearch = {
    ...found,
    onQuery: (query) => {
      setFound((current) => ({ ...current, pending: true }));
      void answer(query).then((results) => setFound({ results, pending: false }));
    },
  };
  return <Harness mentionSearch={search} />;
}

describe('MarkdownEditor : personnes cherchées par l’appelant', () => {
  it('les suggestions viennent de la recherche, qui reçoit le texte tapé après @ ; la liste connue ne sert qu’à l’aperçu', async () => {
    const queries: string[] = [];
    const user = userEvent.setup();
    render(
      <RemoteHarness
        answer={async (query) => {
          queries.push(query);
          return [
            { handle: 'alice.m', name: 'Alice Martin' },
            { handle: 'bruno.l', name: 'Bruno Alix' },
          ];
        }}
      />,
    );
    await user.click(area());
    await user.keyboard('@');
    const list = await screen.findByRole('listbox', { name: 'Personnes à mentionner' });
    // Chloé est dans `mentionables`, pas dans la réponse : elle n'est pas proposée.
    expect(within(list).queryByText('Chloé Rivière')).toBeNull();
    await user.keyboard('al');
    await waitFor(() => expect(queries).toEqual(['', 'a', 'al']));
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'AMAlice Martin@alice.m',
      'BABruno Alix@bruno.l',
    ]);
    await user.keyboard('{Enter}');
    expect(area().value).toBe('@alice.m ');
  });

  it('pendant la recherche, rien n’est dit ; « aucune personne » ne se dit qu’une fois la réponse connue', async () => {
    let release: (people: Mentionable[]) => void = () => undefined;
    const user = userEvent.setup();
    render(
      <RemoteHarness
        answer={() =>
          new Promise((resolve) => {
            release = resolve;
          })
        }
      />,
    );
    await user.click(area());
    expect(area().getAttribute('aria-autocomplete')).toBe('list');
    await user.keyboard('@zz');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
    await act(async () => release([]));
    expect(screen.getByRole('status').textContent).toBe('Aucune personne ne correspond à « zz ».');
  });
});

describe('MarkdownEditor : aperçu', () => {
  it('montre le texte mis en forme, cache la zone et éteint la mise en forme', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={'La **durée** : voir SAT1-REQ-0042, merci @chloe.r'}
        ticketHref={(key) => `/a/${key}`}
      />,
    );
    const toggle = screen.getByRole('button', { name: 'Aperçu' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    const preview = screen.getByRole('group', { name: 'Aperçu de Description' });
    expect(preview.querySelector('strong')?.textContent).toBe('durée');
    expect(preview.querySelector('a')?.getAttribute('href')).toBe('/a/SAT1-REQ-0042');
    expect(preview.querySelector('.ath-prose__mention')?.textContent).toBe('@Chloé Rivière');
    const textarea = document.querySelector('textarea')!;
    expect(textarea.hidden).toBe(true);
    expect((screen.getByRole('button', { name: 'Gras' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(toggle);
    expect(textarea.hidden).toBe(false);
    expect(textarea.value).toContain('**durée**');
    expect(screen.queryByRole('group', { name: 'Aperçu de Description' })).toBeNull();
  });

  it('un texte vide dit quoi faire', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Aperçu' }));
    expect(screen.getByText('Rien à afficher : écrivez dans le champ.')).toBeTruthy();
  });

  it('aucune suggestion ne s’ouvre pendant l’aperçu', async () => {
    const user = userEvent.setup();
    render(<Harness initial="@ch" />);
    await user.click(screen.getByRole('button', { name: 'Aperçu' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('MarkdownEditor : accessibilité', () => {
  it('sans défaut axe : fermé, liste ouverte, aperçu', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness hint="Markdown accepté." />);
    expect(await violationsOf(container)).toEqual([]);
    await user.click(area());
    await user.keyboard('@a');
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy());
    expect(await violationsOf(container)).toEqual([]);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Aperçu' }));
    expect(await violationsOf(container)).toEqual([]);
  });
});
