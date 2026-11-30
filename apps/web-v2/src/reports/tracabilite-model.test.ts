import { describe, expect, it } from 'vitest';
import {
  cellMapOf,
  defaultMatrixPick,
  levelTone,
  matrixCsv,
  parseCoverage,
  parseMatrix,
  parseSearchKeys,
  readLinkTypeOptions,
  readTrackerOptions,
  scoreOf,
  searchHref,
  suspectLinksOf,
  tracabiliteCsv,
  tracabiliteFileName,
  type CoverageRuleResult,
} from './tracabilite-model';

const rule = (over: Partial<CoverageRuleResult> = {}): CoverageRuleResult => ({
  key: 'req-verifiee',
  scope: 'organization',
  name: 'Toute exigence validée est vérifiée',
  fromTracker: 'REQ',
  linkType: 'verifies',
  direction: 'any',
  minCount: 1,
  statuses: [],
  threshold: { target: 95 },
  total: 10,
  covered: 9,
  rate: 90,
  level: 'warning',
  suspect: 1,
  gaps: [{ key: 'ARI-REQ-0009', title: 'Exigence non vérifiée' }],
  atql: {
    total: 'tracker = REQ',
    gaps: 'tracker = REQ AND notLinked("verifies")',
    suspect: 'tracker = REQ AND suspect()',
  },
  error: null,
  ...over,
});

describe('parseCoverage', () => {
  it('lit les règles de l’organisation et du projet avec leur taux', () => {
    const rules = parseCoverage([
      rule(),
      rule({
        key: 'rid-clos',
        scope: 'project',
        name: 'Tous les RID clos',
        rate: null,
        level: 'none',
        total: 0,
        covered: 0,
      }),
    ]);
    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({
      scope: 'organization',
      rate: 90,
      level: 'warning',
      suspect: 1,
    });
    expect(rules[1]).toMatchObject({ scope: 'project', rate: null, level: 'none' });
  });

  it('ignore une réponse illisible ou des règles incomplètes', () => {
    expect(parseCoverage(null)).toEqual([]);
    expect(parseCoverage({})).toEqual([]);
    expect(parseCoverage(['non', { name: 'sans clé' }, rule()])).toHaveLength(1);
  });
});

describe('scoreOf', () => {
  it('agrège les items couverts de toutes les règles, objectif le plus haut', () => {
    const score = scoreOf([
      rule({ covered: 9, total: 10, threshold: { target: 95 } }),
      rule({ key: 'b', covered: 1, total: 4, threshold: { target: 100 } }),
    ]);
    expect(score).toEqual({ percent: 71, covered: 10, total: 14, gaps: 4, target: 100 });
  });

  it('rend un score nul quand aucune règle ne vise d’item (état dit, pas 0 %)', () => {
    expect(scoreOf([]).percent).toBeNull();
    expect(scoreOf([rule({ total: 0, covered: 0, rate: null })]).percent).toBeNull();
  });
});

describe('levelTone', () => {
  it('traduit le jugement de la règle en teinte de jauge', () => {
    expect(levelTone('ok')).toBe('validated');
    expect(levelTone('warning')).toBe('at-risk');
    expect(levelTone('critical')).toBe('blocking');
    expect(levelTone('none')).toBe('neutral');
  });
});

describe('parseMatrix', () => {
  const raw = {
    type: { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'est vérifié par' },
    rows: [
      {
        key: 'ARI-REQ-0001',
        title: 'Mode survie',
        status: 'validated',
        statusName: 'Validé',
        statusColor: 'green',
        category: 'done',
        linked: true,
      },
      {
        key: 'ARI-REQ-0002',
        title: 'Reset watchdog',
        status: 'open',
        statusName: 'Ouvert',
        statusColor: null,
        category: 'todo',
        linked: false,
      },
    ],
    cols: [
      {
        key: 'ARI-TST-0001',
        title: 'TC-0112',
        status: 'open',
        statusName: 'Ouvert',
        statusColor: null,
        category: 'todo',
      },
    ],
    totalRows: 2,
    totalCols: 1,
    uncoveredRows: 1,
    links: [
      { row: 'ARI-REQ-0001', col: 'ARI-TST-0001', suspect: false },
      { row: 'ARI-REQ-0002', col: 'ARI-TST-0001', suspect: true },
    ],
  };

  it('lit la matrice avec ses cases remplies', () => {
    const m = parseMatrix(raw);
    expect(m).not.toBeNull();
    expect(m!.rows[0]!.linked).toBe(true);
    expect(m!.rows[1]!.linked).toBe(false);
    expect(cellMapOf(m!)).toEqual(
      new Map([
        ['ARI-REQ-0001|ARI-TST-0001', false],
        ['ARI-REQ-0002|ARI-TST-0001', true],
      ]),
    );
  });

  it('rend null sur une forme illisible', () => {
    expect(parseMatrix(null)).toBeNull();
    expect(parseMatrix({ rows: [] })).toBeNull();
  });
});

describe('sélecteurs', () => {
  it('lit trackers et types de lien', () => {
    expect(readTrackerOptions([{ key: 'REQ', name: 'Exigences' }, { key: 'BUG' }])).toEqual([
      { key: 'REQ', name: 'Exigences' },
    ]);
    expect(readLinkTypeOptions([{ key: 'verifies', outwardLabel: 'vérifie' }])).toEqual([
      { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'vérifie' },
    ]);
    expect(readTrackerOptions('non')).toEqual([]);
  });

  it('la matrice par défaut prend le premier tracker en lignes, un autre en colonnes, « vérifie » en type', () => {
    expect(
      defaultMatrixPick(
        [
          { key: 'REQ', name: 'Exigences' },
          { key: 'TST', name: 'Tests' },
        ],
        [
          { key: 'refines', outwardLabel: 'raffine', inwardLabel: 'est raffiné par' },
          { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'est vérifié par' },
        ],
      ),
    ).toEqual({ rows: 'REQ', cols: 'TST', type: 'verifies' });
    expect(defaultMatrixPick([], [])).toBeNull();
  });
});

describe('liens suspects', () => {
  it('parseSearchKeys ne garde que les clés des hits', () => {
    expect(parseSearchKeys({ total: 2, hits: [{ key: 'ARI-REQ-0002' }, { nope: 1 }] })).toEqual([
      'ARI-REQ-0002',
    ]);
    expect(parseSearchKeys(null)).toEqual([]);
  });

  it('suspectLinksOf ne garde que les liens marqués suspect', () => {
    const links = suspectLinksOf('ARI-REQ-0002', [
      {
        id: 'l1',
        type: 'verifies',
        direction: 'outward',
        label: 'vérifie',
        other: 'ARI-TST-0001',
        suspect: true,
      },
      {
        id: 'l2',
        type: 'refines',
        direction: 'outward',
        label: 'raffine',
        other: 'ARI-SYS-0012',
        suspect: false,
      },
    ]);
    expect(links).toEqual([
      {
        id: 'l1',
        from: 'ARI-REQ-0002',
        type: 'verifies',
        label: 'vérifie',
        other: 'ARI-TST-0001',
        direction: 'outward',
      },
    ]);
  });

  it('searchHref pose la requête ATQL dans l’adresse de la recherche du projet', () => {
    expect(searchHref('ARI', 'tracker = REQ AND suspect()')).toBe(
      `/p/ARI/recherche?atql=${encodeURIComponent('tracker = REQ AND suspect()')}`,
    );
  });
});

describe('export CSV', () => {
  it('matrixCsv écrit une ligne par item et « 1 » / « 1! » dans les cases remplies', () => {
    const csv = matrixCsv({
      rows: [
        {
          key: 'ARI-REQ-0001',
          title: '',
          status: '',
          statusName: '',
          statusColor: null,
          category: '',
          linked: true,
        },
        {
          key: 'ARI-REQ-0002',
          title: '',
          status: '',
          statusName: '',
          statusColor: null,
          category: '',
          linked: false,
        },
      ],
      cols: [
        {
          key: 'ARI-TST,0001',
          title: '',
          status: '',
          statusName: '',
          statusColor: null,
          category: '',
        },
      ],
      links: [
        { row: 'ARI-REQ-0001', col: 'ARI-TST,0001', suspect: false },
        { row: 'ARI-REQ-0002', col: 'ARI-TST,0001', suspect: true },
      ],
    });
    expect(csv).toBe(',"ARI-TST,0001"\nARI-REQ-0001,1\nARI-REQ-0002,1!\n');
  });

  it('tracabiliteCsv embarque score, règles, suspects et matrice', () => {
    const csv = tracabiliteCsv({
      project: 'ARI',
      generatedAt: '2026-11-30T10:00:00.000Z',
      score: scoreOf([rule()]),
      rules: [rule()],
      matrix: parseMatrix({
        type: { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'est vérifié par' },
        rows: [
          {
            key: 'ARI-REQ-0001',
            title: 'Mode survie',
            status: 'validated',
            statusName: 'Validé',
            statusColor: null,
            category: 'done',
            linked: true,
          },
        ],
        cols: [
          {
            key: 'ARI-TST-0001',
            title: 'TC',
            status: 'open',
            statusName: 'Ouvert',
            statusColor: null,
            category: 'todo',
          },
        ],
        totalRows: 1,
        totalCols: 1,
        uncoveredRows: 0,
        links: [{ row: 'ARI-REQ-0001', col: 'ARI-TST-0001', suspect: false }],
      }),
      matrixPick: { rows: 'REQ', cols: 'TST', type: 'verifies' },
      suspects: [
        {
          id: 'l1',
          from: 'ARI-REQ-0002',
          type: 'verifies',
          label: 'vérifie',
          other: 'ARI-TST-0001',
          direction: 'outward',
        },
      ],
    });
    expect(csv).toContain('# Athena — Traçabilité ARI');
    expect(csv).toContain('Score de couverture : 90 % (9/10 items couverts, objectif 95 %)');
    expect(csv).toContain('Toute exigence validée est vérifiée,organisation,90 %,9,10,1');
    expect(csv).toContain('ARI-REQ-0002,vérifie,ARI-TST-0001');
    expect(csv).toContain('# Matrice REQ × TST');
    expect(csv).toContain('ARI-REQ-0001,1');
    expect(tracabiliteFileName('ARI')).toBe('tracabilite-ari.csv');
  });
});
