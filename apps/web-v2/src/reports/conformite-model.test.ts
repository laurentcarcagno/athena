import { describe, expect, it } from 'vitest';
import {
  advanceInputError,
  applicabilityState,
  canDecideGate,
  coveredState,
  criterionState,
  decisionState,
  importLineState,
  parseConformity,
  parseImportReport,
  parseTailoring,
  parseTemplateStatus,
  tailoringInputError,
  tailoringMatrixOf,
  tailoringOf,
} from './conformite-model';
import {
  CONFORMITY_RESPONSE,
  IMPORT_REPORT_RESPONSE,
  TAILORING_RESPONSE,
  TEMPLATE_STATUS_RESPONSE,
} from './reports-test-stub';

describe('modèle Conformité (L49) : lectures', () => {
  it('parseConformity lit catégorie, totaux et lignes (applicabilité, preuves, couverture)', () => {
    const m = parseConformity(CONFORMITY_RESPONSE);
    expect(m).not.toBeNull();
    expect(m!.category).toBe('C');
    expect(m!.categories).toEqual(['C', 'D']);
    expect(m!.totals).toEqual({
      clauses: 3,
      applicable: 2,
      notApplicable: 1,
      modified: 0,
      covered: 1,
      rate: 50,
    });
    expect(m!.rows).toHaveLength(3);
    const [r1, r2, r3] = m!.rows;
    expect(r1).toMatchObject({
      key: 'ARI-NORM-0001',
      reference: '5.2.1',
      applicability: 'applicable',
      covered: true,
    });
    expect(r1!.evidence).toEqual([
      { key: 'ARI-DOC-0007', title: 'Plan de gestion de configuration', tracker: 'DOC' },
    ]);
    expect(r2!.applicability).toBe('modified');
    expect(r2!.justification).toContain('revue');
    expect(r3!.applicability).toBe('not_applicable');
    expect(parseConformity(null)).toBeNull();
    expect(parseConformity({})).toBeNull();
    // une ligne illisible est ignorée, jamais une panne
    const partial = parseConformity({
      totals: {},
      rows: [{ key: 'K' }, { key: 'K2', reference: '1.1' }],
    });
    expect(partial!.rows).toHaveLength(1);
    expect(partial!.totals.rate).toBeNull();
  });

  it('parseTailoring lit les décisions posées ; une forme illisible vaut « aucune »', () => {
    const list = parseTailoring(TAILORING_RESPONSE);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ clause: '5.2.2', category: 'C', applicability: 'modified' });
    expect(parseTailoring({})).toEqual([]);
  });

  it('parseImportReport lit le rapport ligne par ligne', () => {
    const report = parseImportReport(IMPORT_REPORT_RESPONSE);
    expect(report).not.toBeNull();
    expect(report!.created).toBe(1);
    expect(report!.errors).toBe(1);
    expect(report!.lines).toHaveLength(4);
    expect(report!.lines[3]).toMatchObject({ status: 'error', message: 'référence manquante' });
    expect(parseImportReport([])).toBeNull();
  });

  it('parseTemplateStatus lit phases, gate, critères et historique', () => {
    const s = parseTemplateStatus(TEMPLATE_STATUS_RESPONSE);
    expect(s).not.toBeNull();
    expect(s!.templateKey).toBe('spatial');
    expect(s!.phase).toBe('build');
    expect(s!.phases).toHaveLength(3);
    expect(s!.phases[2]!.offTemplate).toBe(true);
    expect(s!.phases[0]!.record.decision).toBe('go');
    const check = s!.phaseCheck!;
    expect(check.next).toBe('acceptance');
    expect(check.canAdvance).toBe(false);
    expect(check.criteria).toHaveLength(3);
    expect(check.criteria[1]).toMatchObject({ manual: true, met: false });
    expect(check.criteria[2]).toMatchObject({ manual: true, met: true, checkedBy: 'qa.dev' });
    expect(s!.phaseHistory).toHaveLength(1);
    expect(parseTemplateStatus(null)).toBeNull();
  });
});

describe('modèle Conformité (L49) : matrice de tailoring et teintes', () => {
  const conformity = parseConformity(CONFORMITY_RESPONSE)!;
  const tailoring = parseTailoring(TAILORING_RESPONSE);

  it('tailoringOf lit la catégorie exacte, sinon « toutes », sinon le défaut', () => {
    expect(tailoringOf(tailoring, '5.2.2', 'C')?.applicability).toBe('modified');
    expect(tailoringOf(tailoring, '5.2.9', 'D')?.applicability).toBe('not_applicable'); // repli sur « * »
    expect(tailoringOf(tailoring, '5.2.1', 'C')).toBeNull();
  });

  it('tailoringMatrixOf : une ligne par clause, une colonne par catégorie, cellule = catégorie sinon « * » sinon défaut', () => {
    const matrix = tailoringMatrixOf(conformity.rows, conformity.categories, tailoring);
    expect(matrix.categories).toEqual(['C', 'D']);
    expect(matrix.rows.map((r) => r.reference)).toEqual(['5.2.1', '5.2.2', '5.2.9']);
    expect(matrix.cellOf('5.2.2', 'C')).toMatchObject({
      applicability: 'modified',
      source: 'category',
    });
    expect(matrix.cellOf('5.2.9', 'D')).toMatchObject({
      applicability: 'not_applicable',
      source: 'all',
    });
    expect(matrix.cellOf('5.2.1', 'C')).toMatchObject({
      applicability: 'applicable',
      source: 'default',
    });
  });

  it('teintes : applicabilité, couverture, critère, décision, ligne d’import', () => {
    expect(applicabilityState('applicable')).toBe('validated');
    expect(applicabilityState('modified')).toBe('at-risk');
    expect(applicabilityState('not_applicable')).toBe('blocking');
    expect(coveredState({ applicability: 'not_applicable', covered: false })).toBe('in-progress');
    expect(coveredState({ applicability: 'applicable', covered: true })).toBe('validated');
    expect(coveredState({ applicability: 'applicable', covered: false })).toBe('blocking');
    expect(criterionState({ manual: true, met: false })).toBe('at-risk');
    expect(criterionState({ manual: false, met: false })).toBe('blocking');
    expect(decisionState('go')).toBe('validated');
    expect(decisionState('go_with_reserves')).toBe('at-risk');
    expect(decisionState('no_go')).toBe('blocking');
    expect(importLineState('created')).toBe('validated');
    expect(importLineState('error')).toBe('blocking');
    expect(importLineState('unchanged')).toBe('neutral');
  });

  it('tailoringInputError : justification obligatoire hors « applicable »', () => {
    expect(tailoringInputError({ applicability: 'not_applicable', justification: '  ' })).toBe(
      'justification',
    );
    expect(
      tailoringInputError({ applicability: 'not_applicable', justification: 'hors périmètre' }),
    ).toBeNull();
    expect(tailoringInputError({ applicability: 'applicable', justification: '' })).toBeNull();
  });

  it('canDecideGate / advanceInputError : no-go toujours possible, note obligatoire hors « go »', () => {
    expect(canDecideGate({ canAdvance: false }, 'no_go')).toBe(true);
    expect(canDecideGate({ canAdvance: false }, 'go')).toBe(false);
    expect(canDecideGate({ canAdvance: true }, 'go_with_reserves')).toBe(true);
    expect(advanceInputError({ decision: 'go_with_reserves', note: '' })).toBe('note');
    expect(advanceInputError({ decision: 'go_with_reserves', note: 'réserves émises' })).toBeNull();
    expect(advanceInputError({ decision: 'go' })).toBeNull();
    expect(advanceInputError({})).toBeNull();
  });
});
