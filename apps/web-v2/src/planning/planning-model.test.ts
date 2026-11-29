import { describe, expect, it } from 'vitest';
import {
  baselineBodyOf,
  buildReleaseInput,
  defaultReleaseOf,
  filterStateOf,
  filteringOf,
  filtreOf,
  notesFileName,
  progressPercentOf,
  readReleaseItems,
  readReleaseNotes,
  readRoadmap,
  releaseStateOf,
  roadmapGeometry,
  todayIso,
  vueOf,
  withFiltre,
  withMoi,
  withQ,
  withVue,
  type ReleaseView,
} from './planning-model';

const RELEASES: ReleaseView[] = [
  {
    id: 'r1',
    name: 'V1.0',
    startsOn: '2026-11-02',
    endsOn: '2026-11-28',
    state: 'released',
    items: 4,
    doneItems: 4,
    totalPoints: 10,
    donePoints: 10,
    progress: 1,
  },
  {
    id: 'r2',
    name: 'V2.0',
    startsOn: '2026-12-01',
    endsOn: '2027-01-22',
    state: 'planned',
    items: 8,
    doneItems: 3,
    totalPoints: 21,
    donePoints: 5,
    progress: 5 / 21,
  },
];

describe('vueOf / withVue (paramètre `vue` du planning)', () => {
  it('les quatre valeurs connues sont lues, toute autre retombe sur la vue par défaut `gantt` (L44)', () => {
    expect(vueOf('?vue=gantt')).toBe('gantt');
    expect(vueOf('?vue=board')).toBe('board');
    expect(vueOf('?vue=liste')).toBe('liste');
    expect(vueOf('?vue=versions')).toBe('versions');
    expect(vueOf('')).toBe('gantt');
    expect(vueOf('?vue=inconnue')).toBe('gantt');
    expect(vueOf('?ticket=ARI-TASK-0001')).toBe('gantt');
  });

  it('withVue pose `vue` en conservant les autres paramètres', () => {
    expect(withVue('?ticket=ARI-TASK-0001', 'gantt')).toBe('?ticket=ARI-TASK-0001&vue=gantt');
    expect(withVue('?vue=liste', 'versions')).toBe('?vue=versions');
    expect(withVue('', 'board')).toBe('?vue=board');
  });
});

describe('readRoadmap', () => {
  it('lit le tableau rendu par GET …/roadmap, les champs absents à leurs défauts', () => {
    const raw = [
      {
        id: 'r2',
        name: 'V2.0',
        startsOn: '2026-12-01',
        endsOn: '2027-01-22',
        state: 'planned',
        items: 8,
        doneItems: 3,
        totalPoints: 21,
        donePoints: 5,
        progress: 0.238,
      },
      { name: 'V1.0', endsOn: '2026-11-28' },
    ];
    const read = readRoadmap(raw);
    expect(read).not.toBeNull();
    expect(read![0]).toMatchObject({ id: 'r2', name: 'V2.0', state: 'planned', progress: 0.238 });
    expect(read![1]).toMatchObject({
      id: 'V1.0',
      startsOn: '2026-11-28',
      state: 'planned',
      items: 0,
      progress: 0,
    });
  });

  it('refuse une forme illisible et ignore les lignes sans nom ni date de fin', () => {
    expect(readRoadmap({})).toBeNull();
    expect(readRoadmap('x')).toBeNull();
    expect(readRoadmap([{ name: 'V2.0' }, { endsOn: '2027-01-22' }, null, 'x'])).toEqual([]);
  });

  it('borne l’avancement entre 0 et 1', () => {
    const read = readRoadmap([{ name: 'X', endsOn: '2027-01-01', progress: 42 }]);
    expect(read![0]!.progress).toBe(1);
  });
});

describe('état et sélection par défaut', () => {
  it('releaseStateOf : released si publié, planned sinon', () => {
    expect(releaseStateOf('released')).toBe('released');
    expect(releaseStateOf('planned')).toBe('planned');
    expect(releaseStateOf('')).toBe('planned');
  });

  it('defaultReleaseOf : la première non publiée, sinon la première', () => {
    expect(defaultReleaseOf(RELEASES)?.id).toBe('r2');
    expect(defaultReleaseOf([])).toBeNull();
    expect(defaultReleaseOf([RELEASES[0]!])?.id).toBe('r1');
  });

  it('progressPercentOf : pourcentage arrondi', () => {
    expect(progressPercentOf(RELEASES[1]!)).toBe(24);
    expect(progressPercentOf(RELEASES[0]!)).toBe(100);
  });
});

describe('readReleaseItems / readReleaseNotes', () => {
  it('lit le contenu d’une version (GET …/releases/:id/items)', () => {
    const read = readReleaseItems([
      {
        key: 'ARI-TASK-0010',
        statusName: 'Fini',
        done: true,
        title: 'Nettoyer le dépôt',
        points: 2,
      },
      { key: 'ARI-TASK-0011' },
      { statusName: 'Fini' },
    ]);
    expect(read).toEqual([
      {
        key: 'ARI-TASK-0010',
        statusName: 'Fini',
        done: true,
        title: 'Nettoyer le dépôt',
        points: 2,
      },
      { key: 'ARI-TASK-0011', statusName: '', done: false, title: 'ARI-TASK-0011', points: 0 },
    ]);
    expect(readReleaseItems({})).toBeNull();
  });

  it('lit les notes de version (GET …/releases/:id/notes → { markdown })', () => {
    expect(readReleaseNotes({ markdown: '# Notes\n\n- ARI-TASK-0001 — titre' })).toBe(
      '# Notes\n\n- ARI-TASK-0001 — titre',
    );
    expect(readReleaseNotes({})).toBeNull();
    expect(readReleaseNotes([])).toBeNull();
  });
});

describe('notesFileName', () => {
  it('réduit le nom en un nom de fichier sûr', () => {
    expect(notesFileName('V2.0')).toBe('notes-v2-0.md');
    expect(notesFileName('Livraison Été 2027 !')).toBe('notes-livraison-ete-2027.md');
    expect(notesFileName('***')).toBe('notes-version.md');
  });
});

describe('buildReleaseInput', () => {
  it('rend le corps { name, startsOn, endsOn } quand le formulaire est valide', () => {
    expect(
      buildReleaseInput({ name: ' V2.0 ', startsOn: '2026-12-01', endsOn: '2027-01-22' }),
    ).toEqual({
      body: { name: 'V2.0', startsOn: '2026-12-01', endsOn: '2027-01-22' },
      error: null,
    });
  });

  it('refuse un nom vide, des dates absentes ou mal formées, une fin avant le début', () => {
    expect(
      buildReleaseInput({ name: ' ', startsOn: '2026-12-01', endsOn: '2027-01-22' }).error,
    ).toBe('name');
    expect(buildReleaseInput({ name: 'V2.0', startsOn: null, endsOn: '2027-01-22' }).error).toBe(
      'dates',
    );
    expect(
      buildReleaseInput({ name: 'V2.0', startsOn: '01/12/2026', endsOn: '2027-01-22' }).error,
    ).toBe('dates');
    expect(
      buildReleaseInput({ name: 'V2.0', startsOn: '2027-01-22', endsOn: '2026-12-01' }).error,
    ).toBe('order');
    // égalité acceptée
    expect(
      buildReleaseInput({ name: 'V2.0', startsOn: '2027-01-22', endsOn: '2027-01-22' }).error,
    ).toBeNull();
  });
});

describe('roadmapGeometry (frise)', () => {
  it('le domaine couvre toutes les versions et le jour courant, avec une marge d’un jour', () => {
    const g = roadmapGeometry(RELEASES, '2026-12-10');
    expect(g.from).toBe('2026-11-01'); // 2026-11-02 moins un jour
    expect(g.to).toBe('2027-01-23'); // 2027-01-22 plus un jour
    expect(g.xOf(g.from)).toBeLessThan(g.xOf('2026-11-02'));
    expect(g.xOf('2027-01-22')).toBeLessThan(g.xOf(g.to));
    expect(g.todayX).not.toBeNull();
    expect(g.todayX).toBeGreaterThan(g.xOf('2026-12-09'));
    expect(g.todayX).toBeLessThan(g.xOf('2026-12-11'));
  });

  it('une graduation par mois du domaine, la première au début du domaine', () => {
    const g = roadmapGeometry(RELEASES, '2026-12-10');
    expect(g.ticks.map((t) => t.date)).toEqual(['2026-11-01', '2026-12-01', '2027-01-01']);
    for (const tick of g.ticks) expect(tick.x).toBeGreaterThanOrEqual(g.xOf(g.from) - 1);
  });

  it('le repère du jour est nul si aujourd’hui est hors domaine… et le domaine le contient toujours', () => {
    const g = roadmapGeometry(RELEASES, '2030-06-15');
    expect(g.todayX).not.toBeNull(); // le domaine s’élargit au jour courant
    expect(g.to).toBe('2030-06-16');
    expect(roadmapGeometry([], '2026-12-10').todayX).not.toBeNull();
    expect(roadmapGeometry([], 'pas-une-date').todayX).toBeNull();
  });
});

describe('todayIso', () => {
  it('rend AAAA-MM-JJ en heure locale', () => {
    expect(todayIso(new Date(2026, 11, 9))).toBe('2026-12-09');
    expect(todayIso(new Date(2027, 0, 5))).toBe('2027-01-05');
  });
});

describe('filtres du planning dans l’adresse (L46 : `?q=`, `?filtre=`, `?moi=1`)', () => {
  it('filtreOf lit le critère, toute autre valeur vaut null', () => {
    expect(filtreOf('?filtre=retard')).toBe('retard');
    expect(filtreOf('?filtre=critique')).toBe('critique');
    expect(filtreOf('?filtre=jalons')).toBe('jalons');
    expect(filtreOf('')).toBeNull();
    expect(filtreOf('?filtre=tout')).toBeNull();
  });

  it('withFiltre / withQ / withMoi posent et retirent en conservant les autres paramètres', () => {
    expect(withFiltre('?vue=board', 'critique')).toBe('?vue=board&filtre=critique');
    expect(withFiltre('?vue=board&filtre=jalons', null)).toBe('?vue=board');
    expect(withQ('?vue=liste', 'csp')).toBe('?vue=liste&q=csp');
    expect(withQ('?q=csp', null)).toBe('');
    expect(withMoi('', true)).toBe('?moi=1');
    expect(withMoi('?moi=1', false)).toBe('');
    // les filtres sont gardés en passant d’un onglet à l’autre (withVue conserve tout)
    expect(withVue('?q=csp&moi=1&filtre=jalons', 'board')).toBe(
      '?q=csp&moi=1&filtre=jalons&vue=board',
    );
  });

  it('filterStateOf lit q, filtre et moi ; filteringOf dit si un filtre est actif', () => {
    expect(filterStateOf('?q=csp&filtre=retard&moi=1')).toEqual({
      q: 'csp',
      filtre: 'retard',
      moi: true,
    });
    expect(filterStateOf('?vue=gantt')).toEqual({ q: '', filtre: null, moi: false });
    expect(filteringOf(filterStateOf('?vue=gantt'))).toBe(false);
    expect(filteringOf(filterStateOf('?moi=1'))).toBe(true);
    expect(filteringOf(filterStateOf('?q=%20'))).toBe(false); // espaces seuls : inactif
  });
});

describe('baselineBodyOf (« Figer une baseline », L46)', () => {
  it('rend le corps { name } avec le nom nettoyé, ou null si la forme est refusée (celle du serveur)', () => {
    expect(baselineBodyOf('Preparation-CDR')).toEqual({ name: 'Preparation-CDR' });
    expect(baselineBodyOf('  REVUE-1.2_b  ')).toEqual({ name: 'REVUE-1.2_b' });
    expect(baselineBodyOf('Préparation-CDR')).toBeNull(); // la règle du serveur est ASCII
    expect(baselineBodyOf('')).toBeNull();
    expect(baselineBodyOf('  ')).toBeNull();
    expect(baselineBodyOf('-commence-par-tiret')).toBeNull();
    expect(baselineBodyOf('avec espace')).toBeNull();
    expect(baselineBodyOf('a'.repeat(62))).toBeNull();
    expect(baselineBodyOf('a'.repeat(61))).toEqual({ name: 'a'.repeat(61) });
  });
});
