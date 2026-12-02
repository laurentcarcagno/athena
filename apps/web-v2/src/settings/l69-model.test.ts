import { describe, expect, it } from 'vitest';
import {
  emptyImportDraft,
  emptyInboundDraft,
  importBodyOf,
  importImpactOf,
  importProblemsOf,
  inboundBodyOf,
  inboundImpactOf,
  inboundMappingProblemsOf,
  inboundProblemsOf,
  readImportReport,
  readInboundCreated,
  type ImportDraft,
  type InboundDraft,
} from './l69-model';

const inboundOf = (over: Partial<InboundDraft>): InboundDraft => ({
  ...emptyInboundDraft,
  ...over,
});
const importOf = (over: Partial<ImportDraft>): ImportDraft => ({ ...emptyImportDraft, ...over });

const MAPPING_CREATE = JSON.stringify({
  action: 'create',
  tracker: 'BUG',
  values: { title: '{{$.issue.title}}', jiraKey: { from: '$.issue.key' } },
  idempotencyKey: '$.id',
});

describe('sources entrantes', () => {
  it('inboundMappingProblemsOf reprend MappingSchema (union discriminée)', () => {
    expect(inboundMappingProblemsOf(JSON.parse(MAPPING_CREATE))).toEqual([]);
    expect(inboundMappingProblemsOf({ action: 'create', tracker: 'bug', values: {} })).toContain(
      'trackerInvalid',
    );
    expect(inboundMappingProblemsOf({ action: 'create', tracker: 'BUG' })).toContain(
      'valuesMissing',
    );
    expect(inboundMappingProblemsOf({ action: 'comment', key: 'ARI/BUG-1', body: 'ok' })).toEqual(
      [],
    );
    expect(inboundMappingProblemsOf({ action: 'comment', key: 'ARI/BUG-1' })).toContain(
      'bodyMissing',
    );
    expect(
      inboundMappingProblemsOf({ action: 'transition', key: 'ARI/BUG-1', name: 'En cours' }),
    ).toEqual([]);
    expect(
      inboundMappingProblemsOf({
        action: 'update',
        key: 'ARI/BUG-1',
        values: { title: 'x'.repeat(2001) },
      }),
    ).toContain('valueTooLong');
    expect(
      inboundMappingProblemsOf({
        action: 'update',
        key: 'ARI/BUG-1',
        values: { title: { map: {} } },
      }),
    ).toContain('fromMissing');
    expect(inboundMappingProblemsOf({ action: 'inconnu' })).toContain('actionInvalid');
    expect(inboundMappingProblemsOf('non')).toContain('mappingNotObject');
  });

  it('inboundProblemsOf : nom 2–40 en minuscules, mappage JSON valide', () => {
    expect(
      inboundProblemsOf(inboundOf({ name: 'github-issues', mappingText: MAPPING_CREATE })),
    ).toEqual([]);
    expect(inboundProblemsOf(inboundOf({ name: 'A', mappingText: MAPPING_CREATE }))).toContain(
      'nameInvalid',
    );
    expect(inboundProblemsOf(inboundOf({ name: 'ok-name', mappingText: '{' }))).toContain('json');
  });

  it('inboundBodyOf et inboundImpactOf (chemin d’appel avec <org>)', () => {
    const body = inboundBodyOf(inboundOf({ name: 'github-issues', mappingText: MAPPING_CREATE }));
    expect(body?.name).toBe('github-issues');
    expect((body?.mapping as { action: string }).action).toBe('create');
    const impact = inboundImpactOf(
      inboundOf({ name: 'github-issues', mappingText: MAPPING_CREATE }),
      'ARI',
    );
    expect(impact).toEqual({
      name: 'github-issues',
      action: 'create',
      path: '/hooks/in/source/<org>/ARI/github-issues',
    });
    expect(inboundBodyOf(inboundOf({ name: '', mappingText: MAPPING_CREATE }))).toBeNull();
  });

  it('readInboundCreated lit { secret, path }', () => {
    expect(readInboundCreated({ secret: 'inb_abc', path: '/hooks/in/source/org/ARI/src' })).toEqual(
      {
        secret: 'inb_abc',
        path: '/hooks/in/source/org/ARI/src',
      },
    );
    expect(readInboundCreated({ secret: '', path: '/x' })).toBeNull();
  });
});

describe('import Jira / Tuleap', () => {
  const CONFIG_JIRA = JSON.stringify({
    trackerByType: { Bug: 'BUG' },
    defaultTracker: 'BUG',
    statusMap: { 'To Do': 'idea' },
    fieldMap: { Summary: 'title' },
  });
  const CONFIG_TULEAP = JSON.stringify({
    tracker: 'BUG',
    statusMap: {},
    fieldMap: { Summary: 'title' },
  });

  it('importProblemsOf : contenu, config JSON, tracker désigné, statusMap texte→texte', () => {
    expect(importProblemsOf(importOf({ content: 'a;b', configText: CONFIG_JIRA }))).toEqual([]);
    expect(importProblemsOf(importOf({ content: '', configText: CONFIG_JIRA }))).toContain(
      'contentEmpty',
    );
    expect(importProblemsOf(importOf({ content: 'x', configText: '{' }))).toContain('configJson');
    expect(importProblemsOf(importOf({ content: 'x', configText: '[]' }))).toContain(
      'configNotObject',
    );
    expect(importProblemsOf(importOf({ content: 'x', configText: '{}' }))).toContain(
      'trackerMissing',
    );
    expect(
      importProblemsOf(importOf({ source: 'tuleap', content: '[]', configText: CONFIG_TULEAP })),
    ).toEqual([]);
    expect(
      importProblemsOf(importOf({ source: 'tuleap', content: '[]', configText: '{}' })),
    ).toContain('trackerMissing');
    expect(
      importProblemsOf(importOf({ content: 'x', configText: CONFIG_JIRA, statusMapText: '{' })),
    ).toContain('statusMapJson');
    expect(
      importProblemsOf(
        importOf({ content: 'x', configText: CONFIG_JIRA, statusMapText: '{"a":1}' }),
      ),
    ).toContain('statusMapInvalid');
  });

  it('importBodyOf : corps de POST …/import avec dryRun', () => {
    const body = importBodyOf(
      importOf({
        source: 'jira',
        content: 'csv',
        configText: CONFIG_JIRA,
        statusMapText: '{"A":"b"}',
        dryRun: true,
      }),
    );
    expect(body).toEqual({
      source: 'jira',
      content: 'csv',
      config: JSON.parse(CONFIG_JIRA),
      statusMap: { A: 'b' },
      dryRun: true,
    });
    expect(importBodyOf(importOf({ content: '', configText: CONFIG_JIRA }))).toBeNull();
  });

  it('readImportReport lit le rapport + parseErrors, forme illisible = rapport vide', () => {
    expect(readImportReport(null).total).toBe(0);
    const raw = {
      dryRun: true,
      total: 10,
      created: 7,
      skipped: 2,
      linked: 1,
      errors: [{ row: 3, key: 'ARI/BUG-9', message: 'statut inconnu' }],
      warnings: ['w'],
      unmappedStatuses: ['Inconnu'],
      parseErrors: [{ row: 1, message: 'colonne absente' }],
    };
    const report = readImportReport(raw);
    expect(report.created).toBe(7);
    expect(report.errors).toEqual([{ row: 3, key: 'ARI/BUG-9', message: 'statut inconnu' }]);
    expect(report.parseErrors).toEqual([{ row: 1, key: '', message: 'colonne absente' }]);
    const impact = importImpactOf(report);
    expect(impact).toEqual({
      dryRun: true,
      total: 10,
      created: 7,
      skipped: 2,
      linked: 1,
      errorCount: 1,
      warningCount: 1,
      unmappedCount: 1,
      parseErrorCount: 1,
    });
  });
});
