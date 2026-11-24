import { describe, expect, it } from 'vitest';
import {
  applyEdit,
  completionEdit,
  detectTrigger,
  filterMentionables,
  filterTickets,
  formatEdit,
  listPlacement,
  type FormatCommand,
} from './editor-model';

const labels = { linkText: 'texte du lien' };

/** Applique une commande à `texte` dont la sélection est marquée par `[` et `]`, et rend le texte avec la nouvelle sélection marquée. */
function run(marked: string, command: FormatCommand): string {
  const start = marked.indexOf('[');
  const end = marked.indexOf(']') - 1;
  const text = marked.replace('[', '').replace(']', '');
  const edit = formatEdit(text, { start, end }, command, labels);
  const result = applyEdit(text, edit);
  return `${result.slice(0, edit.selectStart)}[${result.slice(edit.selectStart, edit.selectEnd)}]${result.slice(edit.selectEnd)}`;
}

describe('mise en forme', () => {
  it('met la sélection en gras, en italique ou en code', () => {
    expect(run('un [mot] ici', 'bold')).toBe('un **[mot]** ici');
    expect(run('un [mot] ici', 'italic')).toBe('un *[mot]* ici');
    expect(run('un [mot] ici', 'code')).toBe('un `[mot]` ici');
  });

  it('sans sélection, place le curseur entre les marques', () => {
    expect(run('un [] ici', 'bold')).toBe('un **[]** ici');
  });

  it('retire les marques quand on recommence : autour de la sélection, ou dedans', () => {
    expect(run('un **[mot]** ici', 'bold')).toBe('un [mot] ici');
    expect(run('un [**mot**] ici', 'bold')).toBe('un [mot] ici');
    expect(run('un *[mot]* ici', 'italic')).toBe('un [mot] ici');
    expect(run('un `[mot]` ici', 'code')).toBe('un [mot] ici');
  });

  it('un mot en gras mis en italique devient gras italique, et ne perd pas son gras', () => {
    expect(run('un **[mot]** ici', 'italic')).toBe('un ***[mot]*** ici');
    expect(run('un [**mot**] ici', 'italic')).toBe('un *[**mot**]* ici');
  });

  it('plusieurs lignes en code : un bloc', () => {
    expect(run('[a\nb]', 'code')).toBe('```\n[a\nb]\n```');
  });

  it('un lien : l’adresse est sélectionnée quand le texte existe, le texte quand il manque', () => {
    expect(run('voir [la doc] ici', 'link')).toBe('voir [la doc](' + '[https://]' + ') ici');
    expect(run('voir [] ici', 'link')).toBe('voir [[texte du lien]](https://) ici');
  });

  it('une liste à puces préfixe chaque ligne touchée et la sélection couvre le résultat', () => {
    expect(run('a\n[b\nc]\nd', 'bullet-list')).toBe('a\n[- b\n- c]\nd');
  });

  it('une liste se retire quand toutes ses lignes en sont une, une ligne vide est laissée', () => {
    expect(run('[- a\n\n- b]', 'bullet-list')).toBe('[a\n\nb]');
    expect(run('[- a\nb]', 'bullet-list')).toBe('[- a\n- b]');
  });

  it('une liste numérotée compte de 1, une citation préfixe par >', () => {
    expect(run('[a\nb\nc]', 'numbered-list')).toBe('[1. a\n2. b\n3. c]');
    expect(run('[1. a\n2. b]', 'numbered-list')).toBe('[a\nb]');
    expect(run('[a\nb]', 'quote')).toBe('[> a\n> b]');
    expect(run('[> a\n> b]', 'quote')).toBe('[a\nb]');
  });

  it('passer d’une liste à puces à une liste numérotée remplace la marque', () => {
    expect(run('[- a\n- b]', 'numbered-list')).toBe('[1. a\n2. b]');
    expect(run('[1. a\n2. b]', 'bullet-list')).toBe('[- a\n- b]');
  });

  it('une sélection qui s’arrête après un retour à la ligne ne prend pas la ligne suivante', () => {
    const text = 'a\nb\nc';
    const edit = formatEdit(text, { start: 0, end: 2 }, 'bullet-list', labels);
    expect(applyEdit(text, edit)).toBe('- a\nb\nc');
  });

  it('une liste sur la ligne du curseur, sans sélection', () => {
    const text = 'a\nbc\nd';
    const edit = formatEdit(text, { start: 3, end: 3 }, 'bullet-list', labels);
    expect(applyEdit(text, edit)).toBe('a\n- bc\nd');
  });
});

describe('déclencheur de suggestions', () => {
  it('@ en début de mot ouvre les personnes, avec ce qui est tapé', () => {
    expect(detectTrigger('merci @ch', 9)).toEqual({ kind: 'mention', query: 'ch', from: 6, to: 9 });
    expect(detectTrigger('@', 1)).toEqual({ kind: 'mention', query: '', from: 0, to: 1 });
    expect(detectTrigger('a\n@bob', 6)).toEqual({ kind: 'mention', query: 'bob', from: 2, to: 6 });
  });

  it('un courriel ou un @ au milieu d’un mot n’est pas une mention', () => {
    expect(detectTrigger('a@b', 3)).toBeNull();
    expect(detectTrigger('mail a@b.fr', 11)).toBeNull();
  });

  it('une espace après le mot ferme le déclencheur', () => {
    expect(detectTrigger('@bob ', 5)).toBeNull();
  });

  it('un mot de la forme d’une clé ouvre les tickets', () => {
    expect(detectTrigger('voir SAT1-', 10)).toEqual({
      kind: 'ticket',
      query: 'SAT1-',
      from: 5,
      to: 10,
    });
    expect(detectTrigger('SAT1-REQ-04', 11)).toMatchObject({
      kind: 'ticket',
      query: 'SAT1-REQ-04',
    });
    expect(detectTrigger('sat1-r', 6)).toMatchObject({ kind: 'ticket' });
  });

  it('un mot sans tiret, ou qui commence par un chiffre, n’ouvre rien', () => {
    expect(detectTrigger('SAT1', 4)).toBeNull();
    expect(detectTrigger('1-2', 3)).toBeNull();
    expect(detectTrigger('texte', 5)).toBeNull();
    expect(detectTrigger('', 0)).toBeNull();
  });

  it('le curseur au milieu d’un mot ne lit que ce qui le précède', () => {
    expect(detectTrigger('@bobby', 3)).toMatchObject({ kind: 'mention', query: 'bo' });
  });

  it('sans curseur (sélection étendue), aucun déclencheur', () => {
    expect(detectTrigger('@bob', -1)).toBeNull();
  });
});

describe('filtre des suggestions', () => {
  const people = [
    { handle: 'alice.m', name: 'Alice Martin' },
    { handle: 'chloe.r', name: 'Chloé Rivière' },
    { handle: 'laurent.c', name: 'Laurent Carcagno' },
    { handle: 'marc', name: 'Marc Alix' },
  ];

  it('sans texte, garde l’ordre donné, dans la limite', () => {
    expect(filterMentionables(people, '', 2).map((p) => p.handle)).toEqual(['alice.m', 'chloe.r']);
  });

  it('cherche sans casse ni accents, par identifiant ou par mot du nom', () => {
    expect(filterMentionables(people, 'CHLOE', 8).map((p) => p.handle)).toEqual(['chloe.r']);
    expect(filterMentionables(people, 'riv', 8).map((p) => p.handle)).toEqual(['chloe.r']);
    expect(filterMentionables(people, 'ché', 8)).toEqual([]);
    expect(filterMentionables(people, 'chlo', 8)).toHaveLength(1);
  });

  it('classe le début d’identifiant, puis le début d’un mot du nom, puis le reste', () => {
    expect(filterMentionables(people, 'al', 8).map((p) => p.handle)).toEqual(['alice.m', 'marc']);
    expect(filterMentionables(people, 'ar', 8).map((p) => p.handle)).toEqual([
      'alice.m',
      'laurent.c',
      'marc',
    ]);
  });

  it('les clés commencent par ce qui est tapé, sans casse, dans l’ordre de l’appelant', () => {
    const tickets = [
      { key: 'SAT1-REQ-0040', title: 'a' },
      { key: 'SAT1-TC-0118', title: 'b' },
      { key: 'SAT2-REQ-0001', title: 'c' },
    ];
    expect(filterTickets(tickets, 'sat1-', 8).map((t) => t.key)).toEqual([
      'SAT1-REQ-0040',
      'SAT1-TC-0118',
    ]);
    expect(filterTickets(tickets, 'SAT1-R', 8)).toHaveLength(1);
    expect(filterTickets(tickets, 'SAT1-', 1)).toHaveLength(1);
    expect(filterTickets(tickets, 'non-volatile', 8)).toEqual([]);
  });
});

describe('complétion', () => {
  it('remplace le mot par la suggestion suivie d’une espace, le curseur après', () => {
    const text = 'merci @ch et voilà';
    const trigger = detectTrigger(text, 9)!;
    const edit = completionEdit(trigger, '@chloe.r');
    expect(applyEdit(text, edit)).toBe('merci @chloe.r  et voilà');
    expect(edit.selectStart).toBe(edit.selectEnd);
    expect(edit.selectStart).toBe(6 + '@chloe.r '.length);
  });
});

describe('listPlacement', () => {
  const room = {
    listHeight: 200,
    listTop: 504,
    fieldTop: 300,
    fieldBottom: 500,
    boundTop: 0,
    boundBottom: 900,
  };
  it('sous la zone quand elle tient', () => {
    expect(listPlacement(room)).toBe('bottom');
  });
  it('au-dessus quand le parent qui défile la rognerait en bas et que la place y est', () => {
    expect(listPlacement({ ...room, boundBottom: 600 })).toBe('top');
  });
  it('sous la zone quand elle ne tient ni dessous ni dessus mais que le dessous a plus de place', () => {
    expect(listPlacement({ ...room, fieldTop: 100, boundTop: 0, boundBottom: 650 })).toBe('bottom');
  });
  it('au-dessus quand elle ne tient ni dessous ni dessus mais que le dessus a plus de place', () => {
    expect(listPlacement({ ...room, fieldTop: 190, boundBottom: 560 })).toBe('top');
  });
  it('limite exacte : elle tient dessous', () => {
    expect(listPlacement({ ...room, boundBottom: 704 })).toBe('bottom');
    expect(listPlacement({ ...room, boundBottom: 703 })).toBe('top');
  });
});
