import { describe, expect, it } from 'vitest';
import {
  MAX_BLOCK_DEPTH,
  parseMarkdown,
  safeHref,
  type Block,
  type Inline,
} from './markdown-model';

const first = (source: string): Block => parseMarkdown(source)[0] as Block;
const inlines = (source: string): Inline[] => {
  const block = first(source);
  if (block.type !== 'paragraph') throw new Error(`pas un paragraphe : ${block.type}`);
  return block.children;
};
const text = (value: string): Inline => ({ type: 'text', value });

describe('safeHref', () => {
  it('laisse passer http, https, mailto et les adresses relatives', () => {
    for (const url of [
      'https://athena.example/a',
      'http://athena.example',
      'mailto:a@b.fr',
      '/p/SAT1/a/SAT1-REQ-0042',
      '../autre',
      '#ancre',
    ])
      expect(safeHref(url), url).toBe(url);
  });

  it('refuse tout autre protocole, y compris déguisé par une espace ou une casse', () => {
    for (const url of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      'java\tscript:alert(1)',
      ' javascript:alert(1)\n',
      'data:text/html;base64,AAAA',
      'vbscript:x',
      'file:///etc/passwd',
      '',
    ])
      expect(safeHref(url), JSON.stringify(url)).toBeNull();
  });
});

describe('blocs', () => {
  it('un texte vide ne donne aucun bloc', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown('\n  \n')).toEqual([]);
  });

  it('sépare les paragraphes par une ligne vide et garde un retour à la ligne comme saut de ligne', () => {
    const blocks = parseMarkdown('un\ndeux\n\ntrois');
    expect(blocks).toHaveLength(2);
    expect(inlines('un\ndeux')).toEqual([text('un'), { type: 'break' }, text('deux')]);
  });

  it('lit les fins de ligne de Windows comme celles d’Unix', () => {
    expect(parseMarkdown('a\r\n\r\nb')).toHaveLength(2);
  });

  it('reconnaît les six niveaux de titre, et pas un dièse collé au texte', () => {
    for (let level = 1; level <= 6; level++)
      expect(first(`${'#'.repeat(level)} Titre`)).toMatchObject({ type: 'heading', level });
    expect(first('#hashtag').type).toBe('paragraph');
    expect(first('####### sept').type).toBe('paragraph');
    expect(first('## Titre ##')).toMatchObject({ children: [text('Titre')] });
  });

  it('lit une liste à puces et une liste numérotée qui garde son premier numéro', () => {
    // Les trois marques de puce (`-`, `*`, `+`) se valent.
    const bullets = first('- un\n- deux\n* trois') as Extract<Block, { type: 'list' }>;
    expect(bullets).toMatchObject({ type: 'list', ordered: false });
    expect(bullets.items).toHaveLength(3);
    const ordered = first('3. trois\n4. quatre');
    expect(ordered).toMatchObject({ type: 'list', ordered: true, start: 3 });
    expect((ordered as Extract<Block, { type: 'list' }>).items).toHaveLength(2);
  });

  it('change de liste quand le type de marque change', () => {
    expect(parseMarkdown('- a\n1. b')).toHaveLength(2);
  });

  it('imbrique une liste par un retrait de deux espaces', () => {
    const list = first('- parent\n  - enfant\n  - autre\n- suivant') as Extract<
      Block,
      { type: 'list' }
    >;
    expect(list.items).toHaveLength(2);
    expect(list.items[0]?.map((b) => b.type)).toEqual(['paragraph', 'list']);
    const nested = list.items[0]?.[1] as Extract<Block, { type: 'list' }>;
    expect(nested.items).toHaveLength(2);
  });

  it('continue un élément de liste sur la ligne suivante non retirée', () => {
    const list = first('- début\nsuite du texte') as Extract<Block, { type: 'list' }>;
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.[0]).toMatchObject({
      children: [text('début'), { type: 'break' }, text('suite du texte')],
    });
  });

  it('lit une citation, avec du Markdown dedans', () => {
    expect(first('> cité\n> **fort**')).toMatchObject({
      type: 'quote',
      children: [{ type: 'paragraph' }],
    });
  });

  it('lit un bloc de code : rien n’y est interprété, la langue est gardée', () => {
    expect(first('```ts\nconst a = **1**;\n# pas un titre\n```')).toEqual({
      type: 'code',
      lang: 'ts',
      value: 'const a = **1**;\n# pas un titre',
    });
    expect(first('~~~\nx\n~~~')).toEqual({ type: 'code', lang: '', value: 'x' });
  });

  it('un bloc de code non fermé va jusqu’à la fin du texte', () => {
    expect(first('```\nsans fin\nencore')).toMatchObject({ value: 'sans fin\nencore' });
  });

  it('un titre ou une liste interrompt un paragraphe, une année suivie d’un point non', () => {
    expect(parseMarkdown('texte\n# Titre').map((b) => b.type)).toEqual(['paragraph', 'heading']);
    expect(parseMarkdown('texte\n- puce').map((b) => b.type)).toEqual(['paragraph', 'list']);
    expect(parseMarkdown('en\n2024. année').map((b) => b.type)).toEqual(['paragraph']);
  });
});

describe('texte en ligne', () => {
  it('lit gras, italique et gras italique', () => {
    expect(inlines('**fort** et *doux* et ***les deux***')).toEqual([
      { type: 'strong', children: [text('fort')] },
      text(' et '),
      { type: 'em', children: [text('doux')] },
      text(' et '),
      { type: 'strong', children: [{ type: 'em', children: [text('les deux')] }] },
    ]);
  });

  it('accepte aussi les soulignements, mais pas au milieu d’un mot', () => {
    expect(inlines('__fort__ _doux_')[0]).toMatchObject({ type: 'strong' });
    expect(inlines('snake_case_name')).toEqual([text('snake_case_name')]);
  });

  it('laisse tel quel un astérisque que rien ne ferme ou que des espaces entourent', () => {
    expect(inlines('2 * 3 * 4')).toEqual([text('2 * 3 * 4')]);
    expect(inlines('**ouvert')).toEqual([text('**ouvert')]);
  });

  it('imbrique un gras dans un italique et l’inverse', () => {
    expect(inlines('*a **b** c*')).toEqual([
      { type: 'em', children: [text('a '), { type: 'strong', children: [text('b')] }, text(' c')] },
    ]);
    expect(inlines('**a *b* c**')).toEqual([
      { type: 'strong', children: [text('a '), { type: 'em', children: [text('b')] }, text(' c')] },
    ]);
  });

  it('lit un code en ligne : ni gras ni mention à l’intérieur', () => {
    expect(inlines('voir `**x** @alice` ici')).toEqual([
      text('voir '),
      { type: 'code', value: '**x** @alice' },
      text(' ici'),
    ]);
    expect(inlines('``a ` b``')).toEqual([{ type: 'code', value: 'a ` b' }]);
  });

  it('un code en ligne masque ses marques à la recherche d’une fermeture', () => {
    expect(inlines('**a `**` b**')).toEqual([
      { type: 'strong', children: [text('a '), { type: 'code', value: '**' }, text(' b')] },
    ]);
  });

  it('lit un lien, avec du gras dans son texte et des parenthèses dans son adresse', () => {
    expect(inlines('[la **doc**](https://x.example/a_(b))')).toEqual([
      {
        type: 'link',
        href: 'https://x.example/a_(b)',
        children: [text('la '), { type: 'strong', children: [text('doc')] }],
      },
    ]);
  });

  it('un lien dont l’adresse est refusée garde son texte sans lien', () => {
    expect(inlines('[clic](javascript:alert(1))')).toEqual([text('clic')]);
    expect(inlines('[clic](data:text/html,x)')).toEqual([text('clic')]);
  });

  it('un lien sans texte montre son adresse ; un titre après l’adresse est ignoré', () => {
    expect(inlines('[](https://x.example)')).toEqual([
      { type: 'link', href: 'https://x.example', children: [text('https://x.example')] },
    ]);
    expect(inlines('[a](https://x.example "titre")')).toMatchObject([
      { type: 'link', href: 'https://x.example' },
    ]);
  });

  it('une image n’est pas lue : le texte reste, jamais une balise', () => {
    const kids = inlines('![alt](https://x.example/i.png)');
    expect(kids.some((k) => k.type === 'link')).toBe(true);
    expect(JSON.stringify(kids)).not.toContain('<img');
  });

  it('une balise HTML saisie reste du texte', () => {
    expect(inlines('<script>alert(1)</script>')).toEqual([text('<script>alert(1)</script>')]);
  });

  it('une barre oblique inversée échappe le caractère suivant', () => {
    expect(inlines('\\*pas gras\\* et \\@alice')).toEqual([text('*pas gras* et @alice')]);
  });

  it('reconnaît une mention en début de mot, pas dans une adresse de courriel', () => {
    expect(inlines('merci @chloe.r !')).toEqual([
      text('merci '),
      { type: 'mention', handle: 'chloe.r' },
      text(' !'),
    ]);
    expect(inlines('écrire à a@b.fr')).toEqual([text('écrire à a@b.fr')]);
    expect(inlines('@alice')).toEqual([{ type: 'mention', handle: 'alice' }]);
    expect(inlines('fin @alice.')).toEqual([
      text('fin '),
      { type: 'mention', handle: 'alice' },
      text('.'),
    ]);
  });

  it('reconnaît une clé de ticket, pas un mot de la même forme en minuscules ni dans une adresse', () => {
    expect(inlines('voir SAT1-REQ-0042.')).toEqual([
      text('voir '),
      { type: 'ticket', key: 'SAT1-REQ-0042' },
      text('.'),
    ]);
    expect(inlines('sat1-req-0042')).toEqual([text('sat1-req-0042')]);
    expect(inlines('https://x.example/a/SAT1-REQ-0042')).toEqual([
      text('https://x.example/a/SAT1-REQ-0042'),
    ]);
    expect(inlines('SAT1-REQ-0042-bis')).toEqual([text('SAT1-REQ-0042-bis')]);
    expect(inlines('SAT1-REQ')).toEqual([text('SAT1-REQ')]);
  });

  it('lit les mentions et les clés dans un titre, une liste et une citation', () => {
    const heading = first('# Avec SAT1-REQ-0042') as Extract<Block, { type: 'heading' }>;
    expect(heading.children.some((c) => c.type === 'ticket')).toBe(true);
    const list = first('- @alice') as Extract<Block, { type: 'list' }>;
    expect(JSON.stringify(list.items)).toContain('"mention"');
  });

  it('retire les barres obliques inversées de l’adresse d’un lien', () => {
    expect(inlines('[x](a\\)b)')).toEqual([{ type: 'link', href: 'a)b', children: [text('x')] }]);
    expect(inlines('[x](https://x.example/a\\_b)')).toMatchObject([
      { href: 'https://x.example/a_b' },
    ]);
  });
});

/**
 * Un texte saisi ne doit ni planter ni geler la page : profondeur plafonnée, temps linéaire. Les bornes sont larges (machine
 * chargée) mais très en dessous de ce que donnait une lecture quadratique (plus de 10 s à 100 000 caractères).
 */
describe('texte pathologique', () => {
  const BUDGET_MS = 2000;
  const SIZE = 100_000;
  const timed = (source: string) => {
    const start = performance.now();
    const blocks = parseMarkdown(source);
    return { blocks, ms: performance.now() - start };
  };
  const depthOf = (blocks: Block[]): number =>
    Math.max(
      0,
      ...blocks.map((b) => {
        if (b.type === 'quote') return 1 + depthOf(b.children);
        if (b.type === 'list') return 1 + Math.max(0, ...b.items.map(depthOf));
        return 0;
      }),
    );

  for (const [name, unit] of [
    ['`*a ` sans fermeture', '*a '],
    ['`[` sans fermeture', '['],
    ['`_a ` sans fermeture', '_a '],
    ['`[x](` sans fermeture', '[x]('],
    ['`**a ` sans fermeture', '**a '],
    ['`[a]` sans adresse', '[a]'],
    ['codes en ligne sans fermeture', '`a``b'],
    ['mentions et clés', '@a SAT1-REQ-1 '],
    ['échappements', '\\*'],
  ] as const)
    it(`${name}, ${SIZE.toLocaleString('fr')} caractères`, () => {
      const { ms } = timed(unit.repeat(Math.ceil(SIZE / unit.length)));
      expect(ms).toBeLessThan(BUDGET_MS);
    });

  it('10 000 `>` : pas de dépassement de pile, les citations sont plafonnées, le reste est du texte', () => {
    for (const source of ['>'.repeat(10_000), '> '.repeat(10_000), `${'>'.repeat(10_000)} fin`]) {
      const { blocks, ms } = timed(source);
      expect(depthOf(blocks)).toBeLessThanOrEqual(MAX_BLOCK_DEPTH);
      expect(depthOf(blocks)).toBe(MAX_BLOCK_DEPTH);
      expect(ms).toBeLessThan(BUDGET_MS);
    }
    expect(JSON.stringify(timed(`${'>'.repeat(10_000)} fin`).blocks)).toContain('fin');
  });

  it('une citation par ligne de 100 000 lignes reste lue', () => {
    const { blocks, ms } = timed(Array.from({ length: SIZE }, () => '> a').join('\n'));
    expect(blocks).toHaveLength(1);
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  it('1 000 listes imbriquées : plafonnées, sans dépassement de pile', () => {
    const source = Array.from({ length: 1000 }, (_, i) => `${'  '.repeat(i)}- niveau ${i}`).join(
      '\n',
    );
    const { blocks, ms } = timed(source);
    expect(depthOf(blocks)).toBe(MAX_BLOCK_DEPTH);
    expect(JSON.stringify(blocks)).toContain('niveau 999');
    expect(ms).toBeLessThan(BUDGET_MS);
  });

  it('des gras imbriqués sur 5 000 niveaux ne dépassent pas la pile', () => {
    const { ms } = timed(`${'**a *b '.repeat(2500)}${'* b**'.repeat(2500)}`);
    expect(ms).toBeLessThan(BUDGET_MS);
    expect(() => parseMarkdown(`${'*'.repeat(5000)}a${'*'.repeat(5000)}`)).not.toThrow();
    expect(() => parseMarkdown(`${'*a'.repeat(5000)}${'*'.repeat(5000)}`)).not.toThrow();
  });

  it('une longue ligne ne fait pas reculer les expressions régulières (titre, barrière, liste)', () => {
    for (const source of [
      `#${' '.repeat(SIZE)}x`,
      `# a${' #'.repeat(SIZE / 2)} x`,
      `\`\`\`${'a'.repeat(SIZE)}\``,
      `-${' '.repeat(SIZE)}`,
      `${' '.repeat(SIZE)}- x`,
      `1${'.'.repeat(SIZE)}`,
      // U+2028 et U+2029 : `.` ne les reconnaît pas, un `(.*)$` ancré reculerait sur toute la ligne.
      `#${' '.repeat(SIZE)} `,
      `${'`'.repeat(SIZE)} `,
      `-${' '.repeat(SIZE)} `,
      `#${' '.repeat(SIZE)} `,
      `1.${' '.repeat(SIZE)} `,
      `~~~${'a'.repeat(SIZE)} `,
    ])
      expect(timed(source).ms, source.slice(0, 12)).toBeLessThan(BUDGET_MS);
  });

  it('des suites d’accents graves de longueurs toutes différentes : environ n^1,5, sans geler', () => {
    // 440 suites de 440 à 1 accents (environ 97 000 caractères) : une recherche échouée par longueur.
    const runs = Array.from({ length: 440 }, (_, i) => '`'.repeat(440 - i)).join('a');
    expect(timed(runs).ms).toBeLessThan(BUDGET_MS);
    expect(timed(`*${runs}`).ms).toBeLessThan(BUDGET_MS);
  });
});

describe('fermetures de gras et d’italique : même saut que la lecture', () => {
  const kinds = (source: string) => inlines(source).map((node) => node.type);

  it('un accent grave dans l’adresse d’un lien ne masque pas la fermeture', () => {
    expect(inlines('*a [x](u`v) b* `')).toMatchObject([
      { type: 'em', children: [text('a '), { type: 'link', href: 'u`v' }, text(' b')] },
      text(' `'),
    ]);
  });

  it('une fermeture de code suivie d’un autre accent n’est pas un code : elle ne masque pas la fermeture', () => {
    expect(kinds('*a `b`` c* d')).toEqual(['em', 'text']);
    expect(inlines('*a `b`` c* d')[0]).toMatchObject({
      children: [text('a `b`` c')],
    });
  });

  it('un italique entre un lien et un code garde son rendu', () => {
    expect(inlines('[x](u`v) *b* `')).toMatchObject([
      { type: 'link' },
      text(' '),
      { type: 'em', children: [text('b')] },
      text(' `'),
    ]);
  });

  it('écarts à CommonMark assumés (D-27) : même marque jamais emboîtée, code refusé si la fermeture est suivie d’un accent', () => {
    expect(inlines('*a *b* c*')).toEqual([
      { type: 'em', children: [{ type: 'text', value: 'a *b' }] },
      { type: 'text', value: ' c*' },
    ]);
    expect(inlines('`a`` b')).toEqual([{ type: 'text', value: '`a`` b' }]);
  });

  it('la lecture avec et sans mémoire des recherches échouées donne le même arbre, sur 40 000 textes tirés au hasard', () => {
    // Générateur congruentiel : mêmes textes à chaque essai.
    let seed = 20261124;
    const next = (bound: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % bound;
    };
    const alphabet = [
      '*',
      '_',
      '`',
      '[',
      ']',
      '(',
      ')',
      '\\',
      'a',
      'b',
      ' ',
      '\n',
      '@',
      '#',
      '-',
      '>',
      '1',
      '.',
      '~',
      '~~~',
      '\u2028',
      '\u2029',
    ];
    const different: string[] = [];
    for (let n = 0; n < 40_000; n++) {
      const length = 1 + next(n < 30_000 ? 16 : 48);
      let source = '';
      for (let k = 0; k < length; k++) source += alphabet[next(alphabet.length)];
      if (
        JSON.stringify(parseMarkdown(source)) !==
        JSON.stringify(parseMarkdown(source, { memo: false }))
      )
        different.push(JSON.stringify(source));
    }
    expect(different.slice(0, 5)).toEqual([]);
  });
});

describe('titres vides et barrières de code', () => {
  it('un # seul, ou suivi d’espaces, est un titre vide (CommonMark)', () => {
    for (const source of ['#', '#  ', '#\t', '## ', '# #', '### ###'])
      expect(first(source), JSON.stringify(source)).toMatchObject({
        type: 'heading',
        children: [],
      });
    expect(first('#  ')).toMatchObject({ level: 1 });
    expect(first('## ')).toMatchObject({ level: 2 });
    expect(first('#hashtag').type).toBe('paragraph');
  });

  it('une barrière ~~~ peut avoir un accent grave dans sa langue, pas une barrière ```', () => {
    expect(first('~~~ts`x\ncode\n~~~')).toEqual({ type: 'code', lang: 'ts`x', value: 'code' });
    // Avec des accents graves, la ligne est du code en ligne : un paragraphe, pas un bloc de code.
    expect(first('```ts`x\ncode').type).toBe('paragraph');
  });
});
