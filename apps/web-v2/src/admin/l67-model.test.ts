import { describe, expect, it } from 'vitest';
import {
  COVERAGE_KEY_RE,
  LINK_TYPE_KEY_RE,
  SHARED_FIELD_KEY_RE,
  TYPE_KEY_RE,
  compareVersions,
  coverageRuleBodyOf,
  coverageRuleDraftOf,
  coverageRuleImpactOf,
  emptyCoverageRuleDraft,
  emptyLinkTypeDraft,
  emptyProjectTemplateDraft,
  emptyTrackerTemplateDraft,
  emptyTrackerTypeDraft,
  linkTypeBodyOf,
  linkTypeDraftOf,
  linkTypeImpactOf,
  nextVersionOf,
  projectTemplateCreateBodyOf,
  projectTemplateImpactOf,
  projectTemplateUpdateBodyOf,
  publishBodyOf,
  readCoverageRules,
  readExportYaml,
  readImportResult,
  readLinkTypes,
  readProjectTemplates,
  readResolvedTemplate,
  readTemplateStatus,
  readTemplateVersions,
  readTrackerTemplates,
  readTrackerTypes,
  readUpgradeReport,
  trackerTemplateCreateBodyOf,
  trackerTemplateImpactOf,
  trackerTemplateUpdateBodyOf,
  trackerTypeBodyOf,
  trackerTypeDraftOf,
  trackerTypeImpactOf,
} from './l67-model';

describe('l67-model — types de tracker', () => {
  it('lit la liste défensivement', () => {
    expect(readTrackerTypes(null)).toEqual([]);
    expect(readTrackerTypes([{ key: 'bug' }, 42, { key: '', name: 'x' }])).toHaveLength(1);
    const [t] = readTrackerTypes([
      {
        key: 'bug',
        name: 'Anomalie',
        description: '',
        category: 'development',
        defaultViews: ['tableau', 'board', 'inconnu'],
        baseFields: [{ key: 'title', label: 'Titre', type: 'text', required: true }, { key: '' }],
        builtin: true,
        modified: false,
      },
    ]);
    expect(t?.builtin).toBe(true);
    expect(t?.defaultViews).toEqual(['tableau', 'board']);
    expect(t?.baseFields).toHaveLength(1);
    expect(t?.baseFields[0]).toMatchObject({ key: 'title', required: true, semanticRole: null });
  });

  it('valide le corps de création (clé, nom, catégorie, vues, champs)', () => {
    const draft = { ...emptyTrackerTypeDraft(), key: 'mon-type', name: 'Mon type' };
    const body = trackerTypeBodyOf(draft, true, ['bug']) as Record<string, unknown>;
    expect(body['key']).toBe('mon-type');
    expect(body['defaultViews']).toEqual(['tableau']);
    expect(body['baseFields']).toEqual([
      { key: 'title', label: 'Titre', type: 'text', required: true },
    ]);
    expect(trackerTypeBodyOf(draft, true, ['mon-type'])).toBeNull(); // clé prise
    expect(trackerTypeBodyOf({ ...draft, key: '1bad' }, true, [])).toBeNull(); // clé invalide
    expect(trackerTypeBodyOf({ ...draft, name: ' ' }, true, [])).toBeNull(); // nom vide
    expect(trackerTypeBodyOf({ ...draft, category: 'inconnu' }, true, [])).toBeNull();
    expect(trackerTypeBodyOf({ ...draft, defaultViews: [] }, true, [])).toBeNull();
    expect(
      trackerTypeBodyOf(
        {
          ...draft,
          baseFields: [
            { key: 'title', label: 'Titre', type: 'text', required: false },
            { key: 'title', label: 'x', type: 'text', required: false },
          ],
        },
        true,
        [],
      ),
    ).toBeNull(); // clé de champ en double
    expect(
      trackerTypeBodyOf(
        { ...draft, baseFields: [{ key: 'Bad', label: 'x', type: 'text', required: false }] },
        true,
        [],
      ),
    ).toBeNull();
    // modification : la clé n'est plus exigée dans le corps
    const upd = trackerTypeBodyOf({ ...draft, key: 'bug' }, false, []) as Record<string, unknown>;
    expect(upd['key']).toBeUndefined();
    expect(upd['name']).toBe('Mon type');
  });

  it('calcule l’aperçu d’impact', () => {
    const view = {
      key: 'bug',
      name: 'Anomalie',
      description: '',
      category: 'development',
      defaultViews: ['tableau', 'board'],
      baseFields: [
        {
          key: 'title',
          label: 'Titre',
          type: 'text',
          required: true,
          config: {},
          semanticRole: 'title',
        },
      ],
      builtin: true,
      modified: true,
    };
    const draft = trackerTypeDraftOf(view);
    const impact = trackerTypeImpactOf('remove', draft, view);
    expect(impact).toMatchObject({
      kind: 'remove',
      key: 'bug',
      builtin: true,
      modified: true,
      fieldsCount: 1,
      views: ['tableau', 'board'],
    });
    expect(
      trackerTypeImpactOf('create', { ...emptyTrackerTypeDraft(), key: 'x', name: 'X' }, null)
        .builtin,
    ).toBe(false);
  });
});

describe('l67-model — gabarits de tracker', () => {
  it('lit la liste défensivement', () => {
    expect(readTrackerTemplates('non')).toEqual([]);
    const list = readTrackerTemplates([
      {
        key: 'bug',
        name: 'Bugs',
        builtin: true,
        tracker: {
          key: 'BUG',
          name: 'Bugs',
          fields: [{ key: 'title' }],
          statuses: [],
          transitions: [],
        },
      },
      { key: 'x', tracker: { key: 'bad key' } },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]?.tracker?.key).toBe('BUG');
    expect(list[0]?.tracker?.fields).toHaveLength(1);
    expect(list[1]?.tracker).toBeNull(); // tracker illisible : la ligne reste, sans tracker
  });

  it('valide le corps de création depuis un tracker de projet', () => {
    const draft = {
      ...emptyTrackerTemplateDraft(),
      key: 'mon-gabarit',
      name: 'Mon gabarit',
      fromProject: 'ARI',
      fromTracker: 'BUG',
    };
    const body = trackerTemplateCreateBodyOf(draft, ['bug']) as Record<string, unknown>;
    expect(body).toMatchObject({
      key: 'mon-gabarit',
      name: 'Mon gabarit',
      fromTracker: { project: 'ARI', tracker: 'BUG' },
    });
    expect(trackerTemplateCreateBodyOf({ ...draft, fromTracker: 'bug' }, [])).toBeNull();
    expect(trackerTemplateCreateBodyOf({ ...draft, fromProject: '' }, [])).toBeNull();
    expect(trackerTemplateCreateBodyOf({ ...draft, key: 'bug' }, ['bug'])).toBeNull();
  });

  it('valide le corps de modification (nom + tracker entier)', () => {
    const tracker = {
      key: 'BUG',
      name: 'Bugs',
      description: '',
      typeKey: null,
      fields: [],
      statuses: [],
      transitions: [],
    };
    expect(trackerTemplateUpdateBodyOf('Nom', '', tracker)).toMatchObject({ name: 'Nom', tracker });
    expect(trackerTemplateUpdateBodyOf('', '', tracker)).toBeNull();
    expect(trackerTemplateUpdateBodyOf('Nom', '', null)).toBeNull();
    expect(
      trackerTemplateImpactOf('remove', 'bug', 'Bugs', {
        key: 'bug',
        name: 'Bugs',
        description: '',
        builtin: true,
        modified: false,
        tracker,
      }).trackerKey,
    ).toBe('BUG');
  });
});

describe('l67-model — gabarits de projet versionnés', () => {
  it('lit la liste avec versions et statut', () => {
    expect(readProjectTemplates(null)).toEqual([]);
    const [t] = readProjectTemplates([
      {
        key: 'qualite',
        name: 'Qualité',
        description: '',
        builtin: true,
        modified: false,
        trackers: [{ key: 'REQ', name: 'Exigences' }],
        parent: null,
        version: '2.0',
        status: 'published',
        versions: ['1.0', '2.0'],
      },
    ]);
    expect(t?.version).toBe('2.0');
    expect(t?.versions).toEqual(['1.0', '2.0']);
    expect(t?.trackers[0]?.key).toBe('REQ');
  });

  it('compare les versions et calcule la suivante', () => {
    expect(compareVersions('1.0', '1.10')).toBeLessThan(0);
    expect(compareVersions('2', '1.9')).toBeGreaterThan(0);
    expect(nextVersionOf([])).toBe('1.0');
    expect(nextVersionOf(['1.0', '1.2'])).toBe('1.3');
    expect(nextVersionOf(['2.0'])).toBe('2.1');
  });

  it('valide le corps de publication', () => {
    expect(publishBodyOf('')).toEqual({});
    expect(publishBodyOf('2.1')).toEqual({ version: '2.1' });
    expect(publishBodyOf('v2')).toBeNull();
  });

  it('valide création et modification du brouillon', () => {
    const create = projectTemplateCreateBodyOf(
      {
        ...emptyProjectTemplateDraft(),
        key: 'mon-projet',
        name: 'Mon projet',
        trackerTemplates: ['bug', 'tache', 'bug'],
      },
      ['qualite'],
    ) as Record<string, unknown>;
    expect(create['trackerTemplates']).toEqual(['bug', 'tache']);
    expect(
      projectTemplateCreateBodyOf(
        { ...emptyProjectTemplateDraft(), key: 'mon-projet', name: 'x', trackerTemplates: [] },
        [],
      ),
    ).toBeNull();
    expect(
      projectTemplateCreateBodyOf(
        { ...emptyProjectTemplateDraft(), key: 'qualite', name: 'x', trackerTemplates: ['bug'] },
        ['qualite'],
      ),
    ).toBeNull();
    const trackers = [
      {
        key: 'REQ',
        name: 'Exi',
        description: '',
        typeKey: null,
        fields: [],
        statuses: [],
        transitions: [],
      },
      {
        key: 'BUG',
        name: 'Bugs',
        description: '',
        typeKey: null,
        fields: [],
        statuses: [],
        transitions: [],
      },
    ];
    const upd = projectTemplateUpdateBodyOf('Nom', 'Desc', trackers) as Record<string, unknown>;
    expect(upd['trackers']).toHaveLength(2);
    expect(projectTemplateUpdateBodyOf('Nom', '', [...trackers, trackers[0]!])).toBeNull(); // clés en double
  });

  it('lit versions, résolu, export, import, statut et rapport de montée de version', () => {
    expect(
      readTemplateVersions([
        { version: '2.0', publishedBy: 'a', publishedAt: 'x' },
        { version: '1.0', publishedBy: 'a', publishedAt: 'y' },
      ]).map((v) => v.version),
    ).toEqual(['1.0', '2.0']);
    expect(
      readResolvedTemplate({
        trackers: [{ key: 'REQ', name: 'x' }],
        parent: { key: 'p', version: '1.0' },
      })?.parent,
    ).toEqual({ key: 'p', version: '1.0' });
    expect(readExportYaml({ key: 'k', yaml: 'a: 1', protection: 'X' })).toEqual({
      key: 'k',
      yaml: 'a: 1',
    });
    expect(readExportYaml({ key: 'k', yaml: '' })).toBeNull();
    expect(readImportResult({ key: 'k', created: true })).toEqual({ key: 'k', created: true });
    const status = readTemplateStatus({
      templateKey: 'qualite',
      version: '1.0',
      latest: '2.0',
      upgradable: true,
      versions: ['1.0', '2.0'],
      drift: {
        total: 2,
        trackersAdded: ['NEW'],
        trackers: [{ key: 'REQ', fieldsAdded: ['priority'] }],
      },
    });
    expect(status?.upgradable).toBe(true);
    expect(status?.driftDetails).toEqual(['REQ.priority']);
    expect(readTemplateStatus(null)).toBeNull();
    const report = readUpgradeReport({
      project: 'ARI',
      template: 'qualite',
      from: '1.0',
      to: '2.0',
      itemsConcerned: 7,
      trackers: [
        {
          key: 'BUG',
          action: 'update',
          fieldsAdded: [{ key: 'severity' }],
          statusesAdded: [{ key: 'open' }],
          statusesRemoved: [{ key: 'old', items: 3 }],
          transitionsAdded: ['Fermer'],
        },
        { key: 'REQ', action: 'unchanged' },
      ],
      rules: { added: ['r1'], updated: [], keptLocal: [], retired: ['r0'] },
      phases: { added: ['p2'], removed: [] },
      blockers: [],
      warnings: ['w'],
    });
    expect(report?.to).toBe('2.0');
    expect(report?.changedTrackers).toBe(1);
    expect(report?.trackers[0]?.fieldsAdded).toEqual(['severity']);
    expect(report?.trackers[0]?.statusesRemoved).toEqual([{ key: 'old', items: 3 }]);
    expect(report?.rulesRetired).toEqual(['r0']);
    expect(readUpgradeReport({})).toBeNull();
  });

  it('calcule l’aperçu d’impact d’une publication', () => {
    const view = {
      key: 'mon',
      name: 'Mon',
      description: '',
      builtin: false,
      modified: false,
      trackers: [],
      parent: null,
      version: '1.0',
      status: 'published' as const,
      versions: ['1.0'],
    };
    const impact = projectTemplateImpactOf('publish', view, null, null, null);
    expect(impact.nextVersion).toBe('1.1');
    expect(impact.version).toBe('1.0');
  });
});

describe('l67-model — types de lien', () => {
  it('lit la liste avec les paires', () => {
    const list = readLinkTypes([
      {
        key: 'blocks',
        outwardLabel: 'bloque',
        inwardLabel: 'est bloqué par',
        pairs: [
          { from: 'bug', to: 'task' },
          { from: '', to: 'x' },
        ],
        builtin: true,
      },
    ]);
    expect(list[0]?.pairs).toEqual([{ from: 'bug', to: 'task' }]);
    expect(list[0]?.builtin).toBe(true);
  });

  it('valide le corps (libellés, paires sans doublon)', () => {
    const draft = {
      ...emptyLinkTypeDraft(),
      key: 'relates',
      outwardLabel: 'relie',
      inwardLabel: 'est relié à',
      pairs: [{ from: 'task', to: 'bug' }],
    };
    const body = linkTypeBodyOf(draft, true, []) as Record<string, unknown>;
    expect(body['key']).toBe('relates');
    expect(body['propagatesSuspect']).toBe(true);
    expect(body['pairs']).toEqual([{ from: 'task', to: 'bug' }]);
    expect(linkTypeBodyOf({ ...draft, key: 'bad key' }, true, [])).toBeNull();
    expect(linkTypeBodyOf({ ...draft, outwardLabel: '' }, true, [])).toBeNull();
    expect(
      linkTypeBodyOf(
        {
          ...draft,
          pairs: [
            { from: 'task', to: 'bug' },
            { from: 'task', to: 'bug' },
          ],
        },
        true,
        [],
      ),
    ).toBeNull();
    expect(linkTypeBodyOf({ ...draft, pairs: [{ from: 'Task', to: 'bug' }] }, true, [])).toBeNull();
    const d = linkTypeDraftOf({
      key: 'blocks',
      outwardLabel: 'a',
      inwardLabel: 'b',
      hierarchical: false,
      propagatesSuspect: true,
      ordered: false,
      pairs: [],
      builtin: true,
      modified: false,
    });
    expect(linkTypeImpactOf('update', d, null).key).toBe('blocks');
  });
});

describe('l67-model — règles de couverture', () => {
  it('lit la liste avec les seuils', () => {
    const [r] = readCoverageRules([
      {
        key: 'req-couverte',
        scope: 'organization',
        name: 'Exi couvertes',
        fromTracker: 'REQ',
        linkType: 'verified_by',
        direction: 'out',
        minCount: 1,
        statuses: ['open'],
        threshold: { target: 90, warning: 50 },
      },
    ]);
    expect(r?.threshold).toEqual({ target: 90, warning: 50 });
    expect(coverageRuleDraftOf(r!).warning).toBe('50');
  });

  it('valide le corps (tracker en majuscules, warning ≤ target)', () => {
    const draft = {
      ...emptyCoverageRuleDraft(),
      key: 'req-couverte',
      name: 'Exi couvertes',
      fromTracker: 'REQ',
      linkType: 'verified_by',
      target: '90',
      warning: '50',
    };
    const body = coverageRuleBodyOf(draft, true, []) as Record<string, unknown>;
    expect(body['threshold']).toEqual({ target: 90, warning: 50 });
    expect(coverageRuleBodyOf({ ...draft, fromTracker: 'req' }, true, [])).toBeNull();
    expect(coverageRuleBodyOf({ ...draft, target: '90', warning: '95' }, true, [])).toBeNull();
    expect(coverageRuleBodyOf({ ...draft, minCount: '0' }, true, [])).toBeNull();
    expect(coverageRuleBodyOf({ ...draft, statuses: 'open, Bad Status' }, true, [])).toBeNull();
    expect(coverageRuleBodyOf({ ...draft, key: 'déjà-là' }, true, ['déjà-là'])).toBeNull();
    expect(COVERAGE_KEY_RE.test('ok-key_1')).toBe(true);
    expect(LINK_TYPE_KEY_RE.test('verified_by')).toBe(true);
    expect(SHARED_FIELD_KEY_RE.test('mon_champ')).toBe(true);
    expect(TYPE_KEY_RE.test('mon-type')).toBe(true);
    const impact = coverageRuleImpactOf('create', draft);
    expect(impact).toMatchObject({
      kind: 'create',
      key: 'req-couverte',
      fromTracker: 'REQ',
      target: 90,
    });
  });
});
