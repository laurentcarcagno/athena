import { describe, expect, it } from 'vitest';
import {
  filterGroups,
  fold,
  highlight,
  matches,
  parseQuery,
  wordsOf,
  type CommandGroup,
  type CommandItem,
} from './command-model';

const ticket = (id: string, label: string, extra: Partial<CommandItem> = {}): CommandItem => ({
  id,
  label,
  ...extra,
});

const GROUPS: CommandGroup[] = [
  {
    id: 'tickets',
    heading: 'Tickets',
    items: [
      ticket('req', 'Délai de reprise après reset watchdog', { ticketKey: 'SAT1-REQ-0042' }),
      ticket('tc', 'Reset watchdog à froid', { ticketKey: 'SAT1-TC-0119', meta: 'Échec' }),
      ticket('spr', 'Alarme thermique', { ticketKey: 'SAT1-SPR-0049' }),
    ],
  },
  {
    id: 'actions',
    heading: 'Actions',
    items: [
      ticket('create', 'Créer une anomalie dans SAT1', { kind: 'run', keywords: ['nouveau'] }),
      ticket('impact', 'Analyser l’impact', { kind: 'run', alwaysShown: true }),
    ],
  },
  {
    id: 'views',
    heading: 'Vues et documents',
    items: [ticket('matrix', 'Matrice Exigences × Cas de test', { meta: 'SAT1 · Traçabilité' })],
  },
];

describe('parseQuery', () => {
  it('un > en tête de saisie passe en mode « commandes seules » et ne fait pas partie du texte', () => {
    expect(parseQuery('>créer')).toEqual({ mode: 'commands', text: 'créer' });
    expect(parseQuery('  > créer une  ')).toEqual({ mode: 'commands', text: 'créer une' });
    expect(parseQuery('>')).toEqual({ mode: 'commands', text: '' });
  });

  it('un > ailleurs dans le texte est un caractère comme un autre', () => {
    expect(parseQuery('a > b')).toEqual({ mode: 'all', text: 'a > b' });
    expect(parseQuery('  watchdog ')).toEqual({ mode: 'all', text: 'watchdog' });
    expect(parseQuery('')).toEqual({ mode: 'all', text: '' });
  });
});

describe('fold et wordsOf', () => {
  it('ramènent à des minuscules sans accents', () => {
    expect(fold('Traçabilité À FROID Œuvre')).toBe('tracabilite a froid œuvre');
    expect(wordsOf('  Reset   Watchdog ')).toEqual(['reset', 'watchdog']);
    expect(wordsOf('   ')).toEqual([]);
  });
});

describe('matches', () => {
  it('exige tous les mots, sans tenir compte de la casse ni des accents', () => {
    const item = GROUPS[0]!.items[0]!;
    expect(matches(item, wordsOf('RESET watchdog'))).toBe(true);
    expect(matches(item, wordsOf('reset thermique'))).toBe(false);
    expect(matches(GROUPS[2]!.items[0]!, wordsOf('tracabilite'))).toBe(true);
  });

  it('cherche aussi la clé, le texte à droite et les mots-clés', () => {
    expect(matches(GROUPS[0]!.items[0]!, wordsOf('req-0042'))).toBe(true);
    expect(matches(GROUPS[0]!.items[1]!, wordsOf('echec'))).toBe(true);
    expect(matches(GROUPS[1]!.items[0]!, wordsOf('nouveau'))).toBe(true);
  });

  it('une clé se retrouve sans ses zéros de tête : req-42 et sat1-req-42 trouvent SAT1-REQ-0042', () => {
    const item = GROUPS[0]!.items[0]!;
    expect(matches(item, wordsOf('req-42'))).toBe(true);
    expect(matches(item, wordsOf('sat1-req-42'))).toBe(true);
    expect(matches(item, wordsOf('req-042'))).toBe(true);
    // un autre numéro, ou un chiffre de plus devant : pas la même clé
    expect(matches(item, wordsOf('req-43'))).toBe(false);
    expect(matches(item, wordsOf('req-142'))).toBe(false);
    expect(matches(item, wordsOf('sat2-req-42'))).toBe(false);
    // la ponctuation d'un mot est cherchée telle quelle, pas lue comme un motif
    expect(matches(item, wordsOf('req.42'))).toBe(false);
  });

  it('une ligne toujours affichée passe, et sans mot tout passe', () => {
    expect(matches(GROUPS[1]!.items[1]!, wordsOf('introuvable'))).toBe(true);
    expect(matches(GROUPS[0]!.items[2]!, [])).toBe(true);
  });
});

describe('filterGroups', () => {
  it('garde l’ordre des groupes et des lignes, et retire les groupes vides', () => {
    const out = filterGroups(GROUPS, 'watchdog');
    expect(out.groups.map((g) => g.id)).toEqual(['tickets', 'actions']);
    expect(out.groups[0]!.items.map((i) => i.id)).toEqual(['req', 'tc']);
    // La ligne toujours affichée suit le résultat, sans autre action : « Créer » ne contient pas le mot.
    expect(out.groups[1]!.items.map((i) => i.id)).toEqual(['impact']);
    expect(out.count).toBe(3);
    expect(out.words).toEqual(['watchdog']);
    expect(out.mode).toBe('all');
  });

  it('sans saisie, tout est là', () => {
    expect(filterGroups(GROUPS, '').count).toBe(6);
  });

  it('le mode > ne garde que les actions, filtrées par le texte qui suit', () => {
    const all = filterGroups(GROUPS, '>');
    expect(all.mode).toBe('commands');
    expect(all.groups.map((g) => g.id)).toEqual(['actions']);
    expect(all.count).toBe(2);
    const some = filterGroups(GROUPS, '> anomalie');
    expect(some.groups[0]!.items.map((i) => i.id)).toEqual(['create', 'impact']);
    expect(filterGroups(GROUPS, '>watchdog').groups[0]!.items.map((i) => i.id)).toEqual(['impact']);
  });

  it('rien ne correspond : aucun groupe', () => {
    const out = filterGroups([GROUPS[0]!], 'zzz');
    expect(out.groups).toEqual([]);
    expect(out.count).toBe(0);
  });

  it('avec filter="none", les lignes sont celles du serveur : seul le mode > les trie', () => {
    expect(filterGroups(GROUPS, 'zzz', 'none').count).toBe(6);
    expect(filterGroups(GROUPS, '>zzz', 'none').count).toBe(2);
  });

  it('ne modifie pas les groupes reçus', () => {
    const before = JSON.stringify(GROUPS);
    filterGroups(GROUPS, 'watchdog');
    expect(JSON.stringify(GROUPS)).toBe(before);
  });
});

describe('highlight', () => {
  const marked = (text: string, words: string[]) =>
    highlight(text, words)
      .map((p) => (p.match ? `[${p.text}]` : p.text))
      .join('');

  it('marque chaque occurrence, casse d’origine conservée', () => {
    expect(marked('Reset watchdog à froid, Watchdog', ['watchdog'])).toBe(
      'Reset [watchdog] à froid, [Watchdog]',
    );
  });

  it('trouve sans accents et rend les lettres accentuées d’origine', () => {
    expect(marked('Matrice de traçabilité', ['tracabilite'])).toBe('Matrice de [traçabilité]');
    expect(marked('Éléments élevés', ['elev'])).toBe('Éléments [élev]és');
  });

  it('plusieurs mots : chacun est marqué, ceux qui se touchent ou se chevauchent n’en font qu’un', () => {
    expect(marked('Reset watchdog', ['reset', 'dog'])).toBe('[Reset] watch[dog]');
    expect(marked('abcdef', ['abc', 'bcd'])).toBe('[abcd]ef');
    expect(marked('abcdef', ['abc', 'def'])).toBe('[abcdef]');
  });

  it('une clé de ticket est marquée au milieu', () => {
    expect(marked('SAT1-REQ-0042', ['req'])).toBe('SAT1-[REQ]-0042');
  });

  it('une clé tapée sans ses zéros est marquée avec eux', () => {
    expect(marked('SAT1-REQ-0042', ['req-42'])).toBe('SAT1-[REQ-0042]');
    expect(marked('SAT1-REQ-0042 puis SAT1-REQ-0142', ['req-42'])).toBe(
      'SAT1-[REQ-0042] puis SAT1-REQ-0142',
    );
  });

  it('sans mot ni occurrence, le texte reste entier et non marqué', () => {
    expect(highlight('Reset', [])).toEqual([{ text: 'Reset', match: false }]);
    expect(highlight('Reset', ['zzz'])).toEqual([{ text: 'Reset', match: false }]);
    expect(highlight('', ['a'])).toEqual([{ text: '', match: false }]);
  });

  it('les morceaux remis bout à bout redonnent le texte, y compris avec des caractères composés', () => {
    const text = 'Café déjà vu — ﬁn';
    const parts = highlight(text, ['cafe', 'deja']);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['Café', 'déjà']);
  });
});
