import { describe, expect, it } from 'vitest';
import {
  EMPTY_PROJECT_DRAFT,
  creationImpactOf,
  draftProblems,
  filterProjects,
  normalizeKey,
  projectBodyOf,
  readCreatedProject,
  readCreationTemplates,
  readProjects,
  type CreationTemplate,
} from './projects-model';

const TEMPLATES_RAW = [
  {
    key: 'spatial',
    name: 'Projet spatial',
    description: 'ECSS',
    builtin: true,
    modified: false,
    trackers: [{ key: 'REQ' }, { key: 'RSK' }, { name: 'sans clé' }],
    normative: {
      criticality: {
        label: 'Catégorie',
        categories: [
          { key: 'A', name: 'Catastrophique' },
          { key: 'B', name: 'Critique' },
          { name: 'sans clé' },
        ],
      },
    },
    parent: null,
    version: '1.1',
    status: 'published',
    versions: ['1.0', '1.1'],
  },
  {
    key: 'derive',
    name: 'Dérivé',
    trackers: [{ key: 'DOC' }],
    normative: {},
    parent: { key: 'spatial', version: '1.0' },
    version: null,
    status: 'draft',
    versions: [],
  },
  { name: 'sans clé' },
  'illisible',
];

const templates: CreationTemplate[] = readCreationTemplates(TEMPLATES_RAW);
const none = new Set<string>();

describe('liste des projets (L73)', () => {
  it('lit GET /v1/projects : sans clé écarté, doublon fusionné, nom vide remplacé par la clé, tri par clé', () => {
    expect(
      readProjects([
        { key: 'SAT1', name: 'Logiciel de vol' },
        { key: 'ARI', name: '' },
        { name: 'sans clé' },
        { key: 'SAT1', name: 'doublon' },
        null,
      ]),
    ).toEqual([
      { key: 'ARI', name: 'ARI' },
      { key: 'SAT1', name: 'Logiciel de vol' },
    ]);
    expect(readProjects({ error: 'x' })).toEqual([]);
  });

  it('filtre sur la clé ou le nom, sans casse ni accents ; un texte vide garde tout', () => {
    const rows = [
      { key: 'ARI', name: 'Ariane' },
      { key: 'SAT1', name: 'Logiciel de vol' },
      { key: 'ETE', name: 'Étude préalable' },
    ];
    expect(filterProjects(rows, '  ')).toEqual(rows);
    expect(filterProjects(rows, 'sat').map((r) => r.key)).toEqual(['SAT1']);
    expect(filterProjects(rows, 'VOL').map((r) => r.key)).toEqual(['SAT1']);
    expect(filterProjects(rows, 'etude').map((r) => r.key)).toEqual(['ETE']);
    expect(filterProjects(rows, 'xyz')).toEqual([]);
  });
});

describe('gabarits proposés à la création', () => {
  it('lit GET /v1/project-templates : trackers, version, parent et catégories de criticité', () => {
    expect(templates.map((t) => t.key)).toEqual(['spatial', 'derive']);
    expect(templates[0]).toEqual({
      key: 'spatial',
      name: 'Projet spatial',
      description: 'ECSS',
      status: 'published',
      version: '1.1',
      versions: ['1.0', '1.1'],
      trackers: ['REQ', 'RSK'],
      parent: null,
      criticalityLabel: 'Catégorie',
      categories: [
        { key: 'A', name: 'Catastrophique' },
        { key: 'B', name: 'Critique' },
      ],
    });
    expect(templates[1]?.parent).toBe('spatial');
    expect(templates[1]?.status).toBe('draft');
    expect(templates[1]?.categories).toEqual([]);
    expect(readCreationTemplates(null)).toEqual([]);
  });
});

describe('création d’un projet', () => {
  it('normalise la clé : espaces retirés, majuscules', () => {
    expect(normalizeKey(' sat 2 ')).toBe('SAT2');
  });

  it('signale clé invalide ou prise, nom manquant, gabarit, version et criticité inconnus', () => {
    expect(draftProblems(EMPTY_PROJECT_DRAFT, none, templates)).toEqual(['key', 'name']);
    expect(
      draftProblems({ ...EMPTY_PROJECT_DRAFT, key: '1AB', name: 'x' }, none, templates),
    ).toEqual(['key']);
    expect(draftProblems({ ...EMPTY_PROJECT_DRAFT, key: 'A', name: 'x' }, none, templates)).toEqual(
      ['key'],
    );
    expect(
      draftProblems({ ...EMPTY_PROJECT_DRAFT, key: 'ABCDEFGHIJK', name: 'x' }, none, templates),
    ).toEqual(['key']);
    expect(
      draftProblems({ ...EMPTY_PROJECT_DRAFT, key: 'ari', name: 'x' }, new Set(['ARI']), templates),
    ).toEqual(['keyTaken']);
    expect(
      draftProblems({ ...EMPTY_PROJECT_DRAFT, key: 'NEW', name: 'x'.repeat(201) }, none, templates),
    ).toEqual(['name']);
    expect(
      draftProblems(
        { ...EMPTY_PROJECT_DRAFT, key: 'NEW', name: 'x', template: 'absent' },
        none,
        templates,
      ),
    ).toEqual(['template']);
    expect(
      draftProblems(
        { key: 'NEW', name: 'x', template: 'spatial', version: '2.0', criticality: 'Z' },
        none,
        templates,
      ),
    ).toEqual(['version', 'criticality']);
    expect(
      draftProblems(
        { ...EMPTY_PROJECT_DRAFT, key: 'NEW', name: 'x', criticality: 'A' },
        none,
        templates,
      ),
    ).toEqual(['criticality']);
  });

  it('le corps de POST /v1/projects : sans gabarit, clé et nom seuls ; avec gabarit, version et criticité choisies', () => {
    expect(
      projectBodyOf({ ...EMPTY_PROJECT_DRAFT, key: 'new', name: '  Nouveau  ' }, none, templates),
    ).toEqual({ key: 'NEW', name: 'Nouveau' });
    expect(
      projectBodyOf(
        { key: 'NEW', name: 'Nouveau', template: 'spatial', version: '1.0', criticality: 'B' },
        none,
        templates,
      ),
    ).toEqual({
      key: 'NEW',
      name: 'Nouveau',
      template: 'spatial',
      templateVersion: '1.0',
      criticality: 'B',
    });
    expect(projectBodyOf(EMPTY_PROJECT_DRAFT, none, templates)).toBeNull();
  });

  it('l’aperçu : gabarit, version appliquée (dernière publiée par défaut), trackers, parent et criticité', () => {
    expect(
      creationImpactOf({ ...EMPTY_PROJECT_DRAFT, key: 'NEW', name: 'Nouveau' }, none, templates),
    ).toEqual({
      key: 'NEW',
      name: 'Nouveau',
      template: null,
      version: null,
      trackers: [],
      parent: null,
      criticality: null,
    });
    expect(
      creationImpactOf(
        { key: 'NEW', name: 'Nouveau', template: 'spatial', version: '', criticality: 'A' },
        none,
        templates,
      ),
    ).toEqual({
      key: 'NEW',
      name: 'Nouveau',
      template: { key: 'spatial', name: 'Projet spatial' },
      version: '1.1',
      trackers: ['REQ', 'RSK'],
      parent: null,
      criticality: { key: 'A', name: 'Catastrophique' },
    });
    const derived = creationImpactOf(
      { key: 'NEW', name: 'Nouveau', template: 'derive', version: '', criticality: '' },
      none,
      templates,
    );
    expect(derived?.version).toBeNull();
    expect(derived?.parent).toBe('spatial');
    expect(creationImpactOf(EMPTY_PROJECT_DRAFT, none, templates)).toBeNull();
  });

  it('lit la réponse de la création, avec repli sur le corps envoyé', () => {
    expect(
      readCreatedProject(
        { key: 'NEW', name: 'Nouveau', trackers: ['REQ'], templateVersion: '1.1' },
        { key: 'NEW', name: 'Nouveau' },
      ),
    ).toEqual({ key: 'NEW', name: 'Nouveau', trackers: ['REQ'], templateVersion: '1.1' });
    expect(readCreatedProject(null, { key: 'NEW', name: 'Nouveau' })).toEqual({
      key: 'NEW',
      name: 'Nouveau',
      trackers: [],
      templateVersion: null,
    });
  });
});
