import { describe, expect, it } from 'vitest';
import {
  backportRowsOf,
  backportScanPathOf,
  backportSummaryOf,
  doraPathOf,
  incidentOf,
  parseDora,
  parsePipelineView,
  reposViewOf,
  withIncident,
  EMPTY_DORA,
  EMPTY_PIPELINES,
  BACKPORT_SCAN_ATQL,
  BACKPORT_SCAN_LIMIT,
} from './livraison-model';

describe('rapport Livraison (L51) : dépôts', () => {
  it('reposViewOf lit les dépôts, une forme illisible vaut « aucun »', () => {
    expect(reposViewOf([{ path: 'a/b', defaultBranch: 'main' }])).toEqual({
      unavailable: false,
      repos: [{ path: 'a/b', defaultBranch: 'main' }],
    });
    expect(reposViewOf({ non: 'une liste' }).repos).toEqual([]);
    expect(reposViewOf([{ path: '' }]).repos).toEqual([]);
  });
});

describe('rapport Livraison (L51) : pipelines', () => {
  it('parsePipelineView lit la vue, les URL non sûres tombent à null', () => {
    const view = parsePipelineView({
      configured: true,
      successRate: 80,
      running: false,
      repos: [
        {
          repo: 'a/b',
          successRate: 80,
          running: false,
          last: 'success',
          runs: [
            {
              id: 2,
              state: 'success',
              status: 'success',
              ref: 'main',
              url: 'https://gitlab.example/x/-/pipelines/2',
              at: '2026-11-29T10:00:00Z',
            },
            {
              id: 1,
              state: 'failed',
              status: 'failed',
              ref: 'main',
              url: 'javascript:alert(1)',
              at: '',
            },
          ],
        },
      ],
    });
    expect(view).not.toBeNull();
    expect(view!.configured).toBe(true);
    expect(view!.repos[0]!.runs).toHaveLength(2);
    expect(view!.repos[0]!.runs[0]!.url).toBe('https://gitlab.example/x/-/pipelines/2');
    expect(view!.repos[0]!.runs[1]!.url).toBeNull();
    expect(parsePipelineView({})).toBeNull();
    expect(EMPTY_PIPELINES.configured).toBe(false);
  });
});

describe('rapport Livraison (L51) : DORA', () => {
  it('parseDora lit les cinq indicateurs, les null sont gardés', () => {
    const dora = parseDora({
      windowDays: 90,
      deployments: 12,
      deploymentFrequency: 0.13,
      leadTimeHours: null,
      changeFailureRate: 0,
      mttrHours: null,
    });
    expect(dora).toEqual({
      windowDays: 90,
      deployments: 12,
      deploymentFrequency: 0.13,
      leadTimeHours: null,
      changeFailureRate: 0,
      mttrHours: null,
    });
    expect(parseDora({ windowDays: '30' })).toBeNull();
    expect(EMPTY_DORA.deployments).toBe(0);
  });

  it('doraPathOf pose days et incident', () => {
    expect(doraPathOf('ARI', 30, '')).toBe('/v1/projects/ARI/dora?days=30');
    expect(doraPathOf('ARI', 90, 'INC')).toBe('/v1/projects/ARI/dora?days=90&incident=INC');
    expect(doraPathOf('A RI', 7, 'INC')).toBe('/v1/projects/A%20RI/dora?days=7&incident=INC');
  });

  it('incidentOf ne garde qu’une clé de tracker valide, withIncident la pose dans l’adresse', () => {
    expect(incidentOf('?incident=INC')).toBe('INC');
    expect(incidentOf('?incident=inc')).toBe('');
    expect(incidentOf('?incident=INVALIDE_TROP_LONG')).toBe('');
    expect(incidentOf('')).toBe('');
    expect(withIncident('', 'INC')).toBe('?incident=INC');
    expect(withIncident('?jours=90', 'INC')).toBe('?jours=90&incident=INC');
    expect(withIncident('?incident=INC&jours=90', null)).toBe('?jours=90');
    expect(withIncident('?incident=INC', '')).toBe('');
  });
});

describe('rapport Livraison (L51) : rétroportages', () => {
  it('le balayage part des tickets les plus récemment modifiés, borné', () => {
    expect(BACKPORT_SCAN_ATQL).toBe('ORDER BY updated DESC');
    expect(BACKPORT_SCAN_LIMIT).toBe(50);
    expect(backportScanPathOf('ARI')).toBe(
      `/v1/projects/ARI/search?q=${encodeURIComponent('ORDER BY updated DESC')}&limit=50&offset=0`,
    );
  });

  it('backportRowsOf aplatit et trie : en attente d’abord, puis branche croissante', () => {
    const rows = backportRowsOf([
      {
        key: 'ARI-REQ-0002',
        raw: [
          { branch: 'release/1.2', state: 'pending', mr: null, doneAt: null },
          { branch: 'release/1.1', state: 'done', mr: '42', doneAt: '2026-11-20T10:00:00.000Z' },
        ],
      },
      {
        key: 'ARI-BUG-0007',
        raw: [{ branch: 'release/1.0', state: 'pending', mr: null, doneAt: null }],
      },
      { key: 'ARI-REQ-0009', raw: [] },
      { key: 'ARI-REQ-0010', raw: { illisible: true } },
    ]);
    expect(rows.map((r) => `${r.key}:${r.branch}`)).toEqual([
      'ARI-BUG-0007:release/1.0',
      'ARI-REQ-0002:release/1.2',
      'ARI-REQ-0002:release/1.1',
    ]);
    expect(backportSummaryOf(rows)).toEqual({ total: 3, pending: 2, done: 1 });
    expect(backportSummaryOf([])).toEqual({ total: 0, pending: 0, done: 0 });
  });
});
