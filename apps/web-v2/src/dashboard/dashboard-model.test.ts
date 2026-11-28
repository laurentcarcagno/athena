import { describe, expect, it } from 'vitest';
import {
  catalogWidgetOf,
  flowOrder,
  GRID_COLUMNS,
  MAX_TABS,
  newWidgetId,
  placeAt,
  placeNew,
  readCatalog,
  readLayout,
  readTabs,
  resizeTo,
  savedSearchWidgetOf,
  scopeKeyOf,
  scopeQueryOf,
  searchWithTab,
  SIZE_COLUMNS,
  sourceOf,
  tabOf,
  widgetTitleOf,
  withBoxes,
  type Placed,
  type Widget,
} from './dashboard-model';

const LABELS = {
  kinds: { search: 'Recherche', approvals: 'À approuver', trackers: 'Trackers' },
  defaults: { assigned: 'Mes tickets', approvals: 'À approuver' },
};

const placed = (w: Widget & { x: number; y: number }): Placed =>
  ({
    h: 3,
    w: SIZE_COLUMNS[w.size ?? 'S'],
    ...w,
  }) as Placed;

describe('dashboard-model : portée et onglet dans l’adresse', () => {
  it('la portée se lit en paramètres de requête et en clé API', () => {
    expect(scopeQueryOf({})).toBe('');
    expect(scopeKeyOf({})).toBe('');
    expect(scopeQueryOf({ project: 'ARI' })).toBe('project=ARI');
    expect(scopeKeyOf({ project: 'ARI' })).toBe('ARI');
    expect(scopeQueryOf({ project: 'ARI', page: 'avancement' })).toBe(
      'project=ARI&page=avancement',
    );
    expect(scopeKeyOf({ project: 'ARI', page: 'avancement' })).toBe('ARI:avancement');
    expect(scopeQueryOf({ portfolio: 'spatial' })).toBe('portfolio=spatial');
    expect(scopeKeyOf({ portfolio: 'spatial' })).toBe('portfolio:spatial');
  });

  it('`?tab=` porte l’onglet nommé ; son absence est l’onglet principal', () => {
    expect(tabOf('')).toBeNull();
    expect(tabOf('?tab=equipe-bord')).toBe('equipe-bord');
    expect(searchWithTab('?x=1', 'equipe-bord')).toBe('?x=1&tab=equipe-bord');
    expect(searchWithTab('?tab=a&x=1', null)).toBe('?x=1');
    expect(MAX_TABS).toBe(8);
  });
});

describe('dashboard-model : grille de 12 colonnes', () => {
  it('les cartes sans position se posent à la première place libre, dans l’ordre', () => {
    const out = withBoxes([
      { id: 'a', kind: 'search', size: 'M' },
      { id: 'b', kind: 'approvals', size: 'S' },
      { id: 'c', kind: 'mentions', size: 'XL' },
    ]);
    expect(out.map((w) => [w.id, w.x, w.y, w.w, w.h])).toEqual([
      ['a', 0, 0, 6, 3],
      ['b', 6, 0, 4, 3],
      ['c', 0, 3, 12, 3],
    ]);
    expect(GRID_COLUMNS).toBe(12);
  });

  it('les positions présentes sont gardées', () => {
    const out = withBoxes([placed({ id: 'a', kind: 'search', x: 8, y: 2, w: 4, h: 2 })]);
    expect(out[0]).toMatchObject({ x: 8, y: 2, w: 4, h: 2, size: 'S' });
  });

  it('placeAt déplace et repousse les cartes qui chevauchent', () => {
    const ws = withBoxes([
      placed({ id: 'a', kind: 'search', x: 0, y: 0, w: 6, h: 3 }),
      placed({ id: 'b', kind: 'approvals', x: 6, y: 0, w: 6, h: 3 }),
    ]);
    const next = placeAt(ws, 'a', 6, 0);
    const a = next.find((w) => w.id === 'a')!;
    const b = next.find((w) => w.id === 'b')!;
    expect([a.x, a.y]).toEqual([6, 0]);
    expect([b.x, b.y]).toEqual([6, 3]); // b descend sous a
  });

  it('placeAt borne la carte dans la grille', () => {
    const ws = withBoxes([placed({ id: 'a', kind: 'search', x: 0, y: 0, w: 6, h: 3 })]);
    const next = placeAt(ws, 'a', 11, 5);
    expect(next[0]).toMatchObject({ x: 6, y: 5, w: 6 });
  });

  it('resizeTo change la largeur et ajuste la taille nommée', () => {
    const ws = withBoxes([placed({ id: 'a', kind: 'search', x: 0, y: 0, w: 6, h: 3 })]);
    const next = resizeTo(ws, 'a', 12);
    expect(next[0]).toMatchObject({ w: 12, size: 'XL' });
    const narrow = resizeTo(ws, 'a', 4);
    expect(narrow[0]).toMatchObject({ w: 4, size: 'S' });
  });

  it('placeNew pose une carte ajoutée à la première place libre', () => {
    const ws = withBoxes([placed({ id: 'a', kind: 'search', x: 0, y: 0, w: 12, h: 3 })]);
    const next = placeNew(ws, { id: 'b', kind: 'mentions', size: 'S' });
    const b = next.find((w) => w.id === 'b')!;
    expect([b.x, b.y, b.w, b.h]).toEqual([0, 3, 4, 3]);
  });

  it('flowOrder lit ligne par ligne, colonne par colonne', () => {
    const ws = withBoxes([
      placed({ id: 'a', kind: 'search', x: 6, y: 0, w: 6, h: 3 }),
      placed({ id: 'b', kind: 'search', x: 0, y: 0, w: 6, h: 3 }),
      placed({ id: 'c', kind: 'search', x: 0, y: 3, w: 6, h: 3 }),
    ]);
    expect(flowOrder(ws).map((w) => w.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('dashboard-model : lecture des réponses', () => {
  it('readLayout garde les widgets bien formés, isDefault sinon', () => {
    expect(
      readLayout({
        widgets: [
          { id: 'a', kind: 'search', query: 'late()' },
          { id: 'x', kind: 'inconnu' },
        ],
        isDefault: true,
      }),
    ).toEqual({ widgets: [{ id: 'a', kind: 'search', query: 'late()' }], isDefault: true });
    expect(readLayout({ widgets: 'non' })).toBeNull();
    expect(readLayout(null)).toBeNull();
  });

  it('readTabs lit l’onglet principal (titre nul) puis les onglets nommés', () => {
    expect(
      readTabs({
        tabs: [
          { id: '', title: null },
          { id: 'cdr', title: 'Préparation CDR' },
        ],
      }),
    ).toEqual([
      { id: '', title: null },
      { id: 'cdr', title: 'Préparation CDR' },
    ]);
    expect(readTabs({})).toEqual([]);
  });

  it('readCatalog ne garde que les genres connus, avec une taille valide', () => {
    const catalog = readCatalog({
      kinds: [
        { kind: 'search', project: false, size: 'M' },
        { kind: 'health', project: true, size: 'L', h: 4 },
        { kind: 'inconnu', project: true, size: 'M' },
        { kind: 'badges', project: true, size: 'grosse' },
      ],
    });
    expect(catalog).toEqual([
      { kind: 'search', project: false, size: 'M' },
      { kind: 'health', project: true, size: 'L', h: 4 },
      { kind: 'badges', project: true, size: 'M' },
    ]);
  });
});

describe('dashboard-model : titre et lien source de chaque carte', () => {
  it('le titre est le titre libre, sinon celui de la carte par défaut, sinon le genre', () => {
    expect(widgetTitleOf({ id: 'x', kind: 'search', title: 'Mes ouverts' }, LABELS)).toBe(
      'Mes ouverts',
    );
    expect(widgetTitleOf({ id: 'assigned', kind: 'search' }, LABELS)).toBe('Mes tickets');
    expect(widgetTitleOf({ id: 'approvals', kind: 'approvals' }, LABELS)).toBe('À approuver');
    expect(widgetTitleOf({ id: 'z', kind: 'trackers' }, LABELS)).toBe('Trackers');
  });

  it('une carte de recherche mène à sa recherche source dans `?atql=`, bornée au projet quand elle en a un', () => {
    expect(sourceOf({ id: 'a', kind: 'search', query: 'late()' }, {})).toEqual({
      href: '/recherche?atql=late()',
      kind: 'seeAll',
    });
    expect(sourceOf({ id: 'a', kind: 'search', query: 'late()', projects: ['ARI'] }, {})).toEqual({
      href: '/p/ARI/recherche?atql=late()',
      kind: 'seeAll',
    });
    // une carte de recherche sans périmètre reste globale, même sur la page d’un projet
    expect(sourceOf({ id: 'a', kind: 'search', query: 'critical()' }, { project: 'ARI' })).toEqual({
      href: '/recherche?atql=critical()',
      kind: 'seeAll',
    });
    expect(
      sourceOf(
        { id: 'c', kind: 'chart', query: 'status != "done"', field: 'status', form: 'donut' },
        { project: 'ARI' },
      ),
    ).toEqual({
      href: '/p/ARI/recherche?atql=status%20!%3D%20%22done%22',
      kind: 'seeAll',
    });
  });

  it('chaque autre genre mène à l’écran qui le montre en entier', () => {
    const scope = { project: 'ARI' };
    expect(sourceOf({ id: 't', kind: 'trackers', projects: ['ARI'] }, scope).href).toBe(
      '/p/ARI/trackers',
    );
    expect(sourceOf({ id: 'm', kind: 'mentions' }, {}).href).toBe('/notifications');
    expect(sourceOf({ id: 'ap', kind: 'approvals' }, {}).href).toBe('/notifications');
    expect(sourceOf({ id: 'f', kind: 'favorites' }, {}).href).toBe('/projets');
    expect(sourceOf({ id: 'ac', kind: 'activity', projects: ['ARI'] }, scope).href).toBe(
      '/p/ARI/rapports/activite',
    );
    expect(sourceOf({ id: 'r', kind: 'release', projects: ['ARI'] }, scope).href).toBe(
      '/p/ARI/planning?vue=versions',
    );
    expect(sourceOf({ id: 'v', kind: 'velocity', projects: ['ARI'] }, scope).href).toBe(
      '/p/ARI/backlog',
    );
    expect(sourceOf({ id: 'h', kind: 'health', projects: ['ARI'] }, scope).href).toBe('/p/ARI');
    expect(sourceOf({ id: 'cap', kind: 'capacity' }, {}).href).toBe('/capacite');
    expect(sourceOf({ id: 'ops', kind: 'platform-ops' }, {}).href).toBe(
      '/admin/etat-de-la-plateforme',
    );
    expect(sourceOf({ id: 'ph', kind: 'portfolio-health', portfolio: 'spatial' }, {}).href).toBe(
      '/portefeuilles/spatial',
    );
    expect(sourceOf({ id: 'rm', kind: 'risk-matrix', projects: ['ARI'] }, scope).href).toBe(
      '/p/ARI/rapports/risques',
    );
    // sans projet, la carte de pilotage retombe sur la recherche globale
    expect(sourceOf({ id: 'h', kind: 'health' }, {}).href).toBe('/recherche');
  });
});

describe('dashboard-model : composition d’une carte ajoutée', () => {
  it('le catalogue pose la taille du genre et le projet de la portée quand le genre le vise', () => {
    expect(
      catalogWidgetOf(
        { kind: 'health', project: true, size: 'M', h: 4 },
        { project: 'ARI' },
        'health-x1',
      ),
    ).toEqual({
      id: 'health-x1',
      kind: 'health',
      size: 'M',
      h: 4,
      projects: ['ARI'],
      project: 'ARI',
    });
    expect(
      catalogWidgetOf({ kind: 'mentions', project: false, size: 'S' }, {}, 'mentions-x1'),
    ).toEqual({
      id: 'mentions-x1',
      kind: 'mentions',
      size: 'S',
    });
  });

  it('une recherche enregistrée devient une carte de recherche nommée, bornée au projet de la portée', () => {
    expect(
      savedSearchWidgetOf(
        { id: 's1', name: 'Mes ouverts', query: 'status = "open"', projects: ['NOVA'] },
        { project: 'ARI' },
        'v-s1-x1',
      ),
    ).toEqual({
      id: 'v-s1-x1',
      kind: 'search',
      title: 'Mes ouverts',
      query: 'status = "open"',
      projects: ['ARI'],
    });
    expect(
      savedSearchWidgetOf(
        { id: 's1', name: 'Mes ouverts', query: 'status = "open"', projects: ['NOVA'] },
        {},
        'v-s1-x1',
      ),
    ).toEqual({
      id: 'v-s1-x1',
      kind: 'search',
      title: 'Mes ouverts',
      query: 'status = "open"',
      projects: ['NOVA'],
    });
  });

  it('newWidgetId est un identifiant valide et unique', () => {
    const a = newWidgetId('search');
    const b = newWidgetId('search');
    expect(a).toMatch(/^[a-z0-9][a-z0-9-]{0,39}$/);
    expect(a).not.toBe(b);
  });
});
