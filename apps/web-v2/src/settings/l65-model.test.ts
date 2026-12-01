import { describe, expect, it } from 'vitest';
import {
  APPROVAL_TYPES,
  approvalDecisionImpactOf,
  approvalRequiredImpactOf,
  approvalStateOf,
  baselineBodyOf,
  baselineImpactOf,
  boardBodyOf,
  boardImpactOf,
  decisionBodyOf,
  diffCountOf,
  emptyRuleDraft,
  parseColumns,
  readApprovals,
  readBaselineDiff,
  readBaselineExport,
  readBaselines,
  readBoards,
  readRuleRuns,
  readRules,
  requiredBodyOf,
  ruleBodyOf,
  ruleImpactOf,
  RULE_TEMPLATE_IDS,
  shortSha,
  templateDraftOf,
  toggleImpactOf,
  actionSummaryOf,
  type RuleDraft,
} from './l65-model';

describe('L65 — boards (parseColumns, boardBodyOf, boardImpactOf)', () => {
  it('parseColumns lit « nom=statut1,statut2|limite » une par ligne', () => {
    expect(parseColumns('À faire=open\nEn cours=in_progress,review|3\n\n  \nTerminé=done')).toEqual(
      [
        { name: 'À faire', statuses: ['open'] },
        { name: 'En cours', statuses: ['in_progress', 'review'], wipLimit: 3 },
        { name: 'Terminé', statuses: ['done'] },
      ],
    );
  });

  it('parseColumns ignore une limite non entière et une ligne sans nom', () => {
    expect(parseColumns('X=open|abc\nY=open|0\n=open')).toEqual([
      { name: 'X', statuses: ['open'] },
      { name: 'Y', statuses: ['open'] },
    ]);
  });

  it('boardBodyOf reprend le schéma de l’API (clé, nom, trackers, colonnes)', () => {
    const draft = {
      key: 'kanban',
      name: 'Kanban',
      trackerKeys: ['BUG', 'BUG'],
      columns: parseColumns('À faire=open\nFait=done|2'),
    };
    expect(boardBodyOf(draft)).toEqual({
      key: 'kanban',
      name: 'Kanban',
      trackerKeys: ['BUG'],
      columns: [
        { name: 'À faire', statuses: ['open'] },
        { name: 'Fait', statuses: ['done'], wipLimit: 2 },
      ],
    });
  });

  it('boardBodyOf refuse hors bornes (clé invalide, pas de tracker, 13 colonnes, limite nulle)', () => {
    const base = { name: 'B', trackerKeys: ['BUG'], columns: parseColumns('C=open') };
    expect(boardBodyOf({ ...base, key: '1bad' })).toBeNull();
    expect(boardBodyOf({ ...base, key: 'ok', trackerKeys: [] })).toBeNull();
    expect(
      boardBodyOf({
        ...base,
        key: 'ok',
        columns: Array.from({ length: 13 }, (_, i) => ({ name: `c${i}`, statuses: ['open'] })),
      }),
    ).toBeNull();
    expect(
      boardBodyOf({
        ...base,
        key: 'ok',
        columns: [{ name: 'C', statuses: ['open'], wipLimit: 0 }],
      }),
    ).toBeNull();
  });

  it('boardImpactOf ne rend un aperçu que pour un brouillon valide', () => {
    expect(boardImpactOf({ key: '', name: 'x', trackerKeys: ['BUG'], columns: [] })).toBeNull();
    const impact = boardImpactOf({
      key: 'kanban',
      name: 'Kanban',
      trackerKeys: ['BUG', 'SRS'],
      columns: parseColumns('À faire=open\nFait=done'),
    });
    expect(impact).toMatchObject({ key: 'kanban', trackerCount: 2, columnCount: 2 });
  });

  it('readBoards lit la liste défensivement', () => {
    expect(readBoards([{ key: 'k', name: 'K', trackerKeys: ['BUG'] }, { nope: 1 }, 'x'])).toEqual([
      { key: 'k', name: 'K', trackerKeys: ['BUG'] },
    ]);
    expect(readBoards(null)).toEqual([]);
  });
});

describe('L65 — automatisations (ruleBodyOf, modèles, lectures, aperçus)', () => {
  it('les 3 modèles partent d’un brouillon valide', () => {
    for (const id of RULE_TEMPLATE_IDS) {
      const draft = templateDraftOf(id, { name: `Modèle ${id}`, body: 'Corps.' });
      expect(ruleBodyOf(draft)).not.toBeNull();
    }
    expect(ruleBodyOf(templateDraftOf('stuck', { name: 'Relance', body: 'B.' }))).toMatchObject({
      trigger: 'schedule',
      everyMinutes: 1440,
    });
  });

  it('ruleBodyOf reprend RuleSchema (nom, condition, actions, schedule exige everyMinutes + condition)', () => {
    const base = emptyRuleDraft();
    expect(ruleBodyOf({ ...base, name: 'R', actions: [{ type: 'comment', body: 'ok' }] })).toEqual({
      name: 'R',
      trigger: 'artifact.created',
      condition: '',
      actions: [{ type: 'comment', body: 'ok' }],
    });
    // update : un champ et une valeur deviennent `values`
    expect(
      ruleBodyOf({
        ...base,
        name: 'R',
        actions: [{ type: 'update', field: 'severity', value: 'majeure' }],
      })?.actions,
    ).toEqual([{ type: 'update', values: { severity: 'majeure' } }]);
    // schedule sans condition ni période valide
    expect(
      ruleBodyOf({ ...base, name: 'R', trigger: 'schedule', condition: '', everyMinutes: 1440 }),
    ).toBeNull();
    expect(
      ruleBodyOf({
        ...base,
        name: 'R',
        trigger: 'schedule',
        condition: 'status = blocked',
        everyMinutes: 1,
      }),
    ).toBeNull();
    // 11 actions refusées, commentaire vide refusé
    expect(
      ruleBodyOf({
        ...base,
        name: 'R',
        actions: Array.from({ length: 11 }, () => ({ type: 'comment' as const, body: 'x' })),
      }),
    ).toBeNull();
    expect(
      ruleBodyOf({ ...base, name: 'R', actions: [{ type: 'comment', body: ' ' }] }),
    ).toBeNull();
  });

  it('readRules / readRuleRuns lisent défensivement', () => {
    expect(
      readRules([
        {
          id: 'r1',
          name: 'Règle',
          enabled: true,
          trigger: 'artifact.created',
          condition: 'severity = bloquante',
          actions: [
            { type: 'comment', body: 'b' },
            { type: 'update', values: { a: 1, b: null } },
            'x',
          ],
        },
        { name: 'sans id' },
      ]),
    ).toEqual([
      {
        id: 'r1',
        name: 'Règle',
        enabled: true,
        trigger: 'artifact.created',
        condition: 'severity = bloquante',
        actions: [
          { type: 'comment', body: 'b' },
          { type: 'update', values: { a: 1, b: null } },
        ],
      },
    ]);
    expect(readRules('non')).toEqual([]);
    expect(
      readRuleRuns([{ artifactKey: 'ARI-BUG-0001', status: 'ok', detail: '', at: '2026-01-01' }]),
    ).toEqual([{ artifactKey: 'ARI-BUG-0001', status: 'ok', detail: '', at: '2026-01-01' }]);
    expect(readRuleRuns(null)).toEqual([]);
  });

  it('actionSummaryOf met en texte chaque type d’action', () => {
    const labels = {
      comment: (b: string) => `commenter « ${b} »`,
      transition: (n: string) => `passer « ${n} »`,
      update: (f: string) => `modifier ${f}`,
    };
    expect(actionSummaryOf({ type: 'comment', body: 'x'.repeat(50) }, labels)).toBe(
      `commenter « ${'x'.repeat(40)}… »`,
    );
    expect(actionSummaryOf({ type: 'transition', name: 'Fermer' }, labels)).toBe(
      'passer « Fermer »',
    );
    expect(actionSummaryOf({ type: 'update', values: { a: 1, b: 2 } }, labels)).toBe(
      'modifier a, b',
    );
  });

  it('ruleImpactOf et toggleImpactOf ne rendent que du valide', () => {
    const draft: RuleDraft = {
      name: 'R',
      trigger: 'schedule',
      everyMinutes: 60,
      condition: 'status = blocked',
      actions: [{ type: 'comment', body: 'b' }],
    };
    expect(ruleImpactOf(draft)).toMatchObject({
      trigger: 'schedule',
      everyMinutes: 60,
      actionCount: 1,
    });
    expect(ruleImpactOf({ ...draft, name: '' })).toBeNull();
    expect(
      toggleImpactOf(
        { id: 'r', name: 'R', enabled: false, trigger: 'schedule', condition: '', actions: [] },
        true,
      ),
    ).toEqual({
      name: 'R',
      enable: true,
    });
  });
});

describe('L65 — baselines (corps, lectures, diff, export)', () => {
  it('baselineBodyOf valide le nom 1..61', () => {
    expect(baselineBodyOf('  v1.0  ')).toEqual({ name: 'v1.0' });
    expect(baselineBodyOf('')).toBeNull();
    expect(baselineBodyOf('x'.repeat(62))).toBeNull();
    expect(baselineImpactOf('v2')).toEqual({ name: 'v2' });
  });

  it('readBaselines lit la liste avec les empreintes de documents', () => {
    expect(
      readBaselines([
        {
          name: 'v1',
          gitTag: 'refs/tags/v1',
          gitSha: 'abcdef1234567890',
          docShas: { urd: 'sha1', spec: null },
          createdBy: 'u1',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        { name: '' },
      ]),
    ).toEqual([
      {
        name: 'v1',
        gitTag: 'refs/tags/v1',
        gitSha: 'abcdef1234567890',
        docShas: { urd: 'sha1', spec: null },
        createdBy: 'u1',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
  });

  it('readBaselineDiff + diffCountOf rendent la comparaison', () => {
    const diff = readBaselineDiff({
      created: ['ARI-BUG-0002'],
      modified: [],
      deleted: ['ARI-BUG-0009'],
      trackers: ['BUG'],
      docs: [
        {
          source: 'urd',
          from: 'aaa',
          to: 'bbb',
          added: [{ uid: 'URD-2', title: 'Deuxièmement' }],
          modified: [],
          removed: [{ uid: 'URD-1', title: 'Premier' }],
        },
      ],
    });
    expect(diff).not.toBeNull();
    expect(diffCountOf(diff!)).toBe(1 + 0 + 1 + 1 + (1 + 0 + 1 + 1));
    expect(readBaselineDiff(null)).toBeNull();
  });

  it('readBaselineExport et shortSha', () => {
    expect(readBaselineExport({ filename: 'a.csv', csv: 'x' })).toEqual({
      filename: 'a.csv',
      csv: 'x',
    });
    expect(readBaselineExport({ filename: '', csv: 'x' })).toBeNull();
    expect(shortSha('abcdef1234')).toBe('abcdef12');
    expect(shortSha(null)).toBeNull();
  });
});

describe('L65 — approbations (état, corps, lectures, aperçus)', () => {
  it('approvalStateOf : un refus l’emporte, une approbation suffit', () => {
    expect(approvalStateOf(false, [])).toBe('not_required');
    expect(approvalStateOf(true, [])).toBe('pending');
    expect(approvalStateOf(true, [{ decision: 'approved' }])).toBe('approved');
    expect(approvalStateOf(true, [{ decision: 'approved' }, { decision: 'rejected' }])).toBe(
      'rejected',
    );
    expect(approvalStateOf(false, [{ decision: 'approved' }])).toBe('approved');
  });

  it('requiredBodyOf / decisionBodyOf reprennent RequiredInput et DecisionInput', () => {
    expect(requiredBodyOf(true)).toEqual({ required: true });
    expect(decisionBodyOf('approved', '  vu  ')).toEqual({ decision: 'approved', comment: 'vu' });
    expect(decisionBodyOf('nope', '')).toBeNull();
    expect(decisionBodyOf('rejected', 'x'.repeat(2001))).toBeNull();
  });

  it('readApprovals lit la liste et recalcule un état illisible', () => {
    const list = readApprovals([
      {
        type: 'release',
        ref: 'V2.0',
        id: 'r1',
        requiresApproval: true,
        state: 'pending',
        decisions: [
          {
            approver: 'u9',
            approverName: 'QA',
            decision: 'approved',
            comment: 'ok',
            decidedAt: '2026-01-01',
          },
        ],
      },
      { type: 'inconnu', ref: 'x', id: 'y' },
      {
        type: 'baseline',
        ref: 'v1',
        id: 'b1',
        requiresApproval: true,
        state: '???',
        decisions: [],
      },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ type: 'release', ref: 'V2.0', state: 'pending' });
    expect(list[0]!.decisions[0]).toMatchObject({ approverName: 'QA', decision: 'approved' });
    expect(list[1]!.state).toBe('pending'); // recalculé depuis requiresApproval
    expect(APPROVAL_TYPES).toEqual(['release', 'baseline']);
  });

  it('les aperçus d’impact reprennent objet et sens', () => {
    expect(approvalRequiredImpactOf({ type: 'release', ref: 'V2.0' }, false)).toEqual({
      type: 'release',
      ref: 'V2.0',
      required: false,
    });
    expect(approvalDecisionImpactOf({ type: 'baseline', ref: 'v1' }, 'rejected')).toEqual({
      type: 'baseline',
      ref: 'v1',
      decision: 'rejected',
    });
  });
});
