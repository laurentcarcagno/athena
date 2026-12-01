import { describe, expect, it } from 'vitest';
import {
  absoluteHookUrl,
  addCodeRepoBodyOf,
  codeRepoImpactOf,
  DEFAULT_BRANCH,
  hookImpactOf,
  isHookKind,
  migrateKeysImpactOf,
  readCodeRepos,
  readHook,
  readMigrateKeysResult,
  readRebuildResult,
  rebuildImpactOf,
} from './l66-model';

describe('l66-model : dépôts (GET/POST …/code-repos)', () => {
  it('readCodeRepos lit le tableau, défensif', () => {
    expect(readCodeRepos(null)).toEqual([]);
    expect(readCodeRepos({})).toEqual([]);
    expect(
      readCodeRepos([{ path: 'groupe/ariane' }, 'x', { path: '', defaultBranch: 'main' }]),
    ).toEqual([{ path: 'groupe/ariane', defaultBranch: 'main' }]);
    expect(
      readCodeRepos([
        { path: 'groupe/ariane', defaultBranch: 'release' },
        { path: 'groupe/docs', defaultBranch: '' },
      ]),
    ).toEqual([
      { path: 'groupe/ariane', defaultBranch: 'release' },
      { path: 'groupe/docs', defaultBranch: DEFAULT_BRANCH },
    ]);
  });

  it('addCodeRepoBodyOf reprend AddCodeRepoBody : path 1..200, branche ≤ 100, « main » par défaut', () => {
    expect(addCodeRepoBodyOf({ path: '', defaultBranch: '' })).toBeNull();
    expect(addCodeRepoBodyOf({ path: ' '.repeat(201), defaultBranch: 'main' })).toBeNull();
    expect(addCodeRepoBodyOf({ path: 'a'.repeat(200), defaultBranch: 'b'.repeat(101) })).toBeNull();
    expect(addCodeRepoBodyOf({ path: '  groupe/ariane  ', defaultBranch: '   ' })).toEqual({
      path: 'groupe/ariane',
      defaultBranch: 'main',
    });
    expect(addCodeRepoBodyOf({ path: 'groupe/ariane', defaultBranch: ' release ' })).toEqual({
      path: 'groupe/ariane',
      defaultBranch: 'release',
    });
  });

  it('codeRepoImpactOf vaut le corps validé, null sinon', () => {
    expect(codeRepoImpactOf({ path: '', defaultBranch: 'main' })).toBeNull();
    expect(codeRepoImpactOf({ path: 'groupe/ariane', defaultBranch: '' })).toEqual({
      path: 'groupe/ariane',
      defaultBranch: 'main',
    });
  });
});

describe('l66-model : webhooks (POST …/integrations/gitlab|history)', () => {
  it('isHookKind ne connaît que gitlab et history', () => {
    expect(isHookKind('gitlab')).toBe(true);
    expect(isHookKind('history')).toBe(true);
    expect(isHookKind('jira')).toBe(false);
    expect(isHookKind(undefined)).toBe(false);
  });

  it('readHook lit { path, secret }, null si incomplet', () => {
    expect(readHook(null)).toBeNull();
    expect(readHook({ path: '/hooks/in/gitlab/demo/ARI' })).toBeNull();
    expect(readHook({ secret: 'glhook_x' })).toBeNull();
    expect(readHook({ path: '/hooks/in/gitlab/demo/ARI', secret: 'glhook_abc', extra: 1 })).toEqual(
      { path: '/hooks/in/gitlab/demo/ARI', secret: 'glhook_abc' },
    );
  });

  it('absoluteHookUrl joint l’origine et le chemin du webhook', () => {
    expect(absoluteHookUrl('/hooks/in/gitlab/demo/ARI', 'http://localhost:3100')).toBe(
      'http://localhost:3100/hooks/in/gitlab/demo/ARI',
    );
    expect(absoluteHookUrl('/hooks/in/history/demo/ARI', 'http://localhost:3100/')).toBe(
      'http://localhost:3100/hooks/in/history/demo/ARI',
    );
    expect(absoluteHookUrl('hooks/in/gitlab/demo/ARI', 'http://localhost:3100')).toBe(
      'http://localhost:3100/hooks/in/gitlab/demo/ARI',
    );
  });

  it('hookImpactOf porte le kind', () => {
    expect(hookImpactOf('history')).toEqual({ kind: 'history' });
  });
});

describe('l66-model : reconstruction et migration des clés', () => {
  it('readRebuildResult lit { trackers, artifacts }, null si illisible', () => {
    expect(readRebuildResult(null)).toBeNull();
    expect(readRebuildResult({ trackers: '2' })).toBeNull();
    expect(readRebuildResult({ trackers: 2, artifacts: 5 })).toEqual({ trackers: 2, artifacts: 5 });
    expect(readRebuildResult({ trackers: 2.7, artifacts: -1 })).toEqual({
      trackers: 2,
      artifacts: 0,
    });
  });

  it('rebuildImpactOf porte le projet', () => {
    expect(rebuildImpactOf('ARI')).toEqual({ project: 'ARI' });
  });

  it('readMigrateKeysResult lit { moved, removed, commit }', () => {
    expect(readMigrateKeysResult(null)).toBeNull();
    expect(readMigrateKeysResult({ moved: 3, removed: 1, commit: 'abc1234' })).toEqual({
      moved: 3,
      removed: 1,
      commit: 'abc1234',
    });
    expect(readMigrateKeysResult({ moved: 0, removed: 0, commit: null })).toEqual({
      moved: 0,
      removed: 0,
      commit: null,
    });
    expect(readMigrateKeysResult({ moved: 0, removed: 0 })).toEqual({
      moved: 0,
      removed: 0,
      commit: null,
    });
    expect(readMigrateKeysResult({ moved: 0, removed: 0, commit: '' })).toEqual({
      moved: 0,
      removed: 0,
      commit: null,
    });
    expect(readMigrateKeysResult({ moved: 'x', removed: 0, commit: null })).toBeNull();
  });

  it('migrateKeysImpactOf est constant', () => {
    expect(migrateKeysImpactOf()).toEqual({ kind: 'migrate-keys' });
  });
});
