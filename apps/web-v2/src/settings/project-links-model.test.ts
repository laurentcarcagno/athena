import { describe, expect, it } from 'vitest';
import {
  EMPTY_LINK_TYPE_DRAFT,
  linkTypeBodyOf,
  linkTypeImpactOf,
  linkTypeProblems,
  normalizeLinkKey,
  orgRuleOf,
  projectRuleKeys,
  readProjectLinkTypes,
  readProjectRules,
} from './project-links-model';

const TYPES = readProjectLinkTypes([
  { key: 'teste_par', outwardLabel: 'est testé par', inwardLabel: 'teste', scope: 'project' },
  {
    key: 'parent',
    outwardLabel: 'est parent de',
    inwardLabel: 'est enfant de',
    hierarchical: true,
    scope: 'organization',
  },
  { key: 'relates', scope: 'inconnue' },
  { outwardLabel: 'sans clé' },
  'illisible',
]);

describe('types de lien du projet (L76)', () => {
  it('lit les types défensivement : portée inconnue = organisation, libellé manquant = clé', () => {
    expect(TYPES.map((t) => [t.key, t.scope])).toEqual([
      ['teste_par', 'project'],
      ['parent', 'organization'],
      ['relates', 'organization'],
    ]);
    expect(TYPES[1]?.hierarchical).toBe(true);
    expect(TYPES[2]?.outwardLabel).toBe('relates');
    expect(readProjectLinkTypes({})).toEqual([]);
  });

  it('normalise la clé et refuse une clé prise par un type du projet, pas par un type de l’organisation', () => {
    expect(normalizeLinkKey(' Vérifié par ')).toBe('vérifié_par');
    expect(normalizeLinkKey('Verifie-Par')).toBe('verifie_par');
    const draft = { ...EMPTY_LINK_TYPE_DRAFT, outwardLabel: 'a', inwardLabel: 'b' };
    expect(linkTypeProblems({ ...draft, key: 'Teste par' }, TYPES)).toEqual(['keyTaken']);
    expect(linkTypeProblems({ ...draft, key: 'vérifié' }, TYPES)).toEqual(['key']);
    expect(linkTypeProblems({ ...draft, key: 'parent' }, TYPES)).toEqual([]);
    expect(linkTypeProblems({ ...EMPTY_LINK_TYPE_DRAFT, key: 'x' }, TYPES)).toEqual([
      'outward',
      'inward',
    ]);
    expect(linkTypeProblems({ ...draft, key: 'x', outwardLabel: 'a'.repeat(101) }, TYPES)).toEqual([
      'outward',
    ]);
  });

  it('construit le corps et signale le type de l’organisation remplacé', () => {
    const body = linkTypeBodyOf(
      {
        key: 'Parent',
        outwardLabel: ' contient ',
        inwardLabel: 'fait partie de',
        hierarchical: true,
      },
      TYPES,
    );
    expect(body).toEqual({
      key: 'parent',
      outwardLabel: 'contient',
      inwardLabel: 'fait partie de',
      hierarchical: true,
    });
    expect(linkTypeImpactOf(body!, TYPES).replaces?.outwardLabel).toBe('est parent de');
    const own = linkTypeBodyOf(
      { key: 'bloque', outwardLabel: 'bloque', inwardLabel: 'est bloqué par', hierarchical: false },
      TYPES,
    );
    expect(linkTypeImpactOf(own!, TYPES).replaces).toBeNull();
    expect(linkTypeBodyOf({ ...EMPTY_LINK_TYPE_DRAFT, key: 'z' }, TYPES)).toBeNull();
  });
});

describe('règles de couverture du projet (L76)', () => {
  const RULES = readProjectRules([
    {
      key: 'exig-testees',
      scope: 'project',
      name: 'Exigences testées',
      fromTracker: 'SRS',
      linkType: 'teste_par',
      direction: 'in',
      minCount: 1,
      statuses: [],
      threshold: { target: 90, warning: 70 },
      total: 12,
      rate: 0.5,
    },
    {
      key: 'risques',
      scope: 'organization',
      name: 'Risques couverts',
      fromTracker: 'RISK',
      linkType: 'mitige',
      threshold: { target: 100 },
    },
    { key: 'sans-portee', name: 'X', fromTracker: 'BUG', linkType: 'x' },
  ]);

  it('lit les règles du résultat de couverture avec leur portée', () => {
    expect(RULES.map((r) => [r.key, r.scope])).toEqual([
      ['exig-testees', 'project'],
      ['risques', 'organization'],
      ['sans-portee', 'organization'],
    ]);
    expect(RULES[0]?.threshold).toEqual({ target: 90, warning: 70 });
    expect(RULES[1]?.direction).toBe('any');
  });

  it('seules les clés du projet sont prises ; la règle de l’organisation de même clé est retrouvée', () => {
    expect(projectRuleKeys(RULES)).toEqual(['exig-testees']);
    expect(orgRuleOf(RULES, ' risques ')?.name).toBe('Risques couverts');
    expect(orgRuleOf(RULES, 'absente')).toBeNull();
  });
});
