import { describe, expect, it } from 'vitest';
import {
  atqlSuggestions,
  composeQuery,
  facetOf,
  fallbackQuery,
  freeTextQuery,
  modeOf,
  msOf,
  p95Of,
  parseFacets,
  positionOfError,
  qOf,
  readSavedSearches,
  searchWithAtql,
  searchWithFacet,
  searchWithQ,
  toggleFacetClause,
  whereOf,
  type AtqlScope,
} from './search-model';

const SCOPE: AtqlScope = {
  fields: [
    { key: 'key', label: 'Clé du ticket' },
    { key: 'status', label: 'État' },
    { key: 'severity', label: 'Sévérité' },
  ],
  projects: ['ARI', 'NOVA'],
  trackers: ['SRS', 'BUG'],
  statuses: [
    { key: 'open', name: 'Ouvert' },
    { key: 'review', name: 'En revue' },
  ],
  functions: [{ name: 'suspect', insert: 'suspect()', detail: 'liens suspects' }],
  valueFunctions: [{ name: 'currentUser', insert: 'currentUser()', detail: 'moi' }],
  keywords: ['AND', 'OR', 'NOT', 'ORDER BY'],
  operators: [
    { name: '=', insert: ' = ', detail: 'égal' },
    { name: '~', insert: ' ~ ', detail: 'contient' },
    { name: 'IN', insert: ' IN (', detail: 'liste' },
    { name: 'IS EMPTY', insert: ' IS EMPTY', detail: 'vide' },
  ],
};

describe('état de la recherche dans l’adresse', () => {
  it('le mode est lu dans `?atql=` (présent, même vide) ; sinon texte libre', () => {
    expect(modeOf('')).toBe('text');
    expect(modeOf('?q=abc')).toBe('text');
    expect(modeOf('?atql=')).toBe('atql');
    expect(modeOf('?atql=status+%3D+%22open%22&q=x')).toBe('atql');
  });

  it('`q` et `atql` sont exclusifs : poser l’un retire l’autre', () => {
    expect(searchWithQ('?atql=a&q=b', 'watchdog')).toBe('?q=watchdog');
    expect(searchWithAtql('?q=x&tri=-updated', 'status = "open"')).toBe(
      '?tri=-updated&atql=status+%3D+%22open%22',
    );
    expect(searchWithQ('?q=a', null)).toBe('');
    expect(searchWithAtql('?atql=a', null)).toBe('');
  });

  it('la facette est lue et écrite dans `?facette=`', () => {
    expect(facetOf('?facette=tracker')).toBe('tracker');
    expect(facetOf('?facette=Invalide!')).toBeNull();
    expect(searchWithFacet('?q=x', 'project')).toBe('?q=x&facette=project');
    expect(searchWithFacet('?q=x&facette=status', null)).toBe('?q=x');
  });
});

describe('requête composée', () => {
  it('texte libre : chaque mot cherche clé, titre et plein texte, les numéros courts sont complétés', () => {
    expect(freeTextQuery('watchdog REQ-42')).toBe(
      '(key ~ "watchdog" OR title ~ "watchdog" OR text ~ "watchdog") AND (key ~ "REQ-42" OR title ~ "REQ-42" OR text ~ "REQ-42" OR key ~ "REQ-0042")',
    );
    expect(freeTextQuery('  ')).toBe('');
  });

  it('sans plein texte, la clause `text ~` est retirée (repli après un 422 de lecture restreinte)', () => {
    expect(freeTextQuery('watchdog', false)).toBe('(key ~ "watchdog" OR title ~ "watchdog")');
    expect(fallbackQuery('text', 'watchdog')).toBe('(key ~ "watchdog" OR title ~ "watchdog")');
    expect(fallbackQuery('atql', 'x')).toBeNull();
  });

  it('la requête envoyée ajoute le tri en `ORDER BY`', () => {
    expect(composeQuery('text', 'watchdog', '', null)).toBe(
      '(key ~ "watchdog" OR title ~ "watchdog" OR text ~ "watchdog")',
    );
    expect(composeQuery('atql', '', 'status = "open"', { field: 'updated', dir: 'desc' })).toBe(
      'status = "open" ORDER BY updated desc',
    );
    expect(composeQuery('text', '', '', { field: 'key', dir: 'asc' })).toBe('ORDER BY key asc');
    expect(whereOf('status = "open" ORDER BY updated desc')).toBe('status = "open"');
  });
});

describe('facettes', () => {
  it('parse la réponse du serveur, ou null si illisible', () => {
    expect(
      parseFacets({
        field: 'status',
        total: 12,
        buckets: [{ value: 'open', label: 'Ouvert', count: 7 }],
        others: 5,
      }),
    ).toEqual({
      field: 'status',
      total: 12,
      buckets: [{ value: 'open', label: 'Ouvert', count: 7 }],
      others: 5,
    });
    expect(parseFacets({ field: 'status' })).toBeNull();
    expect(parseFacets(null)).toBeNull();
  });

  it('ajoute et retire une clause de facette, en puces quand la requête est simple, en texte sinon', () => {
    expect(toggleFacetClause('', 'status', 'open', 'ada')).toBe('status = open');
    expect(toggleFacetClause('status = open', 'status', 'open', 'ada')).toBe('');
    expect(toggleFacetClause('severity = majeure', 'status', 'open', 'ada')).toBe(
      'status = open AND severity = majeure',
    );
    expect(toggleFacetClause('severity = majeure AND status = open', 'status', 'open', 'ada')).toBe(
      'severity = majeure',
    );
    // requête non représentable en puces : la clause est ajoutée / retirée telle quelle
    expect(toggleFacetClause('a = 1 OR b = 2', 'status', 'open', 'ada')).toBe(
      'a = 1 OR b = 2 AND status = open',
    );
    expect(toggleFacetClause('a = 1 OR b = 2 AND status = open', 'status', 'open', 'ada')).toBe(
      'a = 1 OR b = 2',
    );
    // valeur avec espace : échappée entre guillemets
    expect(toggleFacetClause('', 'status', 'en revue', 'ada')).toBe('status = "en revue"');
  });
});

describe('recherches enregistrées', () => {
  it('lit la liste, en écartant les lignes illisibles', () => {
    expect(
      readSavedSearches([
        { id: 's1', name: 'Mes ouverts', query: 'status = "open"', projects: ['ARI'] },
        { id: 3, name: 'x' },
        null,
      ]),
    ).toEqual([{ id: 's1', name: 'Mes ouverts', query: 'status = "open"', projects: ['ARI'] }]);
    expect(readSavedSearches({})).toEqual([]);
  });
});

describe('auto-complétion ATQL', () => {
  it('au début d’une condition : champs, fonctions et NOT', () => {
    const list = atqlSuggestions('', 0, SCOPE);
    expect(list.range).toEqual([0, 0]);
    expect(list.items.map((i) => i.id)).toContain('field:status');
    expect(list.items.map((i) => i.id)).toContain('func:suspect');
    expect(list.items.map((i) => i.id)).toContain('kw:NOT');
  });

  it('le mot partiel filtre et est remplacé (plage)', () => {
    const list = atqlSuggestions('sta', 3, SCOPE);
    expect(list.range).toEqual([0, 3]);
    expect(list.items.map((i) => i.id)).toEqual(['field:status']);
  });

  it('après un champ : les opérateurs', () => {
    const list = atqlSuggestions('status ', 7, SCOPE);
    expect(list.items.map((i) => i.label)).toEqual(['=', '~', 'IN', 'IS EMPTY']);
  });

  it('après un opérateur : les valeurs du champ (statuts, projets, trackers, fonctions)', () => {
    const status = atqlSuggestions('status = ', 9, SCOPE);
    expect(status.items.map((i) => i.label)).toEqual(['Ouvert', 'En revue']);
    expect(status.items[0]!.insert).toBe('open');
    const project = atqlSuggestions('project = ', 11, SCOPE);
    expect(project.items.map((i) => i.label)).toEqual(['ARI', 'NOVA']);
    const assignee = atqlSuggestions('assignee = ', 12, SCOPE);
    expect(assignee.items.map((i) => i.label)).toEqual(['currentUser']);
  });

  it('après AND / OR / ( : retour aux champs ; après une valeur : les mots-clés', () => {
    expect(atqlSuggestions('status = open AND ', 18, SCOPE).items.map((i) => i.id)).toContain(
      'field:key',
    );
    expect(atqlSuggestions('status = open ', 14, SCOPE).items.map((i) => i.label)).toContain('AND');
  });

  it('après ORDER BY : champs puis ASC/DESC', () => {
    expect(atqlSuggestions('ORDER BY ', 9, SCOPE).items.map((i) => i.id)).toContain('field:status');
    const dir = atqlSuggestions('ORDER BY status ', 16, SCOPE);
    expect(dir.items.map((i) => i.label)).toEqual(['ASC', 'DESC']);
  });
});

describe('erreurs et mesures', () => {
  it('la position d’une erreur ATQL est lue dans le message du serveur', () => {
    expect(positionOfError('Opérateur attendu (position 12)')).toBe(12);
    expect(positionOfError('requête invalide')).toBeNull();
  });

  it('p95 d’une série de durées', () => {
    expect(p95Of([])).toBeNull();
    expect(p95Of([10])).toBe(10);
    expect(
      p95Of([100, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]),
    ).toBe(20);
    expect(msOf(null)).toBe('—');
    expect(msOf(42.4)).toBe('42 ms');
  });
});
