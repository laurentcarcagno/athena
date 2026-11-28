import { describe, expect, it } from 'vitest';
import {
  canAttach,
  hierarchicalTypeOf,
  isDescendantId,
  linksOf,
  parentLinkOf,
  parseLinkTypes,
  parseTreePage,
  rowsOf,
  type TreeNode,
} from './tree-model';

const node = (key: string, childCount = 0, suspect = false): TreeNode => ({
  key,
  title: `Titre de ${key}`,
  status: 'open',
  statusName: 'Ouvert',
  statusColor: 'blue',
  category: 'todo',
  childCount,
  suspect,
});

describe('parseTreePage', () => {
  it('lit les items et le total, ignore les entrées illisibles', () => {
    const page = parseTreePage({
      total: 2,
      items: [
        {
          key: 'A-1',
          title: 'Un',
          status: 'open',
          statusName: 'Ouvert',
          statusColor: 'blue',
          category: 'todo',
          childCount: 3,
          suspect: true,
        },
        { key: '' },
        'non',
        { key: 'A-2' },
      ],
    });
    expect(page.total).toBe(2);
    expect(page.items.map((i) => i.key)).toEqual(['A-1', 'A-2']);
    expect(page.items[0]).toMatchObject({ title: 'Un', childCount: 3, suspect: true });
    // valeurs par défaut : titre = clé, childCount nul, pas de teinte
    expect(page.items[1]).toMatchObject({
      title: 'A-2',
      childCount: 0,
      statusColor: null,
      suspect: false,
    });
  });

  it('une réponse illisible vaut une page vide, jamais une panne', () => {
    expect(parseTreePage(null)).toEqual({ items: [], total: 0 });
    expect(parseTreePage({})).toEqual({ items: [], total: 0 });
    expect(parseTreePage({ items: 'x' })).toEqual({ items: [], total: 0 });
  });
});

describe('rowsOf', () => {
  const roots = [node('A-1', 2), node('A-2')];
  const children = { 'A-1': [node('A-1-1', 1), node('A-1-2')] };

  it('aplatit les racines seules quand rien n’est déplié, avec chapitres 1, 2', () => {
    const rows = rowsOf(roots, children, new Set());
    expect(
      rows.map((r) => [r.node.key, r.chapter, r.level, r.parentId, r.posinset, r.setsize]),
    ).toEqual([
      ['A-1', '1', 1, null, 1, 2],
      ['A-2', '2', 1, null, 2, 2],
    ]);
    expect(rows.map((r) => r.id)).toEqual(['/A-1', '/A-2']);
  });

  it('déplie un niveau chargé : chapitres 1.1, 1.2, niveau 2, parentId', () => {
    const rows = rowsOf(roots, children, new Set(['/A-1']));
    expect(rows.map((r) => [r.id, r.chapter, r.level])).toEqual([
      ['/A-1', '1', 1],
      ['/A-1/A-1-1', '1.1', 2],
      ['/A-1/A-1-2', '1.2', 2],
      ['/A-2', '2', 1],
    ]);
    expect(rows[1]!.parentId).toBe('/A-1');
    expect(rows[1]!.posinset).toBe(1);
    expect(rows[1]!.setsize).toBe(2);
  });

  it('un nœud déplié dont le niveau n’est pas encore arrivé n’a pas de lignes dessous', () => {
    const rows = rowsOf(roots, {}, new Set(['/A-1']));
    expect(rows.map((r) => r.node.key)).toEqual(['A-1', 'A-2']);
  });

  it('un item à plusieurs parents apparaît sous chacun, avec un id et un chapitre propres', () => {
    const multi = [node('A-1', 1), node('A-9', 1)];
    const kids = { 'A-1': [node('A-5')], 'A-9': [node('A-5')] };
    const rows = rowsOf(multi, kids, new Set(['/A-1', '/A-9']));
    const places = rows.filter((r) => r.node.key === 'A-5');
    expect(places.map((r) => [r.id, r.chapter])).toEqual([
      ['/A-1/A-5', '1.1'],
      ['/A-9/A-5', '2.1'],
    ]);
  });
});

describe('liens et rattachement', () => {
  it('parseLinkTypes ne garde que les lignes lisibles, et hierarchicalTypeOf préfère « refines »', () => {
    const types = parseLinkTypes([
      { key: 'blocks', outwardLabel: 'bloque', inwardLabel: 'est bloqué par', hierarchical: false },
      {
        key: 'refines',
        outwardLabel: 'raffine',
        inwardLabel: 'est raffiné par',
        hierarchical: true,
      },
      { key: 'custom', outwardLabel: 'dérive', inwardLabel: 'est dérivé par', hierarchical: true },
      { key: '' },
    ]);
    expect(types.map((x) => x.key)).toEqual(['blocks', 'refines', 'custom']);
    expect(hierarchicalTypeOf(types)?.key).toBe('refines');
    // sans « refines », le premier hiérarchique convient
    expect(hierarchicalTypeOf(types.filter((x) => x.key !== 'refines'))?.key).toBe('custom');
    // aucun hiérarchique : pas de rattachement
    expect(hierarchicalTypeOf(types.filter((x) => !x.hierarchical))).toBeNull();
    expect(hierarchicalTypeOf([])).toBeNull();
  });

  it('parentLinkOf rend le lien hiérarchique sortant (l’autre extrémité est le parent), en excluant le nouveau', () => {
    const links = linksOf([
      {
        id: 'l1',
        type: 'verifies',
        direction: 'outward',
        label: 'vérifie',
        other: 'A-2',
        suspect: false,
        hierarchical: false,
        propagatesSuspect: true,
        ordered: false,
        lagDays: 0,
      },
      {
        id: 'l2',
        type: 'refines',
        direction: 'outward',
        label: 'raffine',
        other: 'A-1',
        suspect: false,
        hierarchical: true,
        propagatesSuspect: true,
        ordered: false,
        lagDays: 0,
      },
      {
        id: 'l3',
        type: 'refines',
        direction: 'inward',
        label: 'est raffiné par',
        other: 'A-9',
        suspect: false,
        hierarchical: true,
        propagatesSuspect: true,
        ordered: false,
        lagDays: 0,
      },
    ]);
    expect(parentLinkOf(links)?.id).toBe('l2');
    // le nouveau parent est exclu : un autre lien parent hiérarchique sortant est rendu
    expect(parentLinkOf(links, 'A-1')).toBeNull();
    const deux = [
      ...links,
      ...linksOf([
        {
          id: 'l4',
          type: 'refines',
          direction: 'outward',
          label: 'raffine',
          other: 'A-7',
          suspect: false,
          hierarchical: true,
          propagatesSuspect: true,
          ordered: false,
          lagDays: 0,
        },
      ]),
    ];
    expect(parentLinkOf(deux, 'A-1')?.id).toBe('l4');
  });
});

describe('canAttach / isDescendantId', () => {
  const roots = [node('A-1', 1), node('A-2', 1)];
  const children = {
    'A-1': [node('A-1-1', 1)],
    'A-2': [node('A-2-1')],
    'A-1-1': [node('A-1-1-1')],
  };
  const rows = rowsOf(roots, children, new Set(['/A-1', '/A-1/A-1-1', '/A-2']));

  it('accepte un dépôt sur un autre nœud chargé', () => {
    expect(canAttach(rows, 'A-1-1-1', 'A-2')).toBe(true);
    expect(canAttach(rows, 'A-2-1', 'A-1')).toBe(true);
  });

  it('refuse sur soi-même, sur un descendant (cycle), sur un nœud non chargé, et sur son propre enfant', () => {
    expect(canAttach(rows, 'A-1', 'A-1')).toBe(false);
    expect(canAttach(rows, 'A-1', 'A-1-1')).toBe(false); // descendant chargé
    expect(canAttach(rows, 'A-1', 'A-1-1-1')).toBe(false); // descendant plus profond
    expect(canAttach(rows, 'A-1', 'A-9')).toBe(false); // non chargé
    expect(canAttach(rows, 'A-1', 'A-2-1')).toBe(true); // A-2-1 n'est pas sous A-1
    expect(canAttach(rows, 'A-1-1', 'A-1')).toBe(false); // A-1 est déjà le parent de A-1-1 : dépôt sans effet
  });

  it('isDescendantId suit les id de place', () => {
    expect(isDescendantId(rows, '/A-1', '/A-1/A-1-1')).toBe(true);
    expect(isDescendantId(rows, '/A-1', '/A-2')).toBe(false);
    expect(isDescendantId(rows, '/A-1', '/A-1')).toBe(false);
  });
});
